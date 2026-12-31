// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createTheme, ThemeProvider } from "@mui/material";
import { MemoryRouter } from "react-router-dom";
import Header from "../shared/Header";
import Hsa from "./Hsa";
import { type Expense, summary } from "../../../shared/hsaExpense";

const saved: Expense = {
  id: crypto.randomUUID(),
  version: 1,
  patient: "Patient",
  provider: "Clinic",
  payment: "2026-01-02",
  service: "2026-01-01",
  paid: 12500,
  receipt: { name: "sample.pdf", fileId: crypto.randomUUID(), size: 12 },
  reimbursements: [],
  description: "",
  notes: "",
};
const write = vi.fn();
const withdraw = vi.fn();
const other = {
  ...saved,
  id: crypto.randomUUID(),
  paid: 5000,
  provider: "Dentist",
};
const initialRows = [
  summary(saved),
  summary(other),
  summary({ ...saved, id: crypto.randomUUID(), paid: 10000, receipt: null }),
];
vi.mock("../../utils/auth", () => ({
  useAuth: () => ({ user: { id: "test-user" }, isAuthenticated: true }),
}));
vi.mock("../../context/ThemeContext", () => ({
  useThemeMode: () => ({ mode: "dark" }),
}));
vi.mock("../../services/hsaService", () => ({
  isLocalPreview: false,
  createHsaService: () => ({
    list: async () => initialRows,
    withdraw,
    get: async () => saved,
    write,
  }),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("Tools opens on hover, stays open over the menu and supports keyboard access", async () => {
  render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>,
  );
  const tools = screen.getByRole("tab", { name: "Tools" });
  vi.spyOn(tools, "getBoundingClientRect").mockReturnValue(
    new DOMRect(10, 0, 100, 64),
  );
  fireEvent.mouseEnter(tools);
  const menu = screen.getByRole("menu");
  fireEvent.mouseLeave(tools);
  fireEvent.mouseEnter(menu);
  expect(within(menu).getByText("Planning")).toBeTruthy();
  expect(within(menu).getByText("HSA Receipts")).toBeTruthy();
  fireEvent.mouseLeave(menu);
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  fireEvent.keyDown(tools, { key: "ArrowDown" });
  expect(screen.getByRole("menu")).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
});

test("receipts have no withdrawal actions and search does not change the pooled balance", async () => {
  render(<Hsa />);
  await screen.findByText("Attach");
  const receipts = within(screen.getByRole("table"));
  expect(receipts.queryByText(/withdraw|available/i)).toBeNull();
  expect(screen.queryByText(/missing receipts?/i)).toBeNull();
  fireEvent.change(
    screen.getByLabelText("Search provider, patient or description"),
    { target: { value: "Dentist" } },
  );
  expect(screen.queryByText("Clinic")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Log withdrawal" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.queryByText(/Clinic|Dentist|receipt/i)).toBeNull();
  fireEvent.click(dialog.getByText("Use full amount"));
  expect(
    (dialog.getByLabelText(/Amount withdrawn/) as HTMLInputElement).value,
  ).toBe("175.00");
  fireEvent.change(dialog.getByLabelText(/Amount withdrawn/), {
    target: { value: "175.01" },
  });
  expect(
    (dialog.getByText("Save withdrawal") as HTMLButtonElement).disabled,
  ).toBe(true);
});

test("adding receipts is separate from tracking withdrawals and only attached receipts count", async () => {
  render(
    <ThemeProvider theme={createTheme({ palette: { mode: "dark" } })}>
      <Hsa />
    </ThemeProvider>,
  );
  expect(
    screen.getByRole("progressbar", { name: "Loading HSA receipts" }),
  ).toBeTruthy();
  expect(screen.getByRole("heading", { name: "HSA Receipts" })).toBeTruthy();
  expect(
    screen.getByLabelText("Search provider, patient or description"),
  ).toBeTruthy();
  expect(screen.queryByText("$0.00")).toBeNull();
  expect(screen.queryByText("No receipts yet")).toBeNull();
  const card = screen.getByText("Available to reimburse").parentElement!;
  await within(card).findByText("$175.00");
  expect(getComputedStyle(card).backgroundColor).toBe("rgb(21, 45, 66)");
  expect(getComputedStyle(card).color).toBe("rgb(144, 202, 249)");
  fireEvent.click(screen.getByRole("button", { name: "Add receipt" }));
  const entry = within(screen.getByRole("dialog"));
  expect(entry.getByText("Attach receipt")).toBeTruthy();
  expect(entry.queryByText(/withdraw|reimburse/i)).toBeNull();
  fireEvent.click(entry.getByText("Cancel"));
  fireEvent.click(screen.getByRole("button", { name: "Log withdrawal" }));
  const withdrawal = within(await screen.findByRole("dialog"));
  expect(withdrawal.queryByText("Attach receipt")).toBeNull();
  fireEvent.change(withdrawal.getByLabelText(/Withdrawal date/), {
    target: { value: "2026-04-04" },
  });
  fireEvent.change(withdrawal.getByLabelText(/Amount withdrawn/), {
    target: { value: "150.01" },
  });
  const logged = crypto.randomUUID();
  withdraw.mockResolvedValueOnce({
    rows: [saved, other].map((e, i) =>
      summary({
        ...e,
        version: 2,
        reimbursements: [
          {
            withdrawalId: logged,
            date: "2026-04-04",
            amount: i === 0 ? 12500 : 2501,
            proof: null,
          },
        ],
      }),
    ),
  });
  fireEvent.click(withdrawal.getByText("Save withdrawal"));
  await within(card).findByText("$24.99");
  expect(withdraw).toHaveBeenCalledWith({
    action: "log",
    id: expect.any(String),
    date: "2026-04-04",
    amount: 15001,
  });
  expect(write).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "Withdrawals" }));
  const history = within(
    screen.getByRole("table", { name: "Withdrawal history" }),
  );
  expect(history.getByText("$150.01")).toBeTruthy();
  expect(history.getAllByRole("row")).toHaveLength(2);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  withdraw.mockResolvedValueOnce({ rows: initialRows });
  fireEvent.click(history.getByText("Remove"));
  await within(card).findByText("$175.00");
  expect(withdraw).toHaveBeenLastCalledWith({ action: "remove", id: logged });
  confirm.mockRestore();
});
