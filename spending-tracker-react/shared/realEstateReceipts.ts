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
