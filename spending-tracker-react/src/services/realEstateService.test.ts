import { describe, expect, test, vi } from "vitest";
import {
  exportRealEstateTransactionsCsv,
  summarizeRealEstateTransactions,
  filterRealEstateTransactions,
  getRealEstateTransactions,
  validateRealEstateReceiptFiles,
  type RealEstateTransaction,
} from "./realEstateService";
import { PostgrestClientFactory } from "./postgrestClientFactory";

const transaction = (
  id: number,
  date: string,
  amount: number,
  propertyId: number,
  categoryId: number,
  receipts = 0,
  categoryName = amount > 0 ? "Rent" : "Repairs",
): RealEstateTransaction => ({
  realEstateTransactionId: id,
  accountId: 10,
  date,
  amount,
  vendor: id === 2 ? "Ace Hardware" : "",
  description: amount > 0 ? "August rent" : "Repair supplies",
  notes: "",
  realEstatePropertyId: propertyId,
  realEstateUnitId: propertyId === 1 ? 11 : null,
  realEstateCategoryId: categoryId,
  property: { realEstatePropertyId: propertyId, accountId: 10, name: `Property ${propertyId}`, address: "", isArchived: false },
  unit: propertyId === 1 ? { realEstateUnitId: 11, accountId: 10, realEstatePropertyId: 1, name: "Unit A", isArchived: false } : null,
  category: { realEstateCategoryId: categoryId, accountId: 10, name: categoryName, type: amount > 0 ? "income" : "expense", isArchived: false },
  repeatFrequency: null,
  receipts: Array.from({ length: receipts }, (_, index) => ({ realEstateReceiptId: index + 1, originalFileName: "receipt.pdf", contentType: "application/pdf", sizeBytes: 100, createdAt: date })),
});

const transactions = [
  transaction(1, "2026-01-15", 1500, 1, 1),
  transaction(2, "2026-01-31", -250, 1, 2, 1),
  transaction(3, "2026-03-01", -500, 2, 2),
  transaction(4, "2026-03-15", -100, 2, 3, 0, "Mortgage Interest"),
  transaction(5, "2026-01-20", 50, 1, 4, 0, "Expense Refunds"),
];

describe("filterRealEstateTransactions", () => {
  test("uses inclusive date boundaries and combines real estate filters", () => {
    expect(filterRealEstateTransactions(transactions, { startDate: "2026-01-31", endDate: "2026-03-01" }).map((item) => item.realEstateTransactionId)).toEqual([2, 3]);
    expect(filterRealEstateTransactions(transactions, { realEstatePropertyId: 1, realEstateUnitId: 11, type: "expense", receipt: "with", search: "ace" }).map((item) => item.realEstateTransactionId)).toEqual([2]);
  });
});

test("fetches the full ledger when the Data API returns fewer rows than requested", async () => {
  const makeRow = (id: number, date: string) => ({
    RealEstateTransactionId: id,
    AccountId: 10,
    Date: date,
    Amount: "50.00",
    RealEstatePropertyId: 1,
    RealEstateCategoryId: 1,
    Description: "Rent",
    RealEstateProperties: { RealEstatePropertyId: 1, AccountId: 10, Name: "Property" },
    RealEstateCategories: { RealEstateCategoryId: 1, AccountId: 10, Name: "Rent", Type: "income" },
  });
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn()
      .mockResolvedValueOnce({ data: [makeRow(3, "2026-02-01")] })
      .mockResolvedValueOnce({ data: [makeRow(6, "2026-01-01")] })
      .mockResolvedValueOnce({ data: [makeRow(8, "2026-02-01")] })
      .mockResolvedValueOnce({ data: [] }),
  };
  const createClient = vi.spyOn(PostgrestClientFactory, "createClient")
    .mockReturnValue({ from: () => query } as never);
  try {
    const ledger = await getRealEstateTransactions(10, "test-access-token");
    expect(ledger.map((entry) => entry.realEstateTransactionId)).toEqual([8, 3, 6]);
    expect(query.gt.mock.calls).toEqual([0, 3, 6, 8].map((id) => ["RealEstateTransactionId", id]));
  } finally {
    createClient.mockRestore();
  }
});

test("totals recorded amounts without interpreting category names", () => {
  expect(summarizeRealEstateTransactions(transactions)).toEqual({
    income: 1550,
    expenses: 850,
    net: 700,
  });
});

test("exports signed amounts and keeps spreadsheet formulas and quoted text literal", () => {
  const csv = exportRealEstateTransactionsCsv([{
    ...transactions[1],
    vendor: "  =1+1",
    description: 'Supplies, "paint"',
  }]);
  expect(csv).toContain(`"'  =1+1","Supplies, ""paint""","",-250.00,1\r\n`);
});

describe("validateRealEstateReceiptFiles", () => {
  test("accepts supported receipts and rejects oversized or unsupported files", () => {
    expect(validateRealEstateReceiptFiles([new File(["ok"], "receipt.pdf", { type: "application/pdf" })])).toBeNull();
    expect(validateRealEstateReceiptFiles([new File(["bad"], "receipt.txt", { type: "text/plain" })])).toMatch(/not a supported/);
    expect(validateRealEstateReceiptFiles([new File([], "empty.pdf", { type: "application/pdf" })])).toMatch(/is empty/);
    const oversized = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.png", { type: "image/png" });
    expect(validateRealEstateReceiptFiles([oversized])).toMatch(/larger than 10 MB/);
  });
});
