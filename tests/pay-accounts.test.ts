import assert from "node:assert/strict";
import test from "node:test";
import { forgetResults } from "../lib/kept-results.ts";
import { forgetAccounts, keptAccounts, lookUpAccounts } from "../lib/pay-accounts.ts";

const act = { id: "act", members: [{ id: "m1" }] };
const forget = () => { forgetResults(); forgetAccounts(); };

test("Payments and its acts share one question about bank details", async () => {
  forget();
  let asked = 0;
  const ask = async () => ++asked;
  assert.deepEqual(await Promise.all([lookUpAccounts(act, ask), lookUpAccounts(act, ask)]), [1, 1]);
  assert.equal(await lookUpAccounts(act, ask), 1);
  assert.equal(await lookUpAccounts(act, ask, true), 2);
  assert.equal(keptAccounts(act), 2);
  assert.equal(keptAccounts({ ...act, members: [{ id: "m2" }] }), undefined);
});

test("a failed question leaves no old answer about bank details", async () => {
  forget();
  await lookUpAccounts(act, async () => "old");
  await assert.rejects(lookUpAccounts(act, async () => { throw Error("No answer"); }, true));
  assert.equal(keptAccounts(act), undefined);
});

test("an answer that arrives after signing out is not kept", async () => {
  forget();
  let answer = (_: string) => {};
  const late = lookUpAccounts(act, () => new Promise<string>((resolve) => { answer = resolve; }));
  forget();
  answer("late");
  await late;
  assert.equal(keptAccounts(act), undefined);
});
