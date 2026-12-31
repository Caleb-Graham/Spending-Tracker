import type { Pool } from "pg";
import { summary, type Expense, type Row } from "../../shared/hsaExpense.js";
import {
  applyWithdrawal,
  type WithdrawalCommand,
} from "../../shared/hsaWithdrawals.js";
import { type Documents, prepareDocuments } from "./documents.js";

type StoredExpense = { details: Row; version: number; documents: Documents };
export function hydrate({
  details,
  documents,
  version,
}: StoredExpense): Expense {
  return {
    ...details,
    version,
    receipt: documents.receipt,
    reimbursements: details.reimbursements.map((r, i) => ({
      ...r,
      proof: documents.proofs[i] ?? null,
    })),
  };
}

export async function saveWithdrawal(
  db: Pool,
  owner: string,
  command: WithdrawalCommand,
) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // Lock in a stable order so two withdrawals can't spend the same balance.
    const { rows } = await client.query<StoredExpense>(
      "SELECT details,documents,version FROM public.hsa_expenses WHERE owner_id=$1 ORDER BY id FOR UPDATE",
      [owner],
    );
    const expenses = rows.map(hydrate);
    const changes = applyWithdrawal(expenses, command);
    const originals = new Map(
      rows.map((row) => [row.details.id, row.documents]),
    );
    const removed = [];
    for (const e of changes) {
      const prepared = await prepareDocuments(e, originals.get(e.id)!);
      if (!prepared) throw new Error("Invalid stored files");
      removed.push(...prepared.removed);
      const result = await client.query(
        "UPDATE public.hsa_expenses SET details=$3,documents=$4,version=version+1 WHERE owner_id=$1 AND id=$2 AND version=$5",
        [owner, e.id, summary(e), prepared.documents, e.version - 1],
      );
      if (result.rowCount !== 1) throw new Error("Receipt update failed");
    }
    const updated = new Map(changes.map((e) => [e.id, e]));
    await client.query("COMMIT");
    return {
      rows: expenses.map((e) => summary(updated.get(e.id) ?? e)),
      removed,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
