// Planilhas do backup: estoque, histórico completo de vendas e lista de logins.
// Usadas pelo aplicativo de desktop e pela versão web.
import type { Service } from "./service";
import { buildXLSX, type Sheet } from "./xlsx";
import { productAmount } from "./math";

const METHODS: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  debit: "Débito",
  credit: "Crédito",
};
const MOVES: Record<string, string> = {
  initial: "Saldo inicial",
  entry: "Entrada",
  loss: "Perda / descarte",
  inventory: "Inventário",
  sale: "Venda",
  return: "Devolução",
};
/** Converte a hora gravada (UTC) para a hora da loja, do jeito que o Excel espera. */
function localClock(timezone: string) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const offsets = new Map<string, number>(); // a diferença não muda dentro da hora
  return (iso: string) => {
    const time = Date.parse(iso);
    const key = iso.slice(0, 13);
    let offset = offsets.get(key);
    if (offset === undefined) {
      const p = Object.fromEntries(
        format.formatToParts(time).map((x) => [x.type, Number(x.value)]),
      );
      offset =
        Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) -
        Math.floor(time / 60_000) * 60_000;
      offsets.set(key, offset);
    }
    return new Date(time + offset);
  };
}
const day = (d: Date) =>
  new Date(Math.floor(d.getTime() / 86_400_000) * 86_400_000);
const group = (rows: any[], key: string) => {
  const map = new Map<string, any[]>();
  for (const r of rows) {
    const list = map.get(r[key]);
    if (list) list.push(r);
    else map.set(r[key], [r]);
  }
  return map;
};

export function stockWorkbook(s: Service): Uint8Array {
  const at = localClock(s.settings().timezone);
  // Consulta direta: o backup roda sem ninguém logado e precisa do custo.
  const products = s.all(
    "SELECT p.*,COALESCE((SELECT SUM(quantity) FROM stock_moves m WHERE m.product_id=p.id),0) AS stock FROM products p ORDER BY name",
  );
  const stock: Sheet = {
    name: "Estoque",
    columns: [
      { title: "Código", width: 10, type: "text" },
      { title: "Código de barras", width: 17, type: "text" },
      { title: "Produto", width: 36, type: "text" },
      { title: "Categoria", width: 15, type: "text" },
      { title: "Unidade", width: 10, type: "text" },
      { title: "Estoque atual", width: 14, type: "qty" },
      { title: "Estoque mínimo", width: 16, type: "qty" },
      { title: "Situação", width: 14, type: "text" },
      { title: "Preço de venda", width: 16, type: "money" },
      { title: "Custo", width: 13, type: "money" },
      { title: "Total a preço de venda", width: 23, type: "money" },
      { title: "Total a preço de custo", width: 22, type: "money" },
      { title: "À venda", width: 10, type: "text" },
    ],
    rows: products.map((p) => {
      const have = Math.max(0, p.stock);
      return [
        p.code,
        p.barcode,
        p.name,
        p.category,
        p.unit,
        p.stock,
        p.minimum,
        p.stock <= 0 ? "Sem estoque" : p.stock <= p.minimum ? "Repor" : "OK",
        p.price,
        p.cost,
        have ? productAmount(p.price, have) : 0,
        p.cost === null ? null : have ? productAmount(p.cost, have) : 0,
        p.active ? "Sim" : "Não",
      ];
    }),
  };
  const moves: Sheet = {
    name: "Movimentações",
    columns: [
      { title: "Data", width: 17, type: "datetime" },
      { title: "Código", width: 10, type: "text" },
      { title: "Produto", width: 36, type: "text" },
      { title: "Tipo", width: 17, type: "text" },
      { title: "Quantidade", width: 12, type: "qty" },
      { title: "Unidade", width: 10, type: "text" },
      { title: "Motivo", width: 30, type: "text" },
      { title: "Fornecedor", width: 22, type: "text" },
      { title: "Usuário", width: 18, type: "text" },
    ],
    rows: s
      .all(
        "SELECT m.*,p.code,p.name,p.unit,u.name AS operator FROM stock_moves m JOIN products p ON p.id=m.product_id JOIN users u ON u.id=m.operator_id ORDER BY m.created DESC",
      )
      .map((m) => [
        at(m.created),
        m.code,
        m.name,
        MOVES[m.kind] ?? m.kind,
        m.quantity,
        m.unit,
        m.reason,
        m.supplier,
        m.operator,
      ]),
  };
  return buildXLSX([stock, moves]);
}

export function salesWorkbook(s: Service): Uint8Array {
  const at = localClock(s.settings().timezone);
  const sales = s.all(
    "SELECT s.*,u.name AS operator FROM sales s JOIN users u ON u.id=s.operator_id ORDER BY s.number DESC",
  );
  const returns = s.all(
    "SELECT r.*,s.number,u.name AS operator FROM returns r JOIN sales s ON s.id=r.sale_id JOIN users u ON u.id=r.operator_id ORDER BY r.created DESC",
  );
  const items = s.all(
    "SELECT i.*,s.number,s.created FROM sale_items i JOIN sales s ON s.id=i.sale_id ORDER BY s.number DESC",
  );
  const payments = group(s.all("SELECT * FROM payments"), "sale_id");
  const returnsBySale = group(returns, "sale_id");
  const itemsBySale = group(items, "sale_id");

  const days = new Map<number, any>();
  const dayOf = (iso: string) => {
    const date = day(at(iso));
    let d = days.get(date.getTime());
    if (!d) {
      d = { date, count: 0, gross: 0, discount: 0, total: 0, refund: 0 };
      for (const m of Object.keys(METHODS)) d[m] = 0;
      days.set(date.getTime(), d);
    }
    return d;
  };
  for (const v of sales) {
    const d = dayOf(v.created);
    d.count++;
    d.gross += v.gross;
    d.discount += v.discount;
    d.total += v.total;
    for (const p of payments.get(v.id) ?? []) d[p.method] += p.applied;
  }
  for (const r of returns) dayOf(r.created).refund += r.total;

  return buildXLSX([
    {
      name: "Resumo por dia",
      columns: [
        { title: "Data", width: 12, type: "date" },
        { title: "Vendas", width: 10, type: "int" },
        { title: "Bruto", width: 14, type: "money" },
        { title: "Descontos", width: 13, type: "money" },
        { title: "Vendido", width: 14, type: "money" },
        { title: "Devolvido", width: 13, type: "money" },
        { title: "Líquido", width: 14, type: "money" },
        ...Object.values(METHODS).map((title) => ({
          title,
          width: 14,
          type: "money" as const,
        })),
      ],
      rows: [...days.values()]
        .sort((a, b) => b.date - a.date)
        .map((d) => [
          d.date,
          d.count,
          d.gross,
          d.discount,
          d.total,
          d.refund,
          d.total - d.refund,
          ...Object.keys(METHODS).map((m) => d[m]),
        ]),
    },
    {
      name: "Vendas",
      columns: [
        { title: "Venda", width: 9, type: "int" },
        { title: "Data", width: 17, type: "datetime" },
        { title: "Operador", width: 18, type: "text" },
        { title: "Cliente", width: 24, type: "text" },
        { title: "Itens", width: 8, type: "int" },
        { title: "Bruto", width: 13, type: "money" },
        { title: "Desconto", width: 12, type: "money" },
        { title: "Total", width: 13, type: "money" },
        { title: "Pagamento", width: 24, type: "text" },
        { title: "Devolvido", width: 13, type: "money" },
      ],
      rows: sales.map((v) => [
        v.number,
        at(v.created),
        v.operator,
        v.customer,
        (itemsBySale.get(v.id) ?? []).length,
        v.gross,
        v.discount,
        v.total,
        [
          ...new Set(
            (payments.get(v.id) ?? []).map(
              (p) => METHODS[p.method] ?? p.method,
            ),
          ),
        ].join(" + "),
        (returnsBySale.get(v.id) ?? []).reduce((n, r) => n + r.total, 0) ||
          null,
      ]),
    },
    {
      name: "Itens vendidos",
      columns: [
        { title: "Venda", width: 9, type: "int" },
        { title: "Data", width: 17, type: "datetime" },
        { title: "Código", width: 10, type: "text" },
        { title: "Produto", width: 36, type: "text" },
        { title: "Unidade", width: 10, type: "text" },
        { title: "Quantidade", width: 12, type: "qty" },
        { title: "Preço", width: 12, type: "money" },
        { title: "Desconto", width: 12, type: "money" },
        { title: "Total", width: 13, type: "money" },
      ],
      rows: items.map((i) => [
        i.number,
        at(i.created),
        i.code,
        i.name,
        i.unit,
        i.quantity,
        i.price,
        i.discount,
        i.total,
      ]),
    },
    {
      name: "Devoluções",
      columns: [
        { title: "Data", width: 17, type: "datetime" },
        { title: "Venda", width: 9, type: "int" },
        { title: "Usuário", width: 18, type: "text" },
        { title: "Motivo", width: 32, type: "text" },
        { title: "Reembolso", width: 14, type: "text" },
        { title: "Valor", width: 13, type: "money" },
      ],
      rows: returns.map((r) => [
        at(r.created),
        r.number,
        r.operator,
        r.reason,
        METHODS[r.method] ?? r.method,
        r.total,
      ]),
    },
    {
      name: "Fechamentos de caixa",
      columns: [
        { title: "Abertura", width: 17, type: "datetime" },
        { title: "Fechamento", width: 17, type: "datetime" },
        { title: "Aberto por", width: 18, type: "text" },
        { title: "Fundo inicial", width: 14, type: "money" },
        { title: "Esperado", width: 13, type: "money" },
        { title: "Contado", width: 13, type: "money" },
        { title: "Diferença", width: 13, type: "money" },
      ],
      rows: s
        .all(
          "SELECT c.*,u.name AS operator FROM cash_sessions c JOIN users u ON u.id=c.operator_id WHERE c.closed IS NOT NULL ORDER BY c.opened DESC",
        )
        .map((c) => [
          at(c.opened),
          at(c.closed),
          c.operator,
          c.opening,
          c.expected,
          c.counted,
          c.difference,
        ]),
    },
  ]);
}

/** Quem tem acesso ao sistema. As senhas são guardadas cifradas e não saem daqui. */
export function usersWorkbook(s: Service): Uint8Array {
  const at = localClock(s.settings().timezone);
  const codes = s.recoveryCodes();
  const role: Record<string, string> = {
    owner: "Proprietário",
    manager: "Gerente",
    operator: "Operador",
  };
  return buildXLSX([
    {
      name: "Logins",
      columns: [
        { title: "Nome", width: 26, type: "text" },
        { title: "Login", width: 22, type: "text" },
        { title: "Perfil", width: 16, type: "text" },
        { title: "Situação", width: 12, type: "text" },
        { title: "Último acesso", width: 17, type: "datetime" },
        { title: "Código de recuperação", width: 24, type: "text" },
        { title: "Esqueceu a senha?", width: 74, type: "text" },
      ],
      rows: s
        .all(
          "SELECT u.*,(SELECT MAX(created) FROM audit a WHERE a.action='login' AND a.operator_id=u.id) AS last FROM users u ORDER BY u.active DESC,u.name",
        )
        .map((u) => [
          u.name,
          u.login,
          role[u.role],
          u.active ? "Ativo" : "Inativo",
          u.last ? at(u.last) : null,
          codes[u.id] ?? null,
          u.active
            ? "Na tela de entrada: Esqueci a senha > digite o código e crie outra senha"
            : null,
        ]),
    },
  ]);
}
