import { z } from "zod";

const upload = z.object({
  name: z.string().min(1).max(255),
  data: z
    .string()
    .max(4194400)
    .regex(
      /^data:(application\/pdf|image\/(png|jpeg));base64,[A-Za-z0-9+/]+={0,2}$/,
    )
    .refine(
      (value) => z.base64().safeParse(value.split(",")[1]).success,
      "Invalid file encoding.",
    ),
});
export const storedFile = z.object({
  name: z.string().min(1).max(255),
  fileId: z.uuid(),
  size: z.number().int().positive().max(3145728),
});
const proof = z.union([upload, storedFile]).nullable();
export function fileSize(file: z.infer<typeof proof>) {
  if (!file) return 0;
  if ("size" in file) return file.size;
  const encoded = file.data.split(",")[1] ?? "";
  return Math.floor((encoded.replace(/=+$/, "").length * 3) / 4);
}
export const cents = z.number().int().positive().max(99999999999);
const required = z.string().trim().min(1).max(200);
export const schema = z
  .object({
    id: z.uuid(),
    version: z.number().int().nonnegative(),
    service: z.iso.date(),
    payment: z.iso.date(),
    patient: required,
    provider: required,
    description: z.string().trim().max(500),
    paid: cents,
    receipt: proof,
    notes: z.string().max(2000),
    reimbursements: z.array(
      z.object({
        withdrawalId: z.uuid().optional(),
        date: z.iso.date(),
        amount: cents,
        proof,
      }),
    ),
  })
  .refine(
    (e) => reimbursed(e) <= e.paid,
    "Reimbursements exceed the amount paid.",
  )
  .refine(
    (e) =>
      fileSize(e.receipt) +
        e.reimbursements.reduce((total, r) => total + fileSize(r.proof), 0) <=
        3145728 && JSON.stringify(e).length < 4250000,
    "Keep attachments under 3 MB combined.",
  );

export type Expense = z.infer<typeof schema>;
export type Proof = Expense["receipt"];
export function reimbursed(e: { reimbursements: { amount: number }[] }) {
  return e.reimbursements.reduce((sum, r) => sum + r.amount, 0);
}
export function summary(e: Expense) {
  return {
    ...e,
    receipt: !!e.receipt,
    reimbursements: e.reimbursements.map((r) => ({ ...r, proof: !!r.proof })),
  };
}
export type Row = ReturnType<typeof summary>;
export function available(row: Row | Expense) {
  return row.receipt ? row.paid - reimbursed(row) : 0;
}
export function toCents(value: string) {
  if (!/^\d+(\.\d{0,2})?$/.test(value)) return 0;
  return Math.round(Number(value) * 100);
}
export const money = (c: number) =>
  (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
