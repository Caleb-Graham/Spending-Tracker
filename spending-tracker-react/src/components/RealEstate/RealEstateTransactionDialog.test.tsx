// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("../../utils/auth", () => ({
  hexclaveApp: {},
  useAuth: () => ({ getAccessToken: vi.fn() }),
}));

import RealEstateTransactionDialog from "./RealEstateTransactionDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("opening the transaction dialog preserves the page scrollbar and body width", () => {
  // jsdom has no layout. Simulate a viewport with a visible vertical scrollbar.
  vi.stubGlobal("innerWidth", document.documentElement.clientWidth + 16);
  render(
    <RealEstateTransactionDialog
      open
      data={{
        accountId: 1,
        properties: [],
        units: [],
        categories: [],
        transactions: [],
        recurrenceAvailable: true,
      }}
      transaction={null}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  );

  expect(screen.getByRole("dialog")).toBeTruthy();
  expect(document.body.style.overflow).toBe("");
  expect(document.body.style.paddingRight).toBe("");
});
