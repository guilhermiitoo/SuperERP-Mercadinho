import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Pause,
  Play,
  ArrowRight,
  ScanBarcode,
  CheckCircle2,
  X,
} from "lucide-react";
import {
  money,
  quantity,
  decimal,
  type Draft,
  type Product,
  type Payment,
} from "../shared/contracts";
import { calculate, productAmount } from "../core/math";
import {
  api,
  Field,
  Select,
  Modal,
  Empty,
  ErrorBox,
  Submit,
  useTask,
  br,
  methods,
  Receipt,
  Badge,
} from "./ui";
import { Photo } from "./photo";
const newDraft = (): Draft => ({
  id: crypto.randomUUID(),
  items: [],
  discount: 0,
  customer: "",
  status: "active",
});
export function POS({
  data,
  refresh,
  onOpenCash,
  onNewProduct,
}: {
  data: any;
  refresh: () => Promise<void>;
  onOpenCash: () => void;
  onNewProduct: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(
    () => data.drafts.find((d: Draft) => d.status === "active") ?? newDraft(),
  );
  const [search, setSearch] = useState(""),
    [lookup, setLookup] = useState(""),
    [slot, setSlot] = useState<HTMLElement | null>(null),
    [payment, setPayment] = useState(false),
    [weight, setWeight] = useState<Product | null>(null),
    [qty, setQty] = useState("1,000"),
    [resume, setResume] = useState(false),
    [discount, setDiscount] = useState(false),
    [discountValue, setDiscountValue] = useState(""),
    [receipt, setReceipt] = useState(""),
    [notice, setNotice] = useState(""),
    [customer, setCustomer] = useState(draft.customer);
  const task = useTask(),
    input = useRef<HTMLInputElement>(null);
  const totals = calculate(draft.items, draft.discount);
  const canManage = data.user.role !== "operator";
  const matches = (text: string) => {
    const q = text.trim().toLowerCase();
    return data.products.filter(
      (p: Product) =>
        p.active &&
        `${p.name} ${p.code} ${p.barcode}`.toLowerCase().includes(q),
    );
  };
  useEffect(() => setSlot(document.getElementById("pos-lookup-slot")), []);
  const persist = async (d: Draft) => {
    await api.call("saveDraft", d);
    setDraft(d);
    await refresh();
  };
  const add = async (p: Product, q = 1000) => {
    if (!data.cash) throw Error("Abra o caixa para iniciar uma venda.");
    const old = draft.items.findIndex((i) => i.productId === p.id);
    const items = draft.items.map((i) => ({ ...i }));
    if (old >= 0) items[old].quantity += q;
    else
      items.push({ productId: p.id, quantity: q, price: p.price, discount: 0 });
    await persist({ ...draft, items });
    setSearch("");
    setNotice("");
    input.current?.focus();
  };
  const pick = (p: Product) =>
    p.unit === "KG" ? (setWeight(p), setQty("1,000")) : task.run(() => add(p));
  const checkout = () => {
    if (draft.items.length && data.cash) setPayment(true);
  };
  useLayoutEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === "F2") {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "F4") {
        e.preventDefault();
        checkout();
      }
      if (e.key === "F8") {
        e.preventDefault();
        setResume(true);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  });
  const updateLine = (index: number, patch: any) =>
    task.run(async () => {
      const items = draft.items.map((x, i) =>
        i === index ? { ...x, ...patch } : x,
      );
      await persist({ ...draft, items });
    });
  const lookupPanel = (
    <ProductLookup
      query={lookup}
      setQuery={setLookup}
      products={
        lookup.trim()
          ? matches(lookup)
          : data.products.filter((p: Product) => p.active && !p.barcode)
      }
      searching={!!lookup.trim()}
      busy={task.busy}
      canManage={canManage}
      onPick={pick}
      onNewProduct={onNewProduct}
    />
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Vamos vender?</h1>
          <p>Seu balcão organizado, uma venda de cada vez.</p>
        </div>
        <div className="heading-actions">
          <button onClick={() => setResume(true)}>
            <Play size={16} />
            Retomar <kbd>F8</kbd>
          </button>
          {!data.cash && (
            <button className="primary" onClick={onOpenCash}>
              Abrir caixa
            </button>
          )}
        </div>
      </div>
      {!data.cash && (
        <div className="alert warning">
          O caixa está fechado. Abra com o fundo inicial para registrar vendas.
        </div>
      )}
      <ErrorBox text={task.error} />
      {notice && <div className="alert warning">{notice}</div>}
      <div className="pos-layout">
        <div className="scan-bar">
          <div className="search-box scan">
            <ScanBarcode size={26} aria-hidden="true" />
            <input
              ref={input}
              autoFocus
              aria-label="Pesquisar produto ou ler código"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                // Digitando um nome, a consulta lateral filtra junto.
                if (/\p{L}/u.test(e.target.value)) setLookup(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const code = search.trim();
                  if (!code) return;
                  const exact = data.products.find(
                    (p: Product) =>
                      p.active && (p.barcode === code || p.code === code),
                  );
                  const found = exact ? [exact] : matches(code);
                  if (found.length === 1) pick(found[0]);
                  else {
                    if (found.length) setLookup(code);
                    setNotice(
                      found.length
                        ? `${found.length} produtos com “${code}”. Escolha na consulta de produtos.`
                        : `Nenhum produto com “${code}”. Confira a leitura ou cadastre o produto.`,
                    );
                  }
                }
              }}
              placeholder="Leia o código de barras ou digite o código ou nome do produto"
            />
            <kbd>F2</kbd>
          </div>
          <p className="scan-hint">
            Leitor USB: leia e pressione Enter. Digitou um nome? Os produtos
            aparecem na consulta de produtos.
          </p>
        </div>
        <section className="cart panel">
          <div className="cart-heading">
            <div>
              <h2>Venda atual</h2>
              <p>
                {draft.items.length}{" "}
                {draft.items.length === 1 ? "item" : "itens"} · salva neste
                computador
              </p>
            </div>
            <Badge tone={data.cash ? "green" : ""}>
              {data.cash ? "Caixa aberto" : "Fechado"}
            </Badge>
          </div>
          <div className="cart-body">
            <div className="cart-items">
              {!draft.items.length ? (
                <Empty
                  title="Sua próxima venda começa aqui"
                  text="Leia um código na barra acima ou escolha um produto na consulta de produtos."
                />
              ) : (
                <>
                  <div className="cart-columns" aria-hidden="true">
                    <span>Produto</span>
                    <span>Quantidade</span>
                    <span>Total</span>
                    <span />
                  </div>
                  {draft.items.map((line, i) => {
                    const p = data.products.find(
                      (p: Product) => p.id === line.productId,
                    );
                    return (
                      <div className="cart-item" key={line.productId}>
                        <div className="cart-line">
                          <div className="cart-product">
                            <Photo product={p} />
                            <div className="cart-item-title">
                              <strong>
                                {p?.name ?? "Produto indisponível"}
                              </strong>
                              <small>
                                {money(line.price)} / {p?.unit?.toLowerCase()}{" "}
                                {line.discount
                                  ? `· desconto ${money(line.discount)}`
                                  : ""}
                              </small>
                            </div>
                          </div>
                          <div className="stepper">
                            <button
                              disabled={task.busy || line.quantity <= 1000}
                              onClick={() =>
                                updateLine(i, {
                                  quantity: line.quantity - 1000,
                                })
                              }
                              aria-label={"Diminuir " + p?.name}
                            >
                              <Minus size={14} />
                            </button>
                            <input
                              aria-label={"Quantidade de " + p?.name}
                              key={line.quantity}
                              defaultValue={br(line.quantity, 1000)}
                              onBlur={(e) => {
                                try {
                                  const q = decimal(e.target.value, 1000);
                                  if (q !== line.quantity)
                                    updateLine(i, { quantity: q });
                                } catch (err) {
                                  task.setError((err as Error).message);
                                }
                              }}
                            />
                            <button
                              disabled={task.busy}
                              onClick={() =>
                                updateLine(i, {
                                  quantity: line.quantity + 1000,
                                })
                              }
                              aria-label={"Aumentar " + p?.name}
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                          <strong className="line-total">
                            {money(totals.lines[i].total)}
                          </strong>
                          <button
                            className="icon danger-text"
                            aria-label={"Remover " + p?.name}
                            disabled={task.busy}
                            onClick={() =>
                              task.run(async () => {
                                await persist({
                                  ...draft,
                                  items: draft.items.filter((_, n) => n !== i),
                                });
                              })
                            }
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                        {canManage && (
                          <details className="item-adjust">
                            <summary>Ajustar preço ou desconto</summary>
                            <div className="form-grid">
                              <Field
                                label="Preço (R$)"
                                key={"p" + line.price}
                                defaultValue={br(line.price)}
                                onBlur={(e) => {
                                  try {
                                    const price = decimal(e.target.value);
                                    if (price !== line.price)
                                      updateLine(i, { price });
                                  } catch (err) {
                                    task.setError((err as Error).message);
                                  }
                                }}
                              />
                              <Field
                                label="Desconto do item (R$)"
                                key={"d" + line.discount}
                                defaultValue={br(line.discount)}
                                onBlur={(e) => {
                                  try {
                                    const v = decimal(e.target.value);
                                    if (v !== line.discount)
                                      updateLine(i, { discount: v });
                                  } catch (err) {
                                    task.setError((err as Error).message);
                                  }
                                }}
                              />
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>
            <div className="cart-summary">
              <Field
                label="Cliente (opcional)"
                placeholder="Venda sem identificação"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                onBlur={() => {
                  if (customer !== draft.customer)
                    task.run(() => persist({ ...draft, customer }));
                }}
              />
              <div className="summary-line">
                <span>Subtotal</span>
                <span>{money(totals.gross)}</span>
              </div>
              <div className="summary-line">
                <button
                  className="text-button"
                  disabled={!canManage || !draft.items.length}
                  onClick={() => {
                    setDiscountValue(br(draft.discount));
                    setDiscount(true);
                  }}
                >
                  Descontos {canManage && "↗"}
                </button>
                <span>− {money(totals.discount)}</span>
              </div>
              <div className="total-row">
                <span>Total a pagar</span>
                <strong>{money(totals.total)}</strong>
              </div>
              <button
                className="primary pay-button"
                disabled={!draft.items.length || !data.cash || task.busy}
                onClick={checkout}
              >
                Receber pagamento <ArrowRight size={18} />
                <kbd>F4</kbd>
              </button>
              <div className="cart-actions">
                <button
                  disabled={!draft.items.length || task.busy}
                  onClick={() =>
                    task.run(async () => {
                      await persist({ ...draft, status: "suspended" });
                      setDraft(newDraft());
                      setCustomer("");
                      setNotice(
                        "Venda suspensa. Retome quando o cliente voltar.",
                      );
                    })
                  }
                >
                  <Pause size={15} />
                  Suspender
                </button>
                <button
                  disabled={!draft.items.length || task.busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Cancelar este rascunho? Nenhum pagamento ou estoque será movimentado.",
                      )
                    )
                      task.run(async () => {
                        await api.call("deleteDraft", {
                          id: draft.id,
                          reason: "Cancelamento pelo operador",
                        });
                        setDraft(newDraft());
                        setCustomer("");
                        await refresh();
                      });
                  }}
                >
                  Cancelar venda
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
      {slot && createPortal(lookupPanel, slot)}
      <div className="lookup-inline">{lookupPanel}</div>
      {weight && (
        <Modal
          title={"Peso · " + weight.name}
          subtitle="Digite o peso manualmente. Sem comunicação com balança."
          onClose={() => setWeight(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              task.run(async () => {
                await add(weight, decimal(qty, 1000));
                setWeight(null);
              });
            }}
          >
            <Field
              label="Quantidade (kg) · até 3 casas decimais"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              autoFocus
            />
            <ErrorBox text={task.error} />
            <footer>
              <Submit busy={task.busy}>Adicionar à venda</Submit>
            </footer>
          </form>
        </Modal>
      )}
      {discount && (
        <Modal
          title="Desconto da venda"
          subtitle="Será rateado entre os itens, sem diferença de centavos."
          onClose={() => setDiscount(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              task.run(async () => {
                await persist({ ...draft, discount: decimal(discountValue) });
                setDiscount(false);
              });
            }}
          >
            <Field
              label="Desconto (R$)"
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
            />
            <ErrorBox text={task.error} />
            <footer>
              <Submit busy={task.busy}>Aplicar desconto</Submit>
            </footer>
          </form>
        </Modal>
      )}
      {resume && (
        <Modal
          title="Retomar venda"
          subtitle="Rascunhos deste operador. Preços atuais serão revalidados."
          onClose={() => setResume(false)}
        >
          {data.drafts
            .filter((d: Draft) => d.id !== draft.id)
            .map((d: Draft) => (
              <button
                className="resume-row"
                key={d.id}
                onClick={() =>
                  task.run(async () => {
                    const changes: string[] = [];
                    const items = d.items.map((i) => {
                      const p = data.products.find(
                        (x: Product) => x.id === i.productId,
                      );
                      if (!p?.active)
                        changes.push(`${p?.name ?? "Produto"} inativo`);
                      if (p && p.price !== i.price)
                        changes.push(`${p.name}: preço atualizado`);
                      if (p && p.stock < i.quantity)
                        changes.push(`${p.name}: estoque insuficiente`);
                      const price = p?.price ?? i.price;
                      const itemDiscount = Math.min(
                        i.discount,
                        productAmount(price, i.quantity),
                      );
                      if (itemDiscount !== i.discount)
                        changes.push(
                          `${p?.name}: desconto limitado ao novo valor`,
                        );
                      return { ...i, price, discount: itemDiscount };
                    });
                    const maximum = calculate(items, 0).total;
                    const saleDiscount = Math.min(d.discount, maximum);
                    if (saleDiscount !== d.discount)
                      changes.push(
                        "Desconto da venda limitado ao novo subtotal",
                      );
                    if (draft.items.length)
                      await api.call("saveDraft", {
                        ...draft,
                        status: "suspended",
                      });
                    await persist({
                      ...d,
                      items,
                      discount: saleDiscount,
                      status: "active",
                    });
                    setCustomer(d.customer);
                    setResume(false);
                    setNotice(
                      changes.length ? changes.join(" · ") : "Venda retomada.",
                    );
                  })
                }
              >
                <span>
                  <strong>{d.customer || "Cliente não identificado"}</strong>
                  <small>
                    {d.items.length} itens ·{" "}
                    {d.status === "suspended" ? "Suspensa" : "Em andamento"}
                  </small>
                </span>
                <b>{money(calculate(d.items, d.discount).total)}</b>
              </button>
            ))}
          {!data.drafts.filter((d: Draft) => d.id !== draft.id).length && (
            <Empty
              title="Nenhuma venda para retomar"
              text="As vendas suspensas aparecerão aqui."
            />
          )}
          <ErrorBox text={task.error} />
        </Modal>
      )}
      {payment && (
        <PaymentModal
          draft={draft}
          total={totals.total}
          canManage={canManage}
          onClose={() => setPayment(false)}
          onComplete={async (sale: any) => {
            setPayment(false);
            setDraft(newDraft());
            setCustomer("");
            await refresh();
            setNotice(
              `Venda ${String(sale.number).padStart(6, "0")} concluída. Pagamento registrado.`,
            );
            setReceipt(sale.id);
            if (data.settings.autoPrint) {
              try {
                await api.call("receipt", {
                  kind: "sale",
                  id: sale.id,
                  mode: "print",
                });
              } catch (e) {
                setNotice((e as Error).message);
              }
            }
          }}
        />
      )}
      {receipt && (
        <Receipt kind="sale" id={receipt} onClose={() => setReceipt("")} />
      )}
    </>
  );
}
function PaymentModal({
  draft,
  total,
  canManage,
  onClose,
  onComplete,
}: {
  draft: Draft;
  total: number;
  canManage: boolean;
  onClose: () => void;
  onComplete: (sale: any) => Promise<void>;
}) {
  const [rows, setRows] = useState([
      { method: "cash", value: br(total), reference: "", confirmed: false },
    ]),
    [reason, setReason] = useState("");
  const task = useTask();
  let paid = 0;
  try {
    paid = rows.reduce((s, r) => s + decimal(r.value), 0);
  } catch {}
  const change = Math.max(0, paid - total);
  const patch = (i: number, p: any) =>
    setRows(rows.map((r, n) => (n === i ? { ...r, ...p } : r)));
  return (
    <Modal
      title="Receber pagamento"
      subtitle="Confira o recebimento antes de finalizar. O sistema não realiza cobranças."
      onClose={() => {
        if (!task.busy) onClose();
      }}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task.run(async () => {
            const payments: Payment[] = rows.map((r) => ({
              method: r.method as Payment["method"],
              amount: decimal(r.value),
              reference: r.reference,
              confirmed: r.confirmed,
            }));
            const sale = await api.call("checkout", {
              draftId: draft.id,
              payments,
              overrideReason: reason,
            });
            await onComplete(sale);
          });
        }}
      >
        <div className="payment-total">
          <span>Total da venda</span>
          <strong>{money(total)}</strong>
        </div>
        {rows.map((r, i) => (
          <div className="payment-row" key={i}>
            <div className="form-grid">
              <Select
                label="Forma de pagamento"
                value={r.method}
                onChange={(e) =>
                  patch(i, { method: e.target.value, confirmed: false })
                }
              >
                {Object.entries(methods).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
              <Field
                label={
                  r.method === "cash"
                    ? "Dinheiro entregue (R$)"
                    : "Valor recebido (R$)"
                }
                value={r.value}
                onChange={(e) => patch(i, { value: e.target.value })}
              />
            </div>
            {r.method !== "cash" && (
              <>
                <Field
                  label="Referência da transação (opcional)"
                  value={r.reference}
                  onChange={(e) => patch(i, { reference: e.target.value })}
                />
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={r.confirmed}
                    onChange={(e) => patch(i, { confirmed: e.target.checked })}
                  />
                  Conferi o recebimento{" "}
                  {r.method === "pix" ? "do Pix" : "na maquininha"}.
                </label>
              </>
            )}
            {rows.length > 1 && (
              <button
                type="button"
                className="text-button danger-text"
                onClick={() => setRows(rows.filter((_, n) => n !== i))}
              >
                Remover pagamento
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setRows([
              ...rows,
              {
                method: "pix",
                value: br(Math.max(0, total - paid)),
                reference: "",
                confirmed: false,
              },
            ])
          }
        >
          + Dividir pagamento
        </button>
        <div className="payment-balance">
          <span>
            Falta receber <b>{money(Math.max(0, total - paid))}</b>
          </span>
          <span>
            Troco em dinheiro <b>{money(change)}</b>
          </span>
        </div>
        {canManage && (
          <details>
            <summary>Autorizar exceção de preço ou estoque</summary>
            <Field
              label="Motivo obrigatório para a exceção"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="muted">
              A autorização fica registrada na auditoria. Saldo negativo não
              gera entrada de estoque.
            </p>
          </details>
        )}
        <ErrorBox text={task.error} />
        <footer>
          <button type="button" disabled={task.busy} onClick={onClose}>
            Voltar
          </button>
          <Submit busy={task.busy}>
            <CheckCircle2 size={18} />
            Confirmar venda
          </Submit>
        </footer>
      </form>
    </Modal>
  );
}

/**
 * Consulta de apoio na barra lateral: procurar pelo nome sem sair do caixa.
 * Sem busca, mostra os pesáveis (frutas, verduras, carnes), que não têm
 * código de barras e costumam ser digitados pelo código interno.
 */
function ProductLookup({
  query,
  setQuery,
  products,
  searching,
  busy,
  canManage,
  onPick,
  onNewProduct,
}: {
  query: string;
  setQuery: (q: string) => void;
  products: Product[];
  searching: boolean;
  busy: boolean;
  canManage: boolean;
  onPick: (p: Product) => void;
  onNewProduct: () => void;
}) {
  const shown = products.slice(0, 80);
  return (
    <section className="lookup" aria-label="Consultar produto">
      <h2>Consultar produto</h2>
      <div className="lookup-search">
        <Search size={15} aria-hidden="true" />
        <input
          type="search"
          aria-label="Procurar produto pelo nome ou código"
          placeholder="Nome ou código"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
          }}
        />
        {query && (
          <button
            type="button"
            className="icon"
            aria-label="Limpar consulta"
            onClick={() => setQuery("")}
          >
            <X size={14} />
          </button>
        )}
      </div>
      <p className="lookup-meta" aria-live="polite">
        {searching
          ? `${products.length} ${products.length === 1 ? "resultado" : "resultados"}`
          : "Pesáveis e itens sem código de barras"}
      </p>
      <ul className="lookup-list">
        {shown.map((p) => {
          const low = p.stock <= p.minimum;
          return (
            <li key={p.id}>
              <button
                type="button"
                className="lookup-card"
                disabled={busy}
                aria-label={`Adicionar ${p.name} à venda`}
                onClick={() => onPick(p)}
              >
                <span className="lookup-name">
                  <Photo product={p} />
                  <strong>{p.name}</strong>
                </span>
                <span className="lookup-row">
                  <span className="lookup-code">Cód. {p.code}</span>
                  <b>
                    {money(p.price)}
                    <small>/{p.unit.toLowerCase()}</small>
                  </b>
                </span>
                {p.barcode && <span className="lookup-ean">{p.barcode}</span>}
                <span className={"lookup-stock" + (low ? " warn" : "")}>
                  {p.stock <= 0
                    ? "Sem estoque"
                    : `${quantity(p.stock, p.unit)} ${p.unit.toLowerCase()} em estoque`}
                </span>
                <Plus size={15} className="lookup-add" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {products.length > shown.length && (
        <p className="lookup-meta">Refine a busca para ver os demais.</p>
      )}
      {searching && !products.length && (
        <div className="lookup-empty">
          <p>Nada encontrado para “{query.trim()}”.</p>
          {canManage && (
            <button type="button" onClick={onNewProduct}>
              Cadastrar produto
            </button>
          )}
        </div>
      )}
    </section>
  );
}
