import { beforeEach, describe, expect, test, vi } from "vitest";
import type { VercelRequest, VercelResponse } from "@vercel/node";

const uploadCase = vi.hoisted(() => ({
  pathname: "real-estate-receipts/10/20/receipt.pdf",
  payload: JSON.stringify({ accountId: 10, transactionId: 20, originalFileName: "receipt.pdf", sizeBytes: 100 }),
}));

vi.mock("@vercel/blob", () => ({ del: vi.fn(), get: vi.fn(), head: vi.fn() }));
vi.mock("@vercel/blob/client", () => ({
  handleUpload: vi.fn(async (options: {
    onBeforeGenerateToken: (pathname: string, payload: string) => Promise<unknown>;
  }) => options.onBeforeGenerateToken(uploadCase.pathname, uploadCase.payload)),
}));
vi.mock("../../server/auth", () => ({ getAuthenticatedUserId: vi.fn() }));
vi.mock("../../server/database", () => ({ getDatabasePool: vi.fn() }));
vi.mock("../../server/real-estate/authorization", () => ({ authorizeRealEstateTransaction: vi.fn() }));

import { del, head } from "@vercel/blob";
import { getAuthenticatedUserId } from "../../server/auth";
import { getDatabasePool } from "../../server/database";
import { authorizeRealEstateTransaction } from "../../server/real-estate/authorization";
import receiptHandler from "./receipt";
import finalizeHandler from "./receipt-finalize";
import uploadHandler from "./receipt-upload";
import transactionHandler from "./transaction";
import recurrenceHandler from "./recurrence";

function response() {
  const state: { status: number; body?: unknown } = { status: 200 };
  const res = {
    status(code: number) { state.status = code; return this; },
    json(body: unknown) { state.body = body; return this; },
    end() { return this; },
    setHeader: vi.fn(),
  } as unknown as VercelResponse;
  return { res, state };
}

function request(method: string, query: Record<string, string> = {}, body: unknown = {}): VercelRequest {
  return { method, query, body, headers: {} } as unknown as VercelRequest;
}

describe("real estate receipt and transaction APIs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAuthenticatedUserId).mockResolvedValue("user-1");
    uploadCase.pathname = "real-estate-receipts/10/20/receipt.pdf";
    uploadCase.payload = JSON.stringify({ accountId: 10, transactionId: 20, originalFileName: "receipt.pdf", sizeBytes: 100 });
  });

  test("rejects unauthenticated receipt access", async () => {
    vi.mocked(getAuthenticatedUserId).mockResolvedValue(null);
    const { res, state } = response();
    await receiptHandler(request("GET", { receiptId: "1" }), res);
    expect(state.status).toBe(401);
  });

  test("hides cross-account transaction deletes", async () => {
    const client = { query: vi.fn(), release: vi.fn() };
    vi.mocked(getDatabasePool).mockReturnValue({ connect: vi.fn().mockResolvedValue(client) } as never);
    vi.mocked(authorizeRealEstateTransaction).mockResolvedValue(null);
    const { res, state } = response();
    await transactionHandler(request("DELETE", { transactionId: "20" }), res);
    expect(state.status).toBe(404);
    expect(client.query).toHaveBeenCalledWith("ROLLBACK");
  });

  test.each([
    { rows: [], status: 404, available: false },
    { rows: [{ available: false }], status: 200, available: false },
    { rows: [{ available: true }], status: 200, available: true },
  ])("posts due transactions only for an active member with recurrence installed", async ({ rows, status, available }) => {
    const client = { query: vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce({ rows }), release: vi.fn() };
    vi.mocked(getDatabasePool).mockReturnValue({ connect: vi.fn().mockResolvedValue(client) } as never);
    const { res, state } = response();
    await recurrenceHandler(request("POST", { accountId: "10" }), res);
    expect(state.status).toBe(status);
    expect(client.query.mock.calls[1][1]).toEqual([10, "user-1"]);
    expect(client.query.mock.calls.some(([sql]) => sql === "SELECT public.post_due_real_estate_transactions($1)")).toBe(available);
    if (available) {
      expect(client.query).toHaveBeenCalledWith("SET LOCAL ROLE authenticated");
      expect(client.query).toHaveBeenCalledWith("SELECT public.post_due_real_estate_transactions($1)", [10]);
      expect(state.body).toEqual({ available: true });
    }
    expect(client.release).toHaveBeenCalledOnce();
  });

  test("rejects invalid finalized receipt types before storage access", async () => {
    const { res, state } = response();
    await finalizeHandler(request("POST", {}, {
      accountId: 10,
      transactionId: 20,
      pathname: "real-estate-receipts/10/20/receipt.txt",
      originalFileName: "receipt.txt",
      contentType: "text/plain",
      sizeBytes: 100,
    }), res);
    expect(state.status).toBe(400);
    expect(getDatabasePool).not.toHaveBeenCalled();
  });

  test("finalizes a verified private Blob for an authorized transaction", async () => {
    vi.mocked(authorizeRealEstateTransaction).mockResolvedValue({ accountId: 10, transactionId: 20 });
    vi.mocked(head).mockResolvedValue({
      pathname: uploadCase.pathname,
      size: 100,
      contentType: "application/pdf",
    } as never);
    vi.mocked(getDatabasePool).mockReturnValue({ query: vi.fn().mockResolvedValue({ rows: [{
      RealEstateReceiptId: 4,
      OriginalFileName: "receipt.pdf",
      ContentType: "application/pdf",
      SizeBytes: 100,
      CreatedAt: "2026-08-20T00:00:00Z",
    }] }) } as never);
    const { res, state } = response();
    await finalizeHandler(request("POST", {}, {
      accountId: 10,
      transactionId: 20,
      pathname: uploadCase.pathname,
      originalFileName: "receipt.pdf",
      contentType: "application/pdf",
      sizeBytes: 100,
    }), res);
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({ realEstateReceiptId: 4, sizeBytes: 100 });
    expect(del).not.toHaveBeenCalled();
  });

  test("rejects mismatched metadata without deleting a potentially linked file", async () => {
    vi.mocked(authorizeRealEstateTransaction).mockResolvedValue({ accountId: 10, transactionId: 20 });
    vi.mocked(head).mockResolvedValue({
      pathname: uploadCase.pathname,
      size: 99,
      contentType: "application/pdf",
    } as never);
    vi.mocked(getDatabasePool).mockReturnValue({ query: vi.fn() } as never);
    const { res, state } = response();
    await finalizeHandler(request("POST", {}, {
      accountId: 10,
      transactionId: 20,
      pathname: uploadCase.pathname,
      originalFileName: "receipt.pdf",
      contentType: "application/pdf",
      sizeBytes: 100,
    }), res);
    expect(state.status).toBe(400);
    expect(del).not.toHaveBeenCalled();
  });

  test("rejects cross-origin receipt mutations", async () => {
    const req = request("DELETE", { receiptId: "1" });
    req.headers = { origin: "https://attacker.example", host: "spending.example" };
    vi.mocked(getDatabasePool).mockReturnValue({ query: vi.fn().mockResolvedValue({ rows: [{
      RealEstateReceiptId: 1,
      BlobPathname: uploadCase.pathname,
      OriginalFileName: "receipt.pdf",
    }] }) } as never);
    const { res, state } = response();
    await receiptHandler(req, res);
    expect(state.status).toBe(403);
    expect(del).not.toHaveBeenCalled();
  });

  test("rejects oversized direct-upload requests", async () => {
    uploadCase.payload = JSON.stringify({ accountId: 10, transactionId: 20, originalFileName: "large.pdf", sizeBytes: 10 * 1024 * 1024 + 1 });
    const { res, state } = response();
    await uploadHandler(request("POST"), res);
    expect(state.status).toBe(400);
  });

  test("issues private upload restrictions only for an authorized transaction", async () => {
    vi.mocked(authorizeRealEstateTransaction).mockResolvedValue({ accountId: 10, transactionId: 20 });
    vi.mocked(getDatabasePool).mockReturnValue({ query: vi.fn().mockResolvedValue({ rows: [{ count: 0 }] }) } as never);
    const { res, state } = response();
    await uploadHandler(request("POST"), res);
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({
      maximumSizeInBytes: 10 * 1024 * 1024,
      allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    });
  });

  test("deletes transaction metadata transactionally before Blob cleanup", async () => {
    const client = {
      query: vi.fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ rows: [{ BlobPathname: "real-estate-receipts/10/20/a.pdf" }] })
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined),
      release: vi.fn(),
    };
    vi.mocked(getDatabasePool).mockReturnValue({ connect: vi.fn().mockResolvedValue(client) } as never);
    vi.mocked(authorizeRealEstateTransaction).mockResolvedValue({ accountId: 10, transactionId: 20 });
    const { res, state } = response();
    await transactionHandler(request("DELETE", { transactionId: "20" }), res);
    expect(state.status).toBe(200);
    expect(authorizeRealEstateTransaction).toHaveBeenCalledWith(client, "user-1", 20, { lock: true });
    expect(del).toHaveBeenCalledWith(["real-estate-receipts/10/20/a.pdf"]);
    expect(client.release).toHaveBeenCalled();
  });
});
