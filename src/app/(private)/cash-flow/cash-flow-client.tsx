"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass as button, inputClass, MutationError, type WriteResult } from "@/components/household-form";
import { useHouseholdMutation } from "@/lib/household/use-household-mutation";
import { monthLabel, people, rupiah, shiftMonth, type FinanceCommand, type Person } from "@/lib/finance/model";
import { summary, type Report } from "@/lib/finance/monthly";
import { FinanceEditor, primary, type EditorTarget } from "./finance-editor";
import { DebtTracker } from "./record-editors";
import { CategoryPie } from "./category-pie";

function Balance({ person, report, edit }: { person?: Person; report: Report; edit: (t: EditorTarget) => void }) {
  const { opening, income, spending, left } = summary(report, person);
  const available = opening + income;
  const ratio = available > 0n ? (Number(spending) * 100) / Number(available) : 0;
  return (
    <article
      aria-label={person ? people[person] : "Gabungan"}
      className={
        "min-w-0 rounded-2xl border p-4 sm:p-5 " +
        (person
          ? "border-stone-200 bg-white"
          : "col-span-full border-emerald-950 bg-emerald-950 text-white lg:col-span-1")
      }
    >
      <h2 className="mb-2 font-semibold">{person ? people[person] : "Gabungan"}</h2>
      <p className="text-sm">{left < 0n ? "Defisit" : "Sisa setelah alokasi"}</p>
      <strong
        className={
          "text-lg tracking-tight sm:text-2xl " + (left < 0n ? (person ? "text-red-700" : "text-red-300") : "")
        }
      >
        {rupiah(left)}
      </strong>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-200">
        <div
          style={{ width: Math.min(100, available > 0n ? ratio : left < 0n ? 100 : 0) + "%" }}
          className={"h-full rounded-full " + (left < 0n ? "bg-red-500" : "bg-orange-400")}
        />
      </div>
      <p className="mt-2 mb-4 text-sm">
        {available > 0n
          ? ratio.toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "% dana teralokasi"
          : "Tidak ada dana tersedia"}
      </p>
      <div className="mb-2 flex flex-wrap justify-between gap-x-2 text-sm sm:text-base">
        Saldo bulan lalu <b>{rupiah(opening)}</b>
      </div>
      <div
        className={
          "flex flex-wrap justify-between gap-x-2 text-sm sm:text-base " +
          (person ? "text-emerald-800" : "text-emerald-200")
        }
      >
        Income <b>{rupiah(income)}</b>
      </div>
      <div
        className={
          "mt-2 flex flex-wrap justify-between gap-x-2 text-sm sm:text-base " +
          (person ? "text-orange-800" : "text-orange-200")
        }
      >
        Spending <b>{rupiah(spending)}</b>
      </div>
      {person && (
        <button className={button + " mt-4 w-full"} onClick={() => edit({ kind: "income", person })}>
          Edit income {people[person]}
        </button>
      )}
    </article>
  );
}
const spendingLimit = 5;
const persons = Object.keys(people) as Person[];
export function CashFlowClient({ month, today, report }: { month: string; today: string; report: Report }) {
  const router = useRouter();
  const [settingResult, setSettingResult] = useState<WriteResult | null>(null);
  const [expanded, setExpanded] = useState<Record<Person, boolean>>({ dika: false, affi: false });
  const [tab, setTab] = useState("Cash Flow");
  const [target, edit] = useState<EditorTarget | null>(null);
  const { save, busy, announcement } = useHouseholdMutation<FinanceCommand>({
    endpoint: "/api/finance",
    missing: "Data tidak ditemukan.",
    invalid: "Periksa nominal, sisa utang, tanggal, nama kategori atau data yang sudah disalin.",
    saved: "Perubahan disimpan.",
    deleted: "Catatan dihapus.",
  });
  const labels = Object.fromEntries(report.categories.map((c) => [c.code, c.label]));
  const prev = shiftMonth(month, -1),
    next = shiftMonth(month, 1);
  return (
    <div className="space-y-6 break-words tabular-nums">
      <h1 className="text-3xl font-bold tracking-tight">Keuangan</h1>
      <div className="flex flex-wrap gap-1 rounded-xl bg-stone-200/70 p-1 sm:w-fit">
        {["Cash Flow", "Debt Tracker", "Kategori"].map((name) => (
          <button
            key={name}
            className="min-h-11 grow rounded-lg px-2 text-sm font-semibold aria-pressed:bg-white aria-pressed:shadow-sm sm:px-5"
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {tab === "Cash Flow" ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold">{monthLabel(month)}</h2>
            <div className="flex min-w-0 items-center gap-2">
              {prev && (
                <Link className={button} href={"/cash-flow?month=" + prev} aria-label="Bulan sebelumnya">
                  ←
                </Link>
              )}
              <input
                className={inputClass + " min-w-0"}
                type="month"
                aria-label="Pilih bulan"
                min="0001-01"
                max="9998-12"
                value={month}
                onChange={(e) => {
                  if (e.target.value && e.target.validity.valid) router.push("/cash-flow?month=" + e.target.value);
                }}
              />
              {next && (
                <Link className={button} href={"/cash-flow?month=" + next} aria-label="Bulan berikutnya">
                  →
                </Link>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-stone-200 bg-white px-4 py-2">
            <button
              type="button"
              role="switch"
              aria-checked={report.carry_over}
              aria-label="Carry Over"
              aria-describedby="carry-description"
              disabled={busy}
              onClick={async () => {
                setSettingResult(null);
                setSettingResult(await save({
                  entity: "month_settings", action: "save",
                  data: { month: month + "-01", carry_over: !report.carry_over },
                }));
              }}
              className="flex min-h-11 w-full items-center justify-between gap-3 font-semibold disabled:opacity-60"
            >
              Carry Over
              <span className="flex items-center gap-2 text-sm">
                {report.carry_over ? "Aktif" : "Nonaktif"}
                <span className={`flex w-11 rounded-full p-1 ${report.carry_over ? "justify-end bg-emerald-800" : "bg-stone-400"}`}>
                  <span className="size-4 rounded-full bg-white" />
                </span>
              </span>
            </button>
            <p id="carry-description" className="pb-2 text-sm text-stone-600">
              {report.carry_over
                ? "Sisa atau defisit bulan lalu masuk ke saldo awal Dika dan Affinia. Matikan untuk memulai bulan ini dari nol."
                : "Saldo awal bulan ini nol untuk keduanya. Bulan berikutnya meneruskan sisa bulan ini jika Carry Over aktif."}
            </p>
            <MutationError result={settingResult} />
          </div>
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-3">
            <Balance report={report} edit={edit} />
            {persons.map((person) => (
              <Balance key={person} person={person} report={report} edit={edit} />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">Kewajiban bulanan</h2>
              <p className="text-sm text-stone-600">Setiap draf langsung mengurangi sisa uang bulan ini.</p>
            </div>
            <div>
              <button
                className={button + " bg-white disabled:cursor-default"}
                disabled={!report.previous.length || busy}
                onClick={() => edit({ kind: "copy" })}
              >
                Salin dari bulan sebelumnya
              </button>
              {!report.previous.length && (
                <p className="mt-1 text-xs text-stone-600">Tidak ada kewajiban baru untuk disalin.</p>
              )}
            </div>
          </div>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {persons.map((person) => {
              const items = report.items.filter((row) => row.person === person);
              const visible = expanded[person] ? items : items.slice(0, spendingLimit);
              return (
                <section
                  key={person}
                  aria-label={"Spending " + people[person]}
                  className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-base font-bold sm:text-lg">Spending {people[person]}</h3>
                    <button className={primary} onClick={() => edit({ kind: "spending", person })}>
                      + Tambah spending
                    </button>
                  </div>
                  {!items.length && <p className="my-6 text-sm text-stone-500">Belum ada kewajiban.</p>}
                  <ol id={`spending-${person}`} className="my-4 divide-y divide-stone-100">
                    {visible.map((row) => (
                      <li key={row.id}>
                        <button
                          className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg py-4 text-left hover:bg-stone-50"
                          onClick={() => edit({ kind: "spending", person, row })}
                        >
                          <span className="min-w-0">
                            <b className="block">{row.title}</b>
                            <span className="text-sm text-stone-600">
                              {row.transaction_date.slice(-2)} {monthLabel(month).split(" ")[0]} ·{" "}
                              {labels[row.category]}
                            </span>
                            {row.notes && <span className="block text-sm text-stone-500">{row.notes}</span>}
                          </span>
                          <span className="font-semibold">
                            {rupiah(row.amount)} <span className="text-xs font-normal underline">Edit</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                  {items.length > spendingLimit && (
                    <button
                      type="button"
                      className={button + " mb-4 w-full"}
                      aria-controls={`spending-${person}`}
                      aria-expanded={expanded[person]}
                      onClick={() => setExpanded((prev) => ({ ...prev, [person]: !prev[person] }))}
                    >
                      {expanded[person] ? "See Less" : "See More"}
                    </button>
                  )}
                  <p className="flex flex-wrap justify-between gap-x-2 text-sm sm:text-base border-t border-stone-200 pt-4 font-bold">
                    Total spending <span>{rupiah(summary(report, person).spending)}</span>
                  </p>
                </section>
              );
            })}
          </div>
          <CategoryPie report={report} />
        </>
      ) : tab === "Debt Tracker" ? (
        <DebtTracker report={report} edit={edit} />
      ) : (
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">Kategori spending</h2>
            <button className={primary} onClick={() => edit({ kind: "category" })}>
              + Tambah kategori
            </button>
          </div>
          <p className="my-4 text-sm">Perubahan nama berlaku untuk semua bulan.</p>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {report.categories.map((row) => (
              <li key={row.id}>
                <button
                  className={button + " flex w-full items-center justify-between gap-2 bg-white text-left"}
                  onClick={() => edit({ kind: "category", row })}
                >
                  <span className="min-w-0">{row.label}</span>
                  <span className="underline">Edit</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {target && (
        <FinanceEditor
          target={target}
          today={today}
          month={month}
          report={report}
          busy={busy}
          save={save}
          close={() => edit(null)}
        />
      )}
    </div>
  );
}
