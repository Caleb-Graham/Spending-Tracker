import { describe, expect, test } from "vitest";
import { resolveRealEstateDatabaseUrl } from "./_server";

describe("real estate database configuration", () => {
  test("uses the server connection string as configured", () => {
    const databaseUrl = "postgresql://owner:secret@ep-example-pooler.c-2.us-east-2.aws.neon.tech/neondb";
    expect(resolveRealEstateDatabaseUrl({
      DATABASE_URL: databaseUrl,
      VITE_DATA_API_URL: "https://ep-example.apirest.c-2.us-east-2.aws.neon.tech/neondb/rest/v1",
    })).toBe(databaseUrl);
  });

  test("rejects a mismatched Neon endpoint without retargeting the server credentials", () => {
    expect(() => resolveRealEstateDatabaseUrl({
      DATABASE_URL: "postgresql://owner:secret@ep-other.c-2.us-east-2.aws.neon.tech/neondb",
      VITE_DATA_API_URL: "https://ep-example.apirest.c-2.us-east-2.aws.neon.tech/neondb/rest/v1",
    })).toThrow("must point to the same Neon database");
  });

  test("requires DATABASE_URL", () => {
    expect(() => resolveRealEstateDatabaseUrl({})).toThrow("Missing DATABASE_URL");
  });
});
