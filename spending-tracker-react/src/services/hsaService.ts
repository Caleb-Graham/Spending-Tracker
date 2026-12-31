import { authorizedFetch } from "./authorizedFetch";
import { openDB } from "idb";
import { Expense, Row, summary } from "../../shared/hsaExpense";

import {
  applyWithdrawal,
  type WithdrawalCommand,
} from "../../shared/hsaWithdrawals";

export const isLocalPreview =
  import.meta.env.DEV && import.meta.env.VITE_HSA_API !== "true";
const conflict = "This expense has changed. Reload before editing.";
async function request(method: string, id = "", body?: object) {
  const response = await authorizedFetch(
    id ? `/api/hsa?id=${encodeURIComponent(id)}` : "/api/hsa",
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  );
  if (response.status === 422) throw new Error((await response.json()).error);
  if (response.status === 409) throw new Error(conflict);
  if (
    !response.ok ||
    ((method === "GET" || method === "POST") &&
      !response.headers.get("content-type")?.includes("application/json"))
  )
    throw new Error(
      "Could not access HSA storage. Check your connection and sign-in.",
    );
  if (method === "GET" || method === "POST") return response.json();
  if (response.status === 200 && (await response.json()).cleanupWarning)
    return "Changes saved, but some removed files could not be deleted from private storage.";
}

export async function downloadHsaFile(
  expenseId: string,
  fileId: string,
  name: string,
) {
  const params = new URLSearchParams({ id: expenseId, fileId });
  const response = await authorizedFetch(`/api/hsa?${params}`, {
    cache: "no-store",
  });
  if (
    !response.ok ||
    !response.headers.get("content-disposition")?.startsWith("attachment")
  )
    throw new Error("Download failed");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function createHsaService(user: string) {
  const database = () =>
    openDB("hsa-" + user, 1, {
      upgrade(db) {
        db.createObjectStore("expenses", { keyPath: "id" });
      },
    });
  return {
    async list(): Promise<Row[]> {
      if (!isLocalPreview) return request("GET");
      const db = await database();
      try {
        return (await db.getAll("expenses")).map(summary);
      } finally {
        db.close();
      }
    },
    async get(id: string): Promise<Expense> {
      if (!isLocalPreview) return request("GET", id);
      const db = await database();
      try {
        const e = await db.get("expenses", id);
        if (!e) throw new Error(conflict);
        return e;
      } finally {
        db.close();
      }
    },
    async withdraw(
      command: WithdrawalCommand,
    ): Promise<{ rows: Row[]; cleanupWarning: boolean }> {
      if (!isLocalPreview) return request("POST", "", command);
      const db = await database();
      try {
        const tx = db.transaction("expenses", "readwrite");
        const expenses: Expense[] = await tx.store.getAll();
        const changes = applyWithdrawal(expenses, command);
        for (const e of changes) await tx.store.put(e);
        const rows = (await tx.store.getAll()).map(summary);
        await tx.done;
        return { rows, cleanupWarning: false };
      } finally {
        db.close();
      }
    },
    async write(e: Expense, remove = false) {
      if (!isLocalPreview)
        return remove
          ? request("DELETE", "", { id: e.id, version: e.version })
          : request("PUT", "", e);
      const db = await database();
      try {
        const tx = db.transaction("expenses", "readwrite");
        const current = await tx.store.get(e.id);
        if ((current?.version ?? 0) !== e.version) throw new Error(conflict);
        if (current?.reimbursements.length && (remove || !e.receipt))
          throw new Error("This receipt supports a logged withdrawal.");
        if (remove) await tx.store.delete(e.id);
        else await tx.store.put({ ...e, version: e.version + 1 });
        await tx.done;
      } finally {
        db.close();
      }
    },
  };
}
