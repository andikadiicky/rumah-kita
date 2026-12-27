import { redirect } from "next/navigation";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase/server";
import { monthStart } from "@/lib/finance/model";
import { todayInJakarta } from "@/lib/date";
import { CashFlowClient } from "./cash-flow-client";

export default async function CashFlowPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!hasSupabaseConfiguration()) redirect("/login");
  const client = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) redirect("/login");
  const params = await searchParams;
  const month = monthStart(params.month);
  if (params.month !== month) redirect(`/cash-flow?month=${month}`);
  const { data, error: reportError } = await client.rpc("monthly_finance_report", { p_month: month + "-01" });
  if (reportError || !data) throw new Error("Data keuangan belum dapat dimuat.");
  return <CashFlowClient key={month} month={month} today={todayInJakarta()} report={data} />;
}
