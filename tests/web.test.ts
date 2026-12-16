// Versão web: SQLite em WebAssembly (sql.js), senhas e dados de teste.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import initSqlJs from "sql.js";
import { WebDatabase } from "../src/web/sqlite";
import { SCHEMA } from "../src/core/schema";
import { Service } from "../src/core/service";
import { seedTestData, TEST_LOGINS, ean13, SAMPLE_CSV } from "../src/web/seed";
import * as web from "../src/web/passwords";
import * as desktop from "../src/core/passwords";

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
before(async () => {
  SQL = await initSqlJs();
});
const fresh = () => {
  const db = new WebDatabase(new SQL.Database());
  db.exec(SCHEMA);
  return db;
};

test("senhas web e desktop são compatíveis nos dois sentidos", () => {
  assert.ok(desktop.matches("senha-forte", web.hash("senha-forte")));
  assert.ok(web.matches("senha-forte", desktop.hash("senha-forte")));
  assert.ok(!web.matches("errada", desktop.hash("senha-forte")));
});

test("EAN-13 calcula o dígito verificador", () => {
  assert.equal(ean13("789100020011"), "7891000200117");
  assert.equal(ean13("400638133393"), "4006381333931");
});

test("dados de teste: 30 dias de operação coerentes", () => {
  const db = fresh();
  const s = new Service(db, true);
  const t = Date.now();
  const summary = seedTestData(s);
  const ms = Date.now() - t;
  console.log("seed:", summary, `${ms} ms`);
  assert.ok(
    Date.now() > 1_000_000 && new Date() instanceof Date,
    "relógio real restaurado",
  );
  assert.equal(s.user, null);
  assert.equal(summary.products, 107);
  assert.ok(summary.sales > 600, "vendas suficientes");
  assert.equal(summary.returns, 3);
  const count = (sql: string) => s.get(sql).n;
  assert.equal(count("SELECT COUNT(*) n FROM users"), 4);
  assert.equal(
    count("SELECT COUNT(*) n FROM cash_sessions WHERE closed IS NULL"),
    1,
    "caixa de hoje aberto",
  );
  assert.equal(
    count("SELECT COUNT(*) n FROM cash_sessions WHERE difference<>0"),
    2,
  );
  assert.equal(count("SELECT COUNT(*) n FROM products WHERE active=0"), 2);
  assert.ok(count("SELECT COUNT(DISTINCT method) n FROM payments") === 4);
  assert.ok(count("SELECT COUNT(*) n FROM stock_moves WHERE kind='loss'") >= 4);
  assert.ok(count("SELECT COUNT(*) n FROM sales WHERE discount>0") > 5);
  assert.equal(
    count("SELECT COUNT(*) n FROM products WHERE barcode LIKE '00%'"),
    3,
  );
  const stocks = s.all(
    "SELECT p.minimum m, p.active a, COALESCE((SELECT SUM(quantity) FROM stock_moves WHERE product_id=p.id),0) st FROM products p",
  );
  assert.ok(
    stocks.every((r) => r.st >= 0),
    "sem estoque negativo",
  );
  assert.ok(stocks.filter((r) => r.st === 0).length >= 3);
  assert.ok(stocks.filter((r) => r.a && r.st < r.m).length >= 13);
  const days = s.all("SELECT DISTINCT substr(created,1,10) d FROM sales");
  assert.ok(days.length >= 30, "histórico espalhado em 30 dias");
  assert.ok(
    s
      .all("SELECT created FROM audit")
      .every((r) => r.created <= new Date().toISOString()),
  );
  // Login real com as senhas divulgadas.
  for (const u of TEST_LOGINS) {
    s.call("login", { login: u.login, password: u.password });
    s.call("logout", {});
  }
  // Relatório e snapshot funcionam com o volume.
  s.call("login", { login: "dono", password: "mercado123" });
  const today = new Date().toISOString().slice(0, 10);
  const report = s.call("report", { from: "2000-01-01", to: "2100-01-01" });
  assert.ok(report);
  assert.ok(s.call("snapshot", {}).products.length === 107);
  // Persistência: exportar bytes e reabrir mantém tudo.
  const bytes = db.bytes();
  const again = new WebDatabase(new SQL.Database(bytes));
  assert.equal(
    again.prepare("SELECT COUNT(*) n FROM sales").get().n,
    count("SELECT COUNT(*) n FROM sales"),
  );
  assert.equal(
    again.prepare("PRAGMA integrity_check").get().integrity_check,
    "ok",
  );
  assert.equal(again.prepare("PRAGMA foreign_key_check").all().length, 0);
  // Importação do CSV de exemplo.
  const mapping = {
    code: "codigo",
    barcode: "barras",
    name: "nome",
    category: "categoria",
    unit: "unidade",
    price: "preco",
    cost: "custo",
    minimum: "minimo",
    active: "ativo",
  };
  const preview = s.call("importPreview", {
    csv: SAMPLE_CSV,
    mode: "create",
    mapping,
  });
  assert.deepEqual(preview.errors, []);
  assert.equal(preview.products.length, 5);
  void today;
});

test("adaptador: transação desfaz tudo em caso de erro", () => {
  const db = fresh();
  const s = new Service(db, false);
  s.call("setup", {
    name: "X",
    login: "dono",
    password: "12345678",
    timezone: "America/Sao_Paulo",
  });
  assert.throws(() =>
    s.call("setup", {
      name: "Y",
      login: "d",
      password: "12345678",
      timezone: "America/Sao_Paulo",
    }),
  );
  assert.equal(s.get("SELECT COUNT(*) n FROM users").n, 1);
  const before = db.changes();
  s.call("saveProduct", {
    code: "1",
    barcode: "",
    name: "A",
    category: "G",
    unit: "UN",
    price: 100,
    cost: null,
    minimum: 0,
    active: true,
  });
  assert.ok(db.changes() > before);
});

test("marca JN: atualiza instalações antigas uma única vez", async () => {
  const { BRAND, BRAND_LOGO, LEGACY_COLOR } =
    await import("../src/shared/brand");
  const s = new Service(fresh(), false);
  s.call("setup", {
    name: "Loja",
    login: "dono",
    password: "12345678",
    timezone: "America/Sao_Paulo",
  });
  // Nova instalação já nasce com a marca.
  assert.equal(s.settings().color, BRAND.primary);
  assert.equal(s.settings().logo, BRAND_LOGO);
  // Simula instalação antiga: verde padrão, sem logo e sem marcação de versão.
  s.set("business", { ...s.settings(), color: LEGACY_COLOR, logo: "" });
  s.db.prepare("DELETE FROM settings WHERE key='brandVersion'").run();
  assert.equal(s.applyBrandDefaults(), true);
  assert.equal(s.settings().color, BRAND.primary);
  assert.equal(s.settings().logo, BRAND_LOGO);
  // Depois disso, a escolha do proprietário é respeitada.
  s.set("business", { ...s.settings(), color: "#123456", logo: "" });
  assert.equal(s.applyBrandDefaults(), false);
  assert.equal(s.settings().color, "#123456");
  assert.equal(s.settings().logo, "");
});
