import { del, put } from "@vercel/blob";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  storedFile,
  type Expense,
  type Proof,
} from "../../shared/hsaExpense.js";

type FileRef = z.infer<typeof storedFile>;
export type Documents = { receipt: FileRef | null; proofs: (FileRef | null)[] };
export const pathname = (file: FileRef) => `hsa/${file.fileId}`;
export function files(documents: Documents): FileRef[] {
  return [documents.receipt, ...documents.proofs].filter(
    (f): f is FileRef => !!f,
  );
}
export async function cleanup(removed: FileRef[]) {
  if (!removed.length) return true;
  try {
    await del(removed.map(pathname));
    return true;
  } catch {
    console.error(
      "HSA Blob cleanup failed for file IDs",
      removed.map((f) => f.fileId),
    );
    return false;
  }
}

export async function prepareDocuments(e: Expense, previous: Documents) {
  const old = files(previous);
  const inputs = [e.receipt, ...e.reimbursements.map((r) => r.proof)];
  // Only allow a saved reference once, and only from this owner's current expense.
  const available = new Map(old.map((file) => [file.fileId, file]));
  for (const file of inputs) {
    if (!file || !("fileId" in file)) continue;
    const original = available.get(file.fileId);
    if (!original || original.size !== file.size || original.name !== file.name)
      return null;
    available.delete(file.fileId);
  }
  const created: FileRef[] = [];
  async function save(file: Proof): Promise<FileRef | null> {
    if (!file || "fileId" in file) return file;
    const [header, data] = file.data.split(",");
    const bytes = Buffer.from(data, "base64");
    const ref = { fileId: randomUUID(), name: file.name, size: bytes.length };
    await put(pathname(ref), bytes, {
      access: "private",
      contentType: header.slice(5, -7),
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    created.push(ref);
    return ref;
  }
  try {
    const documents: Documents = { receipt: await save(e.receipt), proofs: [] };
    for (const r of e.reimbursements)
      documents.proofs.push(await save(r.proof));
    return { documents, created, removed: [...available.values()] };
  } catch (error) {
    await cleanup(created);
    throw error;
  }
}
