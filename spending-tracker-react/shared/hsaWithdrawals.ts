import { z } from "zod";
import { available, cents, type Expense, type Row } from "./hsaExpense.js";

export const withdrawalCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("log"),
    id: z.uuid(),
    date: z.iso.date(),
    amount: cents,
  }),
  z.strictObject({
    action: z.literal("remove"),
    id: z.string().min(1).max(100),
  }),
]);
export type WithdrawalCommand = z.infer<typeof withdrawalCommand>;
export class WithdrawalError extends Error {}

// Older withdrawals had no shared ID. Keep them distinct, even on the same day.
function key(row: Row | Expense, index: number) {
  return (
    row.reimbursements[index].withdrawalId ??
    `${row.id}:${row.version}:${index}`
  );
}

export function withdrawalHistory(rows: Row[]) {
  const entries = new Map<
    string,
    {
      id: string;
      date: string;
      amount: number;
      proof?: { expenseId: string; index: number };
    }
  >();
  for (const row of rows) {
    row.reimbursements.forEach((item, index) => {
      const id = key(row, index);
      const prior = entries.get(id);
      if (prior) prior.amount += item.amount;
      else
        entries.set(id, {
          id,
          date: item.date,
          amount: item.amount,
          proof: item.proof ? { expenseId: row.id, index } : undefined,
        });
    });
  }
  return [...entries.values()].sort((a, b) => b.date.localeCompare(a.date));
}

// Called inside a single write transaction in both Postgres and IndexedDB.
// Only return changed expenses. A failed allocation must never partially save.
export function applyWithdrawal(
  expenses: Expense[],
  command: WithdrawalCommand,
) {
  const changes: Expense[] = [];
  const existing = expenses.filter((e) =>
    e.reimbursements.some((_, i) => key(e, i) === command.id),
  );
  if (command.action === "remove") {
    if (!existing.length)
      throw new WithdrawalError("Withdrawal changed. Refresh and try again.");
    return existing.map((e) => ({
      ...e,
      version: e.version + 1,
      reimbursements: e.reimbursements.filter(
        (_, i) => key(e, i) !== command.id,
      ),
    }));
  }
  if (existing.length)
    throw new WithdrawalError(
      "Withdrawal already logged. Refresh to see your balance.",
    );

  let remaining = command.amount;
  const eligible = expenses
    .filter(
      (e) =>
        available(e) > 0 &&
        e.payment <= command.date &&
        e.service <= command.date,
    )
    .sort(
      (a, b) => a.payment.localeCompare(b.payment) || a.id.localeCompare(b.id),
    );
  for (const e of eligible) {
    const amount = Math.min(available(e), remaining);
    changes.push({
      ...e,
      version: e.version + 1,
      reimbursements: [
        ...e.reimbursements,
        { withdrawalId: command.id, date: command.date, amount, proof: null },
      ],
    });
    remaining -= amount;
    if (!remaining) return changes;
  }
  throw new WithdrawalError(
    "The amount exceeds the available balance on that date.",
  );
}
