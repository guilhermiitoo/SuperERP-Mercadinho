// Estrutura do banco e transações, sem dependências do Node.
// É usada tanto pelo aplicativo de desktop (node:sqlite) quanto pela versão web (sql.js).
export const VERSION = 2;
export interface SqlDatabase {
  exec(sql: string): void;
  close(): void;
  prepare(sql: string): {
    run(...args: any[]): unknown;
    get(...args: any[]): any;
    all(...args: any[]): any[];
  };
}
const V1 = `BEGIN IMMEDIATE;
 CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT NOT NULL,login TEXT NOT NULL UNIQUE COLLATE NOCASE,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('owner','manager','operator')),active INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE products(id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE,barcode TEXT UNIQUE,name TEXT NOT NULL,category TEXT NOT NULL,unit TEXT NOT NULL CHECK(unit IN ('UN','KG')),price INTEGER NOT NULL CHECK(price>=0),cost INTEGER,minimum INTEGER NOT NULL,active INTEGER NOT NULL,created TEXT NOT NULL,updated TEXT NOT NULL);
 CREATE TABLE cash_sessions(id TEXT PRIMARY KEY,opened TEXT NOT NULL,closed TEXT,operator_id TEXT NOT NULL REFERENCES users(id),closed_by TEXT REFERENCES users(id),opening INTEGER NOT NULL,counted INTEGER,expected INTEGER,difference INTEGER);
 CREATE UNIQUE INDEX single_cash ON cash_sessions((1)) WHERE closed IS NULL;
 CREATE TABLE drafts(id TEXT PRIMARY KEY,operator_id TEXT NOT NULL REFERENCES users(id),data TEXT NOT NULL,status TEXT NOT NULL,updated TEXT NOT NULL);
 CREATE TABLE sales(id TEXT PRIMARY KEY,number INTEGER NOT NULL UNIQUE,draft_id TEXT NOT NULL UNIQUE,cash_id TEXT NOT NULL REFERENCES cash_sessions(id),operator_id TEXT NOT NULL REFERENCES users(id),created TEXT NOT NULL,customer TEXT NOT NULL,gross INTEGER NOT NULL,discount INTEGER NOT NULL,total INTEGER NOT NULL);
 CREATE TABLE sale_items(id TEXT PRIMARY KEY,sale_id TEXT NOT NULL REFERENCES sales(id),product_id TEXT NOT NULL REFERENCES products(id),code TEXT NOT NULL,name TEXT NOT NULL,unit TEXT NOT NULL,quantity INTEGER NOT NULL CHECK(quantity>0),price INTEGER NOT NULL,cost INTEGER,gross INTEGER NOT NULL,discount INTEGER NOT NULL,total INTEGER NOT NULL);
 CREATE TABLE payments(id TEXT PRIMARY KEY,sale_id TEXT NOT NULL REFERENCES sales(id),method TEXT NOT NULL,tendered INTEGER NOT NULL,applied INTEGER NOT NULL,change INTEGER NOT NULL,reference TEXT NOT NULL);
 CREATE TABLE returns(id TEXT PRIMARY KEY,sale_id TEXT NOT NULL REFERENCES sales(id),cash_id TEXT NOT NULL REFERENCES cash_sessions(id),operator_id TEXT NOT NULL REFERENCES users(id),created TEXT NOT NULL,reason TEXT NOT NULL,method TEXT NOT NULL,total INTEGER NOT NULL);
 CREATE TABLE return_items(id TEXT PRIMARY KEY,return_id TEXT NOT NULL REFERENCES returns(id),item_id TEXT NOT NULL REFERENCES sale_items(id),quantity INTEGER NOT NULL,restock INTEGER NOT NULL,total INTEGER NOT NULL);
 CREATE TABLE stock_moves(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),quantity INTEGER NOT NULL,kind TEXT NOT NULL,created TEXT NOT NULL,operator_id TEXT NOT NULL REFERENCES users(id),origin TEXT NOT NULL,reason TEXT NOT NULL,supplier TEXT NOT NULL DEFAULT '');
 CREATE INDEX stock_product ON stock_moves(product_id);
 CREATE TABLE cash_moves(id TEXT PRIMARY KEY,cash_id TEXT NOT NULL REFERENCES cash_sessions(id),amount INTEGER NOT NULL,kind TEXT NOT NULL,created TEXT NOT NULL,operator_id TEXT NOT NULL REFERENCES users(id),origin TEXT NOT NULL,reason TEXT NOT NULL);
 CREATE TABLE audit(id TEXT PRIMARY KEY,created TEXT NOT NULL,operator_id TEXT,action TEXT NOT NULL,entity TEXT NOT NULL,details TEXT NOT NULL);
 CREATE TABLE print_jobs(id TEXT PRIMARY KEY,created TEXT NOT NULL,operator_id TEXT NOT NULL REFERENCES users(id),kind TEXT NOT NULL,entity TEXT NOT NULL,status TEXT NOT NULL,detail TEXT NOT NULL);
 PRAGMA user_version=1; COMMIT;`;
// Versão 2: foto quadrada de cada produto, já reduzida (JPEG em base64).
const V2 = `BEGIN IMMEDIATE;
 CREATE TABLE product_photos(product_id TEXT PRIMARY KEY REFERENCES products(id),data TEXT NOT NULL,updated TEXT NOT NULL);
 PRAGMA user_version=2; COMMIT;`;
/** Leva o banco da versão em que está até a atual, um passo por vez. */
export function migrate(db: SqlDatabase) {
  const version = Number(db.prepare("PRAGMA user_version").get().user_version);
  for (const step of [V1, V2].slice(version)) db.exec(step);
}
export function transaction<T>(db: SqlDatabase, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
