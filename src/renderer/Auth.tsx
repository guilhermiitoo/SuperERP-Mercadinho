// Tela de entrada: entrar, criar a loja, recuperar a senha, criar outro login
// (no mesmo estoque ou num estoque novo) e escolher qual estoque abrir.
import React, { useState } from "react";
import {
  Boxes,
  ChevronLeft,
  LockKeyhole,
  PackagePlus,
  UserPlus,
  Wallet,
} from "lucide-react";
import { api, Badge, ErrorBox, Field, Select, Submit, useTask } from "./ui";
import { BRAND, BRAND_LOGO } from "../shared/brand";

/** Marca da loja: logo + nome. Usa a logo das Configurações, se houver. */
export function Brand({
  logo,
  size = "sidebar",
}: {
  logo?: string;
  size?: "sidebar" | "auth";
}) {
  return (
    <div className={"brand brand-" + size}>
      <img src={logo || BRAND_LOGO} alt="" className="brand-logo" />
      <div>
        {BRAND.name}
        <small>SUPERERP · CAIXA</small>
      </div>
    </div>
  );
}

type Mode = "login" | "setup" | "recover" | "choose" | "user" | "store";
const TEXTS: Record<Mode, { eyebrow: string; title: string; submit: string }> =
  {
    login: {
      eyebrow: "BOM TER VOCÊ POR AQUI",
      title: "Entrar no mercadinho",
      submit: "Entrar",
    },
    setup: {
      eyebrow: "BEM-VINDO AO SEU NOVO CAIXA",
      title: "Vamos preparar a loja",
      submit: "Criar meu estabelecimento",
    },
    recover: {
      eyebrow: "ESQUECI A SENHA OU O LOGIN",
      title: "Recuperar acesso",
      submit: "Redefinir senha",
    },
    choose: {
      eyebrow: "LOGIN NOVO",
      title: "Qual estoque ele usa?",
      submit: "",
    },
    user: {
      eyebrow: "LOGIN NOVO · MESMO ESTOQUE",
      title: "Quem vai usar?",
      submit: "Criar login",
    },
    store: {
      eyebrow: "LOGIN NOVO · ESTOQUE NOVO",
      title: "Criar estoque novo",
      submit: "Criar estoque e login",
    },
  };

export function Auth({
  status,
  onReady,
}: {
  status: any;
  onReady: () => Promise<void>;
}) {
  const [picked, setMode] = useState<Mode>("login");
  const mode: Mode =
    !status.configured && picked === "login" ? "setup" : picked;
  const [name, setName] = useState(""),
    [person, setPerson] = useState(""),
    [login, setLogin] = useState(""),
    [password, setPassword] = useState(""),
    [timezone, setTimezone] = useState(
      // O fuso do próprio computador.
      () =>
        Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo",
    ),
    [role, setRole] = useState("operator"),
    [key, setKey] = useState(""),
    [recovery, setRecovery] = useState(""),
    [enters, setEnters] = useState(false),
    [saved, setSaved] = useState(false);
  const task = useTask();
  const stores: { id: string; name: string }[] = status.stores ?? [];
  const current = stores.find((s) => s.id === status.store)?.name;
  const go = (next: Mode) => {
    setMode(next);
    setKey("");
    setPassword("");
    task.setError("");
  };
  const submit = () =>
    task.run(async () => {
      if (mode === "login") {
        await api.call("login", { login, password });
        return onReady();
      }
      const r =
        mode === "recover"
          ? await api.call("recover", { key, password })
          : mode === "user"
            ? await api.call("createLogin", {
                authorization: key,
                name: person,
                login,
                password,
                role: role as "owner" | "manager" | "operator",
              })
            : await api.call(mode === "store" ? "createStore" : "setup", {
                name,
                login,
                password,
                timezone,
              });
      if (r.login) setLogin(r.login);
      // Quem cria a loja já fica dentro dela; os outros voltam para entrar.
      setEnters(mode === "setup" || mode === "store");
      setSaved(false);
      setRecovery(r.recovery);
    });
  const newPassword = mode !== "login";
  const { eyebrow, title, submit: action } = TEXTS[mode];
  const intro: Record<Mode, string> = {
    login: "Use sua conta para continuar de onde parou.",
    setup: "Crie a conta do proprietário. Seus dados ficam neste computador.",
    recover: status.installed
      ? "O login e o código de cada pessoa estão na planilha “Logins do sistema”, na pasta Logins."
      : "Digite o código mostrado quando a conta foi criada.",
    choose: "Escolha antes de criar. Depois não dá para juntar dois estoques.",
    user: `Vai usar os mesmos produtos, vendas e caixa de ${current ?? "hoje"}.`,
    store:
      "Começa vazio, com um dono só dele. O estoque atual continua como está.",
  };
  return (
    <div className="auth-layout">
      <section className="auth-story">
        <Brand size="auth" />
        <div>
          <span className="eyebrow">SIMPLES NO BALCÃO. CERTO NOS NÚMEROS.</span>
          <h1>
            Mais tempo para
            <br />o seu mercadinho.
          </h1>
          <p>
            Venda, cuide do estoque e feche o caixa com tudo no lugar. Mesmo sem
            internet.
          </p>
          <div className="story-cards">
            <div>
              <Wallet size={24} />
              <strong>Seu caixa, sob controle</strong>
              <small>Cada centavo tem seu registro.</small>
            </div>
            <div>
              <Boxes size={24} />
              <strong>Estoque sem adivinhação</strong>
              <small>Entradas, saídas e reposições.</small>
            </div>
          </div>
        </div>
        <small>
          Aplicativo local · Sem dependência da internet para vender
        </small>
      </section>
      <section className="auth-form">
        <div className="auth-card">
          {status.demo && <Badge tone="amber">AMBIENTE DE DEMONSTRAÇÃO</Badge>}
          {recovery ? (
            <>
              <h1>Guarde seu código de recuperação</h1>
              <p>
                Se esquecer a senha, é com ele que você cria outra.{" "}
                {status.installed
                  ? "Ele também fica na planilha da pasta Logins, junto do sistema."
                  : "Anote em um local seguro."}
              </p>
              <code className="recovery-key">{recovery}</code>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={saved}
                  onChange={(e) => setSaved(e.target.checked)}
                />
                Guardei o código em local seguro.
              </label>
              <button
                className="primary full"
                disabled={!saved}
                onClick={() =>
                  task.run(async () => {
                    setRecovery("");
                    go("login");
                    await onReady();
                  })
                }
              >
                {enters ? "Começar a usar" : "Voltar para entrar"}
              </button>
              {enters && (
                <p className="muted">
                  Impressora e destino externo de backup podem ser configurados
                  na aba Configurações.
                </p>
              )}
              <ErrorBox text={task.error} />
            </>
          ) : (
            <>
              {!["login", "setup"].includes(mode) && (
                <button
                  className="text-button auth-back"
                  onClick={() =>
                    go(mode === "user" || mode === "store" ? "choose" : "login")
                  }
                >
                  <ChevronLeft size={16} /> Voltar
                </button>
              )}
              <span className="eyebrow">{eyebrow}</span>
              <h1>{title}</h1>
              <p>{intro[mode]}</p>
              {mode === "choose" ? (
                <div className="auth-choices">
                  <button onClick={() => go("user")}>
                    <UserPlus size={22} />
                    <span>
                      <strong>Usar o mesmo estoque</strong>
                      <small>
                        Para mais uma pessoa trabalhar em{" "}
                        {current ?? "sua loja"}. O dono precisa autorizar.
                      </small>
                    </span>
                  </button>
                  <button onClick={() => go("store")}>
                    <PackagePlus size={22} />
                    <span>
                      <strong>Criar um estoque novo</strong>
                      <small>
                        Produtos, vendas, caixa e backup separados, começando do
                        zero.
                      </small>
                    </span>
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                  }}
                >
                  {stores.length > 1 && ["login", "setup"].includes(mode) && (
                    <Select
                      label="Estoque"
                      value={status.store}
                      disabled={task.busy}
                      onChange={(e) => {
                        const id = e.target.value;
                        task.run(async () => {
                          await api.call("useStore", { id });
                          setLogin("");
                          setPassword("");
                          await onReady();
                        });
                      }}
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  )}
                  {(mode === "setup" || mode === "store") && (
                    <Field
                      key={mode}
                      label={
                        mode === "store"
                          ? "Nome do estoque novo"
                          : "Nome do estabelecimento"
                      }
                      placeholder={
                        mode === "store"
                          ? "Ex.: JN Comercial Loja 2"
                          : "Ex.: Mercadinho da Família"
                      }
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      autoFocus
                    />
                  )}
                  {mode === "user" && (
                    <>
                      <Field
                        label="Nome da pessoa"
                        value={person}
                        onChange={(e) => setPerson(e.target.value)}
                        required
                        autoFocus
                      />
                      <Select
                        label="O que ela pode fazer"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                      >
                        <option value="operator">
                          Operador: vende no caixa
                        </option>
                        <option value="manager">
                          Gerente: também cuida de estoque e relatórios
                        </option>
                        <option value="owner">
                          Proprietário: acesso total
                        </option>
                      </Select>
                    </>
                  )}
                  {mode === "recover" ? (
                    <Field
                      label="Código de recuperação"
                      placeholder="Ex.: 7K3F-9QWD-XM2P-4HTR"
                      autoFocus
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      required
                    />
                  ) : (
                    <Field
                      label={
                        mode === "user" || mode === "store"
                          ? "Login novo"
                          : "Seu login"
                      }
                      autoComplete={mode === "login" ? "username" : "off"}
                      value={login}
                      onChange={(e) => setLogin(e.target.value)}
                      required
                    />
                  )}
                  <Field
                    label={
                      mode === "recover"
                        ? "Nova senha"
                        : mode === "user" || mode === "store"
                          ? "Senha (mínimo 8 caracteres)"
                          : "Senha"
                    }
                    type="password"
                    autoComplete={
                      newPassword ? "new-password" : "current-password"
                    }
                    value={password}
                    minLength={newPassword ? 8 : undefined}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  {(mode === "setup" || mode === "store") && (
                    <Field
                      label="Fuso horário"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    />
                  )}
                  {mode === "user" && (
                    <Field
                      label="Senha ou código de recuperação do dono"
                      type="password"
                      autoComplete="off"
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      required
                    />
                  )}
                  <ErrorBox text={task.error} />
                  <Submit busy={task.busy}>{action}</Submit>
                </form>
              )}
              {mode === "login" && (
                <div className="auth-links">
                  <button className="text-button" onClick={() => go("recover")}>
                    Esqueci a senha ou o login
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      setLogin("");
                      go("choose");
                    }}
                  >
                    Criar login novo
                  </button>
                </div>
              )}
              {["login", "setup"].includes(mode) &&
                (!status.installed || status.demo) && (
                  <button
                    className="text-button auth-mode"
                    onClick={() =>
                      task.run(async () => {
                        await api.call("switchMode", { demo: !status.demo });
                      })
                    }
                  >
                    {status.demo
                      ? "Voltar ao ambiente real"
                      : "Experimentar demonstração separada"}
                  </button>
                )}
              <div className="auth-note">
                <LockKeyhole size={18} />
                <span>
                  {mode === "login"
                    ? "Bloqueie a sessão quando se afastar do caixa."
                    : "Cada pessoa com o próprio login. Não compartilhe senhas."}
                </span>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
