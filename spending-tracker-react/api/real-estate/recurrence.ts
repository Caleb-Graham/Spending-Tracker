import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getAuthenticatedUserId } from "../../server/auth.js";
import { getDatabasePool } from "../../server/database.js";
import { isSameOriginRequest, parsePositiveInt } from "../../server/request.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "Cross-origin recurrence requests are not allowed" });
  const accountId = parsePositiveInt(req.query.accountId);
  if (!accountId) return res.status(400).json({ error: "Invalid account ID" });

  try {
    const userId = await getAuthenticatedUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const client = await getDatabasePool().connect();
    try {
      await client.query("BEGIN");
      const { rows: [account] } = await client.query(
        `SELECT to_regprocedure('public.post_due_real_estate_transactions(integer)') IS NOT NULL AS available
           FROM public."AccountMembers"
          WHERE "AccountId" = $1 AND "UserId" = $2 AND "Status" = 'active'
          LIMIT 1`,
        [accountId, userId],
      );
      if (!account) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Real Estate account not found" });
      }
      if (account.available) {
        // Run the posting function as the same scoped role used by the ledger.
        await client.query("SET LOCAL ROLE authenticated");
        await client.query(
          "SELECT set_config('request.jwt.claims', $1, true)",
          [JSON.stringify({ sub: userId, role: "authenticated" })],
        );
        await client.query("SELECT public.post_due_real_estate_transactions($1)", [accountId]);
      }
      await client.query("COMMIT");
      return res.status(200).json({ available: account.available });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Failed to post recurring real estate transactions", error);
    return res.status(500).json({ error: "Failed to post recurring real estate transactions" });
  }
}
