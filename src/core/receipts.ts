import { money, quantity, type Settings } from "../shared/contracts";
import {
  escapeHTML as escape,
  layoutHTML,
  sampleData,
  type ReceiptData,
  type ReceiptLayout,
} from "../shared/receipt-layout";
import { Service } from "./service";
export const methodNames: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix (manual)",
  debit: "Débito (externo)",
  credit: "Crédito (externo)",
};
/** Dados da venda no formato usado pelos modelos do editor. */
export function saleData(s: Service, sale: any, copy: boolean): ReceiptData {
  const cfg = s.settings();
  const at = new Date(sale.created);
  const cash = sale.payments.filter((p: any) => p.method === "cash");
  const sum = (key: string) =>
    cash.reduce((n: number, p: any) => n + p[key], 0);
  return {
    logo: cfg.logo,
    banners: [
      ...(s.demo ? ["DEMONSTRAÇÃO — SEM VALIDADE"] : []),
      ...(copy ? ["SEGUNDA VIA"] : []),
    ],
    fields: {
      loja: cfg.name,
      venda: String(sale.number).padStart(6, "0"),
      data: at.toLocaleDateString("pt-BR", { timeZone: cfg.timezone }),
      hora: at.toLocaleTimeString("pt-BR", {
        timeZone: cfg.timezone,
        hour: "2-digit",
        minute: "2-digit",
      }),
      operador: sale.operator,
      cliente: sale.customer,
      itens: String(sale.items.length),
      subtotal: money(sale.gross),
      desconto: money(sale.discount),
      total: money(sale.total),
      pagamento: [
        ...new Set(sale.payments.map((p: any) => methodNames[p.method])),
      ].join(" + "),
      entregue: money(cash.length ? sum("tendered") : sale.total),
      troco: money(sum("change")),
    },
    items: sale.items.map((i: any) => ({
      code: i.code,
      name: i.name,
      detail: `${quantity(i.quantity, i.unit)} ${i.unit} × ${money(i.price)}`,
      total: money(i.total),
      discount: i.discount ? money(i.discount) : "",
    })),
    payments: sale.payments.map((p: any) => ({
      name: methodNames[p.method],
      value: money(p.applied),
      detail:
        p.method === "cash"
          ? `Entregue ${money(p.tendered)} · Troco ${money(p.change)}`
          : "",
    })),
  };
}
const page = (cfg: Settings, css: string, body: string) =>
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>Comprovante não fiscal</title><style>@page{size:${cfg.paper}mm auto;margin:${cfg.margin}mm}body{width:${Number(cfg.paper) - cfg.margin * 2}mm;box-sizing:border-box;margin:0 auto;padding:4mm 0;color:#111;background:white;${css}</style></head><body>${body}</body></html>`;
export function receiptHTML(
  s: Service,
  kind: string,
  id: string,
  copy = false,
  draft?: ReceiptLayout,
) {
  s.require();
  const cfg = s.settings();
  const printable = Number(cfg.paper) - cfg.margin * 2;
  // Teste de um modelo do editor, com uma venda de exemplo.
  if (kind === "layout") {
    if (!draft) throw Error("Modelo não informado.");
    const data = sampleData(cfg.name, cfg.logo);
    data.banners = ["TESTE — NÃO É UMA VENDA"];
    return page(cfg, "}", layoutHTML(draft, data, printable));
  }
  const date = (v: string) =>
    new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: cfg.timezone,
    }).format(new Date(v));
  let body = "";
  if (kind === "sale") {
    const sale = s.sale(id);
    const { active, items } = s.layouts();
    const layout = active && items.find((l) => l.id === active);
    if (layout)
      return page(
        cfg,
        "}",
        layoutHTML(layout, saleData(s, sale, copy), printable),
      );
    body =
      `<p>Venda ${String(sale.number).padStart(6, "0")}<br>${date(sale.created)}<br>Operador: ${escape(sale.operator)}</p>` +
      sale.items
        .map(
          (i: any) =>
            `<p>${escape(i.name)}<br>${quantity(i.quantity, i.unit)} ${i.unit} × ${money(i.price)} <b>${money(i.total)}</b>${i.discount ? `<br>Desconto: ${money(i.discount)}` : ""}</p>`,
        )
        .join("") +
      `<hr><p>Bruto <b>${money(sale.gross)}</b><br>Descontos <b>${money(sale.discount)}</b></p><h2>TOTAL ${money(sale.total)}</h2>` +
      sale.payments
        .map(
          (p: any) =>
            `<p>${methodNames[p.method]} <b>${money(p.applied)}</b>${p.method === "cash" ? `<br>Entregue ${money(p.tendered)} · Troco ${money(p.change)}` : ""}</p>`,
        )
        .join("");
  } else if (kind === "cash") {
    const c = s.cashSummary(id);
    body =
      `<h2>Fechamento de caixa</h2><p>${date(c.closed)}</p><p>Fundo inicial: ${money(c.opening)}<br>Esperado: ${money(c.expected)}<br>Contado: ${money(c.counted)}<br>Diferença: ${money(c.difference)}</p>` +
      c.payments
        .map((p: any) => `<p>${methodNames[p.method]}: ${money(p.amount)}</p>`)
        .join("") +
      c.returns
        .map(
          (p: any) =>
            `<p>Devolvido · ${methodNames[p.method]}: ${money(p.amount)}</p>`,
        )
        .join("");
  } else if (kind === "return") {
    const r = s.get(
      "SELECT r.*,u.name AS operator FROM returns r JOIN users u ON u.id=r.operator_id WHERE r.id=?",
      id,
    );
    if (!r) throw Error("Devolução não encontrada.");
    body =
      `<h2>Resumo de devolução</h2><p>${date(r.created)}<br>Operador: ${escape(r.operator)}<br>Motivo: ${escape(r.reason)}</p>` +
      s
        .all(
          "SELECT ri.*,i.name,i.unit FROM return_items ri JOIN sale_items i ON i.id=ri.item_id WHERE return_id=?",
          id,
        )
        .map(
          (i) =>
            `<p>${escape(i.name)}<br>${quantity(i.quantity, i.unit)} ${i.unit} · ${money(i.total)}<br>${i.restock ? "Retorno ao estoque" : "Descarte / sem retorno ao estoque"}</p>`,
        )
        .join("") +
      `<h2>Devolvido ${money(r.total)}</h2><p>${methodNames[r.method]} · confirmado manualmente</p>`;
  } else
    body =
      "<h2>TESTE DE IMPRESSÃO</h2><p>0123456789<br>Á É Í Ó Ú · ç ã ê</p><p>Este teste não registra venda.</p>";
  return page(
    cfg,
    "font:11px monospace}h1{font-size:16px}h2{font-size:13px}h1,h2,footer{text-align:center}p{line-height:1.6;overflow-wrap:anywhere}b{float:right}hr{border:0;border-top:1px dashed #444}footer{margin-top:20px}",
    `${cfg.logo ? `<div style="text-align:center"><img alt="Logo" src="${cfg.logo}" style="max-width:35mm;max-height:20mm"></div>` : ""}<h1>${escape(cfg.name)}</h1><h2>COMPROVANTE NÃO FISCAL</h2>${s.demo ? "<h2>DEMONSTRAÇÃO — SEM VALIDADE</h2>" : ""}${copy ? "<h2>SEGUNDA VIA</h2>" : ""}${body}<hr><footer>Pagamento registrado manualmente.<br>Não é documento fiscal.</footer>`,
  );
}
