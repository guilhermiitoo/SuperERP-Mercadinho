// Testa o pacote como o cliente usa: abre pelo .bat de fora (a pasta pode estar
// numa unidade de rede), configura a loja e confere Backup e Logins na pasta.
// Uso (Windows): node scripts/smoke-pacote.mjs "S:\JN Comercial"
import { chromium } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
const port = 9333;
const bat = join(root, "JN Comercial - Caixa.bat");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, check, seconds = 120) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    const value = await Promise.resolve()
      .then(check)
      .catch(() => null);
    if (value) return value;
    await wait(500);
  }
  throw Error("Tempo esgotado: " + what);
}
const list = (dir) => {
  try {
    return readdirSync(join(root, dir)).filter((n) =>
      /\.(xlsx|sqlite)$/.test(n),
    );
  } catch {
    return [];
  }
};
async function open() {
  const started = Date.now();
  spawn(
    "cmd.exe",
    ["/d", "/s", "/c", `""${bat}" --remote-debugging-port=${port}"`],
    { detached: true, stdio: "ignore", windowsVerbatimArguments: true },
  ).unref();
  const browser = await until("o sistema abrir", () =>
    chromium.connectOverCDP(`http://127.0.0.1:${port}`),
  );
  const page = await until("a janela", () =>
    browser
      .contexts()[0]
      ?.pages()
      .find((p) => p.url().startsWith("app://caixa")),
  );
  console.log(`Abriu em ${Math.round((Date.now() - started) / 1000)} s`);
  return { browser, page };
}
async function close({ browser, page }) {
  await page.close().catch(() => {});
  await browser.close().catch(() => {});
  await until("o sistema fechar", async () => {
    try {
      await fetch(`http://127.0.0.1:${port}/json/version`);
      return false;
    } catch {
      return true;
    }
  });
  await wait(3000);
}

let app = await open();
if (process.platform === "win32") {
  const path = execFileSync("powershell", [
    "-NoProfile",
    "-Command",
    "(Get-Process 'SuperERP Mercadinho' | Select-Object -First 1).Path",
  ])
    .toString()
    .trim();
  console.log("Rodando de:", path);
  const expected = process.env.REDE ? process.env.LOCALAPPDATA : root;
  if (!path.toLowerCase().startsWith(expected.toLowerCase()))
    throw Error("Rodou do lugar errado; esperado em " + expected);
}
let { page } = app;
await page.getByLabel("Nome do estabelecimento").fill("JN Comercial");
if (await page.getByText("Experimentar demonstração").count())
  throw Error("O pacote não deve oferecer a demonstração.");
await page.getByLabel("Seu login").fill("dono");
await page.getByLabel("Senha", { exact: true }).fill("teste-local-123");
await page.getByRole("button", { name: "Criar meu estabelecimento" }).click();
await page.getByLabel("Guardei o código em local seguro.").check();
await page.getByRole("button", { name: "Começar a usar" }).click();
await page.getByRole("button", { name: "Produtos", exact: true }).click();
await page.getByRole("button", { name: "Novo produto" }).click();
await page
  .getByLabel("Arquivo da foto do produto")
  .setInputFiles("build/jn-logo.png");
await page.getByLabel("Nome do produto").fill("Banana prata");
await page.getByLabel("Código interno").fill("101");
await page.getByLabel("Preço de venda (R$)").fill("6,90");
await page.getByRole("button", { name: "Salvar produto" }).click();
await page.locator(".photo-thumb img").waitFor();
mkdirSync("test-results", { recursive: true });
await page.screenshot({ path: "test-results/pacote-windows.png" });
await until("a lista de logins", () => list("Logins").length);
await close(app);
// Ao sair, o que mudou no dia já está na pasta.
for (const dir of ["Backup/Estoque", "Backup/Vendas", "Backup/Banco de dados"])
  if (!list(dir).length) throw Error("Sem backup em " + dir);
console.log(
  readFileSync(join(root, "Backup", "Computador do caixa.txt"), "utf8").split(
    "\r\n",
  )[0],
);

// Esqueceu a senha: o código está na planilha da pasta Logins.
const sheet = unzipSync(
  readFileSync(join(root, "Logins", "Logins do sistema.xlsx")),
);
const code = /[2-9A-Z]{4}(-[2-9A-Z]{4}){3}/.exec(
  strFromU8(sheet["xl/worksheets/sheet1.xml"]),
)[0];
app = await open();
await app.page.getByRole("button", { name: "Esqueci a senha" }).click();
await app.page.getByLabel("Código de recuperação").fill(code);
await app.page.getByLabel("Nova senha").fill("outra-senha-456");
await app.page.getByRole("button", { name: "Redefinir senha" }).click();
await app.page.getByLabel("Guardei o código em local seguro.").check();
await app.page.getByRole("button", { name: "Voltar para entrar" }).click();
await app.page.getByLabel("Seu login").fill("dono");
await app.page.getByLabel("Senha", { exact: true }).fill("outra-senha-456");
await app.page.getByRole("button", { name: "Entrar" }).click();
await app.page.getByRole("heading", { name: "Vamos vender?" }).waitFor();
if (await app.page.locator(".alert.warning", { hasText: "backup" }).count())
  throw Error("Aviso de falha no backup.");
await close(app);
console.log("Pacote aprovado:", JSON.stringify(readdirSync(root)));
process.exit(0);
