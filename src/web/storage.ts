// Guarda o arquivo do banco (bytes do SQLite) no IndexedDB do navegador.
const DB = "supererp-mercadinho";
const STORE = "bancos";
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tx<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => {
      db.close();
      resolve(req.result as T);
    };
    t.onerror = t.onabort = () => {
      db.close();
      reject(t.error ?? Error("Falha ao gravar no navegador."));
    };
  });
}
export const loadBytes = (key: string) =>
  tx<Uint8Array | undefined>("readonly", (s) => s.get(key));
export const saveBytes = (key: string, bytes: Uint8Array) =>
  tx<IDBValidKey>("readwrite", (s) => s.put(bytes, key));
export const removeBytes = (key: string) =>
  tx<undefined>("readwrite", (s) => s.delete(key));
