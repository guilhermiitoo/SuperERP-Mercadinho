import { _electron as electron, expect } from "@playwright/test";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Teste de ponta a ponta do aplicativo de desktop, em duas partes:
// 1) instalação nova (modo real): criação do estabelecimento;
// 2) demonstração com os dados de teste: venda, comprovante, fechamento cego
//    e as cópias automáticas (fechamento de caixa e ao fechar o programa).
const realDir = mkdtempSync(join(tmpdir(), "supererp-electron-"));
const demoDir = mkdtempSync(join(tmpdir(), "supererp-electron-demo-"));
const launch = (dir, args = []) =>
  electron.launch({
    args: [".", ...args],
    env: { ...process.env, SUPERERP_TEST_DATA: dir },
  });
const ean = (s) =>
  s +
  ((10 - ([...s].reduce((a, d, i) => a + d * (i % 2 ? 3 : 1), 0) % 10)) % 10);
let app;
try {
  // ---- 1) Instalação nova ----
  app = await launch(realDir);
  let page = await app.firstWindow();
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
  const backupsReal = join(realDir, "Documentos", "JN Comercial", "Backups");
  if (!existsSync(backupsReal))
    throw Error("Pasta de cópias não foi criada em Documentos.");
  await app.close();
  app = null;

  // ---- 2) Demonstração com dados de teste ----
  app = await launch(demoDir, ["--demo"]);
  page = await app.firstWindow();
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByLabel("Seu login").fill("dono", { timeout: 60_000 });
  await page.getByLabel("Senha", { exact: true }).fill("mercado123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(
    page.getByRole("heading", { name: "Vamos vender?" }),
  ).toBeVisible();
  const scan = page.getByLabel("Pesquisar produto ou ler código");
  await scan.fill(ean("7891" + "7919".padStart(8, "0")));
  await scan.press("Enter");
  await expect(page.locator(".cart-item")).toHaveCount(1);
  await page.screenshot({ path: "test-results/caixa-1366x768.png" });
  await page.keyboard.press("F4");
  await expect(
    page.getByRole("dialog", { name: "Receber pagamento" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/pagamento.png" });
  await page.getByLabel("Dinheiro entregue (R$)").fill("30,00");
  await page.getByRole("button", { name: "Confirmar venda" }).click();
  await expect(
    page.getByRole("dialog", { name: "Comprovante não fiscal" }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/comprovante.png" });
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Produtos", exact: true }).click();
  await page.screenshot({ path: "test-results/produtos.png" });
  await page.getByRole("button", { name: "Fechar caixa", exact: true }).click();
  await page.getByLabel("Valor (R$)").fill("500,00");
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
  const backupsDemo = join(
    demoDir,
    "Documentos",
    "JN Comercial",
    "Backups da demonstração",
  );
  const copies = () =>
    readdirSync(backupsDemo).filter((n) => n.endsWith(".sqlite"));
  if (!copies().some((n) => n.includes("fechamento-de-caixa")))
    throw Error(
      "Sem cópia automática no fechamento de caixa: " + copies().join(", "),
    );
  // Movimento depois do fechamento (reabrir o caixa) gera cópia ao sair.
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page
    .getByRole("button", { name: "Abrir caixa", exact: true })
    .first()
    .click();
  await page.getByLabel("Valor (R$)").fill("100,00");
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByText("Caixa aberto").first()).toBeVisible();
  await app.close();
  app = null;
  if (!copies().some((n) => n.includes("ao-fechar")))
    throw Error(
      "Sem cópia automática ao fechar o programa: " + copies().join(", "),
    );
  console.log(
    "Electron smoke passed: setup, demo data, scan, payment, receipt, catalog, blind close, automatic backups, isolated preload.",
  );
} finally {
  if (app) await app.close();
  rmSync(realDir, { recursive: true, force: true });
  rmSync(demoDir, { recursive: true, force: true });
}
