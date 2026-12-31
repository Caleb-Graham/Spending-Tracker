import "fake-indexeddb/auto";
import { expect, test, vi } from "vitest";
import { withdrawalHistory } from "../../shared/hsaWithdrawals";
import { createHsaService } from "./hsaService";
import { schema, toCents, reimbursed } from "../../shared/hsaExpense";

// Keep storage tests offline even when localhost uses the Neon API.
vi.hoisted(() => vi.stubEnv("VITE_HSA_API", "false"));

const receipt = {
  name: "sample.pdf",
  data: "data:application/pdf;base64,JVBERi0=",
};
const expense = schema.parse({
  id: crypto.randomUUID(),
  version: 0,
  service: "2026-04-01",
  payment: "2026-05-01",
  patient: "Sample",
  provider: "Test",
  description: "",
  notes: "",
  paid: toCents("100.10"),
  receipt,
  reimbursements: [
    { amount: toCents("25.11"), date: "2026-06-01", proof: receipt },
  ],
});
test("stores receipts and proof separately by user, prevents stale writes and deletes", async () => {
  const db = createHsaService("test");
  await db.write(expense);
  expect(await createHsaService("other").list()).toEqual([]);
  const [row] = await db.list();
  expect(row.receipt).toBe(true);
  expect(row.paid - reimbursed(row)).toBe(7499);
  const saved = await createHsaService("test").get(row.id);
  expect(saved).toEqual({ ...expense, version: 1 });
  await db.write({ ...saved, notes: "updated" });
  await expect(db.write(saved, true)).rejects.toThrow("changed");
  await expect(db.write(await db.get(row.id), true)).rejects.toThrow(
    "supports",
  );
  const [legacy] = withdrawalHistory(await db.list());
  expect(legacy.proof).toEqual({ expenseId: row.id, index: 0 });
  await db.withdraw({ action: "remove", id: legacy.id });
  await db.write(await db.get(row.id), true);
  expect(await db.list()).toEqual([]);
});
test("allows exact payoff and rejects excess and unsupported files", () => {
  const payment = { ...expense.reimbursements[0], amount: 7499 };
  const full = {
    ...expense,
    reimbursements: [...expense.reimbursements, payment],
  };
  expect(schema.safeParse(full).success).toBe(true);
  payment.amount++;
  expect(schema.safeParse(full).success).toBe(false);
  expect(
    schema.safeParse({
      ...expense,
      receipt: { ...receipt, data: "data:text/html;base64,AAAA" },
    }).success,
  ).toBe(false);
});

test("one withdrawal spans receipts, persists and can be removed in full", async () => {
  const db = createHsaService("pool");
  const a = { ...expense, reimbursements: [] };
  const b = { ...a, id: crypto.randomUUID(), payment: "2026-06-01" };
  await db.write(b);
  await db.write(a);
  await db.write({ ...a, id: crypto.randomUUID(), receipt: null });
  const command = {
    action: "log" as const,
    id: crypto.randomUUID(),
    date: "2026-07-01",
    amount: 15012,
  };
  await expect(db.withdraw({ ...command, date: "2026-05-31" })).rejects.toThrow(
    "balance",
  );
  await db.withdraw(command);
  const rows = await createHsaService("pool").list();
  expect(rows.find((e) => e.id === a.id)?.reimbursements[0].amount).toBe(10010);
  expect(rows.find((e) => e.id === b.id)?.reimbursements[0].amount).toBe(5002);
  await expect(db.withdraw(command)).rejects.toThrow("already");
  await expect(
    db.withdraw({ ...command, id: crypto.randomUUID(), amount: 5009 }),
  ).rejects.toThrow("balance");
  expect(await db.list()).toEqual(rows);
  const full = { ...command, id: crypto.randomUUID(), amount: 5008 };
  await db.withdraw(full);
  await db.withdraw({ action: "remove", id: command.id });
  expect((await db.list()).flatMap((e) => e.reimbursements)).toEqual([
    { withdrawalId: full.id, date: full.date, amount: 5008, proof: false },
  ]);
});
