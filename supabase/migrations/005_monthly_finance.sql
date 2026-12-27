begin;

alter table public.finance_debts alter column start_date drop not null, alter column counterparty drop not null;
create table public.finance_monthly_income (
  owner_id uuid not null references auth.users on delete cascade,
  month date not null check(extract(day from month)=1),
  person text not null check(person in ('dika','affi')),
  amount bigint not null check(amount between 0 and 9007199254740991),
  primary key(owner_id,month,person)
);

create table public.finance_monthly_spending (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  transaction_date date not null,
  person text not null check(person in ('dika','affi')),
  title text not null check(char_length(btrim(title)) between 1 and 200),
  category text not null check(category not in ('transfer','saldo_awal')),
  amount bigint not null check(amount between 1 and 999999999999),
  notes text not null default '' check(char_length(notes)<=2000),
  copied_from uuid,
  unique(owner_id,copied_from),
  foreign key(owner_id,category) references public.finance_categories(owner_id,code)
);
create index monthly_spending_date on public.finance_monthly_spending(owner_id,transaction_date);

-- Keep the original ledger intact. Reuse transaction IDs for traceability.
insert into public.finance_monthly_income
select owner_id,date_trunc('month',transaction_date)::date,person,sum(amount)
from public.finance_transactions where kind='income' and status='paid'
group by 1,2,3;
insert into public.finance_monthly_spending(id,owner_id,transaction_date,person,title,category,amount,notes)
select id,owner_id,transaction_date,person,title,category,amount,notes
from public.finance_transactions where kind='expense' and status in ('paid','pending');

alter table public.finance_monthly_income enable row level security;
alter table public.finance_monthly_spending enable row level security;
create policy own_income on public.finance_monthly_income for all to authenticated
using (owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy own_spending on public.finance_monthly_spending for all to authenticated
using (owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
revoke all on public.finance_monthly_income, public.finance_monthly_spending from public,anon,authenticated;
grant select,insert,update on public.finance_monthly_income to authenticated;
grant select,delete on public.finance_monthly_spending to authenticated;
grant insert(owner_id,transaction_date,person,title,category,amount,notes,copied_from),
      update(transaction_date,person,title,category,amount,notes) on public.finance_monthly_spending to authenticated;

-- A single multi-row INSERT is atomic. Keep provenance even if the original is deleted later.
create function public.check_monthly_source() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if date_trunc('month',old.transaction_date)<>date_trunc('month',new.transaction_date) then
      raise exception 'Invalid month';
    end if;
  elsif new.copied_from is not null and not exists (
    select 1 from public.finance_monthly_spending s
    where s.id=new.copied_from and s.owner_id=new.owner_id and s.person=new.person
      and date_trunc('month',s.transaction_date)=date_trunc('month',new.transaction_date)-interval '1 month'
  ) then raise exception 'Invalid source';
  end if;
  return new;
end $$;
create trigger monthly_source before insert or update on public.finance_monthly_spending
for each row execute function public.check_monthly_source();

create function public.monthly_finance_report(p_month date) returns jsonb
language sql stable security invoker set search_path='' as $$
with items as (
  select id,transaction_date,person,title,category,amount,notes,copied_from
  from public.finance_monthly_spending
  where owner_id=(select auth.uid()) and transaction_date>=p_month-interval '1 month'
    and transaction_date<p_month+interval '1 month'
), current_items as (select * from items where transaction_date>=p_month),
totals as (
  select p.person,coalesce(i.amount,0) income,
    (select coalesce(sum(amount),0)::text from current_items s where s.person=p.person) spending
  from (values ('dika'),('affi')) p(person)
  left join public.finance_monthly_income i on i.owner_id=(select auth.uid()) and i.month=p_month and i.person=p.person
), breakdown as (
  select category,person,sum(amount)::text amount from current_items group by category,person
), payments as (
  select id,debt_id,payment_date,amount,notes from public.finance_debt_payments
  where owner_id=(select auth.uid()) and status='paid'
), debts as (
  select d.id,d.title,d.person,d.principal,d.start_date,
    coalesce(sum(p.amount),0) paid,max(p.payment_date) last_payment
  from public.finance_debts d left join payments p on p.debt_id=d.id
  where d.owner_id=(select auth.uid()) and d.direction='payable' group by d.id
)
select jsonb_build_object(
 'totals',(select jsonb_agg(t) from totals t),
 'items',coalesce((select jsonb_agg(s order by transaction_date,id) from current_items s),'[]'),
 'previous',coalesce((select jsonb_agg(s order by transaction_date,id) from items s where transaction_date<p_month
    and not exists(select 1 from current_items c where c.copied_from=s.id)),'[]'),
 'breakdown',coalesce((select jsonb_agg(b) from breakdown b),'[]'),
 'categories',coalesce((select jsonb_agg(jsonb_build_object('id',id,'code',code,'label',label) order by label)
    from public.finance_categories where owner_id=(select auth.uid()) and code not in ('transfer','saldo_awal')),'[]'),
 'debts',coalesce((select jsonb_agg(d order by paid=principal,title,id) from debts d),'[]'),
 'payments',coalesce((select jsonb_agg(p order by payment_date desc,id) from payments p
   where exists(select 1 from debts d where d.id=p.debt_id)),'[]')
) $$;
revoke all on function public.monthly_finance_report(date) from public,anon;
grant execute on function public.monthly_finance_report(date) to authenticated;
commit;
