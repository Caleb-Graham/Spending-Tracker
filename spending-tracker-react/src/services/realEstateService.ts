import type { PutBlobResult } from "@vercel/blob";
import { upload } from "@vercel/blob/client";
import { PostgrestClientFactory } from "./postgrestClientFactory";
import { hexclaveApp } from "../utils/auth";
import type { RecurringFrequency } from "./recurringTransactionService";

export type RealEstateTransactionType = "income" | "expense";
export type RealEstateReceiptFilter = "all" | "with" | "without";

export interface RealEstateProperty {
  realEstatePropertyId: number;
  accountId: number;
  name: string;
  address: string;
  isArchived: boolean;
}

export interface RealEstateUnit {
  realEstateUnitId: number;
  accountId: number;
  realEstatePropertyId: number;
  name: string;
  isArchived: boolean;
}

export interface RealEstateCategory {
  realEstateCategoryId: number;
  accountId: number;
  name: string;
  type: RealEstateTransactionType;
  isArchived: boolean;
}

export interface RealEstateReceipt {
  realEstateReceiptId: number;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface RealEstateTransaction {
  realEstateTransactionId: number;
  accountId: number;
  date: string;
  amount: number;
  vendor: string;
  description: string;
  notes: string;
  realEstatePropertyId: number;
  realEstateUnitId: number | null;
  realEstateCategoryId: number;
  property: RealEstateProperty;
  unit: RealEstateUnit | null;
  category: RealEstateCategory;
  receipts: RealEstateReceipt[];
  repeatFrequency: RecurringFrequency | null;
}

export interface RealEstateFilters {
  startDate?: string;
  endDate?: string;
  realEstatePropertyId?: number;
  realEstateUnitId?: number;
  realEstateCategoryId?: number;
  type?: RealEstateTransactionType;
  receipt?: RealEstateReceiptFilter;
  search?: string;
}

export interface RealEstateTransactionInput {
  accountId: number;
  date: string;
  amount: number;
  type: RealEstateTransactionType;
  realEstatePropertyId: number;
  realEstateUnitId?: number | null;
  realEstateCategoryId: number;
  vendor?: string;
  description: string;
  notes?: string;
  repeatFrequency?: RecurringFrequency | null;
}

export const REAL_ESTATE_STARTER_CATEGORIES: ReadonlyArray<{
  name: string;
  type: RealEstateTransactionType;
}> = [
  { name: "Rent", type: "income" },
  { name: "Late Fees", type: "income" },
  { name: "Other Rental Income", type: "income" },
  { name: "Advertising", type: "expense" },
  { name: "Auto & Travel", type: "expense" },
  { name: "Cleaning & Maintenance", type: "expense" },
  { name: "Commissions", type: "expense" },
  { name: "Insurance", type: "expense" },
  { name: "Legal & Professional", type: "expense" },
  { name: "Management Fees", type: "expense" },
  { name: "Mortgage Interest", type: "expense" },
  { name: "Other Interest", type: "expense" },
  { name: "Repairs", type: "expense" },
  { name: "Supplies", type: "expense" },
  { name: "Taxes", type: "expense" },
  { name: "Utilities", type: "expense" },
  { name: "Other Expense", type: "expense" },
];

export const REAL_ESTATE_RECEIPT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;
export const REAL_ESTATE_RECEIPT_MAX_BYTES = 10 * 1024 * 1024;
export const REAL_ESTATE_RECEIPT_MAX_FILES = 5;

interface RealEstatePropertyRow {
  RealEstatePropertyId: number;
  AccountId: number;
  Name: string;
  Address?: string | null;
  IsArchived: boolean;
}

interface RealEstateUnitRow {
  RealEstateUnitId: number;
  AccountId: number;
  RealEstatePropertyId: number;
  Name: string;
  IsArchived: boolean;
}

interface RealEstateCategoryRow {
  RealEstateCategoryId: number;
  AccountId: number;
  Name: string;
  Type: RealEstateTransactionType;
  IsArchived: boolean;
}

interface RealEstateReceiptRow {
  RealEstateReceiptId: number;
  OriginalFileName: string;
  ContentType: string;
  SizeBytes: number | string;
  CreatedAt: string;
}

interface RealEstateTransactionRow {
  RealEstateTransactionId: number;
  AccountId: number;
  Date: string;
  RepeatFrequency?: RecurringFrequency | null;
  Amount: number | string;
  Vendor?: string | null;
  Description: string;
  Notes?: string | null;
  RealEstatePropertyId: number;
  RealEstateUnitId?: number | null;
  RealEstateCategoryId: number;
  RealEstateProperties: RealEstatePropertyRow | RealEstatePropertyRow[];
  RealEstateUnits?: RealEstateUnitRow | RealEstateUnitRow[] | null;
  RealEstateCategories: RealEstateCategoryRow | RealEstateCategoryRow[];
  RealEstateReceipts?: RealEstateReceiptRow[] | null;
}

const transformProperty = (row: RealEstatePropertyRow): RealEstateProperty => ({
  realEstatePropertyId: row.RealEstatePropertyId,
  accountId: row.AccountId,
  name: row.Name,
  address: row.Address || "",
  isArchived: Boolean(row.IsArchived),
});

const transformUnit = (row: RealEstateUnitRow): RealEstateUnit => ({
  realEstateUnitId: row.RealEstateUnitId,
  accountId: row.AccountId,
  realEstatePropertyId: row.RealEstatePropertyId,
  name: row.Name,
  isArchived: Boolean(row.IsArchived),
});

const transformCategory = (row: RealEstateCategoryRow): RealEstateCategory => ({
  realEstateCategoryId: row.RealEstateCategoryId,
  accountId: row.AccountId,
  name: row.Name,
  type: row.Type,
  isArchived: Boolean(row.IsArchived),
});

const transformReceipt = (row: RealEstateReceiptRow): RealEstateReceipt => ({
  realEstateReceiptId: row.RealEstateReceiptId,
  originalFileName: row.OriginalFileName,
  contentType: row.ContentType,
  sizeBytes: Number(row.SizeBytes),
  createdAt: row.CreatedAt,
});

const relation = <T,>(value: T | T[]): T => (Array.isArray(value) ? value[0] : value);

const transformTransaction = (row: RealEstateTransactionRow): RealEstateTransaction => ({
  realEstateTransactionId: row.RealEstateTransactionId,
  accountId: row.AccountId,
  date: String(row.Date).split("T")[0],
  amount: Number(row.Amount),
  vendor: row.Vendor || "",
  description: row.Description,
  notes: row.Notes || "",
  realEstatePropertyId: row.RealEstatePropertyId,
  realEstateUnitId: row.RealEstateUnitId ?? null,
  realEstateCategoryId: row.RealEstateCategoryId,
  property: transformProperty(relation(row.RealEstateProperties)),
  unit: row.RealEstateUnits ? transformUnit(relation(row.RealEstateUnits)) : null,
  category: transformCategory(relation(row.RealEstateCategories)),
  receipts: (row.RealEstateReceipts || []).map(transformReceipt),
  repeatFrequency: row.RepeatFrequency ?? null,
});

const throwIfError = (error: { message?: string } | null, fallback: string): void => {
  if (error) throw new Error(error.message || fallback);
};

export async function getRealEstateProperties(accountId: number, accessToken: string): Promise<RealEstateProperty[]> {
  const { data, error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateProperties")
    .select("*")
    .eq("AccountId", accountId)
    .order("Name");
  throwIfError(error, "Failed to load real estate properties");
  return (data || []).map(transformProperty);
}

export async function getRealEstateUnits(accountId: number, accessToken: string): Promise<RealEstateUnit[]> {
  const { data, error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateUnits")
    .select("*")
    .eq("AccountId", accountId)
    .order("Name");
  throwIfError(error, "Failed to load real estate units");
  return (data || []).map(transformUnit);
}

export async function getRealEstateCategories(accountId: number, accessToken: string): Promise<RealEstateCategory[]> {
  const { data, error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateCategories")
    .select("*")
    .eq("AccountId", accountId)
    .order("Type")
    .order("Name");
  throwIfError(error, "Failed to load real estate categories");
  return (data || []).map(transformCategory);
}

export async function createRealEstateProperty(
  input: { accountId: number; name: string; address?: string },
  accessToken: string,
): Promise<RealEstateProperty> {
  const { data, error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateProperties")
    .insert({ AccountId: input.accountId, Name: input.name.trim(), Address: input.address?.trim() || "" })
    .select("*")
    .single();
  throwIfError(error, "Failed to create real estate property");
  return transformProperty(data);
}

export async function initializeRealEstateAccount(
  input: { accountId: number; name: string; address?: string },
  accessToken: string,
): Promise<RealEstateProperty> {
  const existing = await getRealEstateCategories(input.accountId, accessToken);
  if (existing.length === 0) {
    const { error } = await PostgrestClientFactory.createClient(accessToken)
      .from("RealEstateCategories")
      .upsert(REAL_ESTATE_STARTER_CATEGORIES.map((category) => ({
        AccountId: input.accountId,
        Name: category.name,
        Type: category.type,
      })), { onConflict: "AccountId,Name,Type", ignoreDuplicates: true });
    throwIfError(error, "Starter categories could not be added");
  }
  return createRealEstateProperty(input, accessToken);
}

export async function updateRealEstateProperty(
  id: number,
  updates: Partial<Pick<RealEstateProperty, "name" | "address" | "isArchived">>,
  accessToken: string,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.Name = updates.name.trim();
  if (updates.address !== undefined) payload.Address = updates.address.trim();
  if (updates.isArchived !== undefined) payload.IsArchived = updates.isArchived;
  const { error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateProperties").update(payload).eq("RealEstatePropertyId", id);
  throwIfError(error, "Failed to update real estate property");
}

export async function createRealEstateUnit(
  input: { accountId: number; realEstatePropertyId: number; name: string },
  accessToken: string,
): Promise<void> {
  const { error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateUnits")
    .insert({ AccountId: input.accountId, RealEstatePropertyId: input.realEstatePropertyId, Name: input.name.trim() });
  throwIfError(error, "Failed to create real estate unit");
}

export async function updateRealEstateUnit(
  id: number,
  updates: { name?: string; isArchived?: boolean },
  accessToken: string,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.Name = updates.name.trim();
  if (updates.isArchived !== undefined) payload.IsArchived = updates.isArchived;
  const { error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateUnits").update(payload).eq("RealEstateUnitId", id);
  throwIfError(error, "Failed to update real estate unit");
}

export async function createRealEstateCategory(
  input: { accountId: number; name: string; type: RealEstateTransactionType },
  accessToken: string,
): Promise<void> {
  const { error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateCategories")
    .insert({ AccountId: input.accountId, Name: input.name.trim(), Type: input.type });
  throwIfError(error, "Failed to create real estate category");
}

export async function updateRealEstateCategory(
  id: number,
  updates: { name?: string; isArchived?: boolean },
  accessToken: string,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.Name = updates.name.trim();
  if (updates.isArchived !== undefined) payload.IsArchived = updates.isArchived;
  const { error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateCategories").update(payload).eq("RealEstateCategoryId", id);
  throwIfError(error, "Failed to update real estate category");
}

const transactionSelect = `
  *,
  RealEstateProperties!FK_RealEstateTransactions_Property(*),
  RealEstateUnits!FK_RealEstateTransactions_Unit(*),
  RealEstateCategories!FK_RealEstateTransactions_Category(*),
  RealEstateReceipts!FK_RealEstateReceipts_Transaction(RealEstateReceiptId, OriginalFileName, ContentType, SizeBytes, CreatedAt)
`;

export async function postDueRealEstateTransactions(accountId: number, accessToken: string): Promise<boolean> {
  const { error } = await PostgrestClientFactory.createClient(accessToken)
    .rpc("post_due_real_estate_transactions", { p_account_id: accountId });
  // The ledger is usable before the recurrence migration is applied.
  if (error?.code === "PGRST202" || error?.code === "42883") return false;
  throwIfError(error, "Failed to post recurring real estate transactions");
  return true;
}

export async function getRealEstateTransactions(
  accountId: number,
  accessToken: string,
): Promise<RealEstateTransaction[]> {
  const client = PostgrestClientFactory.createClient(accessToken);
  const pageSize = 500;
  const ledger: RealEstateTransaction[] = [];
  let lastId = 0;

  // Fetch by a stable key so a Data API row cap cannot quietly truncate totals.
  for (;;) {
    const { data, error } = await client
      .from("RealEstateTransactions")
      .select(transactionSelect)
      .eq("AccountId", accountId)
      .gt("RealEstateTransactionId", lastId)
      .order("RealEstateTransactionId")
      .limit(pageSize);
    throwIfError(error, "Failed to load real estate transactions");
    const rows = (data || []) as RealEstateTransactionRow[];
    if (rows.length === 0) break;
    ledger.push(...rows.map(transformTransaction));
    lastId = rows[rows.length - 1].RealEstateTransactionId;
  }
  return ledger.sort((a, b) => b.date.localeCompare(a.date) || b.realEstateTransactionId - a.realEstateTransactionId);
}

export function filterRealEstateTransactions(
  transactions: RealEstateTransaction[],
  filters: RealEstateFilters = {},
): RealEstateTransaction[] {
  const search = filters.search?.trim().toLocaleLowerCase();
  return transactions.filter((transaction) => {
    if (filters.startDate && transaction.date < filters.startDate) return false;
    if (filters.endDate && transaction.date > filters.endDate) return false;
    if (filters.realEstatePropertyId && transaction.realEstatePropertyId !== filters.realEstatePropertyId) return false;
    if (filters.realEstateUnitId && transaction.realEstateUnitId !== filters.realEstateUnitId) return false;
    if (filters.realEstateCategoryId && transaction.realEstateCategoryId !== filters.realEstateCategoryId) return false;
    if (filters.type === "income" && transaction.amount < 0) return false;
    if (filters.type === "expense" && transaction.amount > 0) return false;
    if (filters.receipt === "with" && transaction.receipts.length === 0) return false;
    if (filters.receipt === "without" && transaction.receipts.length > 0) return false;
    if (!search) return true;
    return [transaction.vendor, transaction.description, transaction.notes, transaction.property.name, transaction.unit?.name, transaction.category.name]
      .some((value) => value?.toLocaleLowerCase().includes(search));
  });
}

export async function createRealEstateTransaction(
  input: RealEstateTransactionInput,
  accessToken: string,
): Promise<RealEstateTransaction> {
  const { data, error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateTransactions")
    .insert({ AccountId: input.accountId, ...transactionPayload(input) })
    .select(transactionSelect)
    .single();
  throwIfError(error, "Failed to create real estate transaction");
  return transformTransaction(data);
}

function transactionPayload(input: Omit<RealEstateTransactionInput, "accountId">) {
  return {
    Date: input.date,
    Amount: input.type === "income" ? Math.abs(input.amount) : -Math.abs(input.amount),
    RealEstatePropertyId: input.realEstatePropertyId,
    RealEstateUnitId: input.realEstateUnitId || null,
    RealEstateCategoryId: input.realEstateCategoryId,
    Vendor: input.vendor?.trim() || "",
    Description: input.description.trim(),
    Notes: input.notes?.trim() || "",
    ...(input.repeatFrequency !== undefined && { RepeatFrequency: input.repeatFrequency }),
  };
}

export async function updateRealEstateTransaction(
  id: number,
  input: Omit<RealEstateTransactionInput, "accountId">,
  accessToken: string,
): Promise<void> {
  const { error } = await PostgrestClientFactory.createClient(accessToken)
    .from("RealEstateTransactions")
    .update(transactionPayload(input))
    .eq("RealEstateTransactionId", id)
    .select("RealEstateTransactionId")
    .single();
  throwIfError(error, "Failed to update real estate transaction");
}

async function authorizedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const authorization = await hexclaveApp.getAuthorizationHeader();
  const headers = new Headers(init.headers);
  if (authorization) headers.set("Authorization", authorization);
  return fetch(url, { ...init, headers });
}

export async function deleteRealEstateTransaction(id: number): Promise<string | null> {
  const response = await authorizedFetch(`/api/real-estate/transaction?transactionId=${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error((await response.json()).error || "Failed to delete real estate transaction");
  const result = await response.json() as { cleanupWarning?: boolean };
  return result.cleanupWarning
    ? "The transaction was deleted, but its receipt files could not all be removed from storage."
    : null;
}

export function validateRealEstateReceiptFiles(files: File[]): string | null {
  if (files.length > REAL_ESTATE_RECEIPT_MAX_FILES) return `Choose no more than ${REAL_ESTATE_RECEIPT_MAX_FILES} files.`;
  for (const file of files) {
    if (!file.name.trim() || file.name.length > 500) return "Receipt filenames must be between 1 and 500 characters.";
    if (!REAL_ESTATE_RECEIPT_TYPES.includes(file.type as (typeof REAL_ESTATE_RECEIPT_TYPES)[number])) {
      return `${file.name} is not a supported image or PDF.`;
    }
    if (file.size <= 0) return `${file.name} is empty.`;
    if (file.size > REAL_ESTATE_RECEIPT_MAX_BYTES) return `${file.name} is larger than 10 MB.`;
  }
  return null;
}

export async function uploadRealEstateReceipt(
  transaction: RealEstateTransaction,
  file: File,
): Promise<RealEstateReceipt> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
  const pathname = `real-estate-receipts/${transaction.accountId}/${transaction.realEstateTransactionId}/${safeName}`;
  const clientPayload = JSON.stringify({
    accountId: transaction.accountId,
    transactionId: transaction.realEstateTransactionId,
    originalFileName: file.name,
    sizeBytes: file.size,
  });
  const blob: PutBlobResult = await upload(pathname, file, {
    access: "private",
    handleUploadUrl: "/api/real-estate/receipt-upload",
    clientPayload,
  });
  const response = await authorizedFetch("/api/real-estate/receipt-finalize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      accountId: transaction.accountId,
      transactionId: transaction.realEstateTransactionId,
      pathname: blob.pathname,
      originalFileName: file.name,
      contentType: file.type,
      sizeBytes: file.size,
    }),
  });
  if (!response.ok) throw new Error((await response.json()).error || "Failed to save receipt");
  return response.json();
}

export async function deleteRealEstateReceipt(id: number): Promise<string | null> {
  const response = await authorizedFetch(`/api/real-estate/receipt?receiptId=${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error((await response.json()).error || "Failed to delete receipt");
  const result = await response.json() as { cleanupWarning?: boolean };
  return result.cleanupWarning
    ? "The receipt record was deleted, but its file could not be removed from storage."
    : null;
}

export function getRealEstateReceiptUrl(id: number): string {
  return `/api/real-estate/receipt?receiptId=${id}`;
}

export function summarizeRealEstateTransactions(transactions: RealEstateTransaction[]) {
  let incomeCents = 0;
  let expenseCents = 0;
  for (const transaction of transactions) {
    const cents = Math.round(transaction.amount * 100);
    incomeCents += Math.max(0, cents);
    expenseCents += Math.max(0, -cents);
  }
  return {
    income: incomeCents / 100,
    expenses: expenseCents / 100,
    net: (incomeCents - expenseCents) / 100,
  };
}

export function exportRealEstateTransactionsCsv(transactions: RealEstateTransaction[]): string {
  const textCell = (value: string) => {
    // Keep text fields literal when opened in a spreadsheet.
    const text = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  const header = "Date,Property,Unit,Type,Category,Vendor,Description,Notes,Amount (USD),Receipt count";
  const rows = transactions.map((transaction) => [
    transaction.date,
    transaction.property.name,
    transaction.unit?.name ?? "",
    transaction.category.type,
    transaction.category.name,
    transaction.vendor,
    transaction.description,
    transaction.notes,
  ].map(textCell).concat(transaction.amount.toFixed(2), String(transaction.receipts.length)).join(","));
  return [header, ...rows].join("\r\n") + "\r\n";
}
