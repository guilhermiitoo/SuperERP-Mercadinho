import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// JSDOM exercises renderer events with the real SQLite service; this is not a visual/layout test.
// @ts-ignore package ships no TypeScript declarations
import { JSDOM } from "jsdom";
import {
  getByRole,
  getByLabelText,
  findByRole,
  waitFor,
  fireEvent,
  getAllByRole,
  within,
} from "@testing-library/dom";
import { openDatabase } from "../src/core/database";
import { Service } from "../src/core/service";
import { receiptHTML } from "../src/core/receipts";
test("renderer: setup, open, scan, cash payment, receipt, return and blind close with real SQLite", async () => {
  const dir = mkdtempSync(join(tmpdir(), "supererp-ui-"));
  const service = new Service(await openDatabase(join(dir, "ui.sqlite")), true);
  const errors: Error[] = [];
  const dom = new JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: "file:///supererp/index.html",
      runScripts: "outside-only",
      pretendToBeVisual: true,
    },
  );
  const w = dom.window;
  (globalThis as any).window = w;
  (globalThis as any).document = w.document;
  w.confirm = () => true;
  w.addEventListener("error", (e: any) => errors.push(e.error));
  (w as any).erp = {
    call: async (command: any, input: any) => {
      if (command === "receipt")
        return { html: receiptHTML(service, input.kind, input.id) };
      if (command === "printers") return [];
      return service.call(command, input);
    },
  };
  w.eval(readFileSync("dist/renderer/main.js", "utf8"));
  const body = w.document.body;
  const type = (label: string, value: string) => {
    const el = getByLabelText(body, label) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      w.HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(el, value);
    fireEvent.input(el);
  };
  const click = (name: string | RegExp) =>
    fireEvent.click(getByRole(body, "button", { name }));
  try {
    console.log("UI: setup");
    await findByRole(body, "heading", { name: "Vamos preparar a loja" });
    type("Nome do estabelecimento", "Mercadinho de teste");
    type("Seu login", "dono");
    type("Senha", "senha-segura-ui");
    click("Criar meu estabelecimento");
    await findByRole(body, "heading", {
      name: "Guarde seu código de recuperação",
    });
    fireEvent.click(getByLabelText(body, "Guardei o código em local seguro."));
    click("Começar a usar");
    await findByRole(body, "heading", { name: "Vamos vender?" });
    console.log("UI: open");
    const open = getAllByRole(body, "button", { name: "Abrir caixa" })[0];
    fireEvent.click(open);
    await findByRole(body, "dialog", { name: "Abrir caixa" });
    type("Valor (R$)", "100,00");
    click("Confirmar");
    await waitFor(() => assert.ok(service.cash()));
    await waitFor(() =>
      assert.equal(body.querySelector("[role=dialog]") === null, true),
    );
    console.log("UI: scan");
    type("Pesquisar produto ou ler código", "000000001");
    fireEvent.keyDown(getByLabelText(body, "Pesquisar produto ou ler código"), {
      key: "Enter",
    });
    await waitFor(() =>
      assert.equal(service.snapshot().drafts[0]?.items.length, 1),
    );
    await waitFor(() =>
      assert.ok(
        !getByRole(body, "button", { name: /Receber pagamento/ }).hasAttribute(
          "disabled",
        ),
      ),
    );
    console.log("UI: pay");
    fireEvent.keyDown(w.document, { key: "F4" });
    await findByRole(body, "dialog", { name: "Receber pagamento" });
    type("Dinheiro entregue (R$)", "10,00");
    click("Confirmar venda");
    await findByRole(body, "dialog", { name: "Comprovante não fiscal" });
    assert.equal(service.get("SELECT total FROM sales").total, 749);
    assert.equal(service.get("SELECT change FROM payments").change, 251);
    assert.equal(
      service.products().find((p) => p.code === "001")!.stock,
      39000,
    );
    click("Fechar");
    console.log("UI: history");
    click("Vendas");
    await findByRole(body, "button", { name: "Detalhes" });
    click("Detalhes");
    await findByRole(body, "dialog", { name: "Venda #000001" });
    click("Devolver itens");
    await findByRole(body, "dialog", { name: "Devolver itens" });
    type("Quantidade a devolver", "1");
    type("Motivo da devolução", "Cliente trocou de produto");
    fireEvent.click(
      getByLabelText(
        body,
        "Confirmei a devolução do dinheiro ou o estorno externo.",
      ),
    );
    click("Registrar devolução");
    await findByRole(body, "dialog", { name: "Comprovante não fiscal" });
    assert.equal(service.get("SELECT total FROM returns").total, 749);
    assert.equal(
      service.products().find((p) => p.code === "001")!.stock,
      40000,
    );
    click("Fechar");
    console.log("UI: close");
    click("Fechar caixa");
    await findByRole(body, "dialog", { name: "Fechar caixa" });
    assert.ok(!body.textContent!.includes("Esperado em dinheiro"));
    type("Valor (R$)", "100,00");
    click("Confirmar");
    await findByRole(body, "dialog", { name: "Caixa encerrado" });
    assert.equal(service.cash(), null);
    assert.equal(
      service.get("SELECT difference FROM cash_sessions").difference,
      0,
    );
    assert.equal(errors.length, 0, errors.map((e) => e.message).join("; "));
  } finally {
    dom.window.close();
    service.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
