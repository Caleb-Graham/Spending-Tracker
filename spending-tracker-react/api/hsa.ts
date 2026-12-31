import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { getAuthenticatedUserId } from "../server/auth.js";
import { getDatabasePool } from "../server/database.js";
import { isSameOriginRequest } from "../server/request.js";
import { schema, summary } from "../shared/hsaExpense.js";

import { sendPrivateBlob } from "../server/privateBlob.js";
import {
  cleanup,
  files,
  pathname,
  prepareDocuments,
  type Documents,
} from "../server/hsa/documents.js";

async function finish(res: VercelResponse, removed: ReturnType<typeof files>) {
  if (!(await cleanup(removed)))
    return res.status(200).json({ cleanupWarning: true });
  return res.status(204).end();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  let pendingUploads: ReturnType<typeof files> = [];
  try {
    if (!isSameOriginRequest(req)) return res.status(403).end();
    const owner = await getAuthenticatedUserId(req);
    if (!owner) return res.status(401).end();
    const db = getDatabasePool();
    if (req.method === "GET") {
      const id = req.query.id;
      const fileId = req.query.fileId;
      if (fileId !== undefined && (!z.uuid().safeParse(fileId).success || !id))
        return res.status(400).end();
      if (id === undefined) {
        const { rows } = await db.query(
          "SELECT details,version FROM public.hsa_expenses WHERE owner_id=$1",
          [owner],
        );
        return res.json(
          rows.map((r) => ({ ...r.details, version: r.version })),
        );
      }
      if (!z.uuid().safeParse(id).success) return res.status(400).end();
      const {
        rows: [record],
      } = await db.query(
        "SELECT details,documents,version FROM public.hsa_expenses WHERE owner_id=$1 AND id=$2",
        [owner, id],
      );
      if (!record) return res.status(404).end();
      const { details, documents, version } = record;
      if (fileId !== undefined) {
        const file = files(documents).find((f) => f.fileId === fileId);
        if (!file) return res.status(404).end();
        await sendPrivateBlob(
          req,
          res,
          pathname(file),
          file.name,
          "attachment",
        );
        return;
      }
      return res.json({
        ...details,
        version,
        receipt: documents.receipt,
        reimbursements: details.reimbursements.map((r: object, i: number) => ({
          ...r,
          proof: documents.proofs[i],
        })),
      });
    }
    if (!req.headers["content-type"]?.startsWith("application/json"))
      return res.status(415).end();
    if (req.method === "DELETE") {
      const parsed = z
        .object({ id: z.uuid(), version: z.number().int().positive() })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).end();
      const result = await db.query(
        "DELETE FROM public.hsa_expenses WHERE owner_id=$1 AND id=$2 AND version=$3 RETURNING documents",
        [owner, parsed.data.id, parsed.data.version],
      );
      if (!result.rowCount) return res.status(409).end();
      return await finish(res, files(result.rows[0].documents));
    }
    if (req.method !== "PUT") return res.status(405).end();
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).end();
    const e = parsed.data;
    let previous: Documents = { receipt: null, proofs: [] };
    if (e.version > 0) {
      const {
        rows: [current],
      } = await db.query(
        "SELECT documents FROM public.hsa_expenses WHERE owner_id=$1 AND id=$2 AND version=$3",
        [owner, e.id, e.version],
      );
      if (!current) return res.status(409).end();
      previous = current.documents;
    }
    const prepared = await prepareDocuments(e, previous);
    if (!prepared) return res.status(400).end();
    pendingUploads = prepared.created;
    const args = [owner, e.id, summary(e), prepared.documents];
    const result =
      e.version === 0
        ? await db.query(
            "INSERT INTO public.hsa_expenses(owner_id,id,details,documents) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
            args,
          )
        : await db.query(
            "UPDATE public.hsa_expenses SET details=$3,documents=$4,version=version+1 WHERE owner_id=$1 AND id=$2 AND version=$5",
            [...args, e.version],
          );
    pendingUploads = [];
    if (!result.rowCount) {
      await cleanup(prepared.created);
      return res.status(409).end();
    }
    return await finish(res, prepared.removed);
  } catch (error) {
    if (pendingUploads.length) {
      // A PostgreSQL error response confirms rejection. A lost connection can
      // also mean a committed write, so preserve those files for reconciliation.
      if (
        error instanceof Error &&
        "severity" in error &&
        error.severity === "ERROR"
      )
        await cleanup(pendingUploads);
      else
        console.error(
          "Verify HSA file references after uncertain database write",
          pendingUploads.map((f) => f.fileId),
        );
    }
    if (res.headersSent) {
      res.destroy();
      return;
    }
    return res.status(500).json({ error: "HSA storage unavailable" });
  }
}
