import React, { useEffect, useState } from "react";
import { Download, Printer, RotateCcw, Search } from "lucide-react";
import { money, quantity, decimal } from "../shared/contracts";
import { returnedValue } from "../core/math";
import {
  api,
  Field,
  Select,
  Modal,
  Empty,
  Badge,
  ErrorBox,
  Submit,
  useTask,
  br,
  methods,
  Receipt,
} from "./ui";
export function today(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function History({
  data,
  refresh,
  reports = false,
}: {
  data: any;
  refresh: () => Promise<void>;
  reports?: boolean;
}) {
  const date = today(data.settings.timezone);
  const [from, setFrom] = useState(date),
    [to, setTo] = useState(date),
    [search, setSearch] = useState(""),
    [operator, setOperator] = useState(""),
    [method, setMethod] = useState(""),
    [status, setStatus] = useState("all"),
    [result, setResult] = useState<any>(null),
    [sale, setSale] = useState<any>(null),
    [returning, setReturning] = useState<any>(null),
    [receipt, setReceipt] = useState<any>(null);
  const task = useTask();
  const load = async () =>
    setResult(
      await api.call(
        reports ? "report" : "sales",
        reports
          ? { from, to }
          : { from, to, search, operator, method, status: status as any },
      ),
    );
  useEffect(() => {
    setResult(null);
    task.run(load);
  }, [reports]);
  const time = (s: string) =>
    new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: data.settings.timezone,
    }).format(new Date(s));
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {reports ? "VISÃO DA OPERAÇÃO" : "HISTÓRICO PRESERVADO"}
          </span>
          <h1>{reports ? "Relatórios" : "Vendas e devoluções"}</h1>
          <p>
            {reports
              ? "Faturamento, recebimentos e estoque com números claros."
              : "Consulte cada venda e acompanhe suas devoluções."}
          </p>
        </div>
        {data.user.role !== "operator" && (
          <button
            onClick={() =>
              task.run(async () => {
                await api.call("export", { kind: "sales", from, to });
              })
            }
          >
            <Download size={16} />
            Exportar vendas
          </button>
        )}
      </div>
      <form
        className="filter-bar panel"
        onSubmit={(e) => {
          e.preventDefault();
          task.run(load);
        }}
      >
        <Field
          label="De"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Field
          label="Até"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        {!reports && (
          <>
            <Field
              label="Número ou cliente"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Field
              label="Operador"
              value={operator}
              onChange={(e) => setOperator(e.target.value)}
            />
            <Select
              label="Pagamento"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(methods).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            <Select
              label="Situação"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">Todas</option>
              <option value="completed">Concluída</option>
              <option value="partial">Devolução parcial</option>
              <option value="returned">Devolvida</option>
            </Select>
          </>
        )}
        <Submit busy={task.busy}>Consultar</Submit>
      </form>
      <ErrorBox text={task.error} />
      {reports && result && (
        <>
          <div className="stats-row four">
            <div className="stat">
              <span>Vendas brutas</span>
              <strong>{money(result.gross)}</strong>
            </div>
            <div className="stat">
              <span>Descontos</span>
              <strong>{money(result.discount)}</strong>
            </div>
            <div className="stat">
              <span>Devoluções no período</span>
              <strong>{money(result.refund)}</strong>
            </div>
            <div className="stat accent">
              <span>Vendas líquidas</span>
              <strong>{money(result.net)}</strong>
            </div>
          </div>
          <div className="report-grid">
            <section className="panel padded">
              <h2>Resumo do período</h2>
              <div className="summary-line">
                <span>Quantidade de vendas</span>
                <b>{result.count}</b>
              </div>
              <div className="summary-line">
                <span>Ticket médio</span>
                <b>{money(result.ticket)}</b>
              </div>
              <p className="muted">
                Ticket = total das vendas após descontos ÷ quantidade de vendas.
                Devoluções são apresentadas separadamente.
              </p>
              <div className="summary-line">
                <span>Margem bruta estimada</span>
                <b>
                  {result.margin === null
                    ? "Custo incompleto"
                    : money(result.margin)}
                </b>
              </div>
              <p className="muted">
                Custo de referência registrado no momento da venda. Não inclui
                despesas, impostos ou taxas; não representa lucro líquido.{" "}
                {result.missingCosts > 0
                  ? `${result.missingCosts} itens sem custo válido.`
                  : ""}
              </p>
            </section>
            <section className="panel padded">
              <h2>Por forma de pagamento</h2>
              {result.payments.map((r: any) => (
                <div className="report-payment" key={r.method}>
                  <span>{methods[r.method]}</span>
                  <strong>{money(r.sales - r.returns)}</strong>
                  <small>
                    Vendas {money(r.sales)} · Devoluções {money(r.returns)}
                  </small>
                  <div className="bar">
                    <i
                      style={{
                        width: `${Math.max(0, Math.min(100, (r.sales / Math.max(1, result.gross)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </section>
            <section className="panel padded">
              <h2>Produtos mais vendidos</h2>
              <p className="muted">
                Saídas brutas do período, antes das devoluções.
              </p>
              {result.top.slice(0, 10).map((p: any) => (
                <div className="summary-line" key={p.name}>
                  <span>
                    {p.name}
                    <small>
                      {quantity(p.quantity, p.unit)} {p.unit}
                    </small>
                  </span>
                  <b>{money(p.total)}</b>
                </div>
              ))}
              {!result.top.length && (
                <Empty
                  title="Ainda sem vendas"
                  text="Os produtos aparecerão conforme as vendas forem concluídas."
                />
              )}
            </section>
            <section className="panel padded">
              <h2>Estoque para repor</h2>
              {result.low.map((p: any) => (
                <div className="summary-line" key={p.id}>
                  <span>{p.name}</span>
                  <Badge tone="amber">
                    {quantity(p.stock, p.unit)} {p.unit}
                  </Badge>
                </div>
              ))}
              {!result.low.length && (
                <Empty
                  title="Tudo acima do mínimo"
                  text="Nenhum produto precisa de reposição neste momento."
                />
              )}
            </section>
          </div>
          <section className="panel padded section-gap">
            <h2>Fechamentos de caixa</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Fechamento</th>
                    <th>Esperado</th>
                    <th>Contado</th>
                    <th>Diferença</th>
                    <th>Comprovante</th>
                  </tr>
                </thead>
                <tbody>
                  {result.closings.map((c: any) => (
                    <tr key={c.id}>
                      <td>{time(c.closed)}</td>
                      <td>{money(c.expected)}</td>
                      <td>{money(c.counted)}</td>
                      <td className={c.difference ? "warn" : ""}>
                        {money(c.difference)}
                      </td>
                      <td>
                        <button
                          onClick={() => setReceipt({ kind: "cash", id: c.id })}
                        >
                          Visualizar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel padded section-gap">
            <div className="section-heading">
              <h2>Movimentações de estoque</h2>
              <button
                onClick={() =>
                  task.run(async () => {
                    await api.call("export", { kind: "stock", from, to });
                  })
                }
              >
                Exportar movimentos
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Produto</th>
                    <th>Tipo</th>
                    <th>Quantidade</th>
                    <th>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {result.stock.map((m: any) => (
                    <tr key={m.id}>
                      <td>{time(m.created)}</td>
                      <td>{m.name}</td>
                      <td>
                        {{
                          initial: "Saldo inicial",
                          entry: "Entrada",
                          sale: "Venda",
                          return: "Devolução",
                          loss: "Perda",
                          inventory: "Inventário",
                        }[m.kind as string] ?? m.kind}
                      </td>
                      <td>
                        {quantity(m.quantity, m.unit)} {m.unit}
                      </td>
                      <td>{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {!reports && result && (
        <section className="panel">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Venda</th>
                  <th>Data / operador</th>
                  <th>Cliente</th>
                  <th>Pagamento</th>
                  <th>Total</th>
                  <th>Situação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {result.map((s: any) => (
                  <tr key={s.id}>
                    <td>
                      <strong>#{String(s.number).padStart(6, "0")}</strong>
                    </td>
                    <td>
                      {time(s.created)}
                      <small>{s.operator}</small>
                    </td>
                    <td>{s.customer || "Não identificado"}</td>
                    <td>
                      {s.payments
                        .map((p: any) => methods[p.method])
                        .join(" + ")}
                    </td>
                    <td>
                      <strong>{money(s.total)}</strong>
                    </td>
                    <td>
                      <Badge
                        tone={s.status === "completed" ? "green" : "amber"}
                      >
                        {s.status === "completed"
                          ? "Concluída"
                          : s.status === "returned"
                            ? "Devolvida"
                            : "Devolução parcial"}
                      </Badge>
                    </td>
                    <td>
                      <button onClick={() => setSale(s)}>Detalhes</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!result.length && (
            <Empty
              title="Nenhuma venda neste período"
              text="Ajuste as datas ou registre a primeira venda no caixa."
            />
          )}
        </section>
      )}
      {sale && (
        <Modal
          title={`Venda #${String(sale.number).padStart(6, "0")}`}
          subtitle={`${time(sale.created)} · ${sale.operator}`}
          onClose={() => setSale(null)}
          wide
        >
          <table>
            <thead>
              <tr>
                <th>Produto</th>
                <th>Qtd.</th>
                <th>Desconto</th>
                <th>Total</th>
                <th>Devolvido</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((i: any) => (
                <tr key={i.id}>
                  <td>{i.name}</td>
                  <td>
                    {quantity(i.quantity, i.unit)} {i.unit}
                  </td>
                  <td>{money(i.discount)}</td>
                  <td>{money(i.total)}</td>
                  <td>{quantity(i.returned, i.unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Total {money(sale.total)}</h3>
          {sale.payments.map((p: any) => (
            <p key={p.id}>
              {methods[p.method]}: {money(p.applied)}{" "}
              {p.change > 0 ? ` · Troco ${money(p.change)}` : ""}
            </p>
          ))}
          {sale.returns.map((r: any) => (
            <div className="alert info" key={r.id}>
              Devolução {money(r.total)} · {r.reason}
              <button
                onClick={() => {
                  setReceipt({ kind: "return", id: r.id });
                  setSale(null);
                }}
              >
                Comprovante
              </button>
            </div>
          ))}
          <footer>
            {data.user.role !== "operator" && (
              <button
                onClick={() => {
                  setReturning(sale);
                  setSale(null);
                }}
              >
                <RotateCcw size={16} />
                Devolver itens
              </button>
            )}
            <button
              className="primary"
              onClick={() => {
                setReceipt({ kind: "sale", id: sale.id });
                setSale(null);
              }}
            >
              <Printer size={16} />
              Comprovante / segunda via
            </button>
          </footer>
        </Modal>
      )}
      {returning && (
        <ReturnDialog
          sale={returning}
          onClose={() => setReturning(null)}
          onSaved={async (r: any) => {
            setReturning(null);
            await refresh();
            await load();
            setReceipt({ kind: "return", id: r.id });
          }}
        />
      )}
      {receipt && <Receipt {...receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}
function ReturnDialog({
  sale,
  onClose,
  onSaved,
}: {
  sale: any;
  onClose: () => void;
  onSaved: (r: any) => Promise<void>;
}) {
  const [key] = useState(crypto.randomUUID()),
    [quantities, setQuantities] = useState<Record<string, string>>({}),
    [restock, setRestock] = useState<Record<string, boolean>>({}),
    [reason, setReason] = useState(""),
    [method, setMethod] = useState("cash"),
    [confirmed, setConfirmed] = useState(false);
  const task = useTask();
  let refundPreview = 0;
  let previewError = "";
  try {
    for (const item of sale.items) {
      const q = quantities[item.id] ? decimal(quantities[item.id], 1000) : 0;
      if (q > item.quantity - item.returned)
        throw Error("Quantidade excede o saldo devolvível.");
      refundPreview += returnedValue(
        item.total,
        item.quantity,
        item.returned,
        q,
      );
    }
  } catch (e) {
    previewError = (e as Error).message;
  }

  return (
    <Modal
      title="Devolver itens"
      subtitle="O reembolso é feito externamente e registrado no caixa atual."
      onClose={onClose}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task.run(async () => {
            const items = sale.items
              .filter(
                (i: any) =>
                  quantities[i.id] && decimal(quantities[i.id], 1000) > 0,
              )
              .map((i: any) => ({
                itemId: i.id,
                quantity: decimal(quantities[i.id], 1000),
                restock: restock[i.id] !== false,
              }));
            const r = await api.call("returnSale", {
              key,
              saleId: sale.id,
              items,
              reason,
              method: method as any,
              confirmed,
            });
            await onSaved(r);
          });
        }}
      >
        {sale.items
          .filter((i: any) => i.returned < i.quantity)
          .map((i: any) => (
            <div className="return-item" key={i.id}>
              <strong>
                {i.name}
                <small>
                  Disponível: {quantity(i.quantity - i.returned, i.unit)}{" "}
                  {i.unit}
                </small>
              </strong>
              <Field
                label="Quantidade a devolver"
                value={quantities[i.id] ?? ""}
                placeholder="0"
                onChange={(e) =>
                  setQuantities({ ...quantities, [i.id]: e.target.value })
                }
              />
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={restock[i.id] !== false}
                  onChange={(e) =>
                    setRestock({ ...restock, [i.id]: e.target.checked })
                  }
                />
                Retornar ao estoque
              </label>
            </div>
          ))}
        <Field
          label="Motivo da devolução"
          value={reason}
          required
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="payment-total">
          <span>Valor a devolver (com descontos da venda)</span>
          <strong>{money(refundPreview)}</strong>
        </div>
        <ErrorBox text={previewError} />
        <Select
          label="Forma de reembolso"
          value={method}
          onChange={(e) => {
            setMethod(e.target.value);
            setConfirmed(false);
          }}
        >
          {Object.entries(methods).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Confirmei a devolução do dinheiro ou o estorno externo.
        </label>
        <ErrorBox text={task.error} />
        <footer>
          <button type="button" onClick={onClose}>
            Voltar
          </button>
          <Submit busy={task.busy}>Registrar devolução</Submit>
        </footer>
      </form>
    </Modal>
  );
}
