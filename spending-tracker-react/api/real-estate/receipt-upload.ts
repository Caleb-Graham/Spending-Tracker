import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getAuthenticatedUserId } from "../../server/auth.js";
import { getDatabasePool } from "../../server/database.js";
import { isSameOriginRequest } from "../../server/request.js";
import { authorizeRealEstateTransaction } from "../../server/real-estate/authorization.js";
import { receiptPathPrefix, REAL_ESTATE_RECEIPT_MAX_BYTES, REAL_ESTATE_RECEIPT_TYPES } from "../../shared/realEstateReceipts.js";

interface ReceiptClientPayload {
  accountId: number;
  transactionId: number;
  originalFileName: string;
  sizeBytes: number;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "Cross-origin upload requests are not allowed" });

  try {
    const json = await handleUpload({
      body: req.body as HandleUploadBody,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const userId = await getAuthenticatedUserId(req);
        if (!userId) throw new Error("Unauthorized");
        if (!clientPayload) throw new Error("Missing upload details");

        const payload = JSON.parse(clientPayload) as ReceiptClientPayload;
        if (!Number.isInteger(payload.accountId) || !Number.isInteger(payload.transactionId)) {
          throw new Error("Invalid upload details");
        }
        if (!payload.originalFileName || payload.originalFileName.length > 500 ||
            payload.sizeBytes <= 0 || payload.sizeBytes > REAL_ESTATE_RECEIPT_MAX_BYTES) {
          throw new Error("Invalid receipt file");
        }
        if (!pathname.startsWith(receiptPathPrefix(payload.accountId, payload.transactionId))) {
          throw new Error("Invalid receipt pathname");
        }
        const authorized = await authorizeRealEstateTransaction(
          getDatabasePool(), userId, payload.transactionId, { accountId: payload.accountId },
        );
        if (!authorized) throw new Error("Real Estate transaction not found");
        const receiptCount = await getDatabasePool().query(
          `SELECT count(*)::int AS count
             FROM public."RealEstateReceipts"
            WHERE "AccountId" = $1 AND "RealEstateTransactionId" = $2`,
          [payload.accountId, payload.transactionId],
        );
        if (receiptCount.rows[0].count >= 5) throw new Error("This transaction already has five receipts");

        return {
          allowedContentTypes: [...REAL_ESTATE_RECEIPT_TYPES],
          maximumSizeInBytes: REAL_ESTATE_RECEIPT_MAX_BYTES,
          addRandomSuffix: true,
          allowOverwrite: false,
          tokenPayload: JSON.stringify({ userId, ...payload }),
        };
      },
      onUploadCompleted: async () => {
        // Metadata is finalized by an authenticated same-origin request so local
        // development does not depend on a webhook reaching localhost.
      },
    });
    return res.status(200).json(json);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload could not be authorized";
    return res.status(message === "Unauthorized" ? 401 : 400).json({ error: message });
  }
}
