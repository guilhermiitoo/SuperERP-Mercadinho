// Linhas das exportações CSV (produtos, vendas e movimentos de estoque).
// Compartilhado pelo aplicativo de desktop e pela versão web.
import type { Service } from "./service";
export function exportRows(
  service: Service,
  p: { kind: "products" | "sales" | "stock"; from: string; to: string },
): { headers: string[]; rows: unknown[][] } {
  let headers: string[], rows: any[][];
  if (p.kind === "products") {
    headers = [
      "codigo",
      "barras",
      "nome",
      "categoria",
      "unidade",
      "preco",
      "custo",
      "minimo",
      "ativo",
    ];
    rows = service
      .products()
      .map((x) => [
        x.code,
        x.barcode,
        x.name,
        x.category,
        x.unit,
        (x.price / 100).toFixed(2).replace(".", ","),
        x.cost === null ? "" : (x.cost / 100).toFixed(2).replace(".", ","),
        (x.minimum / 1000).toFixed(3).replace(".", ","),
        x.active ? "sim" : "não",
      ]);
  } else if (p.kind === "sales") {
    headers = [
      "numero",
      "data_utc",
      "operador",
      "bruto_centavos",
      "desconto_centavos",
      "total_centavos",
    ];
    rows = service
      .periodRows("sales", p.from, p.to)
      .map((x) => [
        x.number,
        x.created,
        x.operator_id,
        x.gross,
        x.discount,
        x.total,
      ]);
  } else {
    headers = ["produto", "data_utc", "quantidade_milesimos", "tipo", "motivo"];
    rows = service
      .periodRows("stock_moves", p.from, p.to)
      .map((x) => [
        service.product(x.product_id).name,
        x.created,
        x.quantity,
        x.kind,
        x.reason,
      ]);
  }
  return { headers, rows };
}
