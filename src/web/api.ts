// Versão web: implementa `window.erp` (a mesma porta que o Electron oferece)
// rodando o núcleo do sistema dentro do navegador, com SQLite em WebAssembly.
// Este módulo precisa ser importado ANTES das telas (src/renderer).
import initSqlJs from "sql.js";
import { WebDatabase } from "./sqlite";
import { migrate, VERSION } from "../core/schema";
import {
  addStore,
  MAIN,
  parseList,
  renameStore,
  type StoreList,
} from "../shared/stores";
import { Service } from "../core/service";
import { schemas, type API, type Command } from "../shared/contracts";
import { receiptHTML } from "../core/receipts";
import { exportCSV } from "../core/csv";
import { exportRows } from "../core/exports";
import { salesWorkbook, stockWorkbook } from "../core/spreadsheets";
import { loadBytes, saveBytes } from "./storage";
import { seedTestData } from "./seed";
import { busy, showTestPanel } from "./panel";

const MODE_KEY = "supererp-modo";
// Na primeira visita abre a demonstração, já com dados de teste. O ambiente
// real (vazio) fica em "Voltar ao ambiente real", na tela de login.
export const demo = (localStorage.getItem(MODE_KEY) ?? "demo") === "demo";
const baseKey = demo ? "demonstracao" : "real";
// Estoques deste navegador; o principal usa a mesma chave de sempre.
const LIST_KEY = "supererp-estoques-" + baseKey;
let stores = parseList(localStorage.getItem(LIST_KEY));
let store = stores.active;
const keyOf = (id: string) => (id === MAIN ? baseKey : `${baseKey}-${id}`);
function saveStores(list: StoreList) {
  localStorage.setItem(LIST_KEY, JSON.stringify(list));
  stores = list;
}

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db!: WebDatabase;
let service!: Service;
let saved = 0;
const now = () => new Date().toISOString();

async function persist() {
  if (db.changes() === saved) return;
  await saveBytes(keyOf(store), db.bytes());
  saved = db.changes();
}

async function openStore(id: string) {
  const bytes = await loadBytes(keyOf(id));
  const next = new WebDatabase(
    bytes ? new SQL.Database(bytes) : new SQL.Database(),
  );
  const version = Number(
    next.prepare("PRAGMA user_version").get().user_version,
  );
  if (version > VERSION)
    throw Error("Dados criados por uma versão mais nova do SuperERP.");
  migrate(next);
  db = next;
  saved = 0;
  store = id;
  document.documentElement.dataset.store = id;
  service = new Service(db, demo);
  service.applyBrandDefaults();
  if (service.setting("business"))
    stores = renameStore(stores, id, service.settings().name);
  saveStores({ ...stores, active: id });
}
const ready = (async () => {
  SQL = await initSqlJs({ locateFile: (file) => file });
  await openStore(store);
  if (demo && store === MAIN && !service.setting("business")) {
    busy("Criando dados de teste (30 dias de movimento)…");
    await new Promise((r) => setTimeout(r, 50));
    try {
      seedTestData(service);
      saveStores(renameStore(stores, store, service.settings().name));
    } finally {
      busy("");
    }
  }
  if (!demo && service.setting("business")) {
    const last = service.setting("backupStatus")?.local;
    const old = !last || Date.now() - Date.parse(last) > 3 * 86400_000;
    const warning = old
      ? "Seus dados ficam guardados só neste navegador. Faça um backup em Configurações → Fazer backup e guarde o arquivo em um pendrive ou na nuvem."
      : "";
    if (service.setting("backupWarning", "") !== warning)
      service.set("backupWarning", warning);
  }
  await persist();
  // Pede ao navegador para não apagar os dados sozinho quando faltar espaço.
  navigator.storage?.persist?.().catch(() => {});
  if (demo) showTestPanel();
})();

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}`;
};

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

function printHTML(html: string): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText =
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.onload = () => {
      const w = frame.contentWindow!;
      w.focus();
      w.print();
      setTimeout(() => {
        frame.remove();
        resolve();
      }, 500);
    };
    frame.srcdoc = html;
    document.body.append(frame);
  });
}

async function dispatch(command: Command, p: any): Promise<any> {
  if (command === "switchMode") {
    if (service.user)
      throw Error("Bloqueie a sessão antes de mudar de ambiente.");
    localStorage.setItem(MODE_KEY, p.demo ? "demo" : "real");
    location.reload();
    return true;
  }
  if (command === "useStore" || command === "createStore") {
    if (service.user)
      throw Error("Bloqueie a sessão antes de trocar de estoque.");
    await persist();
  }
  if (command === "useStore") {
    if (!stores.items.some((s) => s.id === p.id))
      throw Error("Estoque não encontrado.");
    if (p.id !== store) await openStore(p.id);
    return true;
  }
  if (command === "createStore") {
    const before = { stores, store };
    const id = crypto.randomUUID();
    saveStores(addStore(stores, id, p.name));
    try {
      await openStore(id);
      return service.call("setup", p);
    } catch (e) {
      await openStore(before.store);
      saveStores(before.stores);
      throw e;
    }
  }
  if (["backup", "backupFolder", "restore", "export"].includes(command))
    service.require(command === "export" ? "manage" : "owner");
  if (command === "backup") {
    const name = `supererp-backup-${demo ? "demonstracao-" : ""}${stamp()}.sqlite`;
    download(name, db.bytes() as BlobPart, "application/vnd.sqlite3");
    const status = {
      local: now(),
      file: name,
      external: null,
      externalError: "",
    };
    service.set("backupStatus", status);
    service.set("backupWarning", "");
    service.audit("backup.create", name, { reason: "manual", web: true });
    return status;
  }
  if (command === "excel") {
    service.require("manage");
    const type =
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    download(
      `Estoque ${stamp()}.xlsx`,
      stockWorkbook(service) as BlobPart,
      type,
    );
    download(
      `Vendas ${stamp()}.xlsx`,
      salesWorkbook(service) as BlobPart,
      type,
    );
    const status = { at: now(), error: "" };
    service.set("excelStatus", status);
    return status;
  }
  if (["backupFolder", "openBackupFolder"].includes(command))
    throw Error(
      "No navegador, o backup é baixado como arquivo (pasta Downloads). Depois, copie esse arquivo para um pendrive ou para a nuvem.",
    );
  if (command === "restore") {
    if (service.cash()) throw Error("Feche o caixa antes de restaurar.");
    const file = await pickFile(
      ".sqlite,application/vnd.sqlite3,application/octet-stream",
    );
    if (!file) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    let check: WebDatabase | null = null;
    try {
      check = new WebDatabase(new SQL.Database(bytes));
      if (
        check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok"
      )
        throw Error();
      const v = Number(check.prepare("PRAGMA user_version").get().user_version);
      if (v < 1 || v > VERSION) throw Error();
      const mode = check
        .prepare("SELECT value FROM settings WHERE key='demo'")
        .get();
      if (JSON.parse(mode?.value ?? "false") !== demo)
        throw Error("Use um backup do mesmo ambiente (real ou demonstração).");
    } catch (e) {
      throw Error(
        e instanceof Error && e.message
          ? e.message
          : "Arquivo inválido. Escolha um backup .sqlite do SuperERP.",
      );
    } finally {
      check?.close();
    }
    if (
      !confirm(
        "O backup escolhido vai SUBSTITUIR os dados deste navegador. Antes disso, uma cópia dos dados atuais será baixada. Continuar?",
      )
    )
      return null;
    download(
      `supererp-antes-da-restauracao-${stamp()}.sqlite`,
      db.bytes() as BlobPart,
      "application/vnd.sqlite3",
    );
    await saveBytes(keyOf(store), bytes);
    service.user = null;
    location.reload();
    return true;
  }
  if (command === "printers") {
    service.require();
    return [];
  }
  if (command === "findPrinters")
    throw Error("A impressão direta só existe no programa instalado.");
  if (command === "receipt") {
    service.require();
    const copy = !!service.get(
      "SELECT id FROM print_jobs WHERE kind=? AND entity=? AND status IN ('submitted','pdf') LIMIT 1",
      p.kind,
      p.id,
    );
    const html = receiptHTML(service, p.kind, p.id, copy, p.layout);
    if (p.mode === "preview") return { html };
    await printHTML(html);
    const status = p.mode === "pdf" ? "pdf" : "submitted";
    const message =
      p.mode === "pdf"
        ? "Na janela de impressão, escolha “Salvar como PDF” como destino."
        : "Enviado para a janela de impressão. Verifique a saída do papel.";
    service.run(
      "INSERT INTO print_jobs VALUES(?,?,?,?,?,?,?)",
      crypto.randomUUID(),
      now(),
      service.user!.id,
      p.kind,
      p.id,
      status,
      message,
    );
    service.audit("receipt." + status, p.id, { kind: p.kind });
    return { status, message };
  }
  if (command === "export") {
    const { headers, rows } = exportRows(service, p);
    download(
      `supererp-${p.kind}.csv`,
      exportCSV(headers, rows),
      "text/csv;charset=utf-8",
    );
    service.audit("export", p.kind, { rows: rows.length });
    return { count: rows.length };
  }
  const result = service.call(command, p);
  if (command === "status")
    return {
      ...result,
      store,
      stores: stores.items.map(({ id, name }) => ({ id, name })),
    };
  if (command === "setup" || command === "saveSettings")
    saveStores(renameStore(stores, store, service.settings().name));
  return result;
}

function friendly(error: unknown) {
  const raw = error instanceof Error ? error.message : "Falha inesperada.";
  return raw.includes("UNIQUE constraint")
    ? "Código, código de barras ou login já cadastrado."
    : raw.includes("constraint")
      ? "Os dados não atendem às regras de integridade."
      : error instanceof Error && error.name === "ZodError"
        ? "Verifique os campos e os valores informados."
        : raw;
}

let queue: Promise<unknown> = Promise.resolve();
const api: API = {
  call(command, input) {
    const task = queue.then(async () => {
      try {
        await ready;
      } catch (e) {
        throw Error(
          "Não foi possível abrir os dados neste navegador: " +
            (e instanceof Error ? e.message : "erro desconhecido"),
        );
      }
      try {
        if (!Object.hasOwn(schemas, command)) throw Error("Comando inválido.");
        const parsed = schemas[command].parse(input);
        return await dispatch(command, parsed);
      } catch (e) {
        throw Error(friendly(e));
      } finally {
        await persist().catch(() => {
          alert(
            "Atenção: o navegador não conseguiu salvar a última operação. Faça um backup agora.",
          );
        });
      }
    });
    queue = task.catch(() => {});
    return task;
  },
};
window.erp = api;
