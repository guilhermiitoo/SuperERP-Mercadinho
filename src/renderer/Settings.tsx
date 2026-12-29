import React, { useEffect, useState } from "react";
import {
  ShieldCheck,
  Database,
  Printer,
  Users,
  FolderOpen,
  Download,
  RotateCcw,
  Plus,
  FileSpreadsheet,
  ReceiptText,
} from "lucide-react";
import type { Settings as BusinessSettings, User } from "../shared/contracts";
import {
  api,
  Field,
  Select,
  Modal,
  ErrorBox,
  Submit,
  useTask,
  Badge,
  Receipt,
} from "./ui";
import { ReceiptEditor } from "./ReceiptEditor";
import { defaultLayout, type ReceiptLayout } from "../shared/receipt-layout";
export function Settings({
  data,
  refresh,
  onRestored,
}: {
  data: any;
  refresh: () => Promise<void>;
  onRestored: () => Promise<void>;
}) {
  const [cfg, setCfg] = useState<BusinessSettings>(data.settings),
    [printers, setPrinters] = useState<any[]>([]),
    [found, setFound] = useState<{ address: string; label: string }[]>([]),
    [searched, setSearched] = useState(false),
    [message, setMessage] = useState(""),
    [user, setUser] = useState<User | "new" | null>(null),
    [test, setTest] = useState(false),
    [audit, setAudit] = useState<any[] | null>(null);
  const task = useTask();
  const owner = data.user.role === "owner";
  useEffect(() => {
    api
      .call("printers", {})
      .then(setPrinters)
      .catch((e) => task.setError(e.message));
  }, []);
  const update = (key: keyof BusinessSettings, value: any) =>
    setCfg({ ...cfg, [key]: value });
  const save = async () => {
    await api.call("saveSettings", cfg);
    await refresh();
    setMessage("Configurações salvas.");
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DO SEU JEITO</span>
          <h1>Configurações</h1>
          <p>Estabelecimento, equipe e segurança dos seus dados.</p>
        </div>
        <Badge tone="green">Operação local</Badge>
      </div>
      <ErrorBox text={task.error} />
      {message && <div className="alert success">{message}</div>}
      <div className="report-grid">
        <form
          className="panel padded"
          onSubmit={(e) => {
            e.preventDefault();
            task.run(save);
          }}
        >
          <h2>Estabelecimento</h2>
          <Field
            label="Nome do mercadinho"
            value={cfg.name}
            disabled={!owner}
            onChange={(e) => update("name", e.target.value)}
          />
          <Field
            label="Fuso horário"
            value={cfg.timezone}
            disabled={!owner}
            onChange={(e) => update("timezone", e.target.value)}
          />
          <Field
            label="Cor principal"
            type="color"
            value={cfg.color}
            disabled={!owner}
            onChange={(e) => update("color", e.target.value)}
          />
          <Field
            label="Logo (PNG/JPEG, até 280 KB)"
            type="file"
            accept="image/png,image/jpeg"
            disabled={!owner}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f)
                task.run(async () => {
                  if (f.size > 280000) throw Error("Logo deve ter até 280 KB.");
                  const value = await new Promise<string>((resolve, reject) => {
                    const r = new FileReader();
                    r.onload = () => resolve(String(r.result));
                    r.onerror = () =>
                      reject(Error("Não foi possível ler o logo."));
                    r.readAsDataURL(f);
                  });
                  update("logo", value);
                });
            }}
          />
          {cfg.logo && (
            <button
              type="button"
              disabled={!owner}
              onClick={() => update("logo", "")}
            >
              Remover logo
            </button>
          )}
          <p className="muted">
            Nenhum CNPJ é necessário nesta etapa. A emissão fiscal será
            configurada na segunda etapa.
          </p>
          {owner && <Submit busy={task.busy}>Salvar configurações</Submit>}
        </form>
        <form
          className="panel padded"
          onSubmit={(e) => {
            e.preventDefault();
            task.run(save);
          }}
        >
          <h2>
            <Printer size={20} /> Impressão
          </h2>
          {data.dataFile && (
            <Select
              label="Como a impressora está ligada"
              value={cfg.connection}
              disabled={!owner}
              onChange={(e) => {
                setCfg({
                  ...cfg,
                  connection: e.target.value as BusinessSettings["connection"],
                  address: "",
                });
                setFound([]);
                setSearched(false);
              }}
            >
              <option value="windows">Instalada no Windows (com driver)</option>
              <option value="network">Direta, por cabo de rede</option>
              <option value="usb">Direta, por USB</option>
            </Select>
          )}
          {cfg.connection !== "windows" && (
            <>
              {cfg.connection === "network" && (
                <Field
                  label="IP da impressora"
                  placeholder="Ex.: 192.168.0.50"
                  value={cfg.address}
                  required
                  disabled={!owner}
                  onChange={(e) => update("address", e.target.value)}
                />
              )}
              {(cfg.connection === "usb" || found.length > 0) && (
                <Select
                  label={
                    cfg.connection === "usb"
                      ? "Impressora USB"
                      : "Encontradas na rede"
                  }
                  value={cfg.address}
                  disabled={!owner}
                  onChange={(e) => update("address", e.target.value)}
                >
                  <option value="">
                    {cfg.connection === "usb"
                      ? "Automática (a que estiver ligada)"
                      : "Escolha"}
                  </option>
                  {cfg.address &&
                    !found.some((f) => f.address === cfg.address) && (
                      <option value={cfg.address}>Salva</option>
                    )}
                  {found.map((f) => (
                    <option key={f.address} value={f.address}>
                      {f.label}
                    </option>
                  ))}
                </Select>
              )}
              {owner && (
                <div className="row-actions">
                  <button
                    type="button"
                    disabled={task.busy}
                    onClick={() =>
                      task.run(async () => {
                        const connection = cfg.connection as "network" | "usb";
                        setFound(
                          await api.call("findPrinters", { connection }),
                        );
                        setSearched(true);
                      })
                    }
                  >
                    {task.busy ? "Procurando…" : "Procurar impressora"}
                  </button>
                </div>
              )}
              <p className="muted" role="status">
                {searched
                  ? found.length
                    ? `${found.length} encontrada(s). Escolha, salve e faça um teste.`
                    : "Nenhuma encontrada. Confira se a impressora está ligada e o cabo."
                  : "Para impressoras térmicas ESC/POS, como a Elgin i8. Não precisa de driver."}
              </p>
            </>
          )}
          {cfg.connection === "windows" && (
            <Select
              label="Impressora instalada"
              value={cfg.printer}
              disabled={!owner}
              onChange={(e) => update("printer", e.target.value)}
            >
              <option value="">Selecionar depois / usar PDF</option>
              {printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.displayName || p.name}
                </option>
              ))}
            </Select>
          )}
          <div className="form-grid">
            <Select
              label="Papel"
              value={cfg.paper}
              disabled={!owner}
              onChange={(e) => update("paper", e.target.value)}
            >
              <option value="80">80 mm</option>
              <option value="58">58 mm</option>
            </Select>
            <Field
              label="Margens (mm)"
              type="number"
              min="0"
              max="10"
              value={cfg.margin}
              disabled={!owner}
              onChange={(e) => update("margin", Number(e.target.value))}
            />
            <Field
              label="Vias (1 a 3)"
              type="number"
              min="1"
              max="3"
              value={cfg.copies}
              disabled={!owner}
              onChange={(e) => update("copies", Number(e.target.value))}
            />
            <label className="checkbox">
              <input
                type="checkbox"
                checked={cfg.autoPrint}
                disabled={!owner}
                onChange={(e) => update("autoPrint", e.target.checked)}
              />
              Imprimir ao concluir venda
            </label>
          </div>
          <div className="row-actions">
            {owner && <Submit busy={task.busy}>Salvar impressão</Submit>}
            <button type="button" onClick={() => setTest(true)}>
              Prévia / teste
            </button>
          </div>
          <p className="muted">
            Somente comprovantes NÃO FISCAIS. O teste usa as configurações
            salvas.
          </p>
        </form>
        <section className="panel padded">
          <h2>
            <Database size={20} /> Backup e restauração
          </h2>
          {data.dataFile ? (
            <p>
              Cada venda é gravada na hora, neste computador. As cópias de
              segurança são automáticas: ao abrir o programa, a cada 2 horas com
              movimento, a cada fechamento de caixa e ao fechar o programa. Todo
              dia, ao abrir, o estoque e o histórico de vendas também são salvos
              em Excel na pasta de backup.
            </p>
          ) : (
            <p>
              Na versão do navegador os dados ficam só neste navegador. Faça
              backup com frequência: o arquivo vai para a pasta Downloads.
            </p>
          )}
          <div className="backup-status">
            <Badge tone={data.backup?.local ? "green" : "amber"}>
              {data.backup?.local
                ? "Cópia local disponível"
                : "Ainda sem cópia"}
            </Badge>
            <p>
              Última local:{" "}
              {data.backup?.local
                ? new Date(data.backup.local).toLocaleString("pt-BR", {
                    timeZone: cfg.timezone,
                  })
                : "Pendente"}
            </p>
            <p>
              Última externa:{" "}
              {data.backup?.external
                ? new Date(data.backup.external).toLocaleString("pt-BR", {
                    timeZone: cfg.timezone,
                  })
                : "Pendente"}
            </p>
            {data.dataFile && (
              <p className="path">Banco de dados: {data.dataFile}</p>
            )}
            {data.dataFile && (
              <p className="path">
                Pasta das cópias:{" "}
                {data.externalFolder || "Nenhuma pasta configurada"}
              </p>
            )}
            <p>
              Último Excel:{" "}
              {data.excel?.at
                ? new Date(data.excel.at).toLocaleString("pt-BR", {
                    timeZone: cfg.timezone,
                  })
                : "Pendente"}
            </p>
            {data.excel?.error && (
              <div className="alert warning">{data.excel.error}</div>
            )}
            {data.backup?.externalError && (
              <div className="alert warning">{data.backup.externalError}</div>
            )}
          </div>
          <div className="row-actions wrap">
            <button
              type="button"
              disabled={task.busy}
              onClick={() =>
                task.run(async () => {
                  const r = await api.call("excel", {});
                  await refresh();
                  if (r.error) throw Error(r.error);
                  setMessage(
                    data.dataFile
                      ? "Estoque e vendas salvos em Excel na pasta de backup."
                      : "Planilhas de estoque e vendas baixadas.",
                  );
                })
              }
            >
              <FileSpreadsheet size={16} />
              Gerar Excel agora
            </button>
            {data.dataFile && (
              <button
                type="button"
                onClick={() =>
                  task.run(async () => {
                    await api.call("openBackupFolder", {});
                  })
                }
              >
                <FolderOpen size={16} />
                Abrir pasta de backup
              </button>
            )}
          </div>
          {owner && (
            <>
              <Field
                label="Retenção de cópias (3 a 90)"
                type="number"
                value={cfg.retention}
                min="3"
                max="90"
                onChange={(e) => update("retention", Number(e.target.value))}
              />
              <div className="row-actions wrap">
                <button
                  onClick={() =>
                    task.run(async () => {
                      await api.call("backupFolder", {});
                      await refresh();
                    })
                  }
                >
                  <FolderOpen size={16} />
                  Escolher destino
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    task.run(async () => {
                      const r = await api.call("backup", {});
                      await refresh();
                      setMessage(
                        r.externalError ||
                          "Backup consistente criado com sucesso.",
                      );
                    })
                  }
                  disabled={task.busy}
                >
                  <Download size={16} />
                  Fazer backup
                </button>
                <button
                  onClick={() =>
                    task.run(async () => {
                      const r = await api.call("restore", {});
                      if (r) await onRestored();
                    })
                  }
                  disabled={task.busy}
                >
                  <RotateCcw size={16} />
                  Restaurar
                </button>
              </div>
              <p className="muted">
                A retenção é o número de cópias guardadas em cada pasta; salve
                as configurações para aplicar. Para guardar também num pendrive,
                use “Escolher destino”. Restaurar exige caixa fechado.
              </p>
            </>
          )}
        </section>
        <section className="panel padded">
          <div className="section-heading">
            <h2>
              <Users size={20} /> Equipe e acessos
            </h2>
            {owner && (
              <button onClick={() => setUser("new")}>
                <Plus size={16} />
                Novo usuário
              </button>
            )}
          </div>
          {owner ? (
            data.users.map((u: User) => (
              <button
                className="user-row"
                key={u.id}
                onClick={() => setUser(u)}
              >
                <span className="avatar">{u.name[0]}</span>
                <span>
                  <strong>{u.name}</strong>
                  <small>{u.login}</small>
                </span>
                <Badge tone={u.active ? "green" : ""}>
                  {
                    {
                      owner: "Proprietário",
                      manager: "Gerente",
                      operator: "Operador",
                    }[u.role]
                  }
                  {!u.active ? " · inativo" : ""}
                </Badge>
              </button>
            ))
          ) : (
            <p>Somente o proprietário administra usuários.</p>
          )}
          <p className="muted">
            Gerentes podem autorizar descontos, estoque e devoluções. Operadores
            registram vendas e abrem/fecham caixa.
          </p>
          <button
            onClick={() =>
              task.run(async () => setAudit(await api.call("audit", {})))
            }
          >
            <ShieldCheck size={16} />
            Consultar auditoria
          </button>
        </section>
      </div>
      {owner && (
        <Layouts
          business={data.settings}
          onError={task.setError}
          onMessage={setMessage}
        />
      )}
      <section className="panel padded section-gap">
        <h2>Integrações · próxima etapa</h2>
        <p>
          NFC-e, Pix automático, maquininha integrada, balança e acesso pela
          rede ainda não estão conectados. Os pagamentos desta versão são
          conferidos e registrados manualmente.
        </p>
      </section>
      {test && <Receipt kind="test" id="" onClose={() => setTest(false)} />}
      {user && (
        <UserDialog
          user={user === "new" ? null : user}
          onClose={() => setUser(null)}
          onSaved={async () => {
            setUser(null);
            await refresh();
          }}
        />
      )}
      {audit && (
        <Modal
          title="Auditoria da operação"
          subtitle="Últimos 500 eventos. O administrador do computador tem acesso ao armazenamento local."
          onClose={() => setAudit(null)}
          wide
        >
          <div className="audit-list">
            {audit.map((a) => (
              <details key={a.id}>
                <summary>
                  {new Date(a.created).toLocaleString("pt-BR", {
                    timeZone: cfg.timezone,
                  })}{" "}
                  · {a.operator || "Sistema"} · {a.action}
                </summary>
                <pre>{JSON.stringify(JSON.parse(a.details), null, 2)}</pre>
              </details>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
/** Modelos do comprovante: escolher qual sai nas vendas e abrir o editor. */
function Layouts({
  business,
  onError,
  onMessage,
}: {
  business: BusinessSettings;
  onError: (text: string) => void;
  onMessage: (text: string) => void;
}) {
  const [saved, setSaved] = useState<{
      active: string;
      items: ReceiptLayout[];
    }>({ active: "", items: [] }),
    [editing, setEditing] = useState<ReceiptLayout | null>(null);
  const load = async () => setSaved(await api.call("layouts", {}));
  useEffect(() => {
    load().catch((e) => onError(e.message));
  }, []);
  const run = (work: () => Promise<unknown>, done = "") => {
    onError("");
    work()
      .then(load)
      .then(() => onMessage(done))
      .catch((e) => onError(e.message));
  };
  const freeName = (base: string) => {
    let name = base;
    for (let i = 2; saved.items.some((l) => l.name === name); i++)
      name = `${base} ${i}`;
    return name;
  };
  const printable = Number(business.paper) - business.margin * 2;
  const row = (id: string, name: string, layout?: ReceiptLayout) => (
    <li key={id} className="layout-row">
      <strong>{name}</strong>
      {saved.active === id ? (
        <Badge tone="green">Em uso</Badge>
      ) : (
        <button
          aria-label={`Usar ${name}`}
          onClick={() =>
            run(
              () => api.call("useLayout", { id }),
              `“${name}” será usado nas próximas vendas.`,
            )
          }
        >
          Usar
        </button>
      )}
      <span className="row-actions">
        {layout && (
          <button
            aria-label={`Editar ${name}`}
            onClick={() => setEditing(layout)}
          >
            Editar
          </button>
        )}
        <button
          aria-label={`Copiar ${name}`}
          onClick={() =>
            setEditing({
              ...(layout ?? defaultLayout(printable)),
              id: crypto.randomUUID(),
              name: freeName(layout ? `${name} (cópia)` : "Meu modelo"),
            })
          }
        >
          {layout ? "Copiar" : "Editar uma cópia"}
        </button>
        {layout && (
          <button
            className="danger-text"
            aria-label={`Excluir ${name}`}
            onClick={() => {
              if (confirm(`Excluir o modelo “${name}”?`))
                run(() => api.call("deleteLayout", { id }), "Modelo excluído.");
            }}
          >
            Excluir
          </button>
        )}
      </span>
    </li>
  );
  return (
    <section className="panel padded section-gap">
      <div className="section-heading">
        <h2>
          <ReceiptText size={20} /> Modelo do comprovante
        </h2>
        <button
          className="primary"
          onClick={() =>
            setEditing({
              ...defaultLayout(printable),
              name: freeName("Meu modelo"),
            })
          }
        >
          <Plus size={16} />
          Criar modelo
        </button>
      </div>
      <p>
        Escolha o que sai impresso em cada venda. Você pode mudar textos,
        posições, letras e imagens, e guardar vários modelos.
      </p>
      <ul className="layout-list">
        {row("", "Modelo padrão")}
        {saved.items.map((l) => row(l.id, l.name, l))}
      </ul>
      {editing && (
        <ReceiptEditor
          initial={editing}
          business={business}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
    </section>
  );
}
function UserDialog({
  user,
  onClose,
  onSaved,
}: {
  user: User | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [u, setU] = useState({
    name: user?.name ?? "",
    login: user?.login ?? "",
    role: user?.role ?? "operator",
    active: user ? !!user.active : true,
    password: "",
  });
  const task = useTask();
  return (
    <Modal title={user ? "Editar usuário" : "Novo usuário"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task.run(async () => {
            await api.call("saveUser", {
              ...u,
              id: user?.id,
              password: u.password || undefined,
            });
            await onSaved();
          });
        }}
      >
        <Field
          label="Nome"
          value={u.name}
          required
          onChange={(e) => setU({ ...u, name: e.target.value })}
        />
        <Field
          label="Login"
          value={u.login}
          required
          onChange={(e) => setU({ ...u, login: e.target.value })}
        />
        <Field
          label={
            user
              ? "Nova senha (em branco mantém a atual)"
              : "Senha (mínimo 8 caracteres)"
          }
          type="password"
          value={u.password}
          required={!user}
          minLength={8}
          onChange={(e) => setU({ ...u, password: e.target.value })}
        />
        <Select
          label="Perfil"
          value={u.role}
          onChange={(e) => setU({ ...u, role: e.target.value as any })}
        >
          <option value="operator">Operador</option>
          <option value="manager">Gerente</option>
          <option value="owner">Proprietário</option>
        </Select>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={u.active}
            onChange={(e) => setU({ ...u, active: e.target.checked })}
          />
          Conta ativa
        </label>
        <ErrorBox text={task.error} />
        <footer>
          <Submit busy={task.busy}>Salvar usuário</Submit>
        </footer>
      </form>
    </Modal>
  );
}
