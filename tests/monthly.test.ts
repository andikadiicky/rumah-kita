import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { moveDate, summary, type Report } from "../src/lib/finance/monthly";
import { financeCommandSchema } from "../src/lib/finance/model";
const owner = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
test("monthly draft dates, ownership and negative balances", () => {
  assert.equal(moveDate("2026-01-31", "2026-02"), "2026-02-28");
  assert.equal(moveDate("2028-01-31", "2028-02"), "2028-02-29");
  assert.equal(moveDate("2026-12-01", "2027-01"), "2027-01-01");
  assert.equal(summary({ totals: [{ person: "affi", income: 0, spending: "123" }] }).left, -123n);
  const data = { month: "2026-12-01", amount: 0, person: "dika" };
  for (const patch of [{ owner_id: other }, { month: "2026-12-02" }, { amount: -1 }, { amount: 1.5 }]) {
    assert.equal(
      financeCommandSchema.safeParse({ entity: "income", action: "save", data: { ...data, ...patch } }).success,
      false,
    );
  }
});
test("005 migrates eligible rows, isolates accounts and copies atomically without changing debts", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$;
 grant usage on schema auth,public to authenticated;
 insert into auth.users values ('${owner}'),('${other}');`);
    const migrate = async (name: string) =>
      db.exec(await readFile("supabase/migrations/" + name + ".sql", "utf8"));
    await migrate("003_cash_flow");
    await migrate("004_finance_categories_and_tracker");
    await db.exec(`insert into finance_transactions(owner_id,transaction_date,person,kind,title,category,status,amount) values
 ('${owner}','2026-12-01','dika','income','A','gaji','paid',900),
 ('${owner}','2026-12-01','dika','income','B','gaji','paid',100),
 ('${owner}','2026-12-01','affi','income','C','gaji','pending',900),
 ('${owner}','2026-12-31','dika','expense','D','wifi','pending',350),
 ('${owner}','2026-12-02','affi','expense','E','wifi','paid',150),
 ('${owner}','2026-12-02','affi','expense','F','wifi','cancelled',850);`);
    await migrate("005_monthly_finance");
    await db.exec(`set role authenticated;set request.jwt.claim.sub='${owner}'`);
    const read = async (month = "2026-12") =>
      (await db.query<{ r: Report }>("select monthly_finance_report($1) r", [month + "-01"])).rows[0].r;
    const r = await read();
    assert.deepEqual(summary(r), { income: 1000n, spending: 500n, left: 500n });
    assert.equal(summary(r, "affi").left, -150n);
    assert.equal(r.breakdown.length, 2);
    const [a, b] = r.items;
    const insert =
      "insert into finance_monthly_spending(owner_id,transaction_date,person,title,category,amount,copied_from) values ";
    const row = (id: string, person: string) => `('${owner}','2027-01-01','${person}','Baru','wifi',99,'${id}')`;
    await db.exec(insert + row(a.id, a.person));
    await assert.rejects(db.exec(insert + row(b.id, b.person) + "," + row(a.id, a.person)));
    const jan = await read("2027-01");
    assert.equal(jan.previous.length, 1);
    assert.equal(summary(jan).left, -99n);
    await db.exec(`insert into finance_debts(id,owner_id,title,person,principal,counterparty,direction) values
 ('${owner}','${owner}','CC','dika',500,'Bank','payable');
 insert into finance_debt_payments(owner_id,debt_id,payment_date,amount,status) values
 ('${owner}','${owner}','2026-10-01',100,'paid'),('${owner}','${owner}','2026-11-01',50,'paid'),
 ('${owner}','${owner}','2026-12-01',200,'pending')`);
    const result = await read();
    assert.equal(result.debts[0].paid, 150);
    assert.equal(result.debts[0].last_payment, "2026-11-01");
    assert.deepEqual(summary(result), summary(r));
    await assert.rejects(
      db.exec(
        `insert into finance_debt_payments(owner_id,debt_id,payment_date,amount,status) values ('${owner}','${owner}','2026-11-01',351,'paid')`,
      ),
    );
    await db.exec("update finance_debt_payments set amount=400 where payment_date='2026-11-01'");
    assert.equal((await read()).debts[0].paid, 500);
    await db.exec("delete from finance_debt_payments where payment_date='2026-11-01'");
    assert.equal((await read()).debts[0].last_payment, "2026-10-01");
    assert.equal((await read()).debts[0].paid, 100);
    await db.exec(`insert into finance_monthly_income values ('${owner}','2026-12-01','affi',750)
      on conflict(owner_id,month,person) do update set amount=excluded.amount;
      update finance_monthly_spending set amount=250 where id='${a.id}'`);
    assert.equal(summary(await read(), "affi").left, 500n);
    assert.equal(summary(await read("2027-01")).left, -99n);
    await db.exec(`set request.jwt.claim.sub='${other}'`);
    assert.equal((await read()).items.length, 0);
    assert.equal(summary(await read()).income, 0n);
    assert.equal((await read()).debts.length, 0);
    await assert.rejects(db.exec(insert + row(b.id, b.person)));
  } finally {
    await db.close();
  }
});
