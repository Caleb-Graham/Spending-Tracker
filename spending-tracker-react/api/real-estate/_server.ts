import type { HexclaveServerApp as HexclaveServerAppInstance } from "@hexclave/react";
import type { VercelRequest } from "@vercel/node";
import { createRequire } from "node:module";
import { Pool, type PoolClient } from "pg";

const require = createRequire(import.meta.url);
const { HexclaveServerApp } = require("@hexclave/react") as typeof import("@hexclave/react");

let serverApp: HexclaveServerAppInstance | null = null;
let databasePool: Pool | null = null;

export function resolveRealEstateDatabaseUrl(environment: NodeJS.ProcessEnv = process.env): string {
  const { DATABASE_URL: databaseUrl, VITE_DATA_API_URL: dataApiUrl } = environment;
  if (!databaseUrl) throw new Error("Missing DATABASE_URL");
  if (dataApiUrl) {
    const api = new URL(dataApiUrl);
    if (api.hostname.endsWith(".aws.neon.tech") && api.hostname.includes(".apirest.")) {
      const database = new URL(databaseUrl);
      if (database.hostname.replace("-pooler.", ".") !== api.hostname.replace(".apirest.", ".") ||
          database.pathname.split("/")[1] !== api.pathname.split("/")[1]) {
        throw new Error("DATABASE_URL must point to the same Neon database as VITE_DATA_API_URL");
      }
    }
  }
  return databaseUrl;
}

function getServerApp(): HexclaveServerAppInstance {
  const projectId = process.env.VITE_HEXCLAVE_PROJECT_ID;
  const secretServerKey = process.env.HEXCLAVE_SECRET_KEY;
  if (!projectId || !secretServerKey) throw new Error("Missing Hexclave server configuration");
  if (!serverApp) {
    serverApp = new HexclaveServerApp({
      projectId,
      secretServerKey,
      tokenStore: "cookie",
      noAutomaticPrefetch: true,
    });
  }
  return serverApp;
}

export function getDatabasePool(): Pool {
  if (!databasePool) databasePool = new Pool({ connectionString: resolveRealEstateDatabaseUrl() });
  return databasePool;
}

export async function getAuthenticatedUserId(req: VercelRequest): Promise<string | null> {
  const user = await getServerApp().getUser({ tokenStore: req as any });
  return user?.id || null;
}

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

export function parsePositiveInt(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 2147483647 ? parsed : null;
}

export function isSameOriginRequest(req: VercelRequest): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const forwardedHost = req.headers["x-forwarded-host"];
  const host = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host;
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const REAL_ESTATE_RECEIPT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export const REAL_ESTATE_RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

export function receiptPathPrefix(accountId: number, transactionId: number): string {
  return `real-estate-receipts/${accountId}/${transactionId}/`;
}
