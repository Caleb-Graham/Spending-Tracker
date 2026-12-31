import { beforeEach, expect, test, vi } from "vitest";
import handler from "./hsa";
const { query, auth, connect } = vi.hoisted(() => ({
  query: vi.fn(),
  auth: vi.fn(),
  connect: vi.fn(),
}));
vi.mock("../server/auth.js", () => ({ getAuthenticatedUserId: auth }));
vi.mock("../server/database.js", () => ({
  getDatabasePool: () => ({ query, connect }),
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
const record = {
  details: { ...expense, receipt: true },
  version: 1,
  documents,
};
const current = { rows: [record], rowCount: 1 };

test("stores receipts privately and only references in Neon", async () => {
  query.mockResolvedValue({ rowCount: 1 });
  const res = await run("PUT", expense);
  expect(res.status).toHaveBeenCalledWith(204);
  const [, args] = query.mock.calls[0];
  expect(JSON.stringify(args)).not.toContain("base64");
  expect(put).toHaveBeenCalledWith(
    "hsa/" + args[3].receipt.fileId,
    Buffer.from("%PDF-"),
    expect.objectContaining({
      access: "private",
      contentType: "application/pdf",
    }),
  );
});

test("receipt writes cannot add or erase withdrawal entries", async () => {
  const r = { date: expense.payment, amount: 100, proof: null };
  expect(
    (await run("PUT", { ...expense, reimbursements: [r] })).status,
  ).toHaveBeenCalledWith(400);
  query.mockResolvedValue({
    rows: [{ ...record, details: { ...record.details, reimbursements: [r] } }],
  });
  expect(
    (await run("PUT", { ...expense, version: 1, receipt: ref })).status,
  ).toHaveBeenCalledWith(409);
  expect(put).not.toHaveBeenCalled();
});

const command = {
  action: "log",
  id: crypto.randomUUID(),
  amount: 2000,
  date: "2026-03-03",
};
const second = {
  ...record,
  details: {
    ...record.details,
    id: crypto.randomUUID(),
    payment: "2026-02-02",
  },
};
test("one pooled withdrawal locks only this owner and commits both portions together", async () => {
  const release = vi.fn();
  connect.mockResolvedValue({ query, release });
  query.mockResolvedValue({ rows: [second, record], rowCount: 1 });
  const res = await run("POST", command);
  expect(query).toHaveBeenNthCalledWith(
    2,
    expect.stringMatching(/owner_id=\$1.*FOR UPDATE/),
    ["session-user"],
  );
  expect(query.mock.calls[2][1][2].reimbursements[0]).toMatchObject({
    amount: 1234,
    withdrawalId: command.id,
  });
  expect(query.mock.calls[3][1][2].reimbursements[0]).toMatchObject({
    amount: 766,
    withdrawalId: command.id,
  });
  expect(query).toHaveBeenLastCalledWith("COMMIT");
  expect(release).toHaveBeenCalled();
  expect(res.json).toHaveBeenCalledWith(
    expect.objectContaining({ rows: expect.any(Array) }),
  );
  expect(put).not.toHaveBeenCalled();
  expect(del).not.toHaveBeenCalled();
});
test("an interrupted multi-receipt save rolls back all allocations", async () => {
  connect.mockResolvedValue({ query, release: vi.fn() });
  query
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({ rows: [record, second] })
    .mockResolvedValueOnce({ rowCount: 1 })
    .mockRejectedValueOnce(new Error("failure"));
  expect((await run("POST", command)).status).toHaveBeenCalledWith(500);
  expect(query).toHaveBeenLastCalledWith("ROLLBACK");
});
test("overdrafts roll back and a receipt selector is never accepted", async () => {
  expect(
    (await run("POST", { ...command, receiptId: id })).status,
  ).toHaveBeenCalledWith(400);
  expect(connect).not.toHaveBeenCalled();
  connect.mockResolvedValue({ query, release: vi.fn() });
  query.mockResolvedValue(current);
  expect((await run("POST", command)).status).toHaveBeenCalledWith(422);
  expect(query).toHaveBeenLastCalledWith("ROLLBACK");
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
