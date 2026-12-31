import { afterEach, expect, test, vi } from "vitest";
import { authorizedFetch } from "./authorizedFetch";

const getAuthorizationHeader = vi.hoisted(() => vi.fn());
vi.mock("../utils/auth", () => ({ hexclaveApp: { getAuthorizationHeader } }));

afterEach(() => vi.unstubAllGlobals());

test("sends the current session on each API request and retains content headers", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetchMock);
  getAuthorizationHeader
    .mockResolvedValueOnce("Bearer first")
    .mockResolvedValueOnce("Bearer second");

  await authorizedFetch("/api/hsa", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
  });
  await authorizedFetch("/api/real-estate/recurrence", { method: "POST" });

  const [first, second] = fetchMock.mock.calls;
  expect(first[1].headers.get("Content-Type")).toBe("application/json");
  expect(first[1].headers.get("Authorization")).toBe("Bearer first");
  expect(second[1].headers.get("Authorization")).toBe("Bearer second");
});
