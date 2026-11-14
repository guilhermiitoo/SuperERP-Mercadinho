// Contracts only. No real charge, authorization or fiscal document is generated in v0.1.
export type PaymentState =
  "pending" | "approved" | "declined" | "unknown" | "refunded";
export interface PaymentProvider {
  charge(input: {
    saleId: string;
    amount: number;
    idempotencyKey: string;
  }): Promise<{ externalId: string; state: PaymentState }>;
  status(externalId: string): Promise<PaymentState>;
  cancel(externalId: string, idempotencyKey: string): Promise<PaymentState>;
  refund(
    externalId: string,
    amount: number,
    idempotencyKey: string,
  ): Promise<PaymentState>;
}
export type FiscalState =
  "pending" | "authorized" | "rejected" | "unknown" | "cancelled";
export interface FiscalProvider {
  issue(input: {
    saleId: string;
    environment: "test" | "production";
    idempotencyKey: string;
  }): Promise<{
    externalId: string;
    state: FiscalState;
    documentRefs: string[];
  }>;
  status(externalId: string): Promise<FiscalState>;
  rejection(externalId: string): Promise<{ code: string; reason: string }>;
  cancel(externalId: string, reason: string): Promise<FiscalState>;
}
export interface PrinterAdapter {
  list(): Promise<{ name: string; displayName: string }[]>;
  print(html: string): Promise<{ submitted: boolean; message: string }>;
}
