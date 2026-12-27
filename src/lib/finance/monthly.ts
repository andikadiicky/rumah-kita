import type { Debt, DebtPayment, FinanceCategory, Person } from "./model";
export type Item = {
  id: string;
  person: Person;
  transaction_date: string;
  title: string;
  amount: number;
  category: string;
  notes: string;
};
export type Loan = Pick<Debt,"id"|"person"|"principal"|"title"> & {
  start_date: string | null;
  paid: number;
  last_payment: string | null;
};
export type Payment = Omit<DebtPayment, "status">;
export type Report = {
  carry_over: boolean;
  opening: Partial<Record<Person, string>>;
  totals: { person: Person; income: number; spending: string }[];
  items: Item[];
  previous: Item[];
  breakdown: { person: Person; category: string; amount: string }[];
  categories: FinanceCategory[];
  debts: Loan[];
  payments: Payment[];
};
export function moveDate(date: string, month: string) {
  const end = new Date(month + "-01T00:00:00Z");
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return month + "-" + String(Math.min(Number(date.slice(-2)), end.getUTCDate())).padStart(2, "0");
}
export function summary(report: Pick<Report, "totals" | "opening">, person?: Person) {
  const rows = report.totals.filter((r) => !person || r.person === person);
  const income = rows.reduce((sum, r) => sum + BigInt(r.income), 0n);
  const spending = rows.reduce((sum, r) => sum + BigInt(r.spending), 0n);
  const opening = rows.reduce((sum, r) => sum + BigInt(report.opening[r.person] ?? "0"), 0n);
  return { opening, income, spending, left: opening + income - spending };
}
