import { _electron as electron, expect } from "@playwright/test";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { DatabaseSync } from "node:sqlite";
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
  await page.getByLabel("Guardei o código em local seguro.").check();
  await page.getByRole("button", { name: "Começar a usar" }).click();
  await expect(
    page.getByRole("heading", { name: "Vamos vender?" }),
  ).toBeVisible();
  await app.close();
  app = null;
  // Abrir de novo, em outro dia: o backup e a lista de logins saem sozinhos,
  // antes de alguém entrar.
  const system = join(realDir, "Documentos", "JN Comercial");
  rmSync(join(system, "Backup"), { recursive: true, force: true });
  rmSync(join(system, "Logins"), { recursive: true, force: true });
  const db = new DatabaseSync(join(realDir, "data", "mercadinho.sqlite"));
  db.exec("DELETE FROM settings WHERE key IN ('excelStatus','backupStatus')");
  db.close();
  app = await launch(realDir);
  await (await app.firstWindow()).getByLabel("Seu login").waitFor();
  const list = (...dir) => {
    try {
      return readdirSync(join(system, ...dir));
    } catch {
      return [];
    }
  };
  await expect
    .poll(() => list("Logins"), { timeout: 20_000 })
    .toEqual(["Logins do sistema.xlsx"]);
  // Os backups vêm logo depois da planilha de logins.
  for (const [dir, name] of [
    ["Estoque", /^Estoque .*\.xlsx$/],
    ["Vendas", /^Vendas .*\.xlsx$/],
    ["Banco de dados", /\.sqlite$/],
  ])
    await expect
      .poll(() => list("Backup", dir)[0] ?? "", { timeout: 20_000 })
      .toMatch(name);

  // Login novo no mesmo estoque: o dono autoriza com a senha dele.
  page = await app.firstWindow();
  await page.setViewportSize({ width: 1366, height: 768 });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Criar login novo").click();
  await page.screenshot({ path: "test-results/login-novo.png" });
  await page.getByRole("button", { name: /Usar o mesmo estoque/ }).click();
  await page.getByLabel("Nome da pessoa").fill("Ana");
  await page.getByLabel("Login novo").fill("ana");
  await page.getByLabel("Senha (mínimo 8 caracteres)").fill("senha-da-ana");
  await page
    .getByLabel("Senha ou código de recuperação do dono")
    .fill("teste-local-123");
  await page.screenshot({ path: "test-results/login-mesmo-estoque.png" });
  await button("Criar login").click();
  await page.getByLabel("Guardei o código em local seguro.").check();
  await button("Voltar para entrar").click();
  await expect(page.getByLabel("Seu login")).toHaveValue("ana");

  // Estoque novo: separado, com backup e logins na própria pasta.
  await button("Criar login novo").click();
  await page.getByRole("button", { name: /Criar um estoque novo/ }).click();
  await page.getByLabel("Nome do estoque novo").fill("Loja 2");
  await page.getByLabel("Login novo").fill("dona2");
  await page.getByLabel("Senha (mínimo 8 caracteres)").fill("senha-da-loja2");
  await page.screenshot({ path: "test-results/estoque-novo.png" });
  await button("Criar estoque e login").click();
  await page.getByLabel("Guardei o código em local seguro.").check();
  await button("Começar a usar").click();
  await expect(page.locator(".store-label")).toContainText("Loja 2");
  await expect
    .poll(() => list("Logins", "Loja - Loja 2"), { timeout: 20_000 })
    .toEqual(["Logins do sistema.xlsx"]);
  await expect
    .poll(() => list("Backup", "Loja - Loja 2", "Vendas").length)
    .toBe(1);
  await page.locator(".user-menu").click();
  await page
    .getByLabel("Estoque")
    .selectOption({ label: "Mercadinho da Família" });
  await expect(page.getByLabel("Estoque").locator("option:checked")).toHaveText(
    "Mercadinho da Família",
  );
  await page.screenshot({ path: "test-results/escolher-estoque.png" });
  await page.getByLabel("Seu login").fill("ana");
  await page.getByLabel("Senha", { exact: true }).fill("senha-da-ana");
  await button("Entrar").click();
  await expect(page.locator(".store-label")).toContainText(
    "Mercadinho da Família",
  );
  await app.close();
  app = null;

  // ---- 2) Demonstração com dados de teste ----
  app = await launch(demoDir, ["--demo"]);
  // Cria um mês de vendas antes de abrir a janela: demora em disco lento.
  const started = Date.now();
  page = await app.firstWindow({ timeout: 120_000 });
  console.log(`Demonstração criada em ${Date.now() - started} ms`);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByLabel("Seu login").fill("dono", { timeout: 60_000 });
  await page.getByLabel("Senha", { exact: true }).fill("mercado123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(
    page.getByRole("heading", { name: "Vamos vender?" }),
  ).toBeVisible();
  // Foto do produto
  await page.getByRole("button", { name: "Produtos", exact: true }).click();
  await page.getByLabel("Buscar produto").fill("Arroz branco tipo 1 5 kg");
  await page.getByRole("button", { name: /^Editar Arroz branco/ }).click();
  await page
    .getByLabel("Arquivo da foto do produto")
    .setInputFiles(process.env.FOTO ?? "build/jn-logo.png");
  await expect(page.getByLabel(/Prévia da foto/)).toBeVisible();
  await page.screenshot({ path: "test-results/foto.png" });
  await page.getByRole("button", { name: "Salvar produto" }).click();
  await expect(page.locator(".photo-thumb img")).toHaveCount(1);

  // Modelo de comprovante: mudar um texto, arrastar e usar nas vendas
  await page.getByRole("button", { name: "Configurações" }).click();
  await page.getByRole("button", { name: "Criar modelo" }).click();
  const editor = page.getByRole("dialog", { name: "Editor do comprovante" });
  await editor.getByRole("button", { name: "Texto", exact: true }).click();
  const added = editor.getByRole("button", { name: "Texto: Escreva aqui" });
  await added.dblclick();
  await editor.getByLabel("Escrever texto").fill("Obrigado, volte sempre!");
  await page.keyboard.press("Escape");
  const thanks = editor.getByRole("button", { name: /volte sempre/ });
  const before = await thanks.boundingBox();
  await page.mouse.move(before.x + 40, before.y + 8);
  await page.mouse.down();
  await page.mouse.move(before.x + 40, before.y + 45, { steps: 5 });
  await page.mouse.up();
  const after = await thanks.boundingBox();
  if (after.y - before.y < 25) throw Error("O texto não acompanhou o mouse.");
  await page.screenshot({ path: "test-results/editor.png" });
  await editor
    .getByRole("button", { name: "Salvar e usar nas vendas" })
    .click();
  await expect(editor.getByText(/próximas vendas/)).toBeVisible();
  await editor.getByRole("button", { name: "Voltar" }).click();
  await page.screenshot({
    path: "test-results/configuracoes.png",
    fullPage: true,
  });
  // Impressão direta: uma impressora de mentira recebe o cupom pela rede.
  const jobs = [];
  const printer = createServer((s) => {
    const parts = [];
    s.on("data", (d) => parts.push(d));
    s.on("end", () => jobs.push(Buffer.concat(parts)));
  });
  await new Promise((r) => printer.listen(0, "127.0.0.1", r));
  await page
    .getByLabel("Como a impressora está ligada")
    .selectOption("network");
  await page
    .getByLabel("IP da impressora")
    .fill(`127.0.0.1:${printer.address().port}`);
  await page.getByRole("button", { name: "Salvar impressão" }).click();
  await expect(
    page.getByText("Configurações salvas.", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/impressao-direta.png" });
  const checkJob = async (count) => {
    await expect.poll(() => jobs.length, { timeout: 20_000 }).toBe(count);
    const job = jobs[count - 1];
    writeFileSync(`test-results/cupom-${count}.bin`, job);
    if (
      job.subarray(0, 2).toString("hex") !== "1b40" ||
      job.subarray(-4).toString("hex") !== "1d564200"
    )
      throw Error("Cupom sem início ou sem corte.");
    if (job.filter((b) => b).length < 2000) throw Error("Cupom em branco.");
  };
  await page.getByRole("button", { name: "Prévia / teste" }).click();
  await page.getByRole("button", { name: "Imprimir", exact: true }).click();
  await checkJob(1);
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Caixa", exact: true }).click();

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
  await expect(
    page.frameLocator("iframe").getByText("Obrigado, volte sempre!"),
  ).toBeVisible();
  await page.screenshot({ path: "test-results/comprovante.png" });
  await page.getByRole("button", { name: "Imprimir", exact: true }).click();
  await checkJob(2);
  printer.close();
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
    "Banco de dados",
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
    "Electron smoke passed: setup, demo data, scan, payment, receipt, catalog, blind close, automatic backups, daily Excel, product photo, receipt editor, direct printing, new login, separate stock, isolated preload.",
  );
} finally {
  if (app) await app.close();
  rmSync(realDir, { recursive: true, force: true });
  rmSync(demoDir, { recursive: true, force: true });
}
