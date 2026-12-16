// Adaptador: dá ao sql.js (SQLite em WebAssembly) a mesma interface do
// node:sqlite usada pelo núcleo (exec, prepare().run/get/all, close).
import type { Database } from "sql.js";
import type { SqlDatabase } from "../core/schema";

const params = (args: any[]) => args.map((a) => (a === undefined ? null : a));

export class WebDatabase implements SqlDatabase {
  constructor(public raw: Database) {
    this.raw.exec("PRAGMA foreign_keys=ON;");
  }
  exec(sql: string) {
    this.raw.exec(sql);
  }
  close() {
    this.raw.close();
  }
  /** Total de alterações desde que o banco foi aberto (para saber se precisa salvar). */
  changes(): number {
    return Number(this.raw.exec("SELECT total_changes()")[0].values[0][0]);
  }
  /** Bytes do arquivo SQLite. Reaplica os PRAGMAs, que o sql.js descarta ao exportar. */
  bytes(): Uint8Array {
    const data = this.raw.export();
    this.raw.exec("PRAGMA foreign_keys=ON;");
    return data;
  }
  prepare(sql: string) {
    const db = this.raw;
    const rows = (args: any[], first: boolean) => {
      const st = db.prepare(sql);
      try {
        st.bind(params(args));
        const out: any[] = [];
        while (st.step()) {
          out.push(st.getAsObject());
          if (first) break;
        }
        return out;
      } finally {
        st.free();
      }
    };
    return {
      run: (...args: any[]) => {
        db.run(sql, params(args));
        return { changes: db.getRowsModified() };
      },
      get: (...args: any[]) => rows(args, true)[0],
      all: (...args: any[]) => rows(args, false),
    };
  }
}
