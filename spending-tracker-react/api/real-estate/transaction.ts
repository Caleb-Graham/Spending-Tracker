import type { VercelRequest, VercelResponse } from "@vercel/node";
import { del } from "@vercel/blob";
import { getAuthenticatedUserId } from "../../server/auth.js";
import { getDatabasePool } from "../../server/database.js";
import { isSameOriginRequest, parsePositiveInt } from "../../server/request.js";
import { authorizeRealEstateTransaction } from "../../server/real-estate/authorization.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "DELETE") return res.status(405).json({ error: "Method not allowed" });
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "Cross-origin transaction requests are not allowed" });
  const transactionId = parsePositiveInt(req.query.transactionId);
  if (!transactionId) return res.status(400).json({ error: "Invalid transaction ID" });

  try {
    const userId = await getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });
    const pool = getDatabasePool();
    const client = await pool.connect();
    let blobPaths: string[] = [];
    try {
      await client.query("BEGIN");
      const authorized = await authorizeRealEstateTransaction(client, userId, transactionId, { lock: true });
      if (!authorized) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Real Estate transaction not found" });
      }
      const receipts = await client.query(
        `SELECT "BlobPathname" FROM public."RealEstateReceipts" WHERE "RealEstateTransactionId" = $1 AND "AccountId" = $2`,
        [transactionId, authorized.accountId],
      );
      blobPaths = receipts.rows.map((row) => row.BlobPathname);
      await client.query(
        `DELETE FROM public."RealEstateTransactions" WHERE "RealEstateTransactionId" = $1 AND "AccountId" = $2`,
        [transactionId, authorized.accountId],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    let cleanupWarning = false;
    if (blobPaths.length > 0) {
      try {
        await del(blobPaths);
      } catch (error) {
        cleanupWarning = true;
        console.error("Real Estate transaction deleted, but Blob cleanup failed", error);
      }
    }
    return res.status(200).json({ success: true, cleanupWarning });
  } catch (error) {
    console.error("Failed to delete real estate transaction", error);
    return res.status(500).json({ error: "Failed to delete real estate transaction" });
  }
}
