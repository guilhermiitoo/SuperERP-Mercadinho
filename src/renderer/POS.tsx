import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Search,
  ShoppingBasket,
  Plus,
  Minus,
  Trash2,
  Pause,
  Play,
  ArrowRight,
  ScanBarcode,
  CheckCircle2,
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
    [category, setCategory] = useState("Todos"),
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
  const categories = [
    "Todos",
    ...new Set<string>(
      data.products
        .filter((p: Product) => p.active)
        .map((p: Product) => p.category),
    ),
  ];
  const products = data.products.filter(
    (p: Product) =>
      p.active &&
      (category === "Todos" || p.category === category) &&
      `${p.name} ${p.code} ${p.barcode}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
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
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">FRENTE DE CAIXA</span>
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
        <section className="catalog panel">
          <div className="search-box">
            <ScanBarcode size={23} />
            <input
              ref={input}
              autoFocus
              aria-label="Pesquisar produto ou ler código"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  const p = data.products.find(
                    (p: Product) =>
                      p.active && (p.barcode === search || p.code === search),
                  );
                  if (p) pick(p);
                  else if (products.length === 1) pick(products[0]);
                  else
                    setNotice(
                      products.length
                        ? "Selecione um dos produtos encontrados."
                        : "Código não encontrado. Confira a leitura ou cadastre o produto.",
                    );
                }
              }}
              placeholder="Leia o código de barras ou busque um produto"
            />
            <kbd>F2</kbd>
          </div>
          <div className="categories">
            {categories.map((c) => (
              <button
                key={c}
                className={category === c ? "selected" : ""}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="catalog-meta">
            <span>{products.length} produtos disponíveis</span>
            <span>Preços em reais</span>
          </div>
          <div className="product-grid">
            {products.map((p: Product) => (
              <button
                key={p.id}
                className="product-card"
                disabled={task.busy}
                onClick={() => pick(p)}
              >
                <div
                  className={
                    "product-symbol " + (p.stock <= p.minimum ? "low" : "")
                  }
                >
                  <ShoppingBasket size={24} />
                </div>
                <small>
                  {p.category} · {p.code}
                </small>
                <strong>{p.name}</strong>
                <div className="product-bottom">
                  <b>
                    {money(p.price)}
                    <small>/{p.unit.toLowerCase()}</small>
                  </b>
                  <span className="add-dot">
                    <Plus size={16} />
                  </span>
                </div>
                <span
                  className={
                    "stock-caption " + (p.stock <= p.minimum ? "warn" : "")
                  }
                >
                  {quantity(p.stock, p.unit)} {p.unit.toLowerCase()} em estoque
                </span>
              </button>
            ))}
          </div>
          {!products.length && (
            <>
              <Empty
                title="Nenhum produto encontrado"
                text="Confira o código ou pesquise por outro nome."
              />
              {canManage && (
                <button onClick={onNewProduct}>Cadastrar produto</button>
              )}
            </>
          )}
          <div className="catalog-footer">
            <ScanBarcode size={16} /> Leitor USB em modo teclado: leia e
            pressione Enter.
          </div>
        </section>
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
          <div className="cart-items">
            {!draft.items.length ? (
              <Empty
                title="Sua próxima venda começa aqui"
                text="Leia um código ou toque em um produto ao lado."
              />
            ) : (
              draft.items.map((line, i) => {
                const p = data.products.find(
                  (p: Product) => p.id === line.productId,
                );
                return (
                  <div className="cart-item" key={line.productId}>
                    <div className="cart-item-title">
                      <div>
                        <strong>{p?.name ?? "Produto indisponível"}</strong>
                        <small>
                          {money(line.price)} / {p?.unit?.toLowerCase()}{" "}
                          {line.discount
                            ? `· desconto ${money(line.discount)}`
                            : ""}
                        </small>
                      </div>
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
                    <div className="item-controls">
                      <div className="stepper">
                        <button
                          disabled={task.busy || line.quantity <= 1000}
                          onClick={() =>
                            updateLine(i, { quantity: line.quantity - 1000 })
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
                            updateLine(i, { quantity: line.quantity + 1000 })
                          }
                          aria-label={"Aumentar " + p?.name}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                      <strong>{money(totals.lines[i].total)}</strong>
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
              })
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
        </section>
      </div>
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
