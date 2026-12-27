"use client";
import { useState } from "react";
import { ArcElement, Chart as ChartJS, Tooltip } from "chart.js";
import { Doughnut } from "react-chartjs-2";
import { people, rupiah } from "@/lib/finance/model";
import { type Report } from "@/lib/finance/monthly";
import { buttonClass } from "@/components/household-form";
ChartJS.register(ArcElement, Tooltip);
const palette = ["#186452", "#d68a3e", "#6674b4", "#c65b68", "#89a663", "#92699d", "#5295af", "#b87752"];
export function CategoryPie({ report }: { report: Report }) {
  const [filter, setFilter] = useState("all");
  const groups = report.categories
    .map((c) => ({
      ...c,
      sum: report.breakdown
        .filter((r) => r.category === c.code && (filter === "all" || filter === r.person))
        .reduce((s, r) => s + BigInt(r.amount), 0n),
    }))
    .filter((c) => c.sum > 0n)
    .sort((a, b) => Number(b.sum - a.sum));
  const total = groups.reduce((s, c) => s + c.sum, 0n);
  const share = (index: number) =>
    ((Number(groups[index].sum) * 100) / Number(total)).toLocaleString("id-ID", { maximumFractionDigits: 1 }) +
    "%";
  const colors = groups.map((_, i) => palette[i % palette.length]);
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5">
      <h2 className="text-xl font-bold">Spending per kategori</h2>
      <div className="my-4 flex flex-wrap gap-2">
        {Object.entries({ all: "Gabungan", ...people }).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={filter === key}
            className={buttonClass + " aria-pressed:bg-emerald-100"}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {groups.length ? (
        <div className="grid items-center gap-5 md:grid-cols-[2fr_3fr]">
          <div className="relative mx-auto aspect-square w-full max-w-64">
            <Doughnut
              aria-label={"Spending " + rupiah(total)}
              role="img"
              data={{
                labels: groups.map((c) => c.label),
                datasets: [{ data: groups.map((c) => Number(c.sum)), backgroundColor: colors }],
              }}
              options={{
                cutout: "72%",
                animation: false,
                plugins: {
                  tooltip: {
                    callbacks: {
                      label: (ctx) => rupiah(groups[ctx.dataIndex].sum) + " · " + share(ctx.dataIndex),
                    },
                  },
                },
              }}
            />
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center text-sm">
              <span>Total</span>
              <strong>{rupiah(total)}</strong>
            </div>
          </div>
          <div>
            {groups.map((c, i) => (
              <details key={filter + c.id} className="border-b border-stone-100 py-2">
                <summary className="min-h-11 cursor-pointer py-2">
                  <span className="mr-2 inline-block size-3 rounded-full" style={{ background: colors[i] }} />
                  {c.label} · {share(i)} <b className="float-right">{rupiah(c.sum)}</b>
                </summary>
                {report.items
                  .filter((r) => r.category === c.code && (filter === "all" || filter === r.person))
                  .map((r) => (
                    <p key={r.id} className="clear-both py-2 text-sm">
                      {r.transaction_date.slice(-2)} · {people[r.person]} · {r.title} · {rupiah(r.amount)}{" "}
                      {r.notes}
                    </p>
                  ))}
              </details>
            ))}
          </div>
        </div>
      ) : (
        <p>Belum ada spending untuk pilihan ini.</p>
      )}
    </section>
  );
}
