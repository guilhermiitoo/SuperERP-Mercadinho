import { DatabaseSync, backup } from "node:sqlite";
import {
  mkdirSync,
  existsSync,
  renameSync,
  unlinkSync,
  readdirSync,
} from "node:fs";
import { access, copyFile, mkdir } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { withTimeout } from "./excel-backup";
import { openDatabase, VERSION } from "./database";
import { Service } from "./service";
/** Subpasta das cópias completas, dentro da pasta de backup. */
export const DATABASE_FOLDER = "Banco de dados";
/** Data (ISO) da última alteração de dados; entradas e backups não contam. */
export const lastChange = (s: Service): string | null =>
  s.get(
    "SELECT MAX(created) AS t FROM audit WHERE action<>'login' AND action NOT LIKE 'backup.%'",
  )?.t ?? null;
export class Backups {
  constructor(
    public service: Service,
    public path: string,
  ) {}
  async create(reason = "manual") {
    const s = this.service;
    const dir = join(dirname(this.path), "backups");
    mkdirSync(dir, { recursive: true });
    const name = `supererp-${new Date().toISOString().replace(/[:.]/g, "-")}-${reason}.sqlite`,
      file = join(dir, name);
    await backup(s.db as DatabaseSync, file);
    const check = new DatabaseSync(file, { readOnly: true });
    try {
      if (
        (check.prepare("PRAGMA integrity_check").get() as any)
          .integrity_check !== "ok"
      )
        throw Error("Falha na integridade do backup.");
    } finally {
      check.close();
    }
    const previous = s.setting("backupStatus", {});
    const status = {
      local: new Date().toISOString(),
      file,
      external: previous.external ?? null,
      externalError: "",
    };
    const external = s.setting("externalFolder", "");
    if (external) {
      try {
        const target = join(external, DATABASE_FOLDER);
        await withTimeout(
          (async () => {
            await access(external);
            await mkdir(target, { recursive: true });
            await copyFile(file, join(target, name));
          })(),
        );
        status.external = new Date().toISOString();
        this.prune(target, s.settings().retention);
      } catch {
        status.externalError =
          "Não foi possível copiar para o destino externo. Verifique a rede, o pendrive ou a pasta.";
      }
    }
    this.prune(dir, s.settings().retention);
    s.set("backupStatus", status);
    s.set("backupWarning", "");
    s.audit("backup.create", name, {
      reason,
      externalSuccess: !!external && !status.externalError,
    });
    return status;
  }
  prune(dir: string, keep: number) {
    const names = readdirSync(dir)
      .filter((n) => /^supererp-.*\.sqlite$/.test(n))
      .sort()
      .reverse();
    for (const n of names.slice(keep))
      try {
        unlinkSync(join(dir, n));
      } catch {
        /* next backup retries retention */
      }
  }
  /** Houve movimento desde a última cópia? */
  pending() {
    const s = this.service;
    if (!s.setting("business")) return false;
    const last = s.setting("backupStatus")?.local;
    const change = lastChange(s);
    return !!change && (!last || change > last);
  }
  /** Cópia automática com o programa aberto: a cada `hours` horas, se houve movimento. */
  async periodic(hours = 2, now = Date.now()) {
    const last = this.service.setting("backupStatus")?.local;
    if (!this.pending()) return;
    if (last && now - Date.parse(last) < hours * 3600_000) return;
    return this.create("automatico");
  }
  /** Cópia ao fechar o programa, se houve movimento desde a última. */
  async onExit() {
    if (this.pending()) return this.create("ao-fechar");
  }
  async daily() {
    const s = this.service;
    if (!s.setting("business")) return;
    const last = s.setting("backupStatus")?.local;
    if (!last || s.localDate(last) !== s.localDate(new Date().toISOString()))
      return this.create("daily");
  }
  async restore(file: string) {
    const s = this.service;
    s.require("owner");
    if (s.cash()) throw Error("Feche o caixa antes de restaurar.");
    if (resolve(file) === resolve(this.path))
      throw Error("Selecione uma cópia, não o banco em uso.");
    const candidate = new DatabaseSync(file, { readOnly: true });
    const tmp = this.path + ".restore";
    try {
      if (
        (candidate.prepare("PRAGMA integrity_check").get() as any)
          .integrity_check !== "ok"
      )
        throw Error("Backup corrompido.");
      // Cópias de versões anteriores servem: o banco é atualizado ao abrir.
      const version = Number(
        (candidate.prepare("PRAGMA user_version").get() as any).user_version,
      );
      if (version < 1 || version > VERSION)
        throw Error("Versão do backup incompatível.");
      for (const table of [
        "settings",
        "users",
        "products",
        "cash_sessions",
        "drafts",
        "sales",
        "sale_items",
        "payments",
        "returns",
        "return_items",
        "stock_moves",
        "cash_moves",
        "audit",
        "print_jobs",
      ])
        candidate.prepare(`SELECT * FROM ${table} LIMIT 1`).all();
      if (candidate.prepare("PRAGMA foreign_key_check").all().length)
        throw Error("Referências inconsistentes no backup.");
      const mode = candidate
        .prepare("SELECT value FROM settings WHERE key='demo'")
        .get() as any;
      if (JSON.parse(mode?.value ?? "false") !== s.demo)
        throw Error("Use um backup do mesmo ambiente (real ou demonstração).");
      if (
        !candidate
          .prepare("SELECT id FROM users WHERE role='owner' AND active=1")
          .get()
      )
        throw Error("Backup sem proprietário ativo.");
      if (existsSync(tmp)) unlinkSync(tmp);
      await backup(candidate, tmp);
    } finally {
      candidate.close();
    }
    await this.create("before-restore");
    s.db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    s.db.close();
    const rollback = this.path + ".rollback";
    renameSync(this.path, rollback);
    try {
      for (const suffix of ["-wal", "-shm"])
        if (existsSync(this.path + suffix)) unlinkSync(this.path + suffix);
      renameSync(tmp, this.path);
      s.db = await openDatabase(this.path);
      if (
        (s.db.prepare("PRAGMA integrity_check").get() as any)
          .integrity_check !== "ok"
      )
        throw Error("Integridade inválida após restauração.");
      s.user = null;
      s.audit("backup.restored", "database", { at: new Date().toISOString() });
      unlinkSync(rollback);
    } catch (e) {
      try {
        s.db.close();
      } catch {}
      if (existsSync(this.path)) unlinkSync(this.path);
      for (const suffix of ["-wal", "-shm"])
        if (existsSync(this.path + suffix)) unlinkSync(this.path + suffix);
      renameSync(rollback, this.path);
      s.db = await openDatabase(this.path);
      s.user = null;
      throw e;
    }
    return true;
  }
}
