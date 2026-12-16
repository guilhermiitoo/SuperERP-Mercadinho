// Folha de etiquetas com código de barras EAN-13 dos produtos de teste,
// para imprimir e passar no leitor do caixa.
import { testCatalog } from "./seed";

const L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const R = L.map((p) => [...p].map((b) => (b === "0" ? "1" : "0")).join(""));
const G = R.map((p) => [...p].reverse().join(""));
const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** Sequência de 95 módulos (1 = barra) do EAN-13. */
export function ean13Bits(code: string) {
  if (!/^\d{13}$/.test(code)) throw Error("EAN-13 precisa de 13 dígitos.");
  const d = [...code].map(Number);
  const parity = PARITY[d[0]];
  let bits = "101";
  for (let i = 1; i <= 6; i++) bits += (parity[i - 1] === "L" ? L : G)[d[i]];
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R[d[i]];
  return bits + "101";
}

function svg(code: string) {
  const bits = ean13Bits(code);
  const quiet = 11;
  const width = bits.length + quiet * 2;
  const guard = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  let rects = "";
  for (let i = 0; i < bits.length; i++)
    if (bits[i] === "1")
      rects += `<rect x="${i + quiet}" y="0" width="1" height="${guard.has(i) ? 60 : 54}"/>`;
  const text = (x: number, s: string) =>
    `<text x="${x}" y="68" font-size="10" font-family="monospace" text-anchor="middle">${s}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 70" shape-rendering="crispEdges">${rects}${text(5, code[0])}${text(quiet + 24, code.slice(1, 7))}${text(quiet + 70, code.slice(7))}</svg>`;
}

const escape = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
  );
const money = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function openLabels() {
  const products = testCatalog();
  const withCode = products.filter((p) => p.barcode);
  const weighed = products.filter((p) => !p.barcode);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Etiquetas de teste — SuperERP Mercadinho</title>
<style>
@page { size: A4; margin: 10mm; }
body { font-family: system-ui, sans-serif; color: #111; margin: 0; padding: 12px; }
h1 { font-size: 18px; margin: 0 0 4px; }
p.note { font-size: 12px; color: #444; margin: 0 0 12px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.label { border: 1px dashed #999; padding: 6px 8px; break-inside: avoid; text-align: center; }
.label b { display: block; font-size: 11px; line-height: 1.25; min-height: 2.5em; }
.label .price { font-size: 13px; font-weight: 700; margin-top: 2px; }
.label svg { width: 100%; max-width: 46mm; height: 20mm; display: block; margin: 4px auto 0; }
.label small { color: #555; font-size: 10px; }
h2 { font-size: 15px; margin: 18px 0 6px; break-before: page; }
table { border-collapse: collapse; width: 100%; font-size: 12px; }
th, td { border-bottom: 1px solid #ccc; padding: 4px; text-align: left; }
</style></head><body>
<h1>Etiquetas de teste — SuperERP Mercadinho</h1>
<p class="note">Produtos fictícios do ambiente de demonstração. Imprima, abra o caixa e passe o leitor nos códigos
(ou digite os números e aperte Enter). Alguns produtos estão de propósito com estoque zerado ou inativos,
para testar os avisos do caixa.</p>
<div class="grid">${withCode
    .map(
      (p) =>
        `<div class="label"><b>${escape(p.name)}</b><div class="price">${money(p.price)}</div>${svg(p.barcode)}<small>${escape(p.category)} · cód. ${p.code}</small></div>`,
    )
    .join("")}</div>
<h2>Produtos vendidos por peso (sem código de barras)</h2>
<p class="note">No caixa, digite o nome ou o código interno, adicione e informe o peso.</p>
<table><thead><tr><th>Cód.</th><th>Produto</th><th>Categoria</th><th>Preço/kg</th></tr></thead><tbody>${weighed
    .map(
      (p) =>
        `<tr><td>${p.code}</td><td>${escape(p.name)}</td><td>${escape(p.category)}</td><td>${money(p.price)}</td></tr>`,
    )
    .join("")}</tbody></table>
</body></html>`;
  const w = window.open("", "_blank");
  if (!w) {
    alert(
      "O navegador bloqueou a nova janela. Permita pop-ups para este site e tente de novo.",
    );
    return;
  }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
}
