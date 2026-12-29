import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  session,
  nativeImage,
  protocol,
  shell,
} from "electron";
import { readFile } from "node:fs/promises";
import { extname, normalize, sep } from "node:path";
import { basename, join, dirname } from "node:path";
import {
  writeFileSync,
  mkdirSync,
  appendFileSync,
  existsSync,
  readFileSync,
  statSync,
  renameSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import { openDatabase } from "../core/database";
import { Service } from "../core/service";
import { Backups } from "../core/backups";
import { Stores } from "../core/stores";
import { MAIN } from "../shared/stores";
import { ExcelBackup, saveLogins } from "../core/excel-backup";
import { schemas, type Command } from "../shared/contracts";
import type { ReceiptLayout } from "../shared/receipt-layout";
import {
  findNetwork,
  findUsb,
  receiptBytes,
  sendNetwork,
  sendUsb,
} from "./direct-print";
import { receiptHTML } from "../core/receipts";
import { exportCSV } from "../core/csv";
import { exportRows } from "../core/exports";
import { seedTestData } from "../web/seed";
const demo = process.argv.includes("--demo");
// Separate profiles also isolate browser storage and single-instance locks.
if (process.env.SUPERERP_TEST_DATA && !app.isPackaged) {
  app.setPath("userData", process.env.SUPERERP_TEST_DATA);
  app.setPath("documents", join(process.env.SUPERERP_TEST_DATA, "Documentos"));
} else if (demo) app.setPath("userData", app.getPath("userData") + "-demo");
mkdirSync(app.getPath("userData"), { recursive: true });
/**
 * Pasta do sistema: onde ficam o "JN Comercial - Caixa.bat" e as pastas Backup
 * e Logins. Pode estar na rede; nesse caso o abridor informa o caminho, porque
 * o programa em si roda de uma cópia neste computador.
 */
function systemFolder() {
  const arg = process.argv.find((a) => a.startsWith("--pasta="))?.slice(8);
  if (arg) return /^[a-z]:$/i.test(arg) ? arg + "\\" : arg;
  if (!app.isPackaged) return join(app.getPath("documents"), "JN Comercial");
  const dir = dirname(process.execPath);
  return basename(dir).toLowerCase() === "sistema" ? dirname(dir) : dir;
}
/** Usa a pasta Backup ao lado do sistema, a menos que o dono tenha escolhido outra. */
function prepareBackupFolder() {
  const folder = demo
    ? join(
        app.getPath("documents"),
        "JN Comercial",
        "Backups da demonstração",
        stores.folder(store),
      )
    : join(systemFolder(), "Backup", stores.folder(store));
  const current = service.setting("externalFolder", "");
  // "Backups", em Documentos, é a pasta que a versão 0.1 criava sozinha.
  const automatic = [
    "",
    service.setting("autoFolder", ""),
    join(app.getPath("documents"), "JN Comercial", "Backups"),
  ];
  if (automatic.includes(current)) {
    service.set("externalFolder", folder);
    service.set("autoFolder", folder);
  }
  try {
    // Recria se alguém apagou; numa pasta escolhida pelo dono, não mexe.
    if (service.setting("externalFolder") === folder)
      mkdirSync(folder, { recursive: true });
  } catch {
    /* Rede fora do ar: o aviso aparece quando a cópia do dia falhar. */
  }
}
/**
 * O sistema é de um computador só: as vendas ficam nele. Se a pasta (na rede)
 * já pertence a outro, abrir aqui começaria do zero e escreveria por cima dos
 * backups, então pergunta antes. Devolve false para sair.
 */
async function confirmComputer() {
  const file = join(
    systemFolder(),
    "Backup",
    stores.folder(store),
    "Computador do caixa.txt",
  );
  const id = service.setting("installId") ?? randomUUID();
  service.set("installId", id);
  let saved = "";
  try {
    saved = readFileSync(file, "utf8");
  } catch {
    /* Primeiro uso, ou rede fora do ar. */
  }
  if (saved.includes(id)) return true;
  const other = /^Computador: (.+?)\r?$/m.exec(saved)?.[1];
  if (other && other !== hostname()) {
    const { response } = await dialog.showMessageBox({
      type: "warning",
      title: "JN Comercial - Caixa",
      message: `O caixa já é usado no computador “${other}”.`,
      detail:
        "As vendas ficam gravadas naquele computador. Aqui o sistema começaria vazio e os backups novos ficariam no lugar dos dele.\n\nContinue só se este computador vai substituir o outro. Depois, use Configurações > Restaurar para trazer os dados.",
      buttons: ["Sair", "Usar neste computador"],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response !== 1) return false;
  }
  try {
    writeFileSync(
      file,
      `Computador: ${hostname()}\r\nCódigo: ${id}\r\n\r\nNão apague: evita que dois computadores usem a mesma pasta de backup.\r\n`,
    );
  } catch {
    /* Rede fora do ar: grava na próxima vez. */
  }
  return true;
}
async function updateLogins() {
  if (demo) return;
  try {
    await saveLogins(
      service,
      join(systemFolder(), "Logins", stores.folder(store)),
    );
    loginsRetry = 0;
  } catch (e) {
    loginsRetry = Date.now() + 10 * 60_000;
    logTechnical("logins", e);
  }
}
/**
 * Abre um estoque no lugar do atual. Se algo falhar, ou se a pessoa desistir na
 * pergunta sobre o computador (false), continua no que estava aberto.
 */
async function openStore(id: string) {
  const before = { store, service, backups, excel };
  const path = stores.path(id);
  const db = await openDatabase(path);
  const goBack = () => {
    ({ store, service, backups, excel } = before);
    db.close();
  };
  try {
    store = id;
    service = new Service(db, demo);
    service.applyBrandDefaults();
    // Demonstração já nasce com os dados de teste (os mesmos da versão web).
    if (demo && id === MAIN && !service.setting("business"))
      seedTestData(service);
    prepareBackupFolder();
    if (!demo && !(await confirmComputer())) {
      goBack();
      return false;
    }
    service.set("dataFile", path);
    backups = new Backups(service, path);
    excel = new ExcelBackup(service);
    if (
      service.setting("appVersion") &&
      service.setting("appVersion") !== app.getVersion()
    )
      await backups.create("before-update");
    service.set("appVersion", app.getVersion());
    if (service.setting("business")) stores.rename(id, service.settings().name);
    stores.activate(id);
  } catch (e) {
    goBack();
    throw e;
  }
  excelRetry = loginsRetry = 0;
  before.service?.db.close();
  return true;
}
/** Antes de trocar de estoque: as cópias do atual, como ao fechar o programa. */
async function leaveStore() {
  if (service.user)
    throw Error("Bloqueie a sessão antes de trocar de estoque.");
  await backups.onExit().catch((e) => logTechnical("leaveStore", e));
  await excel.refresh().catch((e) => logTechnical("leaveStore", e));
}
/** Cópias do dia: banco completo e planilhas. */
const dailyCopies = () =>
  backups
    .daily()
    .catch(() =>
      service.set(
        "backupWarning",
        "Falha na cópia diária. Faça um backup manual.",
      ),
    )
    .then(() => excel.daily());
/** Agenda depois da operação atual, sem fazer a tela esperar. */
function later(work: () => Promise<unknown>) {
  setImmediate(() => {
    queue = queue.then(work).catch((e) => logTechnical("background", e));
  });
}
function logTechnical(command: string, error: unknown) {
  try {
    const dir = join(app.getPath("userData"), "logs");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "app.log");
    if (existsSync(file) && statSync(file).size > 1000000)
      renameSync(file, file + ".previous");
    appendFileSync(
      file,
      JSON.stringify({
        time: new Date().toISOString(),
        command,
        type: error instanceof Error ? error.name : "UnknownError",
      }) + "\n",
    );
  } catch {
    /* A log failure must not block a sale. */
  }
}
// As telas são entregues pelo próprio programa (app://caixa/...), lendo os
// arquivos pelo processo principal. Assim não dependemos de file://, que o
// Windows bloqueia quando o programa está num pendrive ou unidade de rede.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true } },
]);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
};
function serveRenderer() {
  const root = normalize(join(__dirname, "../renderer"));
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    const file = normalize(join(root, decodeURIComponent(url.pathname)));
    if (url.host !== "caixa" || (file !== root && !file.startsWith(root + sep)))
      return new Response("Não encontrado", { status: 404 });
    try {
      const body = await readFile(file);
      return new Response(body, {
        headers: {
          "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        },
      });
    } catch {
      return new Response("Não encontrado", { status: 404 });
    }
  });
}
const locked = app.requestSingleInstanceLock();
let window: BrowserWindow;
let stores: Stores;
let store = MAIN; // estoque aberto agora
let service: Service;
let backups: Backups;
let excel: ExcelBackup;
let excelRetry = 0;
let loginsRetry = 0; // 0: planilha de logins em dia
let quitting = false;
let queue: Promise<unknown> = Promise.resolve();
let timer: NodeJS.Timeout;
if (!locked) app.quit();
else
  app.whenReady().then(async () => {
    try {
      stores = new Stores(join(app.getPath("userData"), "data"));
      let opened: boolean;
      try {
        opened = await openStore(stores.active);
      } catch (e) {
        if (stores.active === MAIN) throw e;
        // Um estoque com problema não pode impedir de abrir o principal.
        logTechnical("openStore", e);
        dialog.showErrorBox(
          "JN Comercial - Caixa",
          `Não foi possível abrir o estoque “${stores.items.find((s) => s.id === stores.active)?.name}”. O estoque principal será aberto no lugar.`,
        );
        opened = await openStore(MAIN);
      }
      if (!opened) {
        quitting = true;
        app.quit();
        return;
      }
      session.defaultSession.setPermissionRequestHandler(
        (_wc, _perm, callback) => callback(false),
      );
      session.defaultSession.setPermissionCheckHandler(() => false);
      serveRenderer();
      const expected = "app://caixa/index.html";
      window = new BrowserWindow({
        width: 1366,
        height: 820,
        minWidth: 1024,
        minHeight: 700,
        backgroundColor: "#f5f7f9",
        title: demo ? "JN Comercial • Demonstração" : "JN Comercial • Caixa",
        icon: join(__dirname, "../icon.png"),
        webPreferences: {
          preload: join(__dirname, "preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
          webSecurity: true,
        },
      });
      window.setMenuBarVisibility(false);
      window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      window.webContents.on("will-navigate", (event) => event.preventDefault());
      ipcMain.handle("erp:call", (event, payload) => {
        if (
          event.sender !== window.webContents ||
          event.senderFrame !== window.webContents.mainFrame ||
          event.senderFrame.url !== expected
        )
          return { ok: false, error: "Origem não permitida." };
        const task = queue.then(async () => {
          try {
            if (!payload || !Object.hasOwn(schemas, payload.command))
              throw Error("Comando inválido.");
            const command = payload.command as Command;
            const input = schemas[command].parse(payload.input);
            return { ok: true, data: await dispatch(command, input) };
          } catch (error) {
            const raw =
              error instanceof Error ? error.message : "Falha inesperada.";
            const errorText = raw.includes("UNIQUE constraint")
              ? "Código, código de barras ou login já cadastrado."
              : raw.includes("constraint")
                ? "Os dados não atendem às regras de integridade."
                : error instanceof Error && error.name === "ZodError"
                  ? "Verifique os campos e os valores informados."
                  : raw;
            return { ok: false, error: errorText };
          }
        });
        queue = task.catch(() => {});
        return task;
      });
      await window.loadURL(expected);
      // Ao abrir: backup do dia (com a tela já na frente do operador).
      later(async () => {
        await updateLogins();
        await dailyCopies();
      });
      // A cada minuto: cópia do dia e cópia a cada 2 horas se houve movimento.
      timer = setInterval(() => {
        queue = queue
          .then(() => backups.daily())
          .then(() => backups.periodic(2))
          .then(async () => {
            if (loginsRetry && Date.now() >= loginsRetry) await updateLogins();
            // Virou o dia com o sistema aberto, ou a rede estava fora do ar.
            if (Date.now() < excelRetry) return;
            const status = await excel.daily();
            if (status?.error) excelRetry = Date.now() + 10 * 60_000;
          })
          .catch(() =>
            service.set(
              "backupWarning",
              "Backup automático falhou. Faça uma cópia manual.",
            ),
          );
      }, 60_000);
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Falha no banco de dados.";
      // Fora do disco C: (pendrive, unidade de rede), o Windows pode bloquear a tela.
      const network = !/^c:/i.test(app.getAppPath());
      dialog.showErrorBox(
        "Não foi possível abrir o SuperERP",
        message +
          (/ERR_FAILED|ERR_FILE/.test(message) || network
            ? "\n\nO programa precisa estar no disco do computador (C:). Abra pelo “JN Comercial - Caixa”, que fica fora da pasta Sistema."
            : ""),
      );
      app.quit();
    }
  });
app.on("second-instance", () => {
  if (window) {
    if (window.isMinimized()) window.restore();
    window.focus();
  }
});
app.on("window-all-closed", () => app.quit());
app.on("before-quit", (event) => {
  clearInterval(timer);
  if (!quitting) {
    event.preventDefault();
    // Antes de sair: termina o que está em andamento e faz a cópia de fechamento.
    queue
      .finally(() => backups?.onExit().catch(() => {}))
      .then(() => excel?.refresh())
      .catch(() => {})
      .finally(() => {
        quitting = true;
        app.quit();
      });
  }
});
app.on("will-quit", () => {
  try {
    service?.db.close();
  } catch {}
});
async function dispatch(command: Command, p: any): Promise<any> {
  if (command === "switchMode") {
    if (service.user)
      throw Error("Bloqueie a sessão antes de mudar de ambiente.");
    app.relaunch({
      args: process.argv
        .slice(1)
        .filter((a) => a !== "--demo")
        .concat(p.demo ? ["--demo"] : []),
    });
    app.quit();
    return true;
  }
  if (command === "useStore") {
    if (!stores.has(p.id)) throw Error("Estoque não encontrado.");
    if (p.id === store) return true;
    await leaveStore();
    if (!(await openStore(p.id))) throw Error("O estoque não foi trocado.");
    later(async () => {
      await updateLogins();
      await dailyCopies();
    });
    return true;
  }
  if (command === "createStore") {
    await leaveStore();
    const previous = store;
    const id = randomUUID();
    stores.add(id, p.name);
    try {
      if (!(await openStore(id))) throw Error("O estoque não foi criado.");
      const result = service.call("setup", p);
      later(async () => {
        await updateLogins();
        await dailyCopies();
      });
      return result;
    } catch (e) {
      if (store === id) await openStore(previous);
      stores.discard(id);
      throw e;
    }
  }
  if (["backup", "backupFolder", "restore", "export"].includes(command))
    service.require(command === "export" ? "manage" : "owner");
  if (command === "backup") {
    const status = await backups.create();
    const sheets = await excel.create();
    return {
      ...status,
      externalError: status.externalError || sheets.error,
    };
  }
  if (command === "excel") {
    service.require("manage");
    return excel.create();
  }
  if (command === "openBackupFolder") {
    service.require("manage");
    const error = await shell.openPath(service.setting("externalFolder", ""));
    if (error) throw Error("Não foi possível abrir a pasta. Verifique a rede.");
    return true;
  }
  if (command === "backupFolder") {
    const r = await dialog.showOpenDialog(window, {
      title: "Escolha o destino externo de backup",
      properties: ["openDirectory"],
    });
    if (r.canceled) return null;
    service.set("externalFolder", r.filePaths[0]);
    service.audit("backup.destination", "settings", { selected: true });
    return r.filePaths[0];
  }
  if (command === "restore") {
    if (service.cash()) throw Error("Feche o caixa antes de restaurar.");
    const r = await dialog.showOpenDialog(window, {
      title: "Restaurar backup SQLite",
      properties: ["openFile"],
      filters: [{ name: "Backup SQLite", extensions: ["sqlite"] }],
    });
    if (r.canceled) return null;
    const confirm = await dialog.showMessageBox(window, {
      type: "warning",
      title: "Substituir dados locais?",
      message:
        "O backup escolhido substituirá os dados desta instalação. Uma cópia do estado atual será criada antes.",
      buttons: ["Cancelar", "Restaurar"],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return null;
    const restored = await backups.restore(r.filePaths[0]);
    stores.rename(store, service.settings().name);
    later(updateLogins); // valem os logins e códigos que estavam no backup
    return restored;
  }
  if (command === "printers") {
    service.require();
    return window.webContents.getPrintersAsync();
  }
  if (command === "findPrinters") {
    service.require("owner");
    return p.connection === "usb" ? findUsb() : findNetwork();
  }
  if (command === "receipt") {
    service.require();
    return printReceipt(p);
  }
  if (command === "export") {
    const { headers, rows } = exportRows(service, p);
    const result = await dialog.showSaveDialog(window, {
      defaultPath: `supererp-${p.kind}.csv`,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (result.canceled || !result.filePath) return null;
    writeFileSync(result.filePath, exportCSV(headers, rows), "utf8");
    service.audit("export", p.kind, { rows: rows.length });
    return { count: rows.length };
  }
  const result = service.call(command, p);
  if (command === "status")
    return {
      ...result,
      installed: app.isPackaged,
      store,
      stores: stores.items.map(({ id, name }) => ({ id, name })),
    };
  if (command === "setup" || command === "saveSettings")
    stores.rename(store, service.settings().name);
  // Primeiro login do dia garante o backup, mesmo com o sistema já aberto.
  if (command === "login")
    later(async () => {
      await dailyCopies();
      await updateLogins();
    });
  if (["setup", "saveUser", "createLogin", "recover"].includes(command))
    later(updateLogins);
  if (command === "closeCash") {
    await backups
      .create("fechamento-de-caixa")
      .catch(() =>
        service.set(
          "backupWarning",
          "Caixa fechado, mas a cópia automática falhou. Faça um backup manual.",
        ),
      );
    later(() => excel.refresh());
  }
  return result;
}
async function printReceipt(p: {
  kind: string;
  id: string;
  mode: "preview" | "print" | "pdf";
  layout?: ReceiptLayout;
}) {
  const cfg = service.settings();
  const copy = !!service.get(
    "SELECT id FROM print_jobs WHERE kind=? AND entity=? AND status IN ('submitted','pdf') LIMIT 1",
    p.kind,
    p.id,
  );
  const html = receiptHTML(service, p.kind, p.id, copy, p.layout);
  if (p.mode === "preview") return { html };
  const printWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  printWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  printWindow.webContents.on("will-navigate", (e) => e.preventDefault());
  let status = "failed",
    detail = "";
  try {
    await printWindow.loadURL(
      "data:text/html;charset=utf-8," + encodeURIComponent(html),
    );
    if (p.mode === "pdf") {
      const dest = await dialog.showSaveDialog(window, {
        defaultPath: `supererp-${p.kind}-${p.id.slice(0, 8) || "teste"}.pdf`,
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (dest.canceled || !dest.filePath) return null;
      // Página do tamanho do comprovante, em vez de uma folha quase vazia.
      const height = await printWindow.webContents.executeJavaScript(
        "document.body.offsetHeight",
      );
      const inch = 25.4;
      const margin = cfg.margin / inch;
      const data = await printWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: {
          width: Number(cfg.paper) / inch,
          height: height / 96 + margin * 2 + 0.1,
        },
        margins: { top: margin, bottom: margin, left: margin, right: margin },
      });
      writeFileSync(dest.filePath, data);
      status = "pdf";
      detail = "PDF salvo.";
    } else if (cfg.connection !== "windows") {
      const bytes = await receiptBytes(printWindow, cfg, (png) => {
        const image = nativeImage.createFromBuffer(png);
        return { ...image.getSize(), data: image.toBitmap() };
      });
      await (cfg.connection === "usb" ? sendUsb : sendNetwork)(
        cfg.address,
        bytes,
      );
      status = "submitted";
      detail = "Enviado direto à impressora. Verifique a saída do papel.";
    } else {
      const printers = await window.webContents.getPrintersAsync();
      if (!cfg.printer || !printers.some((pr) => pr.name === cfg.printer))
        throw Error("Selecione uma impressora instalada em Configurações.");
      await new Promise<void>((resolve, reject) =>
        printWindow.webContents.print(
          {
            silent: true,
            deviceName: cfg.printer,
            copies: cfg.copies,
            printBackground: true,
            pageSize: { width: Number(cfg.paper) * 1000, height: 200000 },
            margins: { marginType: "none" },
          },
          (ok, reason) =>
            ok
              ? resolve()
              : reject(Error(reason || "Falha no envio à impressora.")),
        ),
      );
      status = "submitted";
      detail = "Enviado ao sistema de impressão. Verifique a saída do papel.";
    }
    return { status, message: detail };
  } catch (e) {
    detail = e instanceof Error ? e.message : "Falha de impressão";
    throw Error(detail + " A venda continua salva; use segunda via.");
  } finally {
    printWindow.destroy();
    service.run(
      "INSERT INTO print_jobs VALUES(?,?,?,?,?,?,?)",
      randomUUID(),
      new Date().toISOString(),
      service.user!.id,
      p.kind,
      p.id,
      status,
      detail,
    );
    service.audit("receipt." + status, p.id, { kind: p.kind });
  }
}
