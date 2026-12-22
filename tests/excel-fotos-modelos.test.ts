// Backup em Excel, fotos dos produtos e modelos de comprovante.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { strFromU8, unzipSync } from "fflate";
import { openDatabase } from "../src/core/database";
import { Service } from "../src/core/service";
import { Backups } from "../src/core/backups";
import { hash } from "../src/core/passwords";
import { ExcelBackup, saveLogins } from "../src/core/excel-backup";
import { receiptHTML } from "../src/core/receipts";
import { seedTestData } from "../src/web/seed";
import {
  defaultLayout,
  layoutHTML,
  newElement,
  sampleData,
  LEGAL_TEXT,
} from "../src/shared/receipt-layout";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
async function shop(seed = false) {
  const dir = mkdtempSync(join(tmpdir(), "supererp-novo-"));
  const path = join(dir, "data", "mercadinho.sqlite");
  const s = new Service(await openDatabase(path), seed);
  if (seed) {
    seedTestData(s);
    s.call("login", { login: "dono", password: "mercado123" });
  } else
    s.call("setup", {
      name: "JN Comercial",
      login: "dono",
      password: "senha-segura-123",
      timezone: "America/Manaus",
    });
  const base = join(dir, "rede", "Backup");
  mkdirSync(base, { recursive: true });
  s.set("externalFolder", base);
  return {
    dir,
    path,
    s,
    base,
    excel: new ExcelBackup(s),
    clean: () => {
      s.db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
const product = {
  code: "1",
  barcode: "",
  name: "Banana <prata> & cia",
  category: "Hortifruti",
  unit: "KG" as const,
  price: 690,
  cost: 390,
  minimum: 0,
  active: true,
};
const sheet = (file: string, n: number) =>
  strFromU8(unzipSync(readFileSync(file))[`xl/worksheets/sheet${n}.xml`]);

test("Excel diário: uma vez por dia, com estoque e todo o histórico de vendas", async () => {
  const f = await shop(true);
  try {
    await f.excel.daily();
    const date = f.s.localDate(new Date().toISOString());
    const stock = join(f.base, "Estoque", `Estoque ${date}.xlsx`);
    const sales = join(f.base, "Vendas", `Vendas ${date}.xlsx`);
    const rows = (xml: string) => xml.match(/<row /g)!.length - 1;
    const count = (t: string) => f.s.get(`SELECT COUNT(*) AS n FROM ${t}`).n;
    assert.equal(rows(sheet(stock, 1)), count("products"));
    assert.equal(rows(sheet(stock, 2)), count("stock_moves"));
    assert.equal(rows(sheet(sales, 2)), count("sales"));
    assert.equal(rows(sheet(sales, 3)), count("sale_items"));
    // A soma dos dias bate com a soma das vendas (coluna "Vendido").
    const sum = [
      ...sheet(sales, 1).matchAll(/<c r="E\d+" s="2"><v>([^<]+)/g),
    ].reduce((n, m) => n + Number(m[1]), 0);
    assert.equal(
      Math.round(sum * 100),
      f.s.get("SELECT SUM(total) AS n FROM sales").n,
    );
    const at = f.s.setting("excelStatus").at;
    await f.excel.daily();
    await f.excel.refresh();
    assert.equal(f.s.setting("excelStatus").at, at, "não repete sem motivo");
    f.s.set("excelStatus", { at, date: "2020-01-01", error: "" });
    await f.excel.daily();
    assert.notEqual(f.s.setting("excelStatus").at, at, "novo dia, novo Excel");
  } finally {
    f.clean();
  }
});

test("Excel: caracteres especiais, hora local e atualização depois de mudanças", async () => {
  const f = await shop();
  try {
    const id = f.s.call("saveProduct", product);
    f.s.call("stock", {
      productId: id,
      kind: "initial",
      boxes: 1,
      supplier: "",
      quantity: 2500,
      reason: "Início",
    });
    // 02:30 UTC é 22:30 do dia anterior em Manaus.
    f.s.run("UPDATE stock_moves SET created='2026-03-10T02:30:00.000Z'");
    await f.excel.create();
    const [name] = readdirSync(join(f.base, "Estoque"));
    const xml = sheet(join(f.base, "Estoque", name), 1);
    assert.match(xml, /Banana &lt;prata&gt; &amp; cia/);
    assert.match(xml, /<v>2.5<\/v>/);
    assert.match(xml, /<v>17.25<\/v>/, "2,5 kg × R$ 6,90");
    const moved = sheet(join(f.base, "Estoque", name), 2);
    const serial = Number(/<c r="A2" s="4"><v>([^<]+)/.exec(moved)![1]);
    assert.equal(
      new Date(Math.round((serial - 25569) * 86400) * 1000).toISOString(),
      "2026-03-09T22:30:00.000Z",
    );
    const before = f.s.setting("excelStatus").at;
    await new Promise((r) => setTimeout(r, 5));
    f.s.call("saveProduct", { ...product, id, name: "Banana nova" });
    await f.excel.refresh();
    assert.notEqual(f.s.setting("excelStatus").at, before);
    assert.match(sheet(join(f.base, "Estoque", name), 1), /Banana nova/);
    assert.equal(readdirSync(join(f.base, "Estoque")).length, 1);
  } finally {
    f.clean();
  }
});

test("rede fora do ar: avisa, não trava e grava quando ela volta", async () => {
  const f = await shop();
  try {
    f.s.set("externalFolder", join(f.dir, "rede-desligada", "Backup"));
    const failed = await f.excel.daily();
    assert.match(failed!.error, /Verifique a rede/);
    const copy = await new Backups(f.s, f.path).create();
    assert.ok(existsSync(copy.file), "a cópia neste computador continua");
    assert.match(copy.externalError, /rede/);
    f.s.set("externalFolder", f.base);
    const ok = await f.excel.daily();
    assert.equal(ok!.error, "");
    assert.equal(readdirSync(join(f.base, "Vendas")).length, 1);
  } finally {
    f.clean();
  }
});

test("planilha aberta no Excel não impede o backup; retenção apaga as antigas", async () => {
  const f = await shop();
  try {
    const dir = join(f.base, "Vendas");
    const date = f.s.localDate(new Date().toISOString());
    // Uma pasta no lugar do arquivo faz a troca falhar, como um arquivo em uso.
    mkdirSync(join(dir, `Vendas ${date}.xlsx`, "x"), { recursive: true });
    const status = await f.excel.create();
    assert.equal(status.error, "");
    assert.ok(readdirSync(dir).some((n) => n.startsWith(`Vendas ${date} (`)));
    f.s.set("business", { ...f.s.settings(), retention: 3 });
    for (let i = 1; i <= 6; i++)
      writeFileSync(join(f.base, "Estoque", `Estoque 2020-01-0${i}.xlsx`), "");
    writeFileSync(join(f.base, "Estoque", "minhas contas.xlsx"), "");
    await f.excel.create();
    const left = readdirSync(join(f.base, "Estoque"));
    assert.equal(left.filter((n) => n.startsWith("Estoque ")).length, 3);
    assert.ok(
      left.includes("minhas contas.xlsx"),
      "não mexe em outros arquivos",
    );
  } finally {
    f.clean();
  }
});

test("pasta Logins lista quem tem acesso, sem senhas", async () => {
  const f = await shop();
  try {
    f.s.call("saveUser", {
      name: "Ana",
      login: "ana",
      password: "segredo-da-ana",
      role: "operator",
      active: true,
    });
    await saveLogins(f.s, join(f.dir, "Logins"));
    const xml = sheet(join(f.dir, "Logins", "Logins do sistema.xlsx"), 1);
    assert.match(xml, />ana</);
    assert.match(xml, />Operador</);
    const { password } = f.s.get(
      "SELECT password FROM users WHERE login='ana'",
    );
    assert.ok(!xml.includes("segredo-da-ana") && !xml.includes(password));

    // O código da planilha troca a senha só daquela pessoa e vale uma vez.
    const id = f.s.get("SELECT id FROM users WHERE login='ana'").id;
    const code = f.s.recoveryCodes()[id];
    assert.match(code, /^[2-9A-Z]{4}(-[2-9A-Z]{4}){3}$/);
    assert.ok(xml.includes(code));
    assert.ok(!JSON.stringify(f.s.snapshot()).includes(code));
    f.s.call("logout", {});
    const typed = code.toLowerCase().replace(/-/g, " ");
    const r = f.s.call("recover", { key: typed, password: "nova-da-ana" });
    assert.equal(r.login, "ana");
    assert.throws(
      () => f.s.call("recover", { key: code, password: "outra-senha" }),
      /inválidas/,
    );
    assert.throws(
      () => f.s.call("recover", { key: "", password: "outra-senha" }),
      /inválidas/,
    );
    const ana = f.s.call("login", { login: "ana", password: "nova-da-ana" });
    assert.equal(ana.role, "operator");
    writeFileSync(
      join(f.dir, "Logins", "Logins do sistema (10-00-00).xlsx"),
      "",
    );
    await saveLogins(f.s, join(f.dir, "Logins"));
    assert.deepEqual(readdirSync(join(f.dir, "Logins")), [
      "Logins do sistema.xlsx",
    ]);
    assert.ok(
      sheet(join(f.dir, "Logins", "Logins do sistema.xlsx"), 1).includes(
        r.recovery,
      ),
    );
  } finally {
    f.clean();
  }
});

test("instalação antiga: ganha códigos sem ninguém entrar e a chave antiga ainda vale", async () => {
  const f = await shop();
  try {
    f.s.call("logout", {});
    f.s.run("DELETE FROM settings WHERE key='recoveryCodes'");
    f.s.set("recovery", hash("chave-antiga"));
    await saveLogins(f.s, join(f.dir, "Logins"));
    const [code] = Object.values(f.s.recoveryCodes());
    assert.ok(
      sheet(join(f.dir, "Logins", "Logins do sistema.xlsx"), 1).includes(code),
    );
    const old = { key: "chave-antiga", password: "senha-nova-1" };
    assert.equal(f.s.call("recover", old).login, "dono");
    assert.throws(() => f.s.call("recover", old), /inválidas/);
    assert.throws(
      () => f.s.call("recover", { key: code, password: "senha-nova-2" }),
      /inválidas/,
    );
  } finally {
    f.clean();
  }
});

test("foto: salva, mantém, troca, remove e vai junto no backup", async () => {
  const f = await shop();
  try {
    const id = f.s.call("saveProduct", { ...product, photoData: PHOTO });
    const photo = () => f.s.products()[0].photo;
    assert.ok(photo());
    assert.ok(
      !JSON.stringify(f.s.snapshot()).includes(PHOTO),
      "a foto não pesa em cada operação",
    );
    assert.deepEqual(f.s.call("photos", { ids: [id, "x"] }), { [id]: PHOTO });
    f.s.call("saveProduct", { ...product, id, price: 700 });
    assert.ok(photo(), "editar o produto mantém a foto");
    assert.ok(
      !JSON.stringify(f.s.call("audit", {})).includes("base64"),
      "auditoria sem a imagem",
    );
    const backups = new Backups(f.s, f.path);
    const { file } = await backups.create();
    f.s.call("saveProduct", { ...product, id, photoData: null });
    assert.equal(photo(), "");
    await backups.restore(file);
    f.s.call("login", { login: "dono", password: "senha-segura-123" });
    assert.ok(photo());
    assert.throws(() =>
      f.s.call("saveProduct", {
        ...product,
        id,
        photoData: "data:image/svg+xml;base64,AAAA",
      }),
    );
  } finally {
    f.clean();
  }
});

test("banco e cópias da versão 0.1 são atualizados sem perder dados", async () => {
  const f = await shop();
  try {
    f.s.call("saveProduct", product);
    const backups = new Backups(f.s, f.path);
    const { file } = await backups.create();
    const old = new DatabaseSync(file);
    old.exec("DROP TABLE product_photos; PRAGMA user_version=1");
    old.close();
    await backups.restore(file);
    f.s.call("login", { login: "dono", password: "senha-segura-123" });
    assert.equal(f.s.products()[0].name, product.name);
    f.s.call("saveProduct", {
      ...product,
      id: f.s.products()[0].id,
      photoData: PHOTO,
    });
    assert.ok(f.s.products()[0].photo);
  } finally {
    f.clean();
  }
});

test("modelo de comprovante: salvar, usar, imprimir, voltar ao padrão", async () => {
  const f = await shop();
  try {
    const id = f.s.call("saveProduct", product);
    f.s.call("stock", {
      productId: id,
      kind: "initial",
      boxes: 1,
      supplier: "",
      quantity: 9000,
      reason: "Início",
    });
    f.s.call("openCash", { amount: 0 });
    f.s.call("saveDraft", {
      id: "d1",
      items: [{ productId: id, quantity: 1500, price: 690, discount: 0 }],
      discount: 0,
      customer: "<b>Maria</b>",
      status: "active",
    });
    const sale = f.s.call("checkout", {
      draftId: "d1",
      payments: [
        { method: "cash", amount: 2000, reference: "", confirmed: true },
      ],
      overrideReason: "",
    });
    const layout = { ...defaultLayout(74), name: "Natal" };
    layout.elements = layout.elements.filter((e) => e.type !== "legal");
    layout.elements.push(
      newElement("text", {
        y: 200,
        w: 74,
        text: "Feliz Natal, {cliente}! Troco {troco} {nada}",
      }),
    );
    f.s.call("saveLayout", layout);
    assert.match(receiptHTML(f.s, "sale", sale.id), /<h1>/, "ainda é o padrão");
    f.s.call("useLayout", { id: layout.id });
    const html = receiptHTML(f.s, "sale", sale.id, true).replace(
      /\u00a0/g,
      " ",
    );
    assert.match(
      html,
      /Feliz Natal, &lt;b&gt;Maria&lt;\/b&gt;! Troco R\$ 9,65 \{nada\}/,
    );
    assert.match(html, /SEGUNDA VIA/);
    assert.ok(html.includes(LEGAL_TEXT), "aviso legal volta sozinho");
    assert.match(html, /Banana &lt;prata&gt;/);
    assert.throws(
      () => f.s.call("saveLayout", { ...layout, id: "outro" }),
      /mesmo|esse nome/,
    );
    f.s.call("deleteLayout", { id: layout.id });
    assert.match(receiptHTML(f.s, "sale", sale.id), /<h1>/);
  } finally {
    f.clean();
  }
});

test("modelo: o que está abaixo dos itens desce e o papel de 58 mm reescala", () => {
  const layout = { ...defaultLayout(74), name: "x" };
  const data = sampleData("JN", "");
  const html = layoutHTML(layout, data, 74);
  // Os itens ficam no fluxo da página, entre duas faixas de posição fixa.
  const order = ["{loja}", "Arroz branco", "TOTAL", "Entregue", LEGAL_TEXT].map(
    (t) => html.indexOf(t === "{loja}" ? ">JN<" : t),
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
  assert.ok(order[0] > 0);
  assert.match(
    layoutHTML(layout, data, 37),
    /font-size:6pt/,
    "12pt pela metade",
  );
});
