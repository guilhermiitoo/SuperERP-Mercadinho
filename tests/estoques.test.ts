// Login novo no mesmo estoque e estoques separados no mesmo computador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { openDatabase } from "../src/core/database";
import { Service } from "../src/core/service";
import { Stores } from "../src/core/stores";
import {
  addStore,
  emptyList,
  folderFor,
  MAIN,
  parseList,
} from "../src/shared/stores";

const setup = {
  name: "JN Comercial",
  login: "dono",
  password: "senha-do-dono",
  timezone: "America/Sao_Paulo",
};
const temp = () => mkdtempSync(join(tmpdir(), "supererp-estoques-"));

test("login novo no mesmo estoque só com a senha ou o código do dono", async () => {
  const dir = temp();
  const s = new Service(await openDatabase(join(dir, "a.sqlite")));
  try {
    const { recovery } = s.call("setup", setup);
    s.call("logout", {});
    const ana = {
      name: "Ana",
      login: "ana",
      password: "senha-da-ana",
      role: "operator",
    } as const;
    const create = (authorization: string, extra = {}) =>
      s.call("createLogin", { ...ana, authorization, ...extra });
    assert.throws(() => create("chute-errado"), /não confere/);
    const made = create("senha-do-dono");
    assert.equal(made.login, "ana");
    assert.equal(s.user, null, "criar o login não entra na conta");
    assert.throws(() => create("senha-do-dono", { login: "ANA" }), /já existe/);
    // Nem a senha nem o código de quem não é dono autorizam.
    const other = { login: "beto", role: "owner" };
    assert.throws(() => create("senha-da-ana", other), /não confere/);
    assert.throws(() => create(made.recovery, other), /não confere/);
    create(recovery, { login: "carla", role: "manager" });
    assert.equal(
      s.call("login", { login: "ana", password: "senha-da-ana" }).role,
      "operator",
    );
    s.call("logout", {});
    for (let i = 0; i < 5; i++)
      assert.throws(() => create("chute-errado"), /não confere/);
    assert.throws(() => create("senha-do-dono"), /Muitas tentativas/);
  } finally {
    s.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("estoques: bancos separados, lista resistente a falhas e descarte", async () => {
  const dir = temp();
  try {
    let stores = new Stores(dir);
    assert.equal(stores.active, MAIN);
    assert.equal(stores.path(MAIN), join(dir, "mercadinho.sqlite"));
    stores.rename(MAIN, "JN Comercial");
    const id = randomUUID();
    assert.throws(() => stores.add(id, " jn comercial "), /Já existe/);
    stores.add(id, "Loja 2: Centro/Sul");
    assert.equal(stores.folder(id), "Loja - Loja 2 Centro Sul");
    const main = new Service(await openDatabase(stores.path(MAIN)));
    const second = new Service(await openDatabase(stores.path(id)));
    main.call("setup", setup);
    second.call("setup", { ...setup, name: "Loja 2", login: "outro" });
    assert.equal(main.all("SELECT * FROM users").length, 1);
    main.db.close();
    second.db.close();
    stores.activate(id);

    stores = new Stores(dir);
    assert.equal(stores.active, id);
    // Sem o arquivo da lista, o estoque continua aparecendo.
    writeFileSync(join(dir, "estoques.json"), "estragado");
    stores = new Stores(dir);
    assert.equal(stores.active, MAIN);
    assert.deepEqual(
      stores.items.map((s) => s.id),
      [MAIN, id],
    );
    stores.discard(id);
    assert.ok(!existsSync(dirname(stores.path(id))));
    assert.ok(existsSync(stores.path(MAIN)));
    stores.discard(MAIN);
    assert.ok(existsSync(stores.path(MAIN)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("estoques: nomes de pasta e lista vinda do disco são conferidos", () => {
  assert.equal(folderFor("Loja 2", ["loja - loja 2"]), "Loja - Loja 2 (2)");
  assert.equal(folderFor("..", []), "Loja - sem nome");
  const list = addStore(emptyList(), randomUUID(), "Loja 2");
  assert.deepEqual(parseList(JSON.stringify(list)), list);
  const odd = parseList(
    JSON.stringify({
      active: "../fora",
      items: [
        { id: "../fora", name: "x", folder: "../x" },
        { id: randomUUID(), name: "y", folder: "..\\..\\y" },
      ],
    }),
  );
  assert.equal(odd.active, MAIN);
  assert.equal(odd.items.length, 2);
  assert.doesNotMatch(odd.items[1].folder, /[\\/]/);
});
