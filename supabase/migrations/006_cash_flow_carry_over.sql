begin;

create table public.finance_month_settings (
  owner_id uuid not null references auth.users(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  carry_over boolean not null default true,
  primary key (owner_id, month)
);
alter table public.finance_month_settings enable row level security;
revoke all on public.finance_month_settings from public, anon, authenticated;
grant select, insert, update on public.finance_month_settings to authenticated;
create policy own_month_settings on public.finance_month_settings for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Reuse 005 for monthly spending, categories and the independent debt tracker.
alter function public.monthly_finance_report(date) rename to monthly_finance_base;
create function public.monthly_finance_report(p_month date) returns jsonb
language sql stable security invoker set search_path='' as $$
  with bounds as (
    select coalesce(max(month), '-infinity'::date) as start_month
    from public.finance_month_settings
    where owner_id=(select auth.uid()) and not carry_over and month <= p_month
  ), movements as (
    select person, amount from public.finance_monthly_income, bounds
    where owner_id=(select auth.uid()) and month >= start_month and month < p_month
    union all
    select person, -amount from public.finance_monthly_spending, bounds
    where owner_id=(select auth.uid()) and transaction_date >= start_month and transaction_date < p_month
  ), balances as (
    select person, sum(amount)::text as amount from movements group by person
  )
  select public.monthly_finance_base(p_month) || jsonb_build_object(
    'carry_over', start_month <> p_month,
    'opening', coalesce((select jsonb_object_agg(person,amount) from balances), '{}'::jsonb)
  ) from bounds
$$;
revoke all on function public.monthly_finance_report(date) from public,anon;
grant execute on function public.monthly_finance_report(date) to authenticated;
commit;
