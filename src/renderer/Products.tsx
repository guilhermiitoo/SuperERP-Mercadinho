import React, { useState } from "react";
import {
  Plus,
  Search,
  Package,
  Upload,
  Download,
  Edit3,
  ArrowDownToLine,
} from "lucide-react";
import {
  type Product,
  money,
  quantity,
  decimal,
  type ProductInput,
} from "../shared/contracts";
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
} from "./ui";
import { Photo, PhotoField } from "./photo";
export function Products({
  data,
  refresh,
  stock = false,
  editing,
  setEditing,
}: {
  data: any;
  refresh: () => Promise<void>;
  stock?: boolean;
  editing: Product | "new" | null;
  setEditing: (p: Product | "new" | null) => void;
}) {
  const [query, setQuery] = useState(""),
    [low, setLow] = useState(false),
    [movement, setMovement] = useState<Product | null>(null),
    [importing, setImporting] = useState(false);
  const task = useTask();
  const manage = data.user.role !== "operator";
  const products = data.products.filter(
    (p: Product) =>
      `${p.code} ${p.barcode} ${p.name}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (!low || p.stock <= p.minimum),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {stock ? "CONTROLE DE MERCADORIAS" : "SEU CATÁLOGO"}
          </span>
          <h1>{stock ? "Estoque em dia" : "Produtos"}</h1>
          <p>
            {stock
              ? "Cada entrada e saída tem uma história."
              : "Preços claros e produtos fáceis de encontrar."}
          </p>
        </div>
        <div className="heading-actions">
          {manage && (
            <>
              <button onClick={() => setImporting(true)}>
                <Upload size={16} />
                Importar CSV
              </button>
              <button
                onClick={() =>
                  task.run(async () => {
                    await api.call("export", {
                      kind: "products",
                      from: "2000-01-01",
                      to: "2099-12-31",
                    });
                  })
                }
              >
                <Download size={16} />
                Exportar
              </button>
              <button className="primary" onClick={() => setEditing("new")}>
                <Plus size={18} />
                Novo produto
              </button>
            </>
          )}
        </div>
      </div>
      <ErrorBox text={task.error} />
      <div className="stats-row">
        <div className="stat">
          <span>Produtos cadastrados</span>
          <strong>{data.products.length}</strong>
        </div>
        <div className="stat">
          <span>Ativos para venda</span>
          <strong>
            {data.products.filter((p: Product) => p.active).length}
          </strong>
        </div>
        <div className="stat">
          <span>Abaixo do mínimo ou no limite</span>
          <strong className="warn">
            {
              data.products.filter(
                (p: Product) => p.active && p.stock <= p.minimum,
              ).length
            }
          </strong>
        </div>
      </div>
      <section className="panel">
        <div className="table-toolbar">
          <div className="search-box compact">
            <Search size={18} />
            <input
              placeholder="Buscar por nome, código ou barras"
              aria-label="Buscar produto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={low}
              onChange={(e) => setLow(e.target.checked)}
            />
            Somente estoque baixo
          </label>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Produto</th>
                <th>Código / barras</th>
                <th>Preço</th>
                {manage && <th>Custo de referência</th>}
                <th>Saldo / mínimo</th>
                <th>Situação</th>
                {manage && <th>Ações</th>}
              </tr>
            </thead>
            <tbody>
              {products.map((p: Product) => (
                <tr key={p.id}>
                  <td>
                    <div className="product-cell">
                      <Photo product={p} placeholder />
                      <div>
                        <strong>{p.name}</strong>
                        <small>
                          {p.category} · {p.unit}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>
                    {p.code}
                    <small>{p.barcode || "Sem código de barras"}</small>
                  </td>
                  <td className="numeric">{money(p.price)}</td>
                  {manage && (
                    <td>{p.cost === null ? "Não informado" : money(p.cost)}</td>
                  )}
                  <td>
                    <strong className={p.stock <= p.minimum ? "warn" : ""}>
                      {quantity(p.stock, p.unit)} {p.unit}
                    </strong>
                    <small>Mín. {quantity(p.minimum, p.unit)}</small>
                  </td>
                  <td>
                    <Badge tone={p.active ? "green" : ""}>
                      {p.active ? "Ativo" : "Inativo"}
                    </Badge>
                  </td>
                  {manage && (
                    <td>
                      <div className="row-actions">
                        <button
                          aria-label={"Editar " + p.name}
                          title="Editar produto"
                          onClick={() => setEditing(p)}
                        >
                          <Edit3 size={15} />
                        </button>
                        <button onClick={() => setMovement(p)}>
                          <ArrowDownToLine size={15} />
                          Movimentar
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!products.length && (
          <Empty
            title="Nenhum produto por aqui"
            text="Cadastre o primeiro produto ou ajuste sua pesquisa."
          />
        )}
      </section>
      {editing && (
        <ProductEditor
          product={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      )}
      {movement && (
        <StockDialog
          product={movement}
          onClose={() => setMovement(null)}
          onSaved={async () => {
            setMovement(null);
            await refresh();
          }}
        />
      )}
      {importing && (
        <ImportDialog onClose={() => setImporting(false)} onSaved={refresh} />
      )}
    </>
  );
}
function ProductEditor({
  product,
  onClose,
  onSaved,
}: {
  product: Product | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [p, setP] = useState({
    code: product?.code ?? "",
    barcode: product?.barcode ?? "",
    name: product?.name ?? "",
    category: product?.category ?? "Mercearia",
    unit: product?.unit ?? "UN",
    price: product ? br(product.price) : "",
    cost: product?.cost != null ? br(product.cost) : "",
    minimum: product ? br(product.minimum, 1000) : "0",
    active: product?.active ?? true,
  });
  const [photo, setPhoto] = useState<string | null | undefined>();
  const task = useTask();
  const field =
    (key: keyof typeof p) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setP({ ...p, [key]: e.target.value });
  return (
    <Modal
      title={product ? "Editar produto" : "Novo produto"}
      subtitle="Cadastre os dados; entradas de estoque são feitas em Movimentar."
      onClose={onClose}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task.run(async () => {
            await api.call("saveProduct", {
              ...p,
              id: product?.id,
              unit: p.unit as "UN" | "KG",
              price: decimal(p.price),
              cost: p.cost ? decimal(p.cost) : null,
              minimum: decimal(p.minimum, 1000),
              photoData: photo,
            });
            await onSaved();
          });
        }}
      >
        <PhotoField product={product} value={photo} onChange={setPhoto} />
        <Field
          label="Nome do produto"
          value={p.name}
          required
          autoFocus
          onChange={field("name")}
        />
        <div className="form-grid">
          <Field
            label="Código interno"
            value={p.code}
            required
            onChange={field("code")}
          />
          <Field
            label="Código de barras (opcional)"
            value={p.barcode}
            onChange={field("barcode")}
          />
          <Field
            label="Categoria"
            value={p.category}
            onChange={field("category")}
          />
          <Select
            label="Unidade de venda"
            value={p.unit}
            onChange={field("unit")}
          >
            <option value="UN">Unidade</option>
            <option value="KG">Quilograma</option>
          </Select>
          <Field
            label="Preço de venda (R$)"
            value={p.price}
            required
            onChange={field("price")}
          />
          <Field
            label="Custo por unidade/kg (opcional)"
            value={p.cost}
            onChange={field("cost")}
          />
          <Field
            label="Estoque mínimo"
            value={p.minimum}
            onChange={field("minimum")}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={p.active}
              onChange={(e) => setP({ ...p, active: e.target.checked })}
            />
            Disponível para venda
          </label>
        </div>
        <ErrorBox text={task.error} />
        <footer>
          <button type="button" onClick={onClose}>
            Voltar
          </button>
          <Submit busy={task.busy}>Salvar produto</Submit>
        </footer>
      </form>
    </Modal>
  );
}
function StockDialog({
  product: p,
  onClose,
  onSaved,
}: {
  product: Product;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [kind, setKind] = useState("entry"),
    [q, setQ] = useState(""),
    [boxes, setBoxes] = useState("1"),
    [cost, setCost] = useState(""),
    [supplier, setSupplier] = useState(""),
    [reason, setReason] = useState(""),
    [preview, setPreview] = useState(false);
  const task = useTask();
  let amount = 0,
    change = 0;
  try {
    amount = decimal(q, 1000);
    change =
      kind === "inventory"
        ? amount - p.stock
        : kind === "loss"
          ? -amount
          : amount * Number(boxes);
  } catch {}
  return (
    <Modal
      title={"Movimentar · " + p.name}
      subtitle={`Saldo atual: ${quantity(p.stock, p.unit)} ${p.unit}`}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task.run(async () => {
            if (!preview) {
              decimal(q, 1000);
              setPreview(true);
              return;
            }
            await api.call("stock", {
              productId: p.id,
              kind: kind as any,
              quantity: decimal(q, 1000),
              boxes: kind === "entry" || kind === "initial" ? Number(boxes) : 1,
              cost: cost ? decimal(cost) : null,
              supplier,
              reason,
              expectedStock: p.stock,
            });
            await onSaved();
          });
        }}
      >
        <Select
          label="Tipo de movimento"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setPreview(false);
          }}
        >
          <option value="entry">Entrada de mercadoria</option>
          <option value="initial">Saldo inicial</option>
          <option value="inventory">Inventário por contagem</option>
          <option value="loss">Perda / descarte</option>
        </Select>
        <div className="form-grid">
          <Field
            label={
              kind === "inventory"
                ? `Quantidade contada (${p.unit})`
                : `Quantidade por caixa / base (${p.unit})`
            }
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPreview(false);
            }}
            required
          />
          {["entry", "initial"].includes(kind) && (
            <Field
              label="Número de caixas (1 para avulso)"
              type="number"
              min="1"
              step="1"
              value={boxes}
              onChange={(e) => {
                setBoxes(e.target.value);
                setPreview(false);
              }}
            />
          )}
        </div>
        {["entry", "initial"].includes(kind) && (
          <>
            <Field
              label={`Custo por ${p.unit === "KG" ? "kg" : "unidade"} (R$), não da caixa`}
              value={cost}
              onChange={(e) => {
                setCost(e.target.value);
                setPreview(false);
              }}
            />
            <Field
              label="Fornecedor (opcional)"
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
            />
          </>
        )}
        <Field
          label="Motivo"
          value={reason}
          required
          onChange={(e) => setReason(e.target.value)}
        />
        {preview && (
          <div className="alert info">
            Movimento:{" "}
            <b>
              {quantity(change, p.unit)} {p.unit}
            </b>
            <br />
            Saldo após confirmação:{" "}
            <b>
              {quantity(p.stock + change, p.unit)} {p.unit}
            </b>
            {cost && (
              <>
                <br />
                Custo de referência informado por {p.unit}: R$ {cost}
              </>
            )}
          </div>
        )}
        <ErrorBox text={task.error} />
        <footer>
          <button type="button" onClick={onClose}>
            Voltar
          </button>
          <Submit busy={task.busy}>
            {preview ? "Confirmar movimento" : "Conferir conversão / diferença"}
          </Submit>
        </footer>
      </form>
    </Modal>
  );
}
function ImportDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [csv, setCSV] = useState(""),
    [mode, setMode] = useState<"create" | "update">("create"),
    [mapping, setMapping] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<any>(null),
    [message, setMessage] = useState("");
  const task = useTask();
  const fields = [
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
  return (
    <Modal
      title="Importar produtos por CSV"
      subtitle="O arquivo não altera estoque. Faça entradas de mercadorias separadamente."
      onClose={onClose}
      wide
    >
      <div className="alert info">
        Modelo (separador ; e números com vírgula):
        <pre>
          codigo;barras;nome;categoria;unidade;preco;custo;minimo;ativo{"\n"}
          001;000001;Arroz 1 kg;Mercearia;UN;7,49;5,80;5;sim
        </pre>
      </div>
      <Field
        label="Arquivo CSV"
        type="file"
        accept=".csv,text/csv"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            setCSV(await f.text());
            setPreview(null);
            setMessage("");
          }
        }}
      />
      <Field label="Ou cole o conteúdo">
        <textarea
          rows={4}
          value={csv}
          onChange={(e) => {
            setCSV(e.target.value);
            setPreview(null);
            setMessage("");
          }}
        />
      </Field>
      <Select
        label="Operação explícita"
        value={mode}
        onChange={(e) => {
          setMode(e.target.value as any);
          setPreview(null);
        }}
      >
        <option value="create">Criar novos produtos</option>
        <option value="update">Atualizar por código interno</option>
      </Select>
      {preview && (
        <>
          <h3>Mapeamento de colunas</h3>
          <div className="form-grid">
            {fields.map((f) => (
              <Select
                label={f}
                key={f}
                value={mapping[f] ?? f}
                onChange={(e) => {
                  setMapping({ ...mapping, [f]: e.target.value });
                  setPreview({ ...preview, stale: true });
                }}
              >
                <option value="">Não importar</option>
                {preview.headers.map((h: string) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </Select>
            ))}
          </div>
          <div
            className={
              "alert " + (preview.errors.length ? "warning" : "success")
            }
          >
            {preview.products.length} válidos de {preview.total} linhas.{" "}
            {preview.stale ? "Atualize a prévia após mapear." : ""}
            {preview.errors.map((s: string) => (
              <p key={s}>{s}</p>
            ))}
          </div>
          <div className="table-wrap preview-table">
            <table>
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Produto</th>
                  <th>Barras</th>
                  <th>Preço</th>
                </tr>
              </thead>
              <tbody>
                {preview.products.slice(0, 30).map((p: ProductInput) => (
                  <tr key={p.code}>
                    <td>{p.code}</td>
                    <td>{p.name}</td>
                    <td>{p.barcode}</td>
                    <td>{money(p.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <ErrorBox text={task.error} />
      {message && <div className="alert success">{message}</div>}
      <footer>
        <button
          disabled={!csv || task.busy}
          onClick={() =>
            task.run(async () => {
              setPreview(
                await api.call("importPreview", { csv, mode, mapping }),
              );
            })
          }
        >
          Validar e visualizar
        </button>
        <button
          className="primary"
          disabled={
            !preview ||
            preview.stale ||
            preview.errors.length > 0 ||
            !preview.products.length ||
            task.busy
          }
          onClick={() =>
            task.run(async () => {
              const r = await api.call("importApply", { csv, mode, mapping });
              setMessage(`${r.count} produtos importados.`);
              setPreview(null);
              await onSaved();
            })
          }
        >
          Confirmar importação
        </button>
      </footer>
    </Modal>
  );
}
