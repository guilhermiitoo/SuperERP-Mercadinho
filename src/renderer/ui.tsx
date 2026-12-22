import React, { useState } from "react";
import { X, LoaderCircle } from "lucide-react";
import { decimal, money } from "../shared/contracts";
import type { ReceiptLayout } from "../shared/receipt-layout";
export const api = window.erp;
export const methods: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix · manual",
  debit: "Débito · maquininha",
  credit: "Crédito · maquininha",
};
export const br = (c: number, scale = 100) =>
  (c / scale).toFixed(scale === 100 ? 2 : 3).replace(".", ",");
export function Field({
  label,
  children,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children ?? <input {...props} />}
    </label>
  );
}
export function Select({
  label,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <select {...props}>{children}</select>
    </label>
  );
}
export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = React.useRef<HTMLElement>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    const focusable = () =>
      Array.from(
        el.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),iframe,[tabindex="0"]',
        ),
      );
    if (!el.contains(document.activeElement)) focusable()[0]?.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
      if (e.key === "Tab") {
        const all = focusable();
        const first = all[0],
          last = all[all.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    el.addEventListener("keydown", handler);
    return () => {
      el.removeEventListener("keydown", handler);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={ref}
        className={"modal " + (wide ? "wide" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header>
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon" onClick={onClose} aria-label="Fechar">
            <X size={20} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}
export function Badge({
  children,
  tone = "",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={"badge " + tone}>{children}</span>;
}
export function useTask() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}
export function ErrorBox({ text }: { text: string }) {
  return text ? (
    <div className="alert error" role="alert">
      {text}
    </div>
  ) : null;
}
export function Submit({
  busy,
  children,
}: {
  busy: boolean;
  children: React.ReactNode;
}) {
  return (
    <button type="submit" className="primary" disabled={busy}>
      {busy && <LoaderCircle size={16} className="spin" />}
      {children}
    </button>
  );
}
export function MoneyInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
}) {
  return (
    <Field
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      inputMode="decimal"
      placeholder="0,00"
    />
  );
}
export function AmountDialog({
  title,
  reason = false,
  onClose,
  onConfirm,
  subtitle,
}: {
  title: string;
  reason?: boolean;
  subtitle?: string;
  onClose: () => void;
  onConfirm: (amount: number, reason: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState(""),
    [why, setWhy] = useState("");
  const task = useTask();
  return (
    <Modal title={title} subtitle={subtitle} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          task.run(async () => {
            await onConfirm(decimal(amount), why);
            onClose();
          });
        }}
      >
        <MoneyInput label="Valor (R$)" value={amount} onChange={setAmount} />
        {reason && (
          <Field
            label="Motivo"
            value={why}
            required
            onChange={(e) => setWhy(e.target.value)}
          />
        )}
        <ErrorBox text={task.error} />
        <footer>
          <button type="button" onClick={onClose}>
            Voltar
          </button>
          <Submit busy={task.busy}>Confirmar</Submit>
        </footer>
      </form>
    </Modal>
  );
}
export function Receipt({
  kind,
  id,
  layout,
  onClose,
}: {
  kind: "sale" | "cash" | "return" | "test" | "layout";
  id: string;
  layout?: ReceiptLayout;
  onClose: () => void;
}) {
  const [html, setHtml] = useState(""),
    [message, setMessage] = useState("");
  const task = useTask();
  React.useEffect(() => {
    api
      .call("receipt", { kind, id, mode: "preview", layout })
      .then((r) => setHtml(r.html))
      .catch((e) => task.setError(e.message));
  }, [id, kind]);
  const print = (mode: "print" | "pdf") =>
    task.run(async () => {
      const r = await api.call("receipt", { kind, id, mode, layout });
      if (r) setMessage(r.message);
    });
  return (
    <Modal
      title={layout ? "Teste do modelo" : "Comprovante não fiscal"}
      subtitle={
        layout
          ? "Venda de exemplo, só para conferir como fica no papel."
          : "A venda já está salva. Imprimir novamente não gera nova cobrança."
      }
      onClose={onClose}
    >
      <iframe
        title="Prévia do comprovante"
        sandbox="allow-same-origin"
        srcDoc={html}
        className="receipt"
      />
      <ErrorBox text={task.error} />
      {message && <div className="alert success">{message}</div>}
      <footer>
        <button onClick={() => print("pdf")} disabled={task.busy}>
          Salvar PDF
        </button>
        <button
          className="primary"
          onClick={() => print("print")}
          disabled={task.busy}
        >
          Imprimir
        </button>
      </footer>
    </Modal>
  );
}
