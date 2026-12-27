"use client";
import { useEffect, useRef, useState } from "react";
import {
  buttonClass as button,
  inputClass as input,
  MutationError,
  type Save,
  type WriteResult,
} from "@/components/household-form";
import {
  people,
  monthLabel,
  shiftMonth,
  financeCommandSchema,
  type FinanceCommand,
  type Person,
  type FinanceCategory,
} from "@/lib/finance/model";
import { moveDate, type Item, type Loan, type Payment, type Report } from "@/lib/finance/monthly";

export type EditorTarget =
  | { kind: "income"; person: Person }
  | { kind: "spending"; person: Person; row?: Item }
  | { kind: "copy" }
  | { kind: "category"; row?: FinanceCategory }
  | { kind: "debt"; row?: Loan }
  | { kind: "payment"; loan: Loan; row?: Payment };
export const primary =
  "min-h-11 rounded-xl bg-emerald-900 px-4 py-2 font-semibold text-sm text-white hover:bg-emerald-800 disabled:opacity-50";

function Money({
  value,
  name = "amount",
  label = "Nominal (Rp)",
  zero = false,
}: {
  value?: number;
  name?: string;
  label?: string;
  zero?: boolean;
}) {
  const [digits, setDigits] = useState(value?.toString() ?? "");
  return (
    <label>
      {label}
      <input
        required
        inputMode="numeric"
        className={input}
        placeholder="0"
        pattern={zero ? "[0-9.]+" : "[1-9][0-9.]*"}
        value={digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}
        onChange={(e) => {
          const v = e.target.value.replaceAll(".", "").replace(/^0+(?=\d)/, "");
          if (/^\d*$/.test(v)) setDigits(v);
        }}
      />
      <input type="hidden" name={name} value={digits} />
    </label>
  );
}
function Fields({
  row,
  report,
  month,
  prefix = "",
  date,
}: {
  row?: Item;
  report: Report;
  month: string;
  prefix?: string;
  date: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label>
        Nama kewajiban
        <input className={input} name={prefix + "title"} required maxLength={200} defaultValue={row?.title} />
      </label>
      <label>
        Tanggal
        <input
          className={input}
          type="date"
          required
          name={prefix + "date"}
          min={month + "-01"}
          max={moveDate("31", month)}
          defaultValue={date}
        />
      </label>
      <label>
        Kategori
        <select className={input} name={prefix + "category"} defaultValue={row?.category ?? "kewajiban"} required>
          {report.categories.map((c) => (
            <option key={c.id} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <Money name={prefix + "amount"} value={row?.amount} />
      <label className="sm:col-span-2">
        Catatan (opsional)
        <input className={input} name={prefix + "notes"} maxLength={2000} defaultValue={row?.notes} />
      </label>
    </div>
  );
}
export function FinanceEditor({
  target: t,
  month,
  report,
  today,
  save,
  busy,
  close,
}: {
  target: EditorTarget;
  month: string;
  report: Report;
  today: string;
  save: Save<FinanceCommand>;
  busy: boolean;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [result, setResult] = useState<WriteResult | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [selected, setSelected] = useState(() => new Set(report.previous.map((r) => r.id)));
  const id = "row" in t ? t.row?.id : undefined;
  const entity = t.kind === "payment" ? "debt_payment" : t.kind;
  const heading =
    t.kind === "income"
      ? "Income " + people[t.person] + " · " + monthLabel(month)
      : t.kind === "copy"
        ? "Salin dari " + monthLabel(shiftMonth(month, -1) ?? month)
        : t.kind === "spending"
          ? "Spending " + people[t.person]
          : t.kind === "category"
            ? "Kategori"
            : t.kind === "payment"
              ? "Pembayaran · " + t.loan.title
              : "Utang";
  async function submit(data: FormData) {
    const get = (name: string) => String(data.get(name) ?? "");
    function fields(prefix: string, person: Person) {
      return {
        person,
        title: get(prefix + "title"),
        transaction_date: get(prefix + "date"),
        category: get(prefix + "category"),
        amount: Number(get(prefix + "amount")),
        notes: get(prefix + "notes"),
      };
    }
    function command() {
      if (confirm) return { entity, action: "delete", data: { id } };
      switch (t.kind) {
        case "copy":
          return {
            entity: "spending",
            action: "copy",
            data: report.previous
              .filter((row) => selected.has(row.id))
              .map((row) => ({ ...fields(row.id, row.person), copied_from: row.id })),
          };
        case "spending":
          return { entity, action: "save", data: { id, ...fields("", t.person) } };
        case "income":
          return {
            entity,
            action: "save",
            data: { person: t.person, month: month + "-01", amount: Number(get("amount")) },
          };
        case "category":
          return { entity, action: "save", data: { id, label: get("label") } };
        case "debt":
          return {
            entity,
            action: "save",
            data: {
              id,
              title: get("title"),
              person: get("person"),
              principal: Number(get("amount")),
              direction: "payable",
            },
          };
        case "payment":
          return {
            entity,
            action: "save",
            data: {
              id,
              debt_id: t.loan.id,
              payment_date: get("date"),
              amount: Number(get("amount")),
              status: "paid",
              notes: t.row?.notes ?? "",
            },
          };
      }
    }
    const parsed = financeCommandSchema.safeParse(command());
    if (!parsed.success)
      return setResult({ ok: false, message: "Periksa nama, tanggal, dan nominal Rupiah utuh." });
    const response = await save(parsed.data);
    if (response.ok) close();
    else setResult(response);
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="edit-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="m-auto max-h-[90dvh] w-[min(94vw,38rem)] rounded-2xl p-5 text-stone-800 backdrop:bg-stone-950/45"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <h2 id="edit-title" className="mb-4 text-xl font-bold break-words">
          {heading}
        </h2>
        <fieldset
          disabled={busy || confirm}
          hidden={confirm}
          className="min-w-0 space-y-4 text-sm font-medium [&>label]:block"
        >
          {t.kind === "income" && <Money zero value={report.totals.find((r) => r.person === t.person)?.income} />}
          {t.kind === "spending" && (
            <Fields
              report={report}
              month={month}
              date={t.row?.transaction_date ?? (today.startsWith(month) ? today : month + "-01")}
              row={t.row}
            />
          )}
          {t.kind === "copy" && (
            <>
              <p>
                Pilih dan sesuaikan kewajiban untuk {monthLabel(month)}. Income dan pembayaran utang tidak ikut
                disalin.
              </p>
              {report.previous.map((row) => (
                <div key={row.id} className="rounded-xl border border-stone-200 p-3">
                  <label className="flex min-h-11 items-center gap-2 break-all">
                    <input
                      className="size-6 shrink-0 accent-emerald-900"
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(row.id);
                        else next.delete(row.id);
                        setSelected(next);
                      }}
                    />
                    {people[row.person]} · {row.title}
                  </label>
                  <fieldset disabled={!selected.has(row.id)} className="min-w-0 disabled:opacity-50">
                    <Fields
                      report={report}
                      month={month}
                      date={moveDate(row.transaction_date, month)}
                      prefix={row.id}
                      row={row}
                    />
                  </fieldset>
                </div>
              ))}
            </>
          )}
          {t.kind === "category" && (
            <label>
              Nama kategori
              <input required className={input} name="label" maxLength={80} defaultValue={t.row?.label} />
            </label>
          )}
          {t.kind === "debt" && (
            <>
              <label>
                Nama utang
                <input name="title" className={input} required maxLength={200} defaultValue={t.row?.title} />
              </label>
              <label>
                Pemilik
                <select name="person" className={input} defaultValue={t.row?.person}>
                  {Object.entries(people).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <Money label="Total utang (Rp)" value={t.row?.principal} />
            </>
          )}
          {t.kind === "payment" && (
            <>
              <Money value={t.row?.amount} />
              <label>
                Tanggal pembayaran
                <input
                  type="date"
                  className={input}
                  name="date"
                  required
                  min={t.loan.start_date ?? undefined}
                  max={today}
                  defaultValue={t.row?.payment_date ?? today}
                />
              </label>
            </>
          )}
        </fieldset>
        {confirm && <p>Hapus catatan ini{t.kind === "debt" ? " beserta seluruh riwayat pembayaran" : ""}?</p>}
        <MutationError result={result} />
        <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 bg-white py-2">
          {id && t.kind !== "category" && !confirm && (
            <button
              type="button"
              className={button + " mr-auto text-red-800"}
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              Hapus
            </button>
          )}
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => (confirm ? setConfirm(false) : close())}
          >
            Batal
          </button>
          <button type="submit" className={primary} disabled={busy || (t.kind === "copy" && !selected.size)}>
            {busy
              ? "Menyimpan…"
              : confirm
                ? "Ya, hapus"
                : t.kind === "copy"
                  ? "Salin (" + selected.size + ")"
                  : "Simpan"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
