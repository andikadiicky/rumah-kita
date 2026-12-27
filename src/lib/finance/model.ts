import { z } from "zod";
import { todayInJakarta } from "../date";

export const people = { dika: "Dika", affi: "Affinia" } as const;
export const kinds = { income: "Pemasukan", expense: "Pengeluaran", transfer: "Transfer Dika–Affi", opening: "Saldo awal" } as const;
export const categories = {
  gaji: "Gaji", bonus: "Bonus", usaha: "Usaha", hadiah: "Hadiah", hutang: "Hutang",
  kewajiban: "Kewajiban", piutang: "Piutang", subscription: "Subscription", rumah: "Rumah",
  wifi: "WiFi", listrik: "Listrik", uang_sangu: "Uang sangu", groceries: "Groceries",
  savings: "Savings", transportasi: "Transportasi", kesehatan: "Kesehatan", pendidikan: "Pendidikan",
  hiburan: "Hiburan", makan_di_luar: "Makan di luar", donasi: "Donasi", lainnya: "Lainnya",
  transfer: "Transfer", saldo_awal: "Saldo awal",
} as const;
export const statuses = { paid: "Sudah dibayar / diterima", pending: "Pending", cancelled: "Dibatalkan" } as const;
export type Person = keyof typeof people;
export type Category = string;
export type FinanceCategory = { id: string; code: string; label: string };
export type DebtPayment = { id: string; debt_id: string; payment_date: string; amount: number; status: Status; notes: string };
export type Kind = keyof typeof kinds;
export type Status = keyof typeof statuses;
export type FinanceTransaction = {
  id: string; transaction_date: string; title: string; kind: Kind; person: Person;
  destination: Person | null; category: Category; amount: number; status: Status; debt_id: string | null; notes: string;
};
export type Debt = {
  id: string; title: string; direction: "payable" | "receivable"; counterparty: string; person: Person;
  principal: number; installment_count: number; first_payment_date: string | null; start_date: string; due_date: string | null; notes: string; paid: string; remaining: string;
};
export type FinanceReport = {
  income: string; spending: string; pending: string; balances: { person: Person; opening: string; closing: string; reserved: string }[];
  pivot: { category: Category; dika: string; affi: string; paid: string; pending: string }[];
  categories: FinanceCategory[];
  payments: DebtPayment[];
  debts: Debt[];
};
const id = z.uuid();
const text = z.string().trim().min(1).max(200);
const date = z.iso.date().refine((v) => v >= "0001-01-01");
const amount = z.number().int().positive().max(999_999_999_999);
const person = z.enum(["dika", "affi"]);
const transaction = z.strictObject({
  id: id.optional(), transaction_date: date, title: text, kind: z.enum(["income", "expense", "transfer", "opening"]),
  person, destination: person.nullable().default(null), category: z.string().regex(/^[a-z][a-z0-9_]{0,79}$/).refine((v) => v !== "pinjaman"),
  amount, status: z.enum(["paid", "pending", "cancelled"]), debt_id: id.nullable().default(null), notes: z.string().trim().max(2000).default(""),
}).superRefine((v, ctx) => {
  if ((v.kind === "transfer" && (!v.destination || v.destination === v.person || v.category !== "transfer" || v.debt_id)) ||
      (v.kind !== "transfer" && v.destination) ||
      (v.kind === "opening" && (v.category !== "saldo_awal" || v.status !== "paid" || v.debt_id)) ||
      (["income", "expense"].includes(v.kind) && ["transfer", "saldo_awal"].includes(v.category))) {
    ctx.addIssue({ code: "custom", message: "Jenis, sumber, tujuan, dan kategori tidak sesuai" });
  }
});
const debt = z.strictObject({
  id: id.optional(), title: text, direction:z.literal("payable"), person, principal:amount,
});
const spendingFields = {
 person, title:text, transaction_date: date, amount,
 category: z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),
 notes:z.string().trim().max(2000)
};
export const financeCommandSchema = z.union([
  z.strictObject({
    entity: z.literal("month_settings"), action: z.literal("save"),
    data: z.strictObject({ month: date.refine(d => d.endsWith("-01")), carry_over: z.boolean() }),
  }),
 z.strictObject({entity:z.literal("income"), action:z.literal("save"),data:z.strictObject({person,month:date.refine(d=>d.endsWith("-01")),amount:z.number().int().nonnegative()})}),
 z.strictObject({entity:z.literal("spending"), action:z.literal("save"),data:z.strictObject({...spendingFields,id:id.optional()})}),
 z.strictObject({entity:z.literal("spending"), action:z.literal("delete"),data:z.strictObject({id})}),
 z.strictObject({entity:z.literal("spending"), action:z.literal("copy"),data:z.array(z.strictObject({...spendingFields,copied_from:id})).min(1)}),
  z.strictObject({ entity: z.literal("transaction"), action: z.literal("save"), data: transaction }),
  z.strictObject({ entity: z.literal("transaction"), action: z.literal("delete"), data: z.strictObject({ id }) }),
  z.strictObject({ entity: z.literal("debt"), action: z.literal("save"), data: debt }),
  z.strictObject({ entity: z.literal("debt"), action: z.literal("delete"), data: z.strictObject({ id }) }),
  z.strictObject({ entity: z.literal("category"), action: z.literal("save"), data: z.strictObject({ id: id.optional(), label: z.string().trim().min(1).max(80) }) }),
  z.strictObject({ entity: z.literal("debt_payment"), action: z.literal("save"), data: z.strictObject({ id: id.optional(), debt_id: id, payment_date: date.refine(d=>d<=todayInJakarta()), amount, status: z.literal("paid"), notes: z.string().trim().max(2000).default("") }) }),
  z.strictObject({ entity: z.literal("debt_payment"), action: z.literal("delete"), data: z.strictObject({ id }) }),
]);
export type FinanceCommand = z.infer<typeof financeCommandSchema>;
export function rupiah(value: string | number | bigint): string {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(BigInt(value));
}
export function monthStart(value: unknown): string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value >= "0001-01" && value <= "9998-12"
    ? value : todayInJakarta().slice(0, 7);
}
export function shiftMonth(month: string, delta: number): string | null {
  const d = new Date(`${month}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + delta);
  const value = d.toISOString().slice(0, 7);
  return /^\d{4}-\d{2}$/.test(value) && value >= "0001-01" && value <= "9998-12" ? value : null;
}
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
}
export function percent(part: string | bigint, total: string | bigint): number {
  return BigInt(total) > 0n ? Math.min(100, Number(BigInt(part) * 10000n / BigInt(total)) / 100) : 0;
}

/** Equal integer-rupiah installments; earlier rows absorb the rounding remainder. */
export function debtSchedule(debt: Debt): { date: string; amount: bigint; paid: bigint; remaining: bigint }[] {
  const count = debt.installment_count;
  const principal = BigInt(debt.principal);
  const base = principal / BigInt(count);
  const extra = Number(principal % BigInt(count));
  let paid = BigInt(debt.paid);
  const first = debt.first_payment_date ?? debt.start_date;
  const originalDay = Number(first.slice(8));
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(`${first}T00:00:00Z`);
    date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + index);
    const end = new Date(date); end.setUTCMonth(end.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(originalDay, end.getUTCDate()));
    const amount = base + BigInt(index < extra ? 1 : 0);
    const allocated = paid < amount ? paid : amount;
    paid -= allocated;
    return { date: date.toISOString().slice(0, 10), amount, paid: allocated, remaining: amount - allocated };
  });
}

export function debtIsOverdue(debt: Debt, cutoff: string): boolean {
  return BigInt(debt.remaining) > BigInt(0) && (
    (!!debt.due_date && debt.due_date < cutoff) ||
    debtSchedule(debt).some((part) => part.date < cutoff && part.remaining > BigInt(0))
  );
}

/** Commas are grouping separators in editable inputs; values remain integer IDR. */
export function moneyInputDigits(value: string): string | null {
  const raw = value.replace(/^Rp\s*/i, "").replace(/[,\s]/g, "");
  return /^\d{0,12}$/.test(raw) ? raw.replace(/^0+(?=\d)/, "") : null;
}
export function formatMoneyInput(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
export function categoryColor(code: string): string {
  const hash = [...code].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 0);
  return `hsl(${hash % 360} 58% 38%)`;
}
export function categorySlices(rows: FinanceReport["pivot"]) {
  const positive = rows.filter((r) => BigInt(r.paid) > BigInt(0));
  const total = positive.reduce((sum, r) => sum + BigInt(r.paid), BigInt(0));
  let cumulative = BigInt(0);
  return positive.map((r) => {
    const start = percent(cumulative, total); cumulative += BigInt(r.paid);
    return { ...r, start, end: percent(cumulative, total), share: percent(r.paid, total), color: categoryColor(r.category) };
  });
}
