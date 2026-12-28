import type { VercelRequest, VercelResponse } from "@vercel/node";
import { del, get } from "@vercel/blob";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { getAuthenticatedUserId, getDatabasePool, isSameOriginRequest, parsePositiveInt } from "./_server.js";

async function findReceipt(receiptId: number, userId: string) {
  const result = await getDatabasePool().query(
    `SELECT r."RealEstateReceiptId", r."BlobPathname", r."OriginalFileName"
       FROM public."RealEstateReceipts" r
       JOIN public."AccountMembers" m
         ON m."AccountId" = r."AccountId" AND m."UserId" = $2 AND m."Status" = 'active'
      WHERE r."RealEstateReceiptId" = $1
      LIMIT 1`,
    [receiptId, userId],
  );
  return result.rows[0] || null;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const receiptId = parsePositiveInt(req.query.receiptId);
  if (!receiptId) return res.status(400).json({ error: "Invalid receipt ID" });
  try {
    const userId = await getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });
    const receipt = await findReceipt(receiptId, userId);
    if (!receipt) return res.status(404).json({ error: "Receipt not found" });

    if (req.method === "GET") {
      const result = await get(receipt.BlobPathname, {
        access: "private",
        ifNoneMatch: req.headers["if-none-match"],
      });
      if (!result) return res.status(404).json({ error: "Receipt file not found" });
      if (result.statusCode === 304) return res.status(304).end();
      res.setHeader("Content-Type", result.blob.contentType);
      res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(receipt.OriginalFileName)}`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("ETag", result.blob.etag);
      res.setHeader("Cache-Control", "private, no-cache");
      await pipeline(Readable.fromWeb(result.stream as any), res);
      return;
    }

    if (req.method === "DELETE") {
      if (!isSameOriginRequest(req)) return res.status(403).json({ error: "Cross-origin receipt requests are not allowed" });
      await getDatabasePool().query(`DELETE FROM public."RealEstateReceipts" WHERE "RealEstateReceiptId" = $1`, [receiptId]);
      let cleanupWarning = false;
      try {
        await del(receipt.BlobPathname);
      } catch (error) {
        cleanupWarning = true;
        console.error("Receipt metadata deleted, but Blob cleanup failed", error);
      }
      return res.status(200).json({ success: true, cleanupWarning });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Real Estate receipt request failed", error);
    if (res.headersSent) {
      res.destroy(error instanceof Error ? error : undefined);
      return;
    }
    return res.status(500).json({ error: "Receipt request failed" });
  }
}
