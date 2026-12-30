// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

vi.mock("@hexclave/react", () => ({
  HexclaveProvider: ({ children }: { children: React.ReactNode }) => children,
  HexclaveTheme: ({ children }: { children: React.ReactNode }) => children,
  HexclaveHandler: () => <div>Authentication</div>,
}));
vi.mock("./utils/auth", () => ({
  hexclaveApp: {},
  useAuth: () => ({ isAuthenticated: true, isPending: false }),
}));
vi.mock("./components/shared/Header", () => ({ default: () => <nav>Navigation</nav> }));
vi.mock("./components/Summary/Summary", () => ({ default: () => <main>Spending summary</main> }));
vi.mock("./components/Transactions/Transactions", () => ({ default: () => null }));
vi.mock("./components/Categories/Categories", () => ({ default: () => null }));
vi.mock("./components/NetWorth/NetWorth", () => ({ default: () => null }));
vi.mock("./components/Planning/Planning", () => ({ default: () => null }));

import App from "./App";

beforeEach(() => {
  const storage = {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
    key: vi.fn(() => null),
    length: 0,
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  Object.defineProperty(window, "matchMedia", {
    value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    configurable: true,
  });
});

test("opens the authenticated application on Summary", async () => {
  window.history.replaceState({}, "", "/");
  render(<App />);
  expect(await screen.findByText("Spending summary")).toBeTruthy();
});
