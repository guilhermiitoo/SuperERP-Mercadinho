import type { SqlDatabase } from "./schema";
import { hash, matches } from "./passwords";
import {
  schemas,
  type Command,
  type Input,
  type User,
  type Settings,
  type ProductInput,
  type Product,
  type Draft,
} from "../shared/contracts";
import { calculate, payments, returnedValue, productAmount } from "./math";
import { transaction } from "./schema";
import { parseImport } from "./csv";
import type { ReceiptLayout } from "../shared/receipt-layout";
import { BRAND, BRAND_LOGO, LEGACY_COLOR } from "../shared/brand";
const now = () => new Date().toISOString();
const uuid = () => globalThis.crypto.randomUUID();
/** Código como "7K3F-9QWD-XM2P-4HTR", sem letras que se confundem (0/O, 1/I). */
function newCode() {
  const letters = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  return [...globalThis.crypto.getRandomValues(new Uint8Array(16))]
    .map((n, i) => (i && i % 4 === 0 ? "-" : "") + letters[n % 32])
    .join("");
}
const plainCode = (code: string) =>
  code.toUpperCase().replace(/[^0-9A-Z]/g, "");
export class Service {
  user: User | null = null;
  private failures = 0;
  private retryAt = 0;
  constructor(
    public db: SqlDatabase,
    public demo = false,
    private fault?: (stage: string) => void,
  ) {}
  all(sql: string, ...args: any[]): any[] {
    return this.db.prepare(sql).all(...args);
  }
  get(sql: string, ...args: any[]): any {
    return this.db.prepare(sql).get(...args);
  }
  run(sql: string, ...args: any[]) {
    return this.db.prepare(sql).run(...args);
  }
  setting(key: string, fallback: any = null) {
    const row = this.get("SELECT value FROM settings WHERE key=?", key);
    return row ? JSON.parse(row.value) : fallback;
  }
  set(key: string, value: any) {
    this.run(
      "INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      key,
      JSON.stringify(value),
    );
  }
  audit(action: string, entity: string, details: any = {}) {
    this.run(
      "INSERT INTO audit VALUES(?,?,?,?,?,?)",
      uuid(),
      now(),
      this.user?.id ?? null,
      action,
      entity,
      JSON.stringify(details),
    );
  }
  require(permission = "operate") {
    if (!this.user) throw Error("Entre na sua conta.");
    const current = this.get(
      "SELECT active,role FROM users WHERE id=?",
      this.user.id,
    );
    if (!current?.active) {
      this.user = null;
      throw Error("Conta desativada.");
    }
    this.user.role = current.role;
    if (permission === "owner" && this.user.role !== "owner")
      throw Error("Apenas o proprietário pode realizar esta ação.");
    if (permission === "manage" && this.user.role === "operator")
      throw Error("Esta ação exige gerente ou proprietário.");
    return this.user;
  }
  settings(): Settings {
    const fallback = {
      name: "Meu Mercadinho",
      timezone: "America/Manaus",
      color: BRAND.primary,
      printer: "",
      paper: "80",
      margin: 3,
      copies: 1,
      autoPrint: false,
      logo: BRAND_LOGO,
      retention: 60,
    };
    return {
      connection: "windows",
      address: "",
      ...this.setting("business", fallback),
    };
  }
  /**
   * Aplica a identidade da JN Comercial uma única vez em instalações que já
   * existiam: troca o verde padrão antigo pela cor da marca e coloca a logo se
   * não houver nenhuma. Escolhas feitas depois disso pelo proprietário valem.
   */
  applyBrandDefaults() {
    const stored = this.setting("business");
    if (!stored || this.setting("brandVersion") === 1) return false;
    transaction(this.db, () => {
      this.set("business", {
        ...stored,
        color: stored.color === LEGACY_COLOR ? BRAND.primary : stored.color,
        logo: stored.logo || BRAND_LOGO,
      });
      this.set("brandVersion", 1);
    });
    return true;
  }
  /**
   * Código de recuperação de cada pessoa ativa, criado quando falta. A pedido do
   * dono, fica legível para sair na planilha da pasta Logins; a senha, não.
   */
  recoveryCodes(renew?: string): Record<string, string> {
    const old = this.setting("recoveryCodes", {});
    const codes: Record<string, string> = {};
    for (const { id } of this.all("SELECT id FROM users WHERE active=1"))
      codes[id] = (id !== renew && old[id]) || newCode();
    if (JSON.stringify(codes) !== JSON.stringify(old))
      this.set("recoveryCodes", codes);
    return codes;
  }
  private waitTurn() {
    if (Date.now() < this.retryAt)
      throw Error("Muitas tentativas. Aguarde 30 segundos.");
  }
  /** Conta as tentativas de senha ou código: cinco erros seguidos, espera. */
  private attempt(valid: boolean, message: string) {
    if (valid) {
      this.failures = 0;
      return;
    }
    if (++this.failures >= 5) {
      this.retryAt = Date.now() + 30000;
      this.failures = 0;
    }
    throw Error(message);
  }
  /** De quem é o código digitado. Aceita também a chave longa da versão antiga. */
  private codeOwner(key: string) {
    const typed = plainCode(key);
    const id = Object.entries(this.recoveryCodes()).find(
      ([, code]) => plainCode(code) === typed,
    )?.[0];
    if (id) return this.get("SELECT * FROM users WHERE id=?", id);
    const legacy = this.setting("recovery");
    return legacy && matches(key.trim(), legacy)
      ? this.get(
          "SELECT * FROM users WHERE role='owner' AND active=1 ORDER BY rowid LIMIT 1",
        )
      : null;
  }
  /** Modelos de comprovante criados no editor; active "" é o modelo padrão. */
  layouts(): { active: string; items: ReceiptLayout[] } {
    return this.setting("receiptLayouts", { active: "", items: [] });
  }
  products(): Product[] {
    return this.all(
      "SELECT p.*,COALESCE((SELECT SUM(quantity) FROM stock_moves s WHERE s.product_id=p.id),0) AS stock,(SELECT updated FROM product_photos f WHERE f.product_id=p.id) AS photo FROM products p ORDER BY name",
    ).map((p) => ({
      ...p,
      barcode: p.barcode ?? "",
      active: !!p.active,
      photo: p.photo ?? "",
      cost: this.user?.role === "operator" ? null : p.cost,
    }));
  }
  product(id: string) {
    const p = this.get(
      "SELECT p.*,COALESCE((SELECT SUM(quantity) FROM stock_moves s WHERE s.product_id=p.id),0) AS stock FROM products p WHERE id=?",
      id,
    );
    if (!p) throw Error("Produto não encontrado.");
    return p;
  }
  cash() {
    return this.get("SELECT * FROM cash_sessions WHERE closed IS NULL") ?? null;
  }
  needCash() {
    const c = this.cash();
    if (!c) throw Error("Abra o caixa antes desta operação.");
    return c;
  }
  expected(cashId: string) {
    const c = this.get("SELECT opening FROM cash_sessions WHERE id=?", cashId);
    return (
      c.opening +
      this.get(
        "SELECT COALESCE(SUM(amount),0) AS n FROM cash_moves WHERE cash_id=?",
        cashId,
      ).n
    );
  }
  stockMove(
    productId: string,
    quantity: number,
    kind: string,
    origin: string,
    reason: string,
    supplier = "",
  ) {
    this.run(
      "INSERT INTO stock_moves VALUES(?,?,?,?,?,?,?,?,?)",
      uuid(),
      productId,
      quantity,
      kind,
      now(),
      this.user!.id,
      origin,
      reason,
      supplier,
    );
  }
  cashMove(
    cashId: string,
    amount: number,
    kind: string,
    origin: string,
    reason: string,
  ) {
    this.run(
      "INSERT INTO cash_moves VALUES(?,?,?,?,?,?,?,?)",
      uuid(),
      cashId,
      amount,
      kind,
      now(),
      this.user!.id,
      origin,
      reason,
    );
  }
  validateUnit(p: any, q: number) {
    if (p.unit === "UN" && q % 1000 !== 0)
      throw Error(`${p.name}: quantidade de unidades deve ser inteira.`);
  }
  saveProduct(p: ProductInput) {
    this.require("manage");
    const old = p.id ? this.product(p.id) : null;
    const id = p.id ?? uuid();
    if (
      old &&
      old.unit !== p.unit &&
      (this.get("SELECT id FROM stock_moves WHERE product_id=? LIMIT 1", id) ||
        this.get("SELECT id FROM sale_items WHERE product_id=? LIMIT 1", id))
    )
      throw Error("Unidade não pode mudar após movimentações.");
    this.validateUnit(p, p.minimum);
    this.run(
      `INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code,barcode=excluded.barcode,name=excluded.name,category=excluded.category,unit=excluded.unit,price=excluded.price,cost=excluded.cost,minimum=excluded.minimum,active=excluded.active,updated=excluded.updated`,
      id,
      p.code,
      p.barcode || null,
      p.name,
      p.category,
      p.unit,
      p.price,
      p.cost,
      p.minimum,
      Number(p.active),
      old?.created ?? now(),
      now(),
    );
    const { photoData, ...after } = p;
    if (photoData === null)
      this.run("DELETE FROM product_photos WHERE product_id=?", id);
    else if (photoData)
      this.run(
        "INSERT INTO product_photos VALUES(?,?,?) ON CONFLICT(product_id) DO UPDATE SET data=excluded.data,updated=excluded.updated",
        id,
        photoData,
        now(),
      );
    this.audit("product.save", id, {
      before: old,
      after,
      ...(photoData === undefined
        ? {}
        : { photo: photoData ? "alterada" : "removida" }),
    });
    return id;
  }
  snapshot() {
    this.require();
    return {
      user: this.user,
      settings: this.settings(),
      demo: this.demo,
      products: this.products(),
      cash: this.cash(),
      drafts: this.all(
        "SELECT * FROM drafts WHERE operator_id=? ORDER BY updated DESC",
        this.user!.id,
      ).map((d) => JSON.parse(d.data)),
      users:
        this.user!.role === "owner"
          ? this.all(
              "SELECT id,name,login,role,active FROM users ORDER BY name",
            )
          : [],
      backup: this.setting("backupStatus"),
      backupWarning: this.setting("backupWarning", ""),
      externalFolder: this.setting("externalFolder", ""),
      dataFile: this.setting("dataFile", ""),
      excel: this.setting("excelStatus"),
    };
  }
  sale(id: string) {
    this.require();
    const s = this.get(
      "SELECT s.*,u.name AS operator FROM sales s JOIN users u ON u.id=s.operator_id WHERE s.id=?",
      id,
    );
    if (!s) throw Error("Venda não encontrada.");
    s.items = this.all(
      `SELECT i.*,COALESCE((SELECT SUM(quantity) FROM return_items r WHERE r.item_id=i.id),0) AS returned FROM sale_items i WHERE sale_id=?`,
      id,
    ).map((i) => ({
      ...i,
      cost: this.user!.role === "operator" ? null : i.cost,
    }));
    s.payments = this.all("SELECT * FROM payments WHERE sale_id=?", id);
    s.returns = this.all(
      "SELECT * FROM returns WHERE sale_id=? ORDER BY created",
      id,
    );
    return s;
  }
  localDate(time: string) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: this.settings().timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(time));
  }
  periodRows(
    table: "sales" | "returns" | "stock_moves",
    from: string,
    to: string,
  ) {
    if (from > to) throw Error("Período inválido.");
    return this.all(`SELECT * FROM ${table} ORDER BY created DESC`).filter(
      (r) => {
        const d = this.localDate(r.created);
        return d >= from && d <= to;
      },
    );
  }
  call<K extends Command>(command: K, raw: Input<K>): any {
    const p: any = schemas[command].parse(raw);
    if (command === "status")
      return {
        configured: !!this.setting("business"),
        demo: this.demo,
        user: this.user,
      };
    if (command === "setup")
      return transaction(this.db, () => {
        if (this.setting("business"))
          throw Error("Estabelecimento já configurado.");
        new Intl.DateTimeFormat("pt-BR", { timeZone: p.timezone }).format();
        const id = uuid();
        this.run(
          "INSERT INTO users VALUES(?,?,?,?,?,1)",
          id,
          "Proprietário",
          p.login,
          hash(p.password),
          "owner",
        );
        this.user = {
          id,
          name: "Proprietário",
          login: p.login,
          role: "owner",
          active: 1,
        };
        this.set("business", {
          ...this.settings(),
          name: p.name,
          timezone: p.timezone,
        });
        this.set("demo", this.demo);
        this.set("brandVersion", 1);
        this.audit("setup", id);
        if (this.demo) this.seed();
        return { recovery: this.recoveryCodes()[id] };
      });
    if (command === "login" || command === "recover") {
      this.waitTurn();
      const u =
        command === "login"
          ? this.get("SELECT * FROM users WHERE login=? AND active=1", p.login)
          : this.codeOwner(p.key);
      const valid =
        command === "login" ? u && matches(p.password, u.password) : u;
      this.attempt(!!valid, "Credenciais inválidas.");
      if (command === "recover")
        return transaction(this.db, () => {
          this.run(
            "UPDATE users SET password=? WHERE id=?",
            hash(p.password),
            u.id,
          );
          if (u.role === "owner") this.set("recovery", null);
          this.audit("user.recovery", u.id);
          this.user = null;
          return { login: u.login, recovery: this.recoveryCodes(u.id)[u.id] };
        });
      this.user = {
        id: u.id,
        name: u.name,
        login: u.login,
        role: u.role,
        active: u.active,
      };
      this.audit("login", u.id);
      return this.user;
    }
    if (command === "createLogin") {
      this.waitTurn();
      const byCode = this.codeOwner(p.authorization);
      const owner =
        byCode?.role === "owner"
          ? byCode
          : this.all(
              "SELECT * FROM users WHERE role='owner' AND active=1",
            ).find((u) => matches(p.authorization, u.password));
      this.attempt(!!owner, "A senha ou o código do dono não confere.");
      return transaction(this.db, () => {
        if (this.get("SELECT id FROM users WHERE login=?", p.login))
          throw Error("Esse login já existe. Escolha outro.");
        const id = uuid();
        this.run(
          "INSERT INTO users VALUES(?,?,?,?,?,1)",
          id,
          p.name,
          p.login,
          hash(p.password),
          p.role,
        );
        this.audit("user.save", id, {
          name: p.name,
          role: p.role,
          active: true,
          authorizedBy: owner.id,
        });
        return { login: p.login, recovery: this.recoveryCodes()[id] };
      });
    }
    if (command === "logout") {
      this.user = null;
      return true;
    }
    this.require();
    if (command === "snapshot") return this.snapshot();
    if (command === "photos")
      return Object.fromEntries(
        p.ids.flatMap((id: string) => {
          const row = this.get(
            "SELECT data FROM product_photos WHERE product_id=?",
            id,
          );
          return row ? [[id, row.data]] : [];
        }),
      );
    if (command === "layouts") {
      this.require("owner");
      return this.layouts();
    }
    if (command === "sale") return this.sale(p.id);
    if (command === "audit") {
      this.require("manage");
      return this.all(
        "SELECT a.*,u.name AS operator FROM audit a LEFT JOIN users u ON u.id=a.operator_id ORDER BY a.created DESC LIMIT 500",
      );
    }
    if (command === "sales")
      return this.periodRows("sales", p.from, p.to)
        .map((s) => this.sale(s.id))
        .map((s) => ({
          ...s,
          status: s.items.every((i: any) => i.returned === i.quantity)
            ? "returned"
            : s.returns.length
              ? "partial"
              : "completed",
        }))
        .filter(
          (s) =>
            (!p.search ||
              String(s.number).includes(p.search) ||
              s.customer.toLowerCase().includes(p.search.toLowerCase())) &&
            (!p.operator ||
              s.operator.toLowerCase().includes(p.operator.toLowerCase())) &&
            (!p.method || s.payments.some((x: any) => x.method === p.method)) &&
            (p.status === "all" || s.status === p.status),
        );
    if (command === "report") return this.report(p.from, p.to);
    if (command === "importPreview" || command === "importApply") {
      this.require("manage");
      const preview = parseImport(p.csv, p.mapping, p.mode, this.products());
      if (command === "importPreview") return preview;
      if (preview.errors.length)
        throw Error("Corrija os erros da importação antes de gravar.");
      return transaction(this.db, () => {
        for (const row of preview.products) this.saveProduct(row);
        this.audit("products.import", "csv", {
          mode: p.mode,
          count: preview.products.length,
        });
        return { count: preview.products.length };
      });
    }
    return transaction(this.db, () => {
      switch (command) {
        case "saveProduct":
          return this.saveProduct(p);
        case "stock": {
          this.require("manage");
          const pr = this.product(p.productId);
          this.validateUnit(pr, p.quantity);
          if (
            p.kind === "initial" &&
            this.get(
              "SELECT id FROM stock_moves WHERE product_id=? LIMIT 1",
              pr.id,
            )
          )
            throw Error(
              "Saldo inicial já registrado. Use entrada ou inventário.",
            );
          if (p.kind === "inventory" && p.expectedStock !== pr.stock)
            throw Error("O saldo mudou. Refaça a prévia do inventário.");
          const q =
            p.kind === "inventory"
              ? p.quantity - pr.stock
              : p.kind === "loss"
                ? -p.quantity
                : p.quantity * p.boxes;
          if (Math.abs(q) > 100_000_000) throw Error("Quantidade muito alta.");
          if (pr.stock + q < 0) throw Error("A perda excede o saldo.");
          this.stockMove(pr.id, q, p.kind, uuid(), p.reason, p.supplier);
          if (p.cost !== undefined && p.cost !== null)
            this.run(
              "UPDATE products SET cost=?,updated=? WHERE id=?",
              p.cost,
              now(),
              pr.id,
            );
          this.audit("stock." + p.kind, pr.id, {
            before: pr.stock,
            after: pr.stock + q,
            reason: p.reason,
            unitCost: p.cost,
          });
          return true;
        }
        case "saveDraft": {
          const old = this.get("SELECT * FROM drafts WHERE id=?", p.id);
          if (old && old.operator_id !== this.user!.id)
            throw Error("Rascunho pertence a outro operador.");
          if (this.get("SELECT id FROM sales WHERE draft_id=?", p.id))
            throw Error("Venda já finalizada.");
          for (const i of p.items) {
            const pr = this.product(i.productId);
            this.validateUnit(pr, i.quantity);
            if (
              this.user!.role === "operator" &&
              (i.price !== pr.price || i.discount || p.discount)
            )
              throw Error("Alterações de preço e descontos exigem gerente.");
          }
          calculate(p.items, p.discount);
          this.run(
            "INSERT INTO drafts VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,status=excluded.status,updated=excluded.updated",
            p.id,
            this.user!.id,
            JSON.stringify(p),
            p.status,
            now(),
          );
          const before = old ? JSON.parse(old.data) : null;
          this.audit("draft.save", p.id, { before, after: p });
          return p;
        }
        case "deleteDraft": {
          const d = this.get("SELECT * FROM drafts WHERE id=?", p.id);
          if (d && d.operator_id !== this.user!.id)
            throw Error("Rascunho pertence a outro operador.");
          this.run("DELETE FROM drafts WHERE id=?", p.id);
          this.audit("draft.cancel", p.id, {
            reason: p.reason,
            before: d ? JSON.parse(d.data) : null,
          });
          return true;
        }
        case "openCash": {
          if (this.cash()) throw Error("Já existe um caixa aberto.");
          const id = uuid();
          this.run(
            "INSERT INTO cash_sessions(id,opened,operator_id,opening) VALUES(?,?,?,?)",
            id,
            now(),
            this.user!.id,
            p.amount,
          );
          this.audit("cash.open", id, { opening: p.amount });
          return id;
        }
        case "cashMove": {
          this.require("manage");
          const c = this.needCash();
          if (!p.amount) throw Error("Informe um valor positivo.");
          if (p.kind === "withdraw" && p.amount > this.expected(c.id))
            throw Error("Retirada maior que o dinheiro esperado.");
          this.cashMove(
            c.id,
            p.kind === "withdraw" ? -p.amount : p.amount,
            p.kind,
            uuid(),
            p.reason,
          );
          this.audit("cash." + p.kind, c.id, p);
          return true;
        }
        case "closeCash": {
          const c = this.needCash();
          const expected = this.expected(c.id);
          this.run(
            "UPDATE cash_sessions SET closed=?,closed_by=?,counted=?,expected=?,difference=? WHERE id=?",
            now(),
            this.user!.id,
            p.counted,
            expected,
            p.counted - expected,
            c.id,
          );
          this.audit("cash.close", c.id, {
            expected,
            counted: p.counted,
            difference: p.counted - expected,
          });
          return this.cashSummary(c.id);
        }
        case "checkout":
          return this.checkout(p);
        case "returnSale":
          return this.returnSale(p);
        case "saveSettings": {
          this.require("owner");
          new Intl.DateTimeFormat("pt-BR", { timeZone: p.timezone }).format();
          const before = this.settings();
          this.set("business", p);
          this.audit("settings.save", "business", { before, after: p });
          return true;
        }
        case "saveLayout": {
          this.require("owner");
          const { active, items } = this.layouts();
          const name = p.name.toLowerCase();
          if (items.some((l) => l.id !== p.id && l.name.toLowerCase() === name))
            throw Error("Já existe um modelo com esse nome.");
          const exists = items.some((l) => l.id === p.id);
          if (!exists && items.length >= 20)
            throw Error("Limite de 20 modelos. Exclua um que não usa mais.");
          this.set("receiptLayouts", {
            active,
            items: exists
              ? items.map((l) => (l.id === p.id ? p : l))
              : [...items, p],
          });
          this.audit("layout.save", p.id, { name: p.name });
          return p.id;
        }
        case "deleteLayout": {
          this.require("owner");
          const { active, items } = this.layouts();
          this.set("receiptLayouts", {
            active: active === p.id ? "" : active,
            items: items.filter((l) => l.id !== p.id),
          });
          this.audit("layout.delete", p.id);
          return true;
        }
        case "useLayout": {
          this.require("owner");
          const { items } = this.layouts();
          if (p.id && !items.some((l) => l.id === p.id))
            throw Error("Modelo não encontrado.");
          this.set("receiptLayouts", { active: p.id, items });
          this.audit("layout.use", p.id || "padrao");
          return true;
        }
        case "saveUser": {
          this.require("owner");
          const old = p.id
            ? this.get("SELECT * FROM users WHERE id=?", p.id)
            : null;
          if (p.id && !old) throw Error("Usuário não encontrado.");
          if (!old && !p.password) throw Error("Informe uma senha.");
          if (
            old?.role === "owner" &&
            (!p.active || p.role !== "owner") &&
            this.get(
              "SELECT COUNT(*) AS n FROM users WHERE role='owner' AND active=1",
            ).n <= 1
          )
            throw Error("Mantenha pelo menos um proprietário ativo.");
          if (old?.id === this.user!.id && (!p.active || p.role !== "owner"))
            throw Error("Não remova seu próprio acesso nesta sessão.");
          const id = p.id ?? uuid();
          this.run(
            "INSERT INTO users VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,login=excluded.login,password=excluded.password,role=excluded.role,active=excluded.active",
            id,
            p.name,
            p.login,
            p.password ? hash(p.password) : old.password,
            p.role,
            Number(p.active),
          );
          this.audit("user.save", id, {
            name: p.name,
            role: p.role,
            active: p.active,
          });
          return id;
        }
        default:
          throw Error("Comando deve ser tratado pelo aplicativo.");
      }
    });
  }
  checkout(p: Input<"checkout">) {
    const existing = this.get(
      "SELECT id,operator_id FROM sales WHERE draft_id=?",
      p.draftId,
    );
    if (existing) {
      if (existing.operator_id !== this.user!.id) this.require("manage");
      return this.sale(existing.id);
    }
    const cash = this.needCash();
    const row = this.get("SELECT * FROM drafts WHERE id=?", p.draftId);
    if (!row || row.operator_id !== this.user!.id)
      throw Error("Rascunho não encontrado para este operador.");
    const d: Draft = JSON.parse(row.data);
    if (d.status !== "active" || !d.items.length)
      throw Error("Retome a venda e adicione itens.");
    const totals = calculate(d.items, d.discount);
    const pp = payments(totals.total, p.payments);
    const quantities = new Map<string, number>();
    for (const l of d.items) {
      const pr = this.product(l.productId);
      if (!pr.active) throw Error(`${pr.name} está inativo.`);
      this.validateUnit(pr, l.quantity);
      if (pr.price !== l.price) {
        this.require("manage");
        if (!p.overrideReason.trim())
          throw Error(
            "Preço mudou. Atualize a venda ou informe o motivo da autorização.",
          );
      }
      if ((l.discount || d.discount) && this.user!.role === "operator")
        throw Error("Desconto exige gerente.");
      quantities.set(pr.id, (quantities.get(pr.id) ?? 0) + l.quantity);
    }
    for (const [id, q] of quantities) {
      const pr = this.product(id);
      if (pr.stock < q) {
        this.require("manage");
        if (!p.overrideReason.trim())
          throw Error(
            `Estoque insuficiente: ${pr.name}. Informe motivo para autorizar saldo negativo.`,
          );
      }
    }
    const id = uuid(),
      number = this.get("SELECT COALESCE(MAX(number),0)+1 AS n FROM sales").n;
    this.run(
      "INSERT INTO sales VALUES(?,?,?,?,?,?,?,?,?,?)",
      id,
      number,
      d.id,
      cash.id,
      this.user!.id,
      now(),
      d.customer,
      totals.gross,
      totals.discount,
      totals.total,
    );
    for (const l of totals.lines) {
      const pr = this.product(l.productId);
      this.run(
        "INSERT INTO sale_items VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
        uuid(),
        id,
        pr.id,
        pr.code,
        pr.name,
        pr.unit,
        l.quantity,
        l.price,
        pr.cost,
        l.gross,
        l.discount,
        l.total,
      );
      this.stockMove(pr.id, -l.quantity, "sale", id, "Venda " + number);
    }
    this.fault?.("after-stock");
    for (const r of pp) {
      this.run(
        "INSERT INTO payments VALUES(?,?,?,?,?,?,?)",
        uuid(),
        id,
        r.method,
        r.tendered,
        r.applied,
        r.change,
        r.reference,
      );
      if (r.method === "cash")
        this.cashMove(cash.id, r.applied, "sale", id, "Venda " + number);
    }
    this.run("DELETE FROM drafts WHERE id=?", d.id);
    this.audit("sale.complete", id, {
      number,
      total: totals.total,
      overrideReason: p.overrideReason,
    });
    this.fault?.("before-commit");
    return this.sale(id);
  }
  returnSale(p: Input<"returnSale">) {
    this.require("manage");
    const existing = this.get("SELECT * FROM returns WHERE id=?", p.key);
    if (existing) {
      if (existing.sale_id !== p.saleId)
        throw Error("Identificador já utilizado.");
      return existing;
    }
    if (!p.confirmed)
      throw Error("Confirme a devolução do dinheiro ou estorno externo.");
    const cash = this.needCash();
    const s = this.sale(p.saleId);
    const seen = new Set<string>();
    let total = 0;
    const items = p.items.map((i) => {
      if (seen.has(i.itemId)) throw Error("Item repetido na devolução.");
      seen.add(i.itemId);
      const original = s.items.find((x: any) => x.id === i.itemId);
      if (!original || i.quantity + original.returned > original.quantity)
        throw Error("Quantidade excede o saldo devolvível.");
      this.validateUnit(original, i.quantity);
      const value = returnedValue(
        original.total,
        original.quantity,
        original.returned,
        i.quantity,
      );
      total += value;
      return { ...i, original, value };
    });
    if (p.method === "cash" && total > this.expected(cash.id))
      throw Error("Dinheiro insuficiente no caixa para o reembolso.");
    this.run(
      "INSERT INTO returns VALUES(?,?,?,?,?,?,?,?)",
      p.key,
      s.id,
      cash.id,
      this.user!.id,
      now(),
      p.reason,
      p.method,
      total,
    );
    for (const i of items) {
      this.run(
        "INSERT INTO return_items VALUES(?,?,?,?,?,?)",
        uuid(),
        p.key,
        i.itemId,
        i.quantity,
        Number(i.restock),
        i.value,
      );
      if (i.restock)
        this.stockMove(
          i.original.product_id,
          i.quantity,
          "return",
          p.key,
          p.reason,
        );
    }
    if (p.method === "cash")
      this.cashMove(cash.id, -total, "return", p.key, p.reason);
    this.audit("sale.return", p.key, {
      saleId: s.id,
      total,
      reason: p.reason,
      items: p.items,
    });
    return this.get("SELECT * FROM returns WHERE id=?", p.key);
  }
  cashSummary(id: string) {
    this.require();
    const c = this.get(
      "SELECT c.*,u.name AS operator FROM cash_sessions c JOIN users u ON u.id=c.operator_id WHERE c.id=?",
      id,
    );
    if (!c) throw Error("Caixa não encontrado.");
    if (!c.closed) throw Error("Feche o caixa antes de consultar o resumo.");
    return {
      ...c,
      payments: this.all(
        "SELECT p.method,SUM(p.applied) AS amount FROM payments p JOIN sales s ON s.id=p.sale_id WHERE s.cash_id=? GROUP BY p.method",
        id,
      ),
      returns: this.all(
        "SELECT method,SUM(total) AS amount FROM returns WHERE cash_id=? GROUP BY method",
        id,
      ),
      moves: this.all(
        "SELECT * FROM cash_moves WHERE cash_id=? ORDER BY created",
        id,
      ),
    };
  }
  report(from: string, to: string) {
    this.require("manage");
    const sales = this.periodRows("sales", from, to),
      returns = this.periodRows("returns", from, to),
      ids = new Set(sales.map((s) => s.id)),
      rids = new Set(returns.map((s) => s.id));
    const sum = (rows: any[], key: string) =>
      rows.reduce((n, r) => n + r[key], 0);
    const items = this.all("SELECT * FROM sale_items").filter((i) =>
      ids.has(i.sale_id),
    );
    const refunded = this.all(
      "SELECT ri.*,i.cost,i.quantity AS originalQuantity,i.total AS originalTotal FROM return_items ri JOIN sale_items i ON i.id=ri.item_id",
    ).filter((i) => rids.has(i.return_id));
    const gross = sum(sales, "gross"),
      discount = sum(sales, "discount"),
      refund = sum(returns, "total");
    const net = gross - discount - refund;
    const byMethod = ["cash", "pix", "debit", "credit"].map((method) => ({
      method,
      sales: sum(
        this.all("SELECT * FROM payments").filter(
          (p) => ids.has(p.sale_id) && p.method === method,
        ),
        "applied",
      ),
      returns: sum(
        returns.filter((r) => r.method === method),
        "total",
      ),
    }));
    const top = new Map<string, any>();
    for (const i of items) {
      const v = top.get(i.product_id) ?? {
        name: i.name,
        unit: i.unit,
        quantity: 0,
        total: 0,
      };
      v.quantity += i.quantity;
      v.total += i.total;
      top.set(i.product_id, v);
    }
    const missing =
      items.filter((i) => i.cost === null).length +
      refunded.filter((i) => i.cost === null).length;
    const cost =
      items.reduce(
        (n, i) => n + (i.cost === null ? 0 : productAmount(i.cost, i.quantity)),
        0,
      ) -
      refunded.reduce(
        (n, i) => n + (i.cost === null ? 0 : productAmount(i.cost, i.quantity)),
        0,
      );
    return {
      gross,
      discount,
      refund,
      net,
      count: sales.length,
      ticket: sales.length ? Math.round(sum(sales, "total") / sales.length) : 0,
      margin: missing ? null : net - cost,
      missingCosts: missing,
      payments: byMethod,
      top: [...top.values()].sort((a, b) => b.total - a.total),
      low: this.products().filter((p) => p.active && p.stock <= p.minimum),
      stock: this.periodRows("stock_moves", from, to).map((m) => ({
        ...m,
        name: this.product(m.product_id).name,
        unit: this.product(m.product_id).unit,
      })),
      closings: this.all(
        "SELECT * FROM cash_sessions WHERE closed IS NOT NULL ORDER BY closed DESC",
      ).filter(
        (c) =>
          this.localDate(c.closed) >= from && this.localDate(c.closed) <= to,
      ),
    };
  }
  seed() {
    for (const [code, name, category, unit, price, cost, stock] of [
      ["001", "Arroz branco 1 kg", "Mercearia", "UN", 749, 580, 40000],
      ["002", "Feijão carioca 1 kg", "Mercearia", "UN", 899, 650, 30000],
      ["003", "Café torrado 250 g", "Mercearia", "UN", 1290, 950, 20000],
      ["004", "Leite integral 1 L", "Bebidas", "UN", 579, 420, 36000],
      ["005", "Banana prata", "Hortifruti", "KG", 690, 390, 18000],
      ["006", "Pão francês", "Padaria", "KG", 1590, 900, 8000],
      ["007", "Água mineral 500 ml", "Bebidas", "UN", 250, 100, 48000],
      ["008", "Sabão em pó 800 g", "Limpeza", "UN", 1090, 810, 4000],
    ] as const) {
      const id = this.saveProduct({
        code,
        barcode: "000000" + code,
        name,
        category,
        unit,
        price,
        cost,
        minimum: 5000,
        active: true,
      });
      this.stockMove(id, stock, "initial", "demo", "Dados demonstrativos");
    }
  }
}
