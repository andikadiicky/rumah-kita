import { buttonClass as button } from "@/components/household-form";
import { monthLabel, people, rupiah } from "@/lib/finance/model";
import type { Report } from "@/lib/finance/monthly";
import { primary, type EditorTarget } from "./finance-editor";

export function DebtTracker({ report, edit }: { report: Report; edit: (t: EditorTarget) => void }) {
  const principal = report.debts.reduce((s, d) => s + BigInt(d.principal), 0n);
  const paid = report.debts.reduce((s, d) => s + BigInt(d.paid), 0n);
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Debt Tracker</h2>
        <button className={primary} onClick={() => edit({ kind: "debt" })}>
          + Tambah utang
        </button>
      </div>
      <p className="text-sm">
        Semua bulan · Pembayaran di sini hanya memperbarui sisa utang. Catat alokasi cicilan di Spending.
      </p>
      <div className="grid gap-3 rounded-2xl bg-emerald-950 p-6 text-white sm:grid-cols-3">
        {Object.entries({ "Total utang": principal, "Sudah dibayar": paid, "Sisa utang": principal - paid }).map(
          ([k, v]) => (
            <div key={k}>
              {k}
              <strong className="block text-xl">{rupiah(v)}</strong>
            </div>
          ),
        )}
      </div>
      {!report.debts.length && <p>Belum ada catatan utang.</p>}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {report.debts.map((loan) => {
          const left = loan.principal - loan.paid;
          const payments = report.payments.filter((r) => r.debt_id === loan.id);
          return (
            <article key={loan.id} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5">
              <p className="text-sm font-semibold text-emerald-800">
                {people[loan.person]} · {left ? "Berjalan" : "Lunas"}
              </p>
              <h3 className="text-xl font-bold">{loan.title}</h3>
              <p>
                Sudah dibayar <b>{rupiah(loan.paid)}</b> dari {rupiah(loan.principal)}
              </p>
              <div className="flex items-center gap-3">
                <progress
                  className="min-w-0 flex-1 accent-emerald-700"
                  aria-label="Progres pembayaran"
                  value={loan.paid}
                  max={loan.principal}
                />
                {((loan.paid * 100) / loan.principal).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%
              </div>
              <p className="text-lg font-bold">Sisa {rupiah(left)}</p>
              <p>
                Pembayaran terakhir · {loan.last_payment ? monthLabel(loan.last_payment.slice(0, 7)) : "Belum ada"}
              </p>
              <div className="flex flex-wrap gap-2">
                {left > 0 && (
                  <button className={primary} onClick={() => edit({ kind: "payment", loan })}>
                    Catat pembayaran
                  </button>
                )}
                <button className={button} onClick={() => edit({ kind: "debt", row: loan })}>
                  Edit utang
                </button>
              </div>
              <details>
                <summary className="cursor-pointer py-3">Riwayat ({payments.length})</summary>
                {payments.map((row) => (
                  <button
                    className="block min-h-11 w-full border-t border-stone-200 text-left"
                    key={row.id}
                    onClick={() => edit({ kind: "payment", loan, row })}
                  >
                    {row.payment_date.split("-").reverse().join("/")} · {rupiah(row.amount)} · Edit
                  </button>
                ))}
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
