import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, VERSION } from "../src/core/database";
import { Service } from "../src/core/service";
import { Backups } from "../src/core/backups";
import { calculate, payments, returnedValue } from "../src/core/math";
import { parseImport, exportCSV } from "../src/core/csv";
import { receiptHTML } from "../src/core/receipts";
import { decimal, type Draft } from "../src/shared/contracts";
async function fixture(fault?: (stage: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "supererp-"));
  const path = join(dir, "data.sqlite");
  const s = new Service(await openDatabase(path), false, fault);
  s.call("setup", {
    name: "Mercado Teste",
    login: "dono",
    password: "senha-segura-123",
    timezone: "America/Manaus",
  });
  const owner = s.user!;
  const product = (
    price = 749,
    unit: "UN" | "KG" = "UN",
    stock = 100000,
    cost: number | null = 500,
  ) => {
    const id = s.call("saveProduct", {
      code: crypto.randomUUID(),
      barcode: "00" + Math.random().toString().slice(2),
      name: "Arroz",
      category: "Mercearia",
      unit,
      price,
      cost,
      minimum: 5000,
      active: true,
    });
    s.call("stock", {
      productId: id,
      kind: "initial",
      quantity: stock,
      boxes: 1,
      reason: "Estoque inicial",
      supplier: "",
    });
    return id;
  };
  const draft = (
    id: string,
    q = 1000,
    discount = 0,
    price?: number,
  ): Draft => ({
    id: crypto.randomUUID(),
    items: [
      {
        productId: id,
        quantity: q,
        price: price ?? s.product(id).price,
        discount: 0,
      },
    ],
    discount,
    customer: "",
    status: "active",
  });
  const finish = (d: Draft, amount?: number) => {
    s.call("saveDraft", d);
    return s.call("checkout", {
      draftId: d.id,
      payments: [
        {
          method: "cash",
          amount: amount ?? calculate(d.items, d.discount).total,
          reference: "",
          confirmed: true,
        },
      ],
      overrideReason: "",
    });
  };
  return {
    s,
    path,
    dir,
    owner,
    product,
    draft,
    finish,
    clean: () => {
      s.db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
const cash = (amount: number) => ({
  method: "cash" as const,
  amount,
  reference: "",
  confirmed: false,
});
test("monetary parsing, weighted rounding, proportional discounts and cash tender", () => {
  assert.equal(decimal("1.234,56"), 123456);
  assert.equal(decimal("0,125", 1000), 125);
  assert.throws(() => decimal("3,999"));
  const a = calculate(
    [
      { productId: "a", quantity: 333, price: 999, discount: 10 },
      { productId: "b", quantity: 1000, price: 101, discount: 0 },
    ],
    101,
  );
  assert.equal(a.gross, 434);
  assert.equal(a.discount, 111);
  assert.equal(a.total, 323);
  assert.equal(
    a.lines.reduce((n, l) => n + l.total, 0),
    323,
  );
  const mixed = payments(1500, [
    cash(1000),
    { method: "pix", amount: 800, reference: "REF", confirmed: true },
  ]);
  assert.equal(mixed[0].applied, 700);
  assert.equal(mixed[0].change, 300);
  assert.equal(mixed[0].tendered, 1000);
  assert.throws(
    () =>
      payments(1000, [
        { method: "credit", amount: 1200, reference: "", confirmed: true },
      ]),
    /troco/,
  );
  assert.throws(
    () =>
      payments(1000, [
        { method: "pix", amount: 1000, reference: "", confirmed: false },
      ]),
    /Confirme/,
  );
  assert.throws(() => payments(1000, [cash(500)]), /insuficiente/);
  assert.throws(() => payments(1000, [cash(-1)]));
  assert.equal(
    returnedValue(100, 3000, 0, 1000) +
      returnedValue(100, 3000, 1000, 1000) +
      returnedValue(100, 3000, 2000, 1000),
    100,
  );
});
test("migration, cash, weighted sale, snapshots, idempotency and reopen", async () => {
  const f = await fixture();
  try {
    const { s } = f;
    assert.equal(s.get("PRAGMA user_version").user_version, VERSION);
    const p = f.product(1590, "KG", 10000);
    s.call("openCash", { amount: 10000 });
    const d = f.draft(p, 375);
    const sale = f.finish(d, 1000);
    assert.equal(sale.total, 596);
    assert.equal(sale.payments[0].change, 404);
    assert.equal(s.product(p).stock, 9625);
    const again = s.call("checkout", {
      draftId: d.id,
      payments: [cash(1000)],
      overrideReason: "",
    });
    assert.equal(again.id, sale.id);
    assert.equal(s.get("SELECT COUNT(*) AS n FROM sales").n, 1);
    assert.equal(s.expected(s.cash().id), 10596);
    const pr = s.products()[0];
    s.call("saveProduct", {
      ...pr,
      name: "Nome novo",
      price: 2000,
      cost: 1000,
    });
    assert.equal(s.sale(sale.id).items[0].name, "Arroz");
    assert.equal(s.sale(sale.id).items[0].price, 1590);
    s.db.close();
    s.db = await openDatabase(f.path);
    assert.equal(s.sale(sale.id).total, 596);
    const close = s.call("closeCash", { counted: 10500 });
    assert.equal(close.difference, -96);
    assert.equal(close.expected, 10596);
    assert.throws(() => s.cashSummary("missing"));
  } finally {
    f.clean();
  }
});
test("atomic rollback after stock mutation and before commit", async () => {
  for (const stage of ["after-stock", "before-commit"]) {
    const f = await fixture((x) => {
      if (x === stage) throw Error("Simulated interruption");
    });
    try {
      const p = f.product();
      f.s.call("openCash", { amount: 1000 });
      const d = f.draft(p);
      assert.throws(() => f.finish(d), /Simulated/);
      assert.equal(f.s.product(p).stock, 100000);
      for (const table of ["sales", "sale_items", "payments", "cash_moves"])
        assert.equal(f.s.get(`SELECT COUNT(*) AS n FROM ${table}`).n, 0);
      assert.equal(f.s.get("SELECT COUNT(*) AS n FROM drafts").n, 1);
      f.s.db.close();
      f.s.db = await openDatabase(f.path);
      assert.equal(f.s.product(p).stock, 100000);
    } finally {
      f.clean();
    }
  }
});
test("suspended and recovered drafts do not change cash or stock; inactive and insufficient stock block", async () => {
  const f = await fixture();
  try {
    const p = f.product(100, "UN", 1000);
    f.s.call("openCash", { amount: 0 });
    const d = f.draft(p, 2000);
    f.s.call("saveDraft", { ...d, status: "suspended" });
    assert.equal(f.s.product(p).stock, 1000);
    assert.equal(f.s.expected(f.s.cash().id), 0);
    assert.throws(
      () =>
        f.s.call("checkout", {
          draftId: d.id,
          payments: [cash(200)],
          overrideReason: "",
        }),
      /Retome/,
    );
    f.s.db.close();
    f.s.db = await openDatabase(f.path);
    assert.equal(f.s.snapshot().drafts[0].id, d.id);
    f.s.call("saveDraft", d);
    assert.throws(
      () =>
        f.s.call("checkout", {
          draftId: d.id,
          payments: [cash(200)],
          overrideReason: "",
        }),
      /Estoque insuficiente/,
    );
    f.s.call("saveProduct", { ...f.s.products()[0], active: false });
    assert.throws(
      () =>
        f.s.call("checkout", {
          draftId: d.id,
          payments: [cash(200)],
          overrideReason: "Autorização",
        }),
      /inativo/,
    );
  } finally {
    f.clean();
  }
});
test("explicit stock exception is audited, repeated lines cannot bypass stock", async () => {
  const f = await fixture();
  try {
    const p = f.product(100, "UN", 1000);
    f.s.call("openCash", { amount: 0 });
    const d = f.draft(p);
    d.items.push({ ...d.items[0] });
    f.s.call("saveDraft", d);
    assert.throws(
      () =>
        f.s.call("checkout", {
          draftId: d.id,
          payments: [cash(200)],
          overrideReason: "",
        }),
      /Estoque/,
    );
    const s = f.s.call("checkout", {
      draftId: d.id,
      payments: [cash(200)],
      overrideReason: "Contagem pendente autorizada",
    });
    assert.equal(f.s.product(p).stock, -1000);
    assert.match(
      f.s.get(
        "SELECT details FROM audit WHERE action='sale.complete' AND entity=?",
        s.id,
      ).details,
      /Contagem/,
    );
  } finally {
    f.clean();
  }
});
test("partial returns: limits, idempotency, no restock, exact amount and current cash", async () => {
  const f = await fixture();
  try {
    const p = f.product(100);
    f.s.call("openCash", { amount: 10000 });
    const sale = f.finish(f.draft(p, 3000, 1));
    const close = f.s.call("closeCash", { counted: 10299 });
    f.s.call("openCash", { amount: 10000 });
    const input = {
      key: crypto.randomUUID(),
      saleId: sale.id,
      items: [{ itemId: sale.items[0].id, quantity: 1000, restock: true }],
      reason: "Embalagem danificada",
      method: "cash" as const,
      confirmed: true,
    };
    const first = f.s.call("returnSale", input);
    assert.equal(first.total, 100);
    assert.equal(f.s.call("returnSale", input).id, first.id);
    assert.equal(f.s.product(p).stock, 98000);
    assert.equal(
      f.s.get("SELECT expected FROM cash_sessions WHERE id=?", close.id)
        .expected,
      10299,
    );
    assert.equal(f.s.expected(f.s.cash().id), 9900);
    assert.throws(
      () =>
        f.s.call("returnSale", {
          ...input,
          key: crypto.randomUUID(),
          items: [{ ...input.items[0], quantity: 3000 }],
        }),
      /excede/,
    );
    const last = f.s.call("returnSale", {
      ...input,
      key: crypto.randomUUID(),
      items: [{ ...input.items[0], quantity: 2000, restock: false }],
    });
    assert.equal(first.total + last.total, 299);
    assert.equal(f.s.product(p).stock, 98000);
    assert.equal(f.s.sale(sale.id).items[0].returned, 3000);
  } finally {
    f.clean();
  }
});
test("permissions are enforced by trusted service and costs stay hidden", async () => {
  const f = await fixture();
  try {
    const p = f.product();
    f.s.call("saveUser", {
      name: "Operador",
      login: "caixa",
      password: "senha-do-caixa",
      role: "operator",
      active: true,
    });
    f.s.call("logout", {});
    f.s.call("login", { login: "caixa", password: "senha-do-caixa" });
    assert.equal(f.s.products()[0].cost, null);
    assert.throws(
      () => f.s.call("saveProduct", { ...f.s.products()[0], price: 100 }),
      /gerente/,
    );
    assert.throws(
      () => f.s.call("report", { from: "2000-01-01", to: "2099-12-31" }),
      /gerente/,
    );
    assert.throws(
      () =>
        f.s.call("saveUser", {
          name: "Admin",
          login: "admin",
          password: "senha-admin-xxx",
          role: "owner",
          active: true,
        }),
      /proprietário/,
    );
    assert.throws(
      () => f.s.call("saveDraft", { ...f.draft(p), discount: 10 }),
      /gerente/,
    );
    assert.throws(
      () => f.s.call("saveDraft", f.draft(p, 1000, 0, 1)),
      /gerente/,
    );
    f.s.call("openCash", { amount: 0 });
    const sale = f.finish(f.draft(p));
    assert.equal(sale.items[0].cost, null);
    assert.equal(sale.operator, "Operador");
  } finally {
    f.clean();
  }
});
test("stock inventory preview detects changes and packaging conversion preserves base unit", async () => {
  const f = await fixture();
  try {
    const p = f.product();
    f.s.call("stock", {
      productId: p,
      kind: "entry",
      quantity: 12000,
      boxes: 3,
      cost: 250,
      reason: "Compra",
      supplier: "Fornecedor A",
    });
    assert.equal(f.s.product(p).stock, 136000);
    assert.equal(f.s.product(p).cost, 250);
    assert.throws(
      () =>
        f.s.call("stock", {
          productId: p,
          kind: "inventory",
          quantity: 130000,
          boxes: 1,
          expectedStock: 100000,
          reason: "Contagem",
          supplier: "",
        }),
      /mudou/,
    );
    f.s.call("stock", {
      productId: p,
      kind: "inventory",
      quantity: 130000,
      boxes: 1,
      expectedStock: 136000,
      reason: "Contagem",
      supplier: "",
    });
    assert.equal(f.s.product(p).stock, 130000);
    assert.throws(
      () =>
        f.s.call("stock", {
          productId: p,
          kind: "loss",
          quantity: 200000,
          boxes: 1,
          reason: "Perda",
          supplier: "",
        }),
      /excede/,
    );
  } finally {
    f.clean();
  }
});
test("CSV preflight validates duplicates, leading zeros, create/update and atomic imports", async () => {
  const f = await fixture();
  try {
    const csv =
      'codigo;barras;nome;unidade;preco;custo;minimo\n01;000123;"Arroz; especial";UN;7,49;5,00;3\n02;000124;Banana;KG;6,90;;1,500';
    const preview = f.s.call("importPreview", {
      csv,
      mode: "create",
      mapping: {},
    });
    assert.equal(preview.errors.length, 0);
    assert.equal(preview.products[0].barcode, "000123");
    assert.equal(preview.products[1].minimum, 1500);
    f.s.call("importApply", { csv, mode: "create", mapping: {} });
    assert.equal(f.s.products().length, 2);
    assert.throws(() =>
      f.s.call("importApply", { csv, mode: "create", mapping: {} }),
    );
    const dup = csv + "\n03;000124;Duplicado;UN;2,00;;0";
    assert.throws(() =>
      f.s.call("importApply", { csv: dup, mode: "create", mapping: {} }),
    );
    assert.equal(f.s.products().length, 2);
    f.s.call("importApply", {
      csv: csv.replace("7,49", "8,49"),
      mode: "update",
      mapping: {},
    });
    assert.equal(f.s.products().find((p) => p.code === "01")!.price, 849);
    assert.match(exportCSV(["nome"], [['=HYPERLINK("x")']]), /"'=HYPERLINK/);
  } finally {
    f.clean();
  }
});
test("backup uses SQLite API, restores validated database, rejects open cash and foreign files", async () => {
  const f = await fixture();
  try {
    const p = f.product();
    const backups = new Backups(f.s, f.path);
    const b = await backups.create();
    assert.ok(existsSync(b.file));
    f.s.call("saveProduct", {
      ...f.s.products()[0],
      name: "Nome depois do backup",
    });
    await backups.restore(b.file);
    assert.equal(f.s.user, null);
    f.s.call("login", { login: "dono", password: "senha-segura-123" });
    assert.equal(f.s.product(p).name, "Arroz");
    f.s.call("openCash", { amount: 0 });
    await assert.rejects(() => backups.restore(b.file), /Feche/);
    f.s.call("closeCash", { counted: 0 });
    const wrong = join(f.dir, "wrong.sqlite");
    const db = new DatabaseSync(wrong);
    db.exec("PRAGMA user_version=1");
    db.close();
    await assert.rejects(() => backups.restore(wrong));
    assert.equal(f.s.product(p).name, "Arroz");
    f.s.set("externalFolder", join(f.dir, "missing-drive"));
    const external = await backups.create();
    assert.match(external.externalError, /destino externo/);
    assert.equal(external.external, null);
  } finally {
    f.clean();
  }
});
test("daily backup retries on open, retains copies and migration rejects newer DB", async () => {
  const f = await fixture();
  try {
    const b = new Backups(f.s, f.path);
    await b.daily();
    const status = f.s.setting("backupStatus");
    assert.ok(status.local);
    await b.daily();
    assert.equal(f.s.setting("backupStatus").local, status.local);
    f.s.set("backupStatus", { ...status, local: "2020-01-01T00:00:00Z" });
    await b.daily();
    assert.notEqual(f.s.setting("backupStatus").local, status.local);
    const future = join(f.dir, "future.sqlite");
    const db = new DatabaseSync(future);
    db.exec("PRAGMA user_version=999");
    db.close();
    await assert.rejects(() => openDatabase(future), /mais nova/);
  } finally {
    f.clean();
  }
});
test("print preparation escapes markup and print failure cannot duplicate payment", async () => {
  const f = await fixture();
  try {
    const p = f.product();
    f.s.call("saveProduct", {
      ...f.s.products()[0],
      name: "<img src=x onerror=alert(1)>",
    });
    f.s.call("openCash", { amount: 0 });
    const d = f.draft(p);
    const sale = f.finish(d);
    const html = receiptHTML(f.s, "sale", sale.id);
    assert.match(html, /COMPROVANTE NÃO FISCAL/);
    assert.match(html, /&lt;img/);
    assert.ok(!html.includes("<img src=x"));
    assert.throws(() => {
      receiptHTML(f.s, "sale", sale.id);
      throw Error("spooler unavailable");
    });
    assert.equal(
      f.s.call("checkout", {
        draftId: d.id,
        payments: [cash(749)],
        overrideReason: "",
      }).id,
      sale.id,
    );
    assert.equal(f.s.get("SELECT COUNT(*) AS n FROM payments").n, 1);
  } finally {
    f.clean();
  }
});
test("reports use business timezone and missing costs are not zero profit", async () => {
  const f = await fixture();
  try {
    const p = f.product(100, "UN", 10000, null);
    f.s.call("openCash", { amount: 0 });
    const sale = f.finish(f.draft(p));
    f.s.run(
      "UPDATE sales SET created=? WHERE id=?",
      "2026-11-15T02:00:00.000Z",
      sale.id,
    );
    const r = f.s.call("report", { from: "2026-11-14", to: "2026-11-14" });
    assert.equal(r.count, 1);
    assert.equal(r.margin, null);
    assert.equal(r.missingCosts, 1);
    assert.equal(
      f.s.call("report", { from: "2026-11-15", to: "2026-11-15" }).count,
      0,
    );
  } finally {
    f.clean();
  }
});
test("password hashing, recovery rotation and last owner protection", async () => {
  const f = await fixture();
  try {
    const u = f.s.get("SELECT * FROM users LIMIT 1");
    assert.ok(!u.password.includes("senha-segura"));
    assert.throws(
      () =>
        f.s.call("saveUser", {
          id: u.id,
          name: u.name,
          login: u.login,
          role: "operator",
          active: true,
        }),
      /proprietário/,
    );
    assert.throws(
      () =>
        f.s.call("setup", {
          name: "Again",
          login: "x",
          password: "senha-123456",
          timezone: "America/Manaus",
        }),
      /configurado/,
    );
    f.s.call("logout", {});
    assert.throws(
      () => f.s.call("login", { login: "dono", password: "wrong" }),
      /inválidas/,
    );
  } finally {
    f.clean();
  }
});

test("zero-value sale, maximum precision and invalid dates", async () => {
  assert.throws(
    () =>
      calculate(
        [{ productId: "x", quantity: 99999999, price: 99999999, discount: 0 }],
        0,
      ),
    /limite/,
  );
  assert.equal(payments(0, [cash(0)])[0].applied, 0);
  const f = await fixture();
  try {
    const id = f.product(0);
    f.s.call("openCash", { amount: 0 });
    const sale = f.finish(f.draft(id), 0);
    assert.equal(sale.total, 0);
    assert.equal(f.s.product(id).stock, 99000);
    assert.throws(() =>
      f.s.call("report", { from: "2026-99-99", to: "2026-99-99" }),
    );
  } finally {
    f.clean();
  }
});

test("recovery key is one-time, rotates and rejects previous key", async () => {
  const dir = mkdtempSync(join(tmpdir(), "supererp-recover-"));
  const s = new Service(await openDatabase(join(dir, "data.sqlite")));
  try {
    const initial = s.call("setup", {
      name: "Loja",
      login: "dono",
      password: "primeira-senha",
      timezone: "America/Manaus",
    });
    s.call("logout", {});
    const next = s.call("recover", {
      key: initial.recovery,
      password: "segunda-senha",
    });
    assert.notEqual(next.recovery, initial.recovery);
    assert.throws(
      () =>
        s.call("recover", {
          key: initial.recovery,
          password: "terceira-senha",
        }),
      /inválidas/,
    );
    assert.throws(
      () => s.call("login", { login: "dono", password: "primeira-senha" }),
      /inválidas/,
    );
    assert.equal(
      s.call("login", { login: "dono", password: "segunda-senha" }).role,
      "owner",
    );
  } finally {
    s.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("demo isolation and restore of a snapshot containing an open shift", async () => {
  const f = await fixture();
  try {
    const p = f.product();
    const b = new Backups(f.s, f.path);
    f.s.call("openCash", { amount: 5000 });
    f.finish(f.draft(p));
    const copy = await b.create();
    f.s.call("closeCash", { counted: 5749 });
    await b.restore(copy.file);
    f.s.call("login", { login: "dono", password: "senha-segura-123" });
    assert.ok(f.s.cash());
    assert.equal(f.s.expected(f.s.cash().id), 5749);
    f.s.call("closeCash", { counted: 5749 });
    f.s.demo = true;
    await assert.rejects(() => b.restore(copy.file), /mesmo ambiente/);
  } finally {
    f.clean();
  }
});

test("existing version zero gets a consistent preventive copy before migration", async () => {
  const dir = mkdtempSync(join(tmpdir(), "supererp-migrate-"));
  const file = join(dir, "legacy.sqlite");
  const old = new DatabaseSync(file);
  old.close();
  const db = await openDatabase(file);
  try {
    assert.equal(
      (db.prepare("PRAGMA user_version").get() as any).user_version,
      VERSION,
    );
    assert.ok(readdirSync(dir).some((n) => n.includes("before-v" + VERSION)));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
