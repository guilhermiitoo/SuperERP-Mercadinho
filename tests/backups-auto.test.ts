// Salvamento automático do aplicativo de desktop: quando as cópias são feitas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readdirSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/core/database";
import { Service } from "../src/core/service";
import { Backups, DATABASE_FOLDER } from "../src/core/backups";

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), "supererp-auto-"));
  const path = join(dir, "data", "mercadinho.sqlite");
  const s = new Service(await openDatabase(path), false);
  s.call("setup", {
    name: "JN Comercial",
    login: "dono",
    password: "senha-segura-123",
    timezone: "America/Sao_Paulo",
  });
  const external = join(dir, "Documentos", "JN Comercial", "Backups");
  mkdirSync(external, { recursive: true });
  s.set("externalFolder", external);
  const b = new Backups(s, path);
  const files = (d: string) =>
    readdirSync(d).filter((n) => n.endsWith(".sqlite"));
  const sell = () => {
    const id = s.call("saveProduct", {
      code: crypto.randomUUID().slice(0, 8),
      barcode: "",
      name: "Item",
      category: "G",
      unit: "UN",
      price: 100,
      cost: 50,
      minimum: 0,
      active: true,
    });
    return id;
  };
  return {
    dir,
    path,
    s,
    b,
    external,
    files,
    sell,
    clean: () => {
      s.db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test("cópia a cada 2 horas só quando houve movimento", async () => {
  const f = await setup();
  try {
    await f.b.create("inicial");
    const first = f.s.setting("backupStatus").local;
    // Sem movimento novo: nada a fazer, mesmo depois de horas.
    await f.b.periodic(2, Date.now() + 5 * 3600_000);
    assert.equal(f.s.setting("backupStatus").local, first);
    // Entrar no sistema não conta como movimento.
    f.s.call("logout", {});
    f.s.call("login", { login: "dono", password: "senha-segura-123" });
    assert.equal(f.b.pending(), false);
    // Com movimento, mas antes de 2 horas: espera.
    await new Promise((r) => setTimeout(r, 5));
    f.sell();
    assert.equal(f.b.pending(), true);
    await f.b.periodic(2, Date.parse(first) + 3600_000);
    assert.equal(f.s.setting("backupStatus").local, first);
    // Com movimento e depois de 2 horas: copia, na pasta interna e na de Documentos.
    await f.b.periodic(2, Date.parse(first) + 2 * 3600_000 + 1);
    assert.notEqual(f.s.setting("backupStatus").local, first);
    assert.equal(f.b.pending(), false);
    assert.ok(
      f
        .files(join(f.external, DATABASE_FOLDER))
        .some((n) => n.includes("-automatico")),
    );
  } finally {
    f.clean();
  }
});

test("cópia ao fechar o programa e ao fechar o caixa", async () => {
  const f = await setup();
  try {
    await f.b.create("inicial");
    await new Promise((r) => setTimeout(r, 5));
    await f.b.onExit();
    assert.ok(
      !f
        .files(join(f.external, DATABASE_FOLDER))
        .some((n) => n.includes("ao-fechar")),
      "sem movimento, não copia",
    );
    f.sell();
    await f.b.onExit();
    assert.ok(
      f
        .files(join(f.external, DATABASE_FOLDER))
        .some((n) => n.includes("ao-fechar")),
    );
    assert.equal(f.s.setting("backupStatus").externalError, "");
    // A cópia é um banco SQLite íntegro que abre normalmente.
    const copy = join(
      f.external,
      DATABASE_FOLDER,
      f
        .files(join(f.external, DATABASE_FOLDER))
        .find((n) => n.includes("ao-fechar"))!,
    );
    const db = await openDatabase(copy);
    assert.equal(
      (db.prepare("PRAGMA integrity_check").get() as any).integrity_check,
      "ok",
    );
    assert.ok(
      (db.prepare("SELECT COUNT(*) n FROM products").get() as any).n >= 1,
    );
    db.close();
  } finally {
    f.clean();
  }
});

test("nova instalação guarda 60 cópias por pasta", async () => {
  const f = await setup();
  try {
    assert.equal(f.s.settings().retention, 60);
  } finally {
    f.clean();
  }
});
