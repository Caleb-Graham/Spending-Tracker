import type { Pool, PoolClient } from "pg";

export interface AuthorizedRealEstateTransaction {
  accountId: number;
  transactionId: number;
}

export async function authorizeRealEstateTransaction(
  client: Pool | PoolClient,
  userId: string,
  transactionId: number,
  options: { accountId?: number; lock?: boolean } = {},
): Promise<AuthorizedRealEstateTransaction | null> {
  const values: Array<string | number> = [transactionId, userId];
  let accountClause = "";
  if (options.accountId !== undefined) {
    values.push(options.accountId);
    accountClause = `AND t."AccountId" = $${values.length}`;
  }
  const result = await client.query(
    `SELECT t."RealEstateTransactionId", t."AccountId"
       FROM public."RealEstateTransactions" t
       JOIN public."AccountMembers" m
         ON m."AccountId" = t."AccountId"
        AND m."UserId" = $2
        AND m."Status" = 'active'
      WHERE t."RealEstateTransactionId" = $1 ${accountClause}
      LIMIT 1 ${options.lock ? "FOR UPDATE OF t" : ""}`,
    values,
  );
  if (result.rows.length === 0) return null;
  return {
    accountId: result.rows[0].AccountId,
    transactionId: result.rows[0].RealEstateTransactionId,
  };
}
