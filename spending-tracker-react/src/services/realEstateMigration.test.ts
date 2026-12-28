import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

const migration = readFileSync(
  fileURLToPath(new URL("../../database/migrations/real-estate.up.sql", import.meta.url)),
  "utf8",
);
const upgradeMigration = readFileSync(
  fileURLToPath(new URL("../../database/migrations/real-estate-recurring.up.sql", import.meta.url)),
  "utf8",
);

describe("real estate accounting migration contract", () => {
  test("scopes cross-table relationships to an account and rejects zero amounts", () => {
    expect(migration).toContain('FOREIGN KEY ("AccountId", "RealEstatePropertyId")');
    expect(migration).toContain('FOREIGN KEY ("AccountId", "RealEstatePropertyId", "RealEstateUnitId")');
    expect(migration).toContain('FOREIGN KEY ("AccountId", "RealEstateCategoryId")');
    expect(migration).toContain('CHECK ("Amount" <> 0)');
    expect(migration).toContain("enforce_real_estate_transaction_category_type");
    expect(migration).toContain("prevent_real_estate_category_type_change");
  });

  test("cascades receipt metadata, caps receipt count, and limits client grants to reads", () => {
    expect(migration).toMatch(/RealEstateReceipts[\s\S]*ON DELETE CASCADE/);
    expect(migration).toContain("enforce_real_estate_receipt_limit");
    expect(migration).toContain('GRANT SELECT ON public."RealEstateReceipts" TO authenticated');
    expect(migration).not.toMatch(/GRANT[^;]*INSERT[^;]*RealEstateReceipts/);
    expect(migration).not.toContain("ON ALL SEQUENCES IN SCHEMA public");
  });

  test("enables account-member RLS", () => {
    expect(migration.match(/ENABLE ROW LEVEL SECURITY/g)).toHaveLength(5);
    expect(migration.match(/is_account_member\("AccountId"\)/g)).toHaveLength(9);
  });

  test("routes transaction deletes through the receipt cleanup endpoint", () => {
    expect(migration).toContain('REVOKE DELETE ON public."RealEstateTransactions" FROM authenticated');
    expect(upgradeMigration).toContain('REVOKE DELETE ON public."RealEstateTransactions" FROM PUBLIC, authenticated');
  });
});
