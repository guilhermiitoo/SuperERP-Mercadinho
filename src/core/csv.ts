import {
  decimal,
  productSchema,
  type Product,
  type ProductInput,
} from "../shared/contracts";
export function readCSV(text: string) {
  text = text.replace(/^\uFEFF/, "");
  const delimiter = text.split(/\r?\n/)[0].includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quote = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quote && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (!quote && value.length) throw Error("Aspas inválidas no CSV.");
      else quote = !quote;
    } else if (c === delimiter && !quote) {
      row.push(value);
      value = "";
    } else if ((c === "\n" || c === "\r") && !quote) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  if (quote) throw Error("Aspas não fechadas no CSV.");
  row.push(value);
  if (row.some(Boolean)) rows.push(row);
  if (!rows.length) throw Error("CSV vazio.");
  return rows;
}
export function parseImport(
  text: string,
  mapping: Record<string, string>,
  mode: "create" | "update",
  existing: Product[],
) {
  const [headers, ...rows] = readCSV(text);
  const errors: string[] = [];
  const products: ProductInput[] = [];
  const codes = new Set<string>(),
    bars = new Set<string>();
  if (rows.length > 5000) throw Error("Importe até 5.000 linhas por arquivo.");
  rows.forEach((r, n) => {
    try {
      if (r.length !== headers.length)
        throw Error("Quantidade de colunas diferente do cabeçalho.");
      const field = (key: string, def = "") => {
        const idx = headers.indexOf(mapping[key] ?? key);
        return idx < 0 ? def : r[idx].trim();
      };
      const code = field("codigo");
      const previous = existing.find((p) => p.code === code);
      if (mode === "create" && previous) throw Error("Código já cadastrado.");
      if (mode === "update" && !previous)
        throw Error("Código não encontrado para atualizar.");
      const barcode = field("barras");
      if (codes.has(code) || (barcode && bars.has(barcode)))
        throw Error("Código/barras repetido no arquivo.");
      if (
        barcode &&
        existing.some((p) => p.barcode === barcode && p.code !== code)
      )
        throw Error("Código de barras já usado por outro produto.");
      const unit = field("unidade", "UN").toUpperCase();
      const active = field("ativo", "sim").toLowerCase();
      if (!["sim", "não", "nao", "1", "0"].includes(active))
        throw Error("Ativo deve ser sim ou não.");
      const p = productSchema.parse({
        id: previous?.id,
        code,
        barcode,
        name: field("nome"),
        category: field("categoria", "Geral"),
        unit,
        price: decimal(field("preco")),
        cost: field("custo") ? decimal(field("custo")) : null,
        minimum: decimal(field("minimo", "0"), 1000),
        active: ["sim", "1"].includes(active),
      });
      if (p.unit === "UN" && p.minimum % 1000)
        throw Error("Estoque mínimo de UN precisa ser inteiro.");
      codes.add(code);
      if (barcode) bars.add(barcode);
      products.push(p);
    } catch (e) {
      errors.push(
        `Linha ${n + 2}: ${e instanceof Error ? e.message : "Dados inválidos"}`,
      );
    }
  });
  return { headers, products, errors, total: rows.length };
}
export function exportCSV(headers: string[], rows: unknown[][]) {
  const safe = (v: unknown) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" + [headers, ...rows].map((r) => r.map(safe).join(";")).join("\r\n")
  );
}
