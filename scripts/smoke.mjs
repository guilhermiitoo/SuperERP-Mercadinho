import { _electron as electron, expect } from "@playwright/test";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "supererp-electron-"));
let app;
try {
  app = await electron.launch({
    args: [".", "--demo"],
    env: { ...process.env, SUPERERP_TEST_DATA: dir },
  });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1366, height: 768 });
  mkdirSync("test-results", { recursive: true });
  await page
    .getByLabel("Nome do estabelecimento")
    .fill("Mercadinho da Família");
  await page.getByLabel("Seu login").fill("proprietario");
  await page.getByLabel("Senha", { exact: true }).fill("teste-local-123");
  await page.getByRole("button", { name: "Criar meu estabelecimento" }).click();
  await page.getByLabel("Guardei a chave em local seguro.").check();
  await page.getByRole("button", { name: "Começar a usar" }).click();
  await expect(
    page.getByRole("heading", { name: "Vamos vender?" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Abrir caixa", exact: true })
    .first()
    .click();
  await page.getByLabel("Valor (R$)").fill("100,00");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await page.getByLabel("Pesquisar produto ou ler código").fill("000000001");
  await page.getByLabel("Pesquisar produto ou ler código").press("Enter");
  await expect(page.locator(".cart-item")).toHaveCount(1);
  await page.screenshot({ path: "test-results/caixa-1366x768.png" });
  await page.keyboard.press("F4");
  await expect(
    page.getByRole("dialog", { name: "Receber pagamento" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/pagamento.png" });
  await page.getByLabel("Dinheiro entregue (R$)").fill("10,00");
  await page.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(
    page.getByRole("dialog", { name: "Comprovante não fiscal" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/comprovante.png" });
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Produtos", exact: true }).click();
  await page.screenshot({ path: "test-results/produtos.png" });
  await page.getByRole("button", { name: "Fechar caixa", exact: true }).click();
  await page.getByLabel("Valor (R$)").fill("107,49");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Caixa encerrado" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/fechamento.png" });
  const rendererSafety = await page.evaluate(() => ({
    node: typeof window.require,
    bridge: typeof window.erp.call,
  }));
  expect(rendererSafety).toEqual({ node: "undefined", bridge: "function" });
  console.log(
    "Electron smoke passed: setup, scan, payment, receipt, catalog, blind close, isolated preload.",
  );
} finally {
  if (app) await app.close();
  rmSync(dir, { recursive: true, force: true });
}
