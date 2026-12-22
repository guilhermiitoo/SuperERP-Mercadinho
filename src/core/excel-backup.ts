// Backup em Excel: um arquivo de estoque e um de vendas por dia, na pasta de
// backup (que pode estar na rede).
import {
  access,
  mkdir,
  readdir,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import type { Service } from "./service";
import { lastChange } from "./backups";
import { salesWorkbook, stockWorkbook, usersWorkbook } from "./spreadsheets";

/** Uma rede fora do ar não pode travar o caixa: desiste depois de alguns segundos. */
export function withTimeout<T>(work: Promise<T>, ms = 15_000): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Error("A pasta não respondeu.")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
/** Grava por inteiro antes de trocar; se o arquivo estiver aberto no Excel, usa outro nome. */
async function save(dir: string, name: string, bytes: Uint8Array) {
  await mkdir(dir, { recursive: true });
  const tmp = join(dir, `${name}.tmp`);
  await writeFile(tmp, bytes);
  const file = join(dir, `${name}.xlsx`);
  try {
    await rename(tmp, file);
    return file;
  } catch {
    const time = new Date().toTimeString().slice(0, 8).replace(/:/g, "-");
    const other = join(dir, `${name} (${time}).xlsx`);
    await rename(tmp, other);
    return other;
  }
}
async function prune(dir: string, keep: number) {
  const names = (await readdir(dir))
    .filter((n) => /^(Estoque|Vendas) \d{4}-\d{2}-\d{2}.*\.xlsx$/.test(n))
    .sort()
    .reverse();
  for (const n of names.slice(keep)) await unlink(join(dir, n)).catch(() => {});
}

export class ExcelBackup {
  constructor(public service: Service) {}
  private today() {
    return this.service.localDate(new Date().toISOString());
  }
  /** Gera (ou atualiza) as planilhas de hoje. */
  async create() {
    const s = this.service;
    const date = this.today();
    const at = new Date().toISOString();
    const base = s.setting("externalFolder", "");
    let error = "";
    try {
      if (!base) throw Error("Nenhuma pasta configurada.");
      const files = [
        ["Estoque", stockWorkbook(s)],
        ["Vendas", salesWorkbook(s)],
      ] as const;
      await withTimeout(
        (async () => {
          await access(base);
          for (const [kind, bytes] of files) {
            await save(join(base, kind), `${kind} ${date}`, bytes);
            await prune(join(base, kind), s.settings().retention);
          }
        })(),
      );
    } catch {
      error = `Não foi possível gravar o backup em Excel em ${base || "(sem pasta)"}. Verifique a rede ou a pasta.`;
    }
    const previous = s.setting("excelStatus", {});
    const status = error ? { ...previous, error } : { at, date, error: "" };
    s.set("excelStatus", status);
    if (!error) s.audit("backup.excel", date);
    return status as { at?: string; date?: string; error: string };
  }
  /** Uma vez por dia: ao abrir o sistema ou, se ele ficou aberto, no primeiro login. */
  async daily() {
    const s = this.service;
    if (!s.setting("business")) return;
    const status = s.setting("excelStatus");
    if (status?.date === this.today() && !status.error) return;
    return this.create();
  }
  /** Atualiza as planilhas do dia se algo mudou desde que foram feitas. */
  async refresh() {
    const s = this.service;
    if (!s.setting("business")) return;
    const last = s.setting("excelStatus")?.at;
    const change = lastChange(s);
    if (change && (!last || change > last)) return this.create();
  }
}

/** Quem tem acesso e o código de recuperação de cada um. Nunca inclui senhas. */
export async function saveLogins(s: Service, dir: string) {
  if (!s.setting("business")) return;
  const bytes = usersWorkbook(s);
  await withTimeout(
    (async () => {
      const file = await save(dir, "Logins do sistema", bytes);
      // Cópias feitas enquanto a planilha estava aberta têm códigos vencidos.
      for (const n of await readdir(dir))
        if (/^Logins do sistema.*\.xlsx$/.test(n) && join(dir, n) !== file)
          await unlink(join(dir, n)).catch(() => {});
    })(),
  );
}
