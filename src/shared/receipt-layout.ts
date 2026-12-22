// Modelos de comprovante criados no editor. A mesma função desenha o elemento
// na tela do editor e no papel, para o que se vê ser o que sai impresso.
import { z } from "zod";

const mm = z.number().min(0).max(400);
const image = z
  .string()
  .max(300_000)
  .regex(/^(data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+)?$/);
export const FONTS = {
  arial: { label: "Arial", css: "Arial,Helvetica,sans-serif" },
  mono: { label: "Máquina", css: "'Courier New',Courier,monospace" },
  serif: { label: "Clássica", css: "Georgia,'Times New Roman',serif" },
  forte: { label: "Forte", css: "Impact,'Arial Black',sans-serif" },
} as const;
export const elementSchema = z.object({
  id: z.string().min(1).max(80),
  /**
   * text: texto livre com campos {assim}; line: linha; logo: logo da loja;
   * image: figura enviada; items/payments: listas que crescem com a venda;
   * legal: aviso obrigatório de que não é documento fiscal.
   */
  type: z.enum(["text", "line", "logo", "image", "items", "payments", "legal"]),
  x: mm,
  y: mm,
  w: z.number().min(2).max(400),
  h: mm,
  text: z.string().max(1000).default(""),
  size: z.number().min(5).max(60).default(8),
  bold: z.boolean().default(false),
  italic: z.boolean().default(false),
  align: z.enum(["left", "center", "right"]).default("left"),
  font: z.enum(["arial", "mono", "serif", "forte"]).default("mono"),
  dashed: z.boolean().default(true),
  showCode: z.boolean().default(false),
  src: image.default(""),
});
export type LayoutElement = z.infer<typeof elementSchema>;
export const layoutSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(60),
  /** Largura útil (mm) para a qual foi desenhado; outros papéis reescalam. */
  width: z.number().min(20).max(80),
  elements: z
    .array(elementSchema)
    .max(80)
    // O comprovante inteiro precisa caber na página enviada à impressora.
    .refine(
      (all) => all.reduce((n, e) => n + e.src.length, 0) <= 600_000,
      "Imagens demais no modelo.",
    ),
});
export type ReceiptLayout = z.infer<typeof layoutSchema>;

/** Campos que o texto livre pode usar, com o exemplo mostrado no editor. */
export const FIELDS: Record<string, { label: string; sample: string }> = {
  loja: { label: "Nome da loja", sample: "JN Comercial" },
  venda: { label: "Número da venda", sample: "000123" },
  data: { label: "Data", sample: "22/12/2026" },
  hora: { label: "Hora", sample: "14:35" },
  operador: { label: "Operador", sample: "João" },
  cliente: { label: "Cliente", sample: "Maria Souza" },
  itens: { label: "Quantidade de itens", sample: "3" },
  subtotal: { label: "Subtotal", sample: "R$ 45,17" },
  desconto: { label: "Desconto", sample: "R$ 2,00" },
  total: { label: "Total", sample: "R$ 43,17" },
  pagamento: { label: "Forma de pagamento", sample: "Dinheiro" },
  entregue: { label: "Valor entregue", sample: "R$ 50,00" },
  troco: { label: "Troco", sample: "R$ 6,83" },
};
export interface ReceiptData {
  fields: Record<string, string>;
  logo: string;
  /** Avisos automáticos no topo (segunda via, demonstração, teste). */
  banners: string[];
  items: {
    code: string;
    name: string;
    detail: string;
    total: string;
    discount: string;
  }[];
  payments: { name: string; value: string; detail: string }[];
}
export const sampleData = (name: string, logo: string): ReceiptData => ({
  fields: {
    ...Object.fromEntries(
      Object.entries(FIELDS).map(([k, v]) => [k, v.sample]),
    ),
    loja: name,
  },
  logo,
  banners: [],
  items: [
    {
      code: "1001",
      name: "Arroz branco tipo 1 5 kg",
      detail: "1 UN × R$ 28,90",
      total: "R$ 28,90",
      discount: "",
    },
    {
      code: "101",
      name: "Banana prata",
      detail: "0,75 KG × R$ 6,90",
      total: "R$ 5,18",
      discount: "",
    },
    {
      code: "1010",
      name: "Café torrado 250 g",
      detail: "1 UN × R$ 11,09",
      total: "R$ 9,09",
      discount: "R$ 2,00",
    },
  ],
  payments: [
    {
      name: "Dinheiro",
      value: "R$ 43,17",
      detail: "Entregue R$ 50,00 · Troco R$ 6,83",
    },
  ],
});

export const LEGAL_TEXT = "Não é documento fiscal.";
export const GROWS = ["items", "payments"];
export const escapeHTML = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const fillFields = (text: string, fields: Record<string, string>) =>
  text.replace(/\{([a-z]+)\}/g, (all, key) =>
    Object.hasOwn(fields, key) ? fields[key] : all,
  );
const n = (v: number) => Number(v.toFixed(3));

/** Estilo das letras do elemento; `k` reescala quando o papel é outro. */
export function textCSS(el: LayoutElement, k = 1) {
  const size = el.type === "legal" ? Math.max(el.size, 7) : el.size;
  return `font-family:${FONTS[el.font].css};font-size:${n(size * k)}pt;font-weight:${el.bold ? 700 : 400};font-style:${el.italic ? "italic" : "normal"};text-align:${el.align};line-height:1.3;white-space:pre-wrap;overflow-wrap:anywhere;color:#000;`;
}
const row = (a: string, b: string) =>
  `<div style="display:flex;justify-content:space-between;gap:2mm"><span>${escapeHTML(a)}</span><span style="white-space:nowrap">${escapeHTML(b)}</span></div>`;
/** Conteúdo do elemento (sem a posição). */
export function elementHTML(el: LayoutElement, data: ReceiptData, k = 1) {
  const css = textCSS(el, k);
  if (el.type === "text")
    return `<div style="${escapeHTML(css)}">${escapeHTML(fillFields(el.text, data.fields)) || "&nbsp;"}</div>`;
  if (el.type === "legal")
    return `<div style="${escapeHTML(css)}">${LEGAL_TEXT}</div>`;
  if (el.type === "line")
    return `<div style="border-top:${n(0.3 * k)}mm ${el.dashed ? "dashed" : "solid"} #000;height:0"></div>`;
  if (el.type === "logo" || el.type === "image") {
    const src = el.type === "logo" ? data.logo : el.src;
    return src
      ? `<img alt="" draggable="false" src="${escapeHTML(src)}" style="display:block;width:100%;height:${n(el.h * k)}mm;object-fit:contain">`
      : "";
  }
  const body =
    el.type === "items"
      ? data.items
          .map(
            (i) =>
              `<div style="margin-bottom:${n(1.2 * k)}mm"><div>${escapeHTML((el.showCode ? i.code + " " : "") + i.name)}</div>${row(i.detail, i.total)}${i.discount ? row("Desconto", "− " + i.discount) : ""}</div>`,
          )
          .join("")
      : data.payments
          .map(
            (p) =>
              `<div style="margin-bottom:${n(0.8 * k)}mm">${row(p.name, p.value)}${p.detail ? `<div>${escapeHTML(p.detail)}</div>` : ""}</div>`,
          )
          .join("");
  // Quebras normais: as linhas aqui já são blocos.
  return `<div style="${escapeHTML(css.replace("pre-wrap", "normal"))}">${body}</div>`;
}

/**
 * Corpo do comprovante. Itens e pagamentos crescem conforme a venda; o que está
 * abaixo deles no desenho é empurrado para baixo, mantendo as distâncias.
 */
export function layoutHTML(
  layout: ReceiptLayout,
  data: ReceiptData,
  width: number,
) {
  const k = width / layout.width;
  const els = layout.elements.some((e) => e.type === "legal")
    ? layout.elements
    : [...layout.elements, legalElement(layout)];
  const grow = els
    .filter((e) => GROWS.includes(e.type))
    .sort((a, b) => a.y - b.y);
  const fixed = els.filter((e) => !GROWS.includes(e.type));
  let html = data.banners
    .map(
      (b) =>
        `<div style="font:700 9pt Arial,sans-serif;text-align:center;margin-bottom:1mm">${escapeHTML(b)}</div>`,
    )
    .join("");
  let top = 0, // onde começa a faixa atual, no desenho
    from = -1; // só entram elementos abaixo do início do bloco anterior
  for (const g of [...grow, null]) {
    const band = fixed.filter((e) => e.y > from && (!g || e.y <= g.y));
    const place = (e: LayoutElement) => Math.max(0, e.y - top);
    const height = g
      ? Math.max(0, g.y - top)
      : Math.max(0, ...band.map((e) => place(e) + Math.max(e.h, 1)));
    html += `<div style="position:relative;height:${n(height * k)}mm">${band
      .map(
        (e) =>
          `<div style="position:absolute;left:${n(e.x * k)}mm;top:${n(place(e) * k)}mm;width:${n(e.w * k)}mm">${elementHTML(e, data, k)}</div>`,
      )
      .join("")}</div>`;
    if (!g) break;
    html += `<div style="margin-left:${n(g.x * k)}mm;width:${n(g.w * k)}mm">${elementHTML(g, data, k)}</div>`;
    from = g.y;
    top = Math.max(top, g.y + g.h);
  }
  return html;
}

export const bottom = (l: Pick<ReceiptLayout, "elements">) =>
  Math.max(0, ...l.elements.map((e) => e.y + e.h));
export const newElement = (
  type: LayoutElement["type"],
  patch: Partial<LayoutElement> = {},
): LayoutElement => ({
  id: globalThis.crypto.randomUUID(),
  type,
  x: 0,
  y: 0,
  w: 40,
  h: 4,
  text: "",
  size: 8,
  bold: false,
  italic: false,
  align: "left",
  font: "mono",
  dashed: true,
  showCode: false,
  src: "",
  ...patch,
});
const legalElement = (l: ReceiptLayout) =>
  newElement("legal", {
    y: bottom(l) + 2,
    w: l.width,
    align: "center",
  });

/** O modelo padrão, em peças soltas, como ponto de partida para editar. */
export function defaultLayout(width: number): ReceiptLayout {
  const half = width / 2;
  // No papel de 58 mm, as frases compridas só cabem em uma linha um pouco menores.
  const small = width < 60 ? 6.5 : 8;
  let y = 0;
  const elements: LayoutElement[] = [];
  const add = (
    type: LayoutElement["type"],
    h: number,
    patch: Partial<LayoutElement> = {},
    gap = 1.5,
  ) => {
    elements.push(newElement(type, { y, w: width, h, ...patch }));
    y += h + gap;
  };
  const pair = (a: string, b: string, h: number, patch = {}, gap = 0.5) => {
    elements.push(newElement("text", { y, w: half, h, text: a, ...patch }));
    elements.push(
      newElement("text", {
        y,
        x: half,
        w: half,
        h,
        text: b,
        align: "right",
        ...patch,
      }),
    );
    y += h + gap;
  };
  const logo = Math.min(35, width);
  add("logo", 16, { x: (width - logo) / 2, w: logo });
  add("text", 5.5, { text: "{loja}", size: 12, bold: true, align: "center" });
  add("text", 4.6, {
    text: "COMPROVANTE NÃO FISCAL",
    size: 10,
    bold: true,
    align: "center",
  });
  add("text", 11, {
    text: "Venda {venda}\n{data} {hora}\nOperador: {operador}",
  });
  add("line", 0.5);
  add("items", 30);
  add("line", 0.5);
  pair("Bruto", "{subtotal}", 3.7);
  pair("Descontos", "{desconto}", 3.7, {}, 1.5);
  pair("TOTAL", "{total}", 5.5, { size: 12, bold: true }, 1.5);
  add("payments", 8, { size: small });
  add("line", 0.5);
  add("text", 3.7, {
    text: "Pagamento registrado manualmente.",
    size: small,
    align: "center",
  });
  add("legal", 3.7, { align: "center" });
  return { id: globalThis.crypto.randomUUID(), name: "", width, elements };
}
