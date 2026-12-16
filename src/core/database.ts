import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { SCHEMA, VERSION, transaction } from "./schema";
export { VERSION, transaction };
export async function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const exists = existsSync(path);
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;",
  );
  const v = Number(
    (db.prepare("PRAGMA user_version").get() as any).user_version,
  );
  if (v > VERSION) {
    db.close();
    throw Error("Banco criado por uma versão mais nova do aplicativo.");
  }
  if (v < VERSION) {
    if (exists)
      await backup(db, `${path}.before-v${VERSION}-${Date.now()}.sqlite`);
    db.exec(SCHEMA);
  }
  return db;
}
