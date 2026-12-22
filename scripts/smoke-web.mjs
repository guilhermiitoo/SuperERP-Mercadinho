// Teste de ponta a ponta da versão web (pasta app/) em um navegador de verdade:
// cria os dados de teste, entra como operador, vende pelo código de barras,
// recarrega a página e confere que a venda continua salva.
// Uso: npm run build:web && npm run test:web
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".png": "image/png",
};
const server = createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = normalize(
    join("app", url.endsWith("/") ? url + "index.html" : url),
  );
  if (!file.startsWith("app")) return res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res
      .writeHead(200, {
        "content-type": types[extname(file)] ?? "application/octet-stream",
      })
      .end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}/`;
const ean = (s) =>
  s +
  ((10 - ([...s].reduce((a, d, i) => a + d * (i % 2 ? 3 : 1), 0) % 10)) % 10);

const browser = await chromium.launch(
  process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
);
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 800 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(base);
  // A primeira visita já abre a demonstração com os dados de teste.
  await page.getByText("Voltar ao ambiente real").waitFor({ timeout: 60_000 });
  const login = async (user, password) => {
    await page.getByLabel("Seu login").waitFor({ timeout: 60_000 });
    await page.getByLabel("Seu login").fill(user);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
  };
  await login("joao", "caixa1234");
  const search = page.getByLabel("Pesquisar produto ou ler código");
  await search.waitFor();
  await search.fill(ean("7891" + "7919".padStart(8, "0")));
  await search.press("Enter");
  await page.getByText("Arroz branco tipo 1 5 kg").first().waitFor();
  await page.getByRole("button", { name: /Receber pagamento/ }).click();
  await page.getByRole("button", { name: /Confirmar venda/ }).click();
  // O número depende de quantas vendas o mês de exemplo gerou até hoje.
  const done = await page.getByText(/Venda \d+ concluída/).textContent();
  const number = /\d+/.exec(done)[0];
  await page.reload();
  await login("dono", "mercado123");
  await page.getByRole("button", { name: "Vendas", exact: true }).click();
  await page.getByText("#" + number).waitFor();
  // Estoque novo e volta para o de antes, com a venda ainda lá.
  await page.locator(".user-menu").click();
  await page.screenshot({ path: "test-results/web-login.png" });
  await page.getByRole("button", { name: "Criar login novo" }).click();
  await page.getByRole("button", { name: /Criar um estoque novo/ }).click();
  await page.getByLabel("Nome do estoque novo").fill("Loja 2");
  await page.getByLabel("Login novo").fill("dona2");
  await page.getByLabel("Senha (mínimo 8 caracteres)").fill("senha-da-loja2");
  await page.getByRole("button", { name: "Criar estoque e login" }).click();
  await page.getByLabel("Guardei o código em local seguro.").check();
  await page.getByRole("button", { name: "Começar a usar" }).click();
  await page.locator(".store-label", { hasText: "Loja 2" }).waitFor();
  await page.reload();
  await login("dona2", "senha-da-loja2");
  await page.getByRole("button", { name: "Vendas", exact: true }).click();
  if (await page.getByText("#" + number).count())
    throw Error("O estoque novo não pode ver as vendas do outro.");
  await page.locator(".user-menu").click();
  await page.getByLabel("Estoque").selectOption({ index: 0 });
  await login("dono", "mercado123");
  await page.getByRole("button", { name: "Vendas", exact: true }).click();
  await page.getByText("#" + number).waitFor();
  if (errors.length) throw Error("Erros na página: " + errors.join(" | "));
  console.log(
    "Web smoke passed: dados de teste, login, leitor, pagamento, persistência após recarregar, estoque separado.",
  );
} finally {
  await browser.close();
  server.close();
}
