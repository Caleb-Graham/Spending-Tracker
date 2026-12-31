import { Pool } from "pg";

let databasePool: Pool | null = null;

export function resolveDatabaseUrl(
  environment: NodeJS.ProcessEnv = process.env,
): string {
  const { DATABASE_URL: databaseUrl, VITE_DATA_API_URL: dataApiUrl } =
    environment;
  if (!databaseUrl) throw new Error("Missing DATABASE_URL");
  if (dataApiUrl) {
    const api = new URL(dataApiUrl);
    if (
      api.hostname.endsWith(".aws.neon.tech") &&
      api.hostname.includes(".apirest.")
    ) {
      const database = new URL(databaseUrl);
      if (
        database.hostname.replace("-pooler.", ".") !==
          api.hostname.replace(".apirest.", ".") ||
        database.pathname.split("/")[1] !== api.pathname.split("/")[1]
      ) {
        throw new Error(
          "DATABASE_URL must point to the same Neon database as VITE_DATA_API_URL",
        );
      }
    }
  }
  return databaseUrl;
}

export function getDatabasePool(): Pool {
  if (!databasePool)
    databasePool = new Pool({ connectionString: resolveDatabaseUrl() });
  return databasePool;
}
