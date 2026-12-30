// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProperties: vi.fn(),
  getUnits: vi.fn(),
  getCategories: vi.fn(),
  getTransactions: vi.fn(),
  postDue: vi.fn(),
  findAccount: vi.fn(),
  initialize: vi.fn(),
  tokenCalls: 0,
}));

vi.mock("../../utils/auth", () => ({
  useAuth: () => ({
    user: { id: "user-1" },
    isAuthenticated: true,
    getAccessToken: async () => {
      mocks.tokenCalls += 1;
      return "access-token";
    },
  }),
}));
vi.mock("../../utils/accountUtils", () => ({ findUserAccountId: mocks.findAccount }));
vi.mock("../../services/realEstateService", () => ({
  getRealEstateProperties: mocks.getProperties,
  getRealEstateUnits: mocks.getUnits,
  getRealEstateCategories: mocks.getCategories,
  getRealEstateTransactions: mocks.getTransactions,
  initializeRealEstateAccount: mocks.initialize,
  postDueRealEstateTransactions: mocks.postDue,
}));
vi.mock("./RealEstateDashboard", () => ({ default: () => <div>Dashboard content</div> }));
vi.mock("./RealEstateTransactions", () => ({ default: () => <div>Transactions</div> }));
vi.mock("./RealEstateSettings", () => ({ default: () => <div>Settings</div> }));

import RealEstate from "./RealEstate";

describe("Real Estate loading", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tokenCalls = 0;
    mocks.getProperties.mockResolvedValue([]);
    mocks.getUnits.mockResolvedValue([]);
    mocks.getCategories.mockResolvedValue([]);
    mocks.getTransactions.mockResolvedValue([]);
    mocks.postDue.mockResolvedValue(true);
    mocks.findAccount.mockResolvedValue(7);
  });

  afterEach(cleanup);

  test("loads only once even when the auth hook returns a new token function after rerenders", async () => {
    render(<MemoryRouter initialEntries={["/real-estate/settings"]}><RealEstate /></MemoryRouter>);

    await screen.findByRole("button", { name: "Add first property" });
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(mocks.tokenCalls).toBe(1);
    expect(mocks.getProperties).toHaveBeenCalledTimes(1);
    expect(mocks.getUnits).toHaveBeenCalledTimes(1);
    expect(mocks.getCategories).toHaveBeenCalledTimes(1);
    expect(mocks.getTransactions).toHaveBeenCalledTimes(1);
    expect(mocks.findAccount).toHaveBeenCalledTimes(1);
    expect(mocks.getProperties).toHaveBeenCalledWith(7, "access-token");
    expect(mocks.getUnits).toHaveBeenCalledWith(7, "access-token");
    expect(mocks.getCategories).toHaveBeenCalledWith(7, "access-token");
    expect(mocks.getTransactions).toHaveBeenCalledWith(7, "access-token");
  });

  test.each(["/real-estate", "/real-estate/insights"])("opens Dashboard from %s", async (path) => {
    mocks.getProperties.mockResolvedValue([{ realEstatePropertyId: 1 }]);
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="/real-estate/*" element={<RealEstate />} /></Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Dashboard content")).toBeTruthy();
    expect(screen.getAllByRole("tab")[0].textContent).toBe("Dashboard");
    expect(screen.getByRole("tab", { name: "Dashboard" }).getAttribute("aria-selected")).toBe("true");
  });

  test("keeps the ledger visible when recurrence posting fails", async () => {
    mocks.getProperties.mockResolvedValue([{ realEstatePropertyId: 1 }]);
    mocks.postDue.mockRejectedValueOnce(new Error("Posting failed"));
    render(
      <MemoryRouter initialEntries={["/real-estate/transactions"]}>
        <Routes><Route path="/real-estate/*" element={<RealEstate />} /></Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Transactions", { selector: "div" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Recurring entries could not be posted");
    expect(mocks.getTransactions).toHaveBeenCalledWith(7, "access-token");
  });

  test("shows a retryable load error without claiming the user has no account", async () => {
    mocks.getProperties.mockRejectedValueOnce(new Error("Network unavailable"));
    render(<MemoryRouter initialEntries={["/real-estate/insights"]}><RealEstate /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText(/Network unavailable/)).toBeTruthy());
    expect(screen.queryByText(/Create or join an account/)).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });
});
