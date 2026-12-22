// Onde ficam os bancos de cada estoque no computador (aplicativo de desktop).
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  addStore,
  folderFor,
  MAIN,
  parseList,
  renameStore,
  type StoreList,
} from "../shared/stores";

export class Stores {
  private list: StoreList;
  private file: string;
  constructor(private data: string) {
    this.file = join(data, "estoques.json");
    this.list = parseList(
      existsSync(this.file) ? readFileSync(this.file, "utf8") : null,
    );
    // O banco no disco é que vale: some da lista o que não existe mais e volta
    // o que ficou de fora (se o arquivo da lista se perder, nada some da tela).
    this.list.items = this.list.items.filter(
      (s) => s.id === MAIN || existsSync(this.path(s.id)),
    );
    const root = join(data, "estoques");
    for (const id of existsSync(root) ? readdirSync(root) : [])
      if (
        /^[0-9a-f-]{36}$/.test(id) &&
        !this.has(id) &&
        existsSync(this.path(id))
      )
        this.list.items.push({
          id,
          name: `Estoque ${id.slice(0, 8)}`,
          folder: folderFor(
            id.slice(0, 8),
            this.list.items.map((s) => s.folder),
          ),
        });
    if (!this.has(this.list.active)) this.list.active = MAIN;
  }
  get active() {
    return this.list.active;
  }
  get items() {
    return this.list.items;
  }
  has(id: string) {
    return this.list.items.some((s) => s.id === id);
  }
  path(id: string) {
    return id === MAIN
      ? join(this.data, "mercadinho.sqlite")
      : join(this.data, "estoques", id, "mercadinho.sqlite");
  }
  folder(id: string) {
    return this.list.items.find((s) => s.id === id)?.folder ?? "";
  }
  private save(list: StoreList) {
    mkdirSync(this.data, { recursive: true });
    writeFileSync(this.file + ".tmp", JSON.stringify(list, null, 2));
    renameSync(this.file + ".tmp", this.file);
    this.list = list;
  }
  activate(id: string) {
    if (id !== this.list.active) this.save({ ...this.list, active: id });
  }
  rename(id: string, name: string) {
    if (this.list.items.find((s) => s.id === id)?.name !== name)
      this.save(renameStore(this.list, id, name));
  }
  add(id: string, name: string) {
    this.save(addStore(this.list, id, name));
  }
  /** Desfaz a criação de um estoque que não chegou a ser configurado. */
  discard(id: string) {
    if (id === MAIN) return;
    this.save({
      active: this.list.active === id ? MAIN : this.list.active,
      items: this.list.items.filter((s) => s.id !== id),
    });
    rmSync(dirname(this.path(id)), { recursive: true, force: true });
  }
}
