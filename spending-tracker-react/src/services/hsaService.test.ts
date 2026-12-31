import "fake-indexeddb/auto";
import { expect, test, vi } from "vitest";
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
