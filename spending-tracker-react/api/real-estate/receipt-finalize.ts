import type { VercelRequest, VercelResponse } from "@vercel/node";
import { head } from "@vercel/blob";
import { getAuthenticatedUserId } from "../../server/auth.js";
import { getDatabasePool } from "../../server/database.js";
import { isSameOriginRequest } from "../../server/request.js";
import { authorizeRealEstateTransaction } from "../../server/real-estate/authorization.js";
import { receiptPathPrefix, REAL_ESTATE_RECEIPT_MAX_BYTES, REAL_ESTATE_RECEIPT_TYPES } from "../../shared/realEstateReceipts.js";

interface FinalizeBody {
  accountId?: number;
  transactionId?: number;
  pathname?: string;
  originalFileName?: string;
  contentType?: string;
  sizeBytes?: number;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "Cross-origin receipt requests are not allowed" });
  try {
    const userId = await getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });
    const body = req.body as FinalizeBody | undefined;
    if (!body || !Number.isSafeInteger(body.accountId) || !body.accountId ||
        !Number.isSafeInteger(body.transactionId) || !body.transactionId ||
        typeof body.pathname !== "string" || typeof body.originalFileName !== "string" ||
        !body.originalFileName.trim() || body.originalFileName.length > 500 ||
        !Number.isSafeInteger(body.sizeBytes) || !body.sizeBytes ||
        body.sizeBytes < 0 || body.sizeBytes > REAL_ESTATE_RECEIPT_MAX_BYTES ||
        !REAL_ESTATE_RECEIPT_TYPES.some((type) => type === body.contentType) ||
        !body.pathname.startsWith(receiptPathPrefix(body.accountId, body.transactionId))) {
      return res.status(400).json({ error: "Invalid receipt details" });
    }

    const pool = getDatabasePool();
    const authorized = await authorizeRealEstateTransaction(pool, userId, body.transactionId, { accountId: body.accountId });
    if (!authorized) return res.status(404).json({ error: "Real Estate transaction not found" });

    const blob = await head(body.pathname);
    if (blob.pathname !== body.pathname || blob.size !== body.sizeBytes || blob.contentType !== body.contentType) {
      return res.status(400).json({ error: "Uploaded receipt metadata does not match" });
    }

    const result = await pool.query(
      `INSERT INTO public."RealEstateReceipts"
        ("AccountId", "RealEstateTransactionId", "BlobPathname", "OriginalFileName", "ContentType", "SizeBytes", "UploadedByUserId")
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT ("BlobPathname") DO UPDATE SET "BlobPathname" = EXCLUDED."BlobPathname"
       RETURNING "RealEstateReceiptId", "OriginalFileName", "ContentType", "SizeBytes", "CreatedAt"`,
      [body.accountId, body.transactionId, body.pathname, body.originalFileName, body.contentType, body.sizeBytes, userId],
    );
    const receipt = result.rows[0];
    return res.status(200).json({
      realEstateReceiptId: receipt.RealEstateReceiptId,
      originalFileName: receipt.OriginalFileName,
      contentType: receipt.ContentType,
      sizeBytes: Number(receipt.SizeBytes),
      createdAt: receipt.CreatedAt,
    });
  } catch (error) {
    console.error("Failed to finalize real estate receipt", error);
    if (error && typeof error === "object" && "message" in error &&
        String(error.message).includes("no more than five receipts")) {
      return res.status(409).json({ error: "This transaction already has five receipts" });
    }
    return res.status(500).json({ error: "Failed to save receipt" });
  }
}
