import type { Line, Payment } from "../shared/contracts";
export function rounded(n: number, d: number) {
  return Number((BigInt(n) + BigInt(Math.floor(d / 2))) / BigInt(d));
}
export function productAmount(price: number, quantity: number) {
  return Number((BigInt(price) * BigInt(quantity) + 500n) / 1000n);
}
export function calculate(items: Line[], discount: number) {
  const gross = items.map((i) => productAmount(i.price, i.quantity));
  const bases = gross.map((g, i) => {
    if (items[i].discount > g)
      throw Error("Desconto do item maior que seu valor.");
    return g - items[i].discount;
  });
  const base = bases.reduce((a, b) => a + b, 0);
  if (discount > base) throw Error("Desconto maior que a venda.");
  if (base > 100_000_000) throw Error("Venda excede o limite permitido.");
  // Largest remainder allocation: deterministic, totals match to the cent.
  const shares = bases.map((b) =>
    base ? Number((BigInt(b) * BigInt(discount)) / BigInt(base)) : 0,
  );
  const order = bases
    .map((b, i) => ({
      i,
      remainder: base
        ? Number((BigInt(b) * BigInt(discount)) % BigInt(base))
        : 0,
    }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (
    let n = 0, left = discount - shares.reduce((a, b) => a + b, 0);
    n < left;
    n++
  )
    shares[order[n].i]++;
  return {
    gross: gross.reduce((a, b) => a + b, 0),
    discount: discount + items.reduce((a, b) => a + b.discount, 0),
    total: base - discount,
    lines: items.map((i, n) => ({
      ...i,
      gross: gross[n],
      discount: i.discount + shares[n],
      total: bases[n] - shares[n],
    })),
  };
}
export function payments(total: number, rows: Payment[]) {
  if (
    total === 0 &&
    rows.length === 1 &&
    rows[0].method === "cash" &&
    rows[0].amount === 0
  )
    return [{ ...rows[0], tendered: 0, applied: 0, change: 0 }];
  if (rows.some((p) => p.amount <= 0 || !Number.isSafeInteger(p.amount)))
    throw Error("Pagamento deve ser positivo.");
  if (rows.some((p) => p.method !== "cash" && !p.confirmed))
    throw Error("Confirme manualmente o recebimento do Pix/cartão.");
  const cash = rows.filter((p) => p.method === "cash");
  if (cash.length > 1) throw Error("Use uma única linha de dinheiro.");
  const nonCash = rows
    .filter((p) => p.method !== "cash")
    .reduce((s, p) => s + p.amount, 0);
  if (nonCash > total) throw Error("Cartão/Pix não podem gerar troco.");
  const paid = rows.reduce((s, p) => s + p.amount, 0);
  if (paid < total) throw Error("Pagamento insuficiente.");
  const change = paid - total;
  if (change > (cash[0]?.amount ?? 0))
    throw Error("Troco só pode sair do dinheiro.");
  return rows.map((p) => ({
    ...p,
    tendered: p.amount,
    applied: p.amount - (p.method === "cash" ? change : 0),
    change: p.method === "cash" ? change : 0,
  }));
}
export function returnedValue(
  total: number,
  quantity: number,
  previous: number,
  next: number,
) {
  const portion = (q: number) =>
    Number(
      (BigInt(total) * BigInt(q) + BigInt(Math.floor(quantity / 2))) /
        BigInt(quantity),
    );
  return portion(previous + next) - portion(previous);
}
