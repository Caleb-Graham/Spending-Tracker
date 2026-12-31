import { beforeEach, expect, test, vi } from "vitest";
import handler from "./hsa";
const { query, auth } = vi.hoisted(() => ({ query: vi.fn(), auth: vi.fn() }));
vi.mock("../server/auth.js", () => ({ getAuthenticatedUserId: auth }));
vi.mock("../server/database.js", () => ({
  getDatabasePool: () => ({ query }),
}));
import { del, get, put } from "@vercel/blob";
vi.mock("@vercel/blob", () => ({ get: vi.fn(), put: vi.fn(), del: vi.fn() }));
beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue("session-user");
});
const id = crypto.randomUUID();
async function run(method: string, body?: object, fileId?: string) {
  const res = {
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
    end: vi.fn(),
    json: vi.fn(),
  };
  await handler(
    {
      method,
      headers: { "content-type": "application/json" },
      query: { id, fileId },
      body,
    } as never,
    res as never,
  );
  return res;
}
test("rejects signed-out reads before querying", async () => {
  auth.mockResolvedValueOnce(null);
  query.mockClear();
  expect((await run("GET")).status).toHaveBeenCalledWith(401);
  expect(query).not.toHaveBeenCalled();
});
test("uses the session owner for reads and versioned deletes", async () => {
  auth.mockResolvedValue("session-user");
  query.mockResolvedValue({ rows: [], rowCount: 0 });
  expect((await run("GET")).status).toHaveBeenCalledWith(404);
  expect(query).toHaveBeenLastCalledWith(
    expect.stringContaining("WHERE owner_id=$1 AND id=$2"),
    ["session-user", id],
  );
  expect(
    (await run("DELETE", { id, version: 2, owner: "other" })).status,
  ).toHaveBeenCalledWith(409);
  expect(query).toHaveBeenLastCalledWith(
    expect.stringContaining("WHERE owner_id=$1 AND id=$2 AND version=$3"),
    ["session-user", id, 2],
  );
});

const pdf = {
  name: "sample.pdf",
  data: "data:application/pdf;base64,JVBERi0=",
};
const expense = {
  id,
  version: 0,
  provider: "Sample",
  patient: "Test",
  payment: "2026-01-01",
  service: "2026-01-01",
  paid: 1234,
  notes: "",
  description: "",
  receipt: pdf,
  reimbursements: [],
};
const ref = { name: pdf.name, fileId: crypto.randomUUID(), size: 5 };
const documents = { receipt: ref, proofs: [] };
const current = { rows: [{ documents }], rowCount: 1 };

test("stores files privately, keeping only references in Neon", async () => {
  query.mockResolvedValue({ rowCount: 1 });
  const res = await run("PUT", {
    ...expense,
    reimbursements: [{ date: expense.payment, amount: 100, proof: pdf }],
  });
  expect(res.status).toHaveBeenCalledWith(204);
  expect(put).toHaveBeenCalledTimes(2);
  const [, args] = query.mock.calls[0];
  expect(JSON.stringify(args)).not.toContain("base64");
  expect(args[3].receipt.fileId).not.toBe(args[3].proofs[0].fileId);
  for (const f of [args[3].receipt, args[3].proofs[0]]) {
    expect(put).toHaveBeenCalledWith(
      "hsa/" + f.fileId,
      Buffer.from("%PDF-"),
      expect.objectContaining({
        access: "private",
        contentType: "application/pdf",
      }),
    );
  }
});
test("rejects foreign references on edits and downloads before accessing Blob", async () => {
  query.mockResolvedValue(current);
  const fileId = crypto.randomUUID();
  expect((await run("GET", undefined, fileId)).status).toHaveBeenCalledWith(
    404,
  );
  expect(
    (await run("PUT", { ...expense, version: 1, receipt: { ...ref, fileId } }))
      .status,
  ).toHaveBeenCalledWith(400);
  expect(get).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
  expect(del).not.toHaveBeenCalled();
});
test("only fetches a file by its stored private path", async () => {
  query.mockResolvedValue(current);
  vi.mocked(get).mockResolvedValue(null);
  await run("GET", undefined, ref.fileId);
  expect(get).toHaveBeenCalledWith(
    "hsa/" + ref.fileId,
    expect.objectContaining({ access: "private" }),
  );
});
test("keeps existing files on an edit and cleans up after confirmed deletion", async () => {
  query.mockResolvedValue(current);
  await run("PUT", { ...expense, version: 1, receipt: ref });
  expect(put).not.toHaveBeenCalled();
  expect(del).not.toHaveBeenCalled();
  await run("DELETE", { id, version: 2 });
  expect(del).toHaveBeenCalledWith(["hsa/" + ref.fileId]);
});
test("cleans up only the new upload after a conflicting edit", async () => {
  query.mockResolvedValueOnce(current).mockResolvedValueOnce({ rowCount: 0 });
  expect(
    (await run("PUT", { ...expense, version: 1 })).status,
  ).toHaveBeenCalledWith(409);
  expect(del).toHaveBeenCalledWith([vi.mocked(put).mock.calls[0][0]]);
  expect(del).not.toHaveBeenCalledWith(["hsa/" + ref.fileId]);
});
test("removes a replaced receipt only after a successful update", async () => {
  query.mockResolvedValue(current);
  await run("PUT", { ...expense, version: 1 });
  expect(del).toHaveBeenCalledWith(["hsa/" + ref.fileId]);
  expect(vi.mocked(del).mock.invocationCallOrder[0]).toBeGreaterThan(
    query.mock.invocationCallOrder[1],
  );
});
