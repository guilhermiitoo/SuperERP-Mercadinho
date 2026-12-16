import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  session,
  protocol,
} from "electron";
import { readFile } from "node:fs/promises";
import { extname, normalize, sep } from "node:path";
import { join, dirname } from "node:path";
import {
  writeFileSync,
  mkdirSync,
  appendFileSync,
  existsSync,
  statSync,
  renameSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { openDatabase } from "../core/database";
import { Service } from "../core/service";
import { Backups } from "../core/backups";
import { schemas, type Command } from "../shared/contracts";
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
let service: Service;
let backups: Backups;
let queue: Promise<unknown> = Promise.resolve();
let timer: NodeJS.Timeout;
if (!locked) app.quit();
else
  app.whenReady().then(async () => {
    try {
      const path = join(app.getPath("userData"), "data", "mercadinho.sqlite");
      service = new Service(await openDatabase(path), demo);
      service.applyBrandDefaults();
      // Demonstração já nasce com os dados de teste (os mesmos da versão web).
      if (demo && !service.setting("business")) seedTestData(service);
      // Pasta de cópias visível, em Documentos, criada automaticamente.
      // O proprietário pode trocar por um pendrive em Configurações.
      if (!service.setting("externalFolder")) {
        const folder = join(
          app.getPath("documents"),
          "JN Comercial",
          demo ? "Backups da demonstração" : "Backups",
        );
        mkdirSync(folder, { recursive: true });
        service.set("externalFolder", folder);
      }
      service.set("dataFile", path);
      backups = new Backups(service, path);
      if (
        service.setting("appVersion") &&
        service.setting("appVersion") !== app.getVersion()
      )
        await backups.create("before-update");
      service.set("appVersion", app.getVersion());
      await backups
        .daily()
        .catch(() =>
          service.set(
            "backupWarning",
            "Falha na cópia diária. Faça um backup manual.",
          ),
        );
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
      // A cada minuto: cópia do dia e cópia a cada 2 horas se houve movimento.
      timer = setInterval(() => {
        queue = queue
          .then(() => backups.daily())
          .then(() => backups.periodic(2))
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
            ? "\n\nO programa precisa estar no disco do computador (C:). Instale pelo instalador ou copie a pasta para o C: e abra de lá — não abra de pendrive nem de unidade de rede."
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
let quitting = false;
app.on("before-quit", (event) => {
  clearInterval(timer);
  if (!quitting) {
    event.preventDefault();
    // Antes de sair: termina o que está em andamento e faz a cópia de fechamento.
    queue
      .finally(() => backups?.onExit().catch(() => {}))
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
  if (["backup", "backupFolder", "restore", "export"].includes(command))
    service.require(command === "export" ? "manage" : "owner");
  if (command === "backup") return backups.create();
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
    return backups.restore(r.filePaths[0]);
  }
  if (command === "printers") {
    service.require();
    return window.webContents.getPrintersAsync();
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
  if (command === "closeCash")
    await backups
      .create("fechamento-de-caixa")
      .catch(() =>
        service.set(
          "backupWarning",
          "Caixa fechado, mas a cópia automática falhou. Faça um backup manual.",
        ),
      );
  return result;
}
async function printReceipt(p: {
  kind: string;
  id: string;
  mode: "preview" | "print" | "pdf";
}) {
  const cfg = service.settings();
  const copy = !!service.get(
    "SELECT id FROM print_jobs WHERE kind=? AND entity=? AND status IN ('submitted','pdf') LIMIT 1",
    p.kind,
    p.id,
  );
  const html = receiptHTML(service, p.kind, p.id, copy);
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
      const data = await printWindow.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
      });
      writeFileSync(dest.filePath, data);
      status = "pdf";
      detail = "PDF salvo.";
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
