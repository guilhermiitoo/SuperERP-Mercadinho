import { z } from "zod";
import { layoutSchema } from "./receipt-layout";
export const cents = z.number().int().min(0).max(100_000_000);
export const qty = z.number().int().min(1).max(100_000_000);
const id = z.string().min(1).max(80);
const text = z.string().trim().min(1).max(160);
/** Foto de produto: quadrado JPEG já reduzido pela tela (ver renderer/photo.ts). */
const photoData = z
  .string()
  .max(300_000)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/);
export const productSchema = z.object({
  id: id.optional(),
  code: text,
  barcode: z.string().trim().max(80).default(""),
  name: text,
  category: z.string().trim().max(80).default("Geral"),
  unit: z.enum(["UN", "KG"]),
  price: cents,
  cost: cents.nullable(),
  minimum: z.number().int().min(0).max(100_000_000),
  active: z.boolean(),
  /** Ausente mantém a foto atual; null remove. */
  photoData: photoData.nullable().optional(),
});
export type ProductInput = z.infer<typeof productSchema>;
export type Product = ProductInput & {
  id: string;
  stock: number;
  /** Versão da foto (muda quando ela é trocada) ou "" se não houver. */
  photo: string;
  created: string;
  updated: string;
};
export const lineSchema = z.object({
  productId: id,
  quantity: qty,
  price: cents,
  discount: cents.default(0),
});
export const draftSchema = z.object({
  id: id,
  items: z.array(lineSchema).max(300),
  discount: cents.default(0),
  customer: z.string().trim().max(120).default(""),
  status: z.enum(["active", "suspended"]).default("active"),
});
export type Draft = z.infer<typeof draftSchema>;
export type Line = z.infer<typeof lineSchema>;
export const paymentSchema = z.object({
  method: z.enum(["cash", "pix", "debit", "credit"]),
  amount: cents,
  reference: z.string().trim().max(100).default(""),
  confirmed: z.boolean().default(false),
});
export type Payment = z.infer<typeof paymentSchema>;
export type Role = "owner" | "manager" | "operator";
export type User = {
  id: string;
  name: string;
  login: string;
  role: Role;
  active: number;
};
export const settingsSchema = z.object({
  name: text,
  timezone: z.string().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  printer: z.string().max(200),
  // "windows" usa o driver instalado; as outras mandam direto à impressora.
  connection: z.enum(["windows", "network", "usb"]).default("windows"),
  address: z.string().trim().max(300).default(""),
  paper: z.enum(["58", "80"]),
  margin: z.number().int().min(0).max(10),
  copies: z.number().int().min(1).max(3),
  autoPrint: z.boolean(),
  logo: z
    .string()
    .max(400000)
    .regex(/^(data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+)?$/)
    .default(""),
  retention: z.number().int().min(3).max(90),
});
export type Settings = z.infer<typeof settingsSchema>;
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T12:00:00Z");
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, "Data inválida");
const period = z.object({ from: date, to: date });
const setupSchema = z.object({
  name: text,
  login: text,
  password: z.string().min(8).max(128),
  timezone: z.string().default("America/Manaus"),
});
export const schemas = {
  switchMode: z.object({ demo: z.boolean() }),
  status: z.object({}),
  setup: setupSchema,
  // Estoque separado, com banco próprio, e o login do dono dele.
  createStore: setupSchema,
  useStore: z.object({ id: z.string().max(40) }),
  // Login novo no estoque atual, pela tela de entrada: o dono autoriza com a
  // senha ou com o código de recuperação dele.
  createLogin: z.object({
    authorization: z.string().min(1).max(128),
    name: text,
    login: text,
    password: z.string().min(8).max(128),
    role: z.enum(["owner", "manager", "operator"]),
  }),
  login: z.object({ login: text, password: z.string().max(128) }),
  logout: z.object({}),
  recover: z.object({
    key: z.string().max(100),
    password: z.string().min(8).max(128),
  }),
  snapshot: z.object({}),
  saveProduct: productSchema,
  photos: z.object({ ids: z.array(id).max(200) }),
  stock: z.object({
    productId: id,
    kind: z.enum(["initial", "entry", "loss", "inventory"]),
    quantity: z.number().int().min(0).max(100_000_000),
    boxes: z.number().int().min(1).max(10000).default(1),
    cost: cents.nullable().optional(),
    supplier: z.string().max(120).default(""),
    reason: text,
    expectedStock: z.number().int().optional(),
  }),
  saveDraft: draftSchema,
  deleteDraft: z.object({ id, reason: text }),
  checkout: z.object({
    draftId: id,
    payments: z.array(paymentSchema).min(1).max(10),
    overrideReason: z.string().max(160).default(""),
  }),
  openCash: z.object({ amount: cents }),
  cashMove: z.object({
    kind: z.enum(["supply", "withdraw"]),
    amount: cents,
    reason: text,
  }),
  closeCash: z.object({ counted: cents }),
  sale: z.object({ id }),
  sales: period.extend({
    search: z.string().max(100).default(""),
    operator: z.string().default(""),
    method: z.string().default(""),
    status: z.enum(["all", "completed", "partial", "returned"]).default("all"),
  }),
  returnSale: z.object({
    key: id,
    saleId: id,
    items: z
      .array(z.object({ itemId: id, quantity: qty, restock: z.boolean() }))
      .min(1)
      .max(300),
    reason: text,
    method: z.enum(["cash", "pix", "debit", "credit"]),
    confirmed: z.boolean(),
  }),
  report: period,
  saveSettings: settingsSchema,
  saveUser: z.object({
    id: id.optional(),
    name: text,
    login: text,
    password: z.string().min(8).max(128).optional(),
    role: z.enum(["owner", "manager", "operator"]),
    active: z.boolean(),
  }),
  backup: z.object({}),
  backupFolder: z.object({}),
  openBackupFolder: z.object({}),
  excel: z.object({}),
  layouts: z.object({}),
  saveLayout: layoutSchema,
  deleteLayout: z.object({ id }),
  useLayout: z.object({ id: z.string().max(80) }),
  restore: z.object({}),
  printers: z.object({}),
  findPrinters: z.object({ connection: z.enum(["network", "usb"]) }),
  receipt: z.object({
    kind: z.enum(["sale", "cash", "return", "test", "layout"]),
    id: z.string().default(""),
    mode: z.enum(["preview", "print", "pdf"]).default("preview"),
    /** Só para kind "layout": testa um modelo do editor sem precisar salvar. */
    layout: layoutSchema.optional(),
  }),
  importPreview: z.object({
    csv: z.string().max(2_000_000),
    mode: z.enum(["create", "update"]),
    mapping: z.record(z.string(), z.string()),
  }),
  importApply: z.object({
    csv: z.string().max(2_000_000),
    mode: z.enum(["create", "update"]),
    mapping: z.record(z.string(), z.string()),
  }),
  export: period.extend({ kind: z.enum(["products", "sales", "stock"]) }),
  audit: z.object({}),
};
export type Command = keyof typeof schemas;
export type Input<K extends Command> = z.infer<(typeof schemas)[K]>;
export interface API {
  call<K extends Command>(command: K, input: Input<K>): Promise<any>;
}
declare global {
  interface Window {
    erp: API;
  }
}
export const money = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n / 100,
  );
export const quantity = (n: number, unit: string) =>
  new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: unit === "KG" ? 3 : 0,
  }).format(n / 1000);
export function decimal(value: string, scale = 100) {
  const s = value.trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s))
    throw Error("Informe um número brasileiro válido.");
  const decimals = scale === 100 ? 2 : 3;
  if ((s.split(".")[1]?.length ?? 0) > decimals)
    throw Error(`Use no máximo ${decimals} casas decimais.`);
  const [a, b = ""] = s.split(".");
  const n = Number(a) * scale + Number(b.padEnd(decimals, "0"));
  if (!Number.isSafeInteger(n)) throw Error("Valor muito alto.");
  return n;
}
