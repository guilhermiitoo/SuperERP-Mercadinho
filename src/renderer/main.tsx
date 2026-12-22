import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutGrid,
  Package,
  Boxes,
  ReceiptText,
  ChartNoAxesCombined,
  Settings as SettingsIcon,
  LockKeyhole,
  ChevronDown,
  ArrowUpFromLine,
  ArrowDownToLine,
  WifiOff,
  CheckCircle2,
} from "lucide-react";
import { Auth, Brand } from "./Auth";
import { POS } from "./POS";
import { Products } from "./Products";
import { History } from "./History";
import { Settings } from "./Settings";
import {
  api,
  Modal,
  ErrorBox,
  useTask,
  AmountDialog,
  Receipt,
  Badge,
} from "./ui";
import { money } from "../shared/contracts";
import { BRAND, BRAND_LOGO } from "../shared/brand";
import "./styles.css";

function App() {
  const [status, setStatus] = useState<any>(null),
    [data, setData] = useState<any>(null),
    [page, setPage] = useState("Caixa"),
    [cashDialog, setCashDialog] = useState(""),
    [closing, setClosing] = useState<any>(null),
    [editing, setEditing] = useState<any>(null),
    [receipt, setReceipt] = useState<any>(null);
  const task = useTask();
  const refresh = async () => {
    const d = await api.call("snapshot", {});
    setData(d);
    document.documentElement.style.setProperty("--primary", d.settings.color);
  };
  const init = async () => {
    const st = await api.call("status", {});
    setStatus(st);
    if (st.user) await refresh();
    else setData(null);
  };
  useEffect(() => {
    task.run(init);
  }, []);
  if (!status)
    return (
      <div className="boot">
        <img src={BRAND_LOGO} alt="" className="boot-logo" />
        <h1>{BRAND.name}</h1>
        <p>Preparando seu balcão…</p>
        <ErrorBox text={task.error} />
      </div>
    );
  if (!status.configured || !data)
    return <Auth status={status} onReady={init} />;
  const nav = [
    ["Caixa", LayoutGrid],
    ["Produtos", Package],
    ["Estoque", Boxes],
    ["Vendas", ReceiptText],
    ...(data.user.role !== "operator"
      ? [
          ["Relatórios", ChartNoAxesCombined],
          ["Configurações", SettingsIcon],
        ]
      : []),
  ] as const;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand logo={data.settings.logo} />
        <div className="store-label">
          SEU ESTABELECIMENTO<strong>{data.settings.name}</strong>
        </div>
        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name as string}
              className={page === name ? "active" : ""}
              onClick={() => setPage(name as string)}
            >
              <Icon size={19} />
              {name as string}
              {name === "Caixa" && <span className="nav-dot" />}
            </button>
          ))}
        </nav>
        {page === "Caixa" && (
          <div id="pos-lookup-slot" className="sidebar-tools" />
        )}
        <div className="sidebar-bottom">
          <div className="offline">
            <WifiOff size={17} />
            <span>
              Funciona sem internet<small>Dados neste computador</small>
            </span>
          </div>
          <button
            className="user-menu"
            onClick={() =>
              task.run(async () => {
                await api.call("logout", {});
                setData(null);
                await init();
              })
            }
          >
            <span className="avatar">{data.user.name[0]}</span>
            <span>
              <strong>{data.user.name}</strong>
              <small>
                {
                  (
                    {
                      owner: "Proprietário",
                      manager: "Gerente",
                      operator: "Operador",
                    } as any
                  )[data.user.role]
                }
              </small>
            </span>
            <LockKeyhole size={17} />
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            {data.demo ? (
              <Badge tone="amber">DEMONSTRAÇÃO · DADOS SEPARADOS</Badge>
            ) : (
              <>
                <span className="live-dot" />
                Operação local
              </>
            )}
          </span>
          <div>
            <span className={"cash-indicator " + (!data.cash ? "closed" : "")}>
              <i />
              {data.cash ? "Caixa aberto" : "Caixa fechado"}
            </span>
            {data.cash ? (
              <>
                <button onClick={() => setCashDialog("close")}>
                  Fechar caixa
                </button>
                {data.user.role !== "operator" && (
                  <>
                    <button
                      title="Reforço de dinheiro"
                      onClick={() => setCashDialog("supply")}
                    >
                      <ArrowDownToLine size={15} />
                      Reforço
                    </button>
                    <button
                      title="Sangria"
                      onClick={() => setCashDialog("withdraw")}
                    >
                      <ArrowUpFromLine size={15} />
                      Sangria
                    </button>
                  </>
                )}
              </>
            ) : (
              <button onClick={() => setCashDialog("open")}>Abrir caixa</button>
            )}
          </div>
        </header>
        {data.demo && (
          <div className="demo-strip">
            Ambiente de demonstração. Nenhum dado daqui pertence à operação
            real.
          </div>
        )}
        <main>
          <ErrorBox text={task.error} />
          {data.backupWarning && (
            <div className="alert warning">{data.backupWarning}</div>
          )}
          {data.dataFile &&
            (data.excel?.error || data.backup?.externalError) && (
              <div className="alert warning">
                {data.excel?.error || data.backup.externalError}
              </div>
            )}
          {page === "Caixa" && (
            <POS
              key={data.user.id}
              data={data}
              refresh={refresh}
              onOpenCash={() => setCashDialog("open")}
              onNewProduct={() => {
                setPage("Produtos");
                setEditing("new");
              }}
            />
          )}
          {["Produtos", "Estoque"].includes(page) && (
            <Products
              data={data}
              refresh={refresh}
              stock={page === "Estoque"}
              editing={editing}
              setEditing={setEditing}
            />
          )}{" "}
          {["Vendas", "Relatórios"].includes(page) && (
            <History
              key={page}
              data={data}
              refresh={refresh}
              reports={page === "Relatórios"}
            />
          )}{" "}
          {page === "Configurações" && (
            <Settings data={data} refresh={refresh} onRestored={init} />
          )}
        </main>
        <footer className="statusbar">
          <span>SuperERP 0.2.1 · {data.settings.timezone}</span>
          <span>Pagamentos manuais · Comprovantes não fiscais</span>
        </footer>
      </div>
      {cashDialog && (
        <AmountDialog
          title={
            (
              {
                open: "Abrir caixa",
                close: "Fechar caixa",
                supply: "Reforçar dinheiro",
                withdraw: "Retirar dinheiro · sangria",
              } as any
            )[cashDialog]
          }
          subtitle={
            cashDialog === "close"
              ? "Conte o dinheiro da gaveta antes de consultar a diferença."
              : cashDialog === "open"
                ? "Informe o fundo inicial em dinheiro."
                : "A movimentação ficará registrada com seu usuário."
          }
          reason={["supply", "withdraw"].includes(cashDialog)}
          onClose={() => setCashDialog("")}
          onConfirm={async (amount, reason) => {
            if (cashDialog === "open") await api.call("openCash", { amount });
            else if (cashDialog === "close")
              setClosing(await api.call("closeCash", { counted: amount }));
            else
              await api.call("cashMove", {
                kind: cashDialog as any,
                amount,
                reason,
              });
            await refresh();
          }}
        />
      )}
      {closing && (
        <Modal
          title="Caixa encerrado"
          subtitle="O fechamento foi registrado e preservado."
          onClose={() => setClosing(null)}
        >
          <div className="closing-icon">
            <CheckCircle2 size={42} />
          </div>
          <div className="summary-line">
            <span>Esperado em dinheiro</span>
            <b>{money(closing.expected)}</b>
          </div>
          <div className="summary-line">
            <span>Dinheiro contado</span>
            <b>{money(closing.counted)}</b>
          </div>
          <div className="total-row">
            <span>Diferença</span>
            <strong className={closing.difference ? "warn" : ""}>
              {money(closing.difference)}
            </strong>
          </div>
          <p className="muted">
            Pix e cartões não entram no saldo da gaveta. Os totais aparecem no
            comprovante.
          </p>
          <footer>
            <button
              className="primary"
              onClick={() => {
                setReceipt({ kind: "cash", id: closing.id });
                setClosing(null);
              }}
            >
              Ver fechamento
            </button>
          </footer>
        </Modal>
      )}
      {receipt && <Receipt {...receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
