import { downloadHsaFile } from "../../services/hsaService";
import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { AttachFile, Download, DeleteOutline } from "@mui/icons-material";
import {
  Expense,
  Proof,
  schema,
  toCents,
  money,
} from "../../../shared/hsaExpense";

function Attachment({
  expenseId,
  value,
  label,
  pending,
  change,
}: {
  expenseId: string;
  value: Proof;
  label: string;
  pending: (delta: number) => void;
  change: (p: Proof) => void;
}) {
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  return (
    <Box>
      {value ? (
        <Stack direction="row" flexWrap="wrap">
          <Button
            {...("data" in value
              ? {
                  component: "a" as const,
                  download: value.name,
                  href: value.data,
                }
              : {
                  onClick: async () => {
                    setError("");
                    try {
                      await downloadHsaFile(
                        expenseId,
                        value.fileId,
                        value.name,
                      );
                    } catch {
                      setError(
                        "Unable to download this file. Check your sign-in and try again.",
                      );
                    }
                  },
                })}
            startIcon={<Download />}
            sx={{ overflowWrap: "anywhere", textTransform: "none" }}
          >
            {value.name}
          </Button>
          <Button color="error" onClick={() => change(null)}>
            Remove file
          </Button>
        </Stack>
      ) : (
        <Button component="label" disabled={reading} startIcon={<AttachFile />}>
          {reading ? "Reading…" : label}
          <input
            hidden
            type="file"
            accept="application/pdf,image/png,image/jpeg"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (
                !["application/pdf", "image/png", "image/jpeg"].includes(
                  file.type,
                ) ||
                file.size > 3145728 ||
                !file.size
              ) {
                setError("Choose a PDF, JPG or PNG up to 3 MB.");
                return;
              }
              setReading(true);
              pending(1);
              setError("");
              const reader = new FileReader();
              reader.onload = () =>
                change({ name: file.name, data: String(reader.result) });
              reader.onerror = () => setError("Unable to read this file.");
              reader.onloadend = () => {
                setReading(false);
                pending(-1);
              };
              reader.readAsDataURL(file);
            }}
          />
        </Button>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Box>
  );
}
const dollars = (amount: number) => (amount ? (amount / 100).toFixed(2) : "");
const grid = {
  display: "grid",
  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
  gap: 2,
};
export default function Editor({
  initial,
  withdrawals,
  close,
  save,
}: {
  initial: Expense;
  withdrawals: boolean;
  close: () => void;
  save: (e: Expense, remove: boolean) => Promise<void>;
}) {
  const [e, set] = useState(initial);
  const [paid, setPaid] = useState(dollars(e.paid));
  const [items, setItems] = useState(() => {
    const existing = initial.reimbursements.map((r) => ({
      ...r,
      amount: dollars(r.amount),
    }));
    if (withdrawals && !existing.length)
      existing.push({ date: "", amount: "", proof: null });
    return existing;
  });
  const [error, setError] = useState("");
  const [files, setFiles] = useState(0);
  const pending = (delta: number) => setFiles((n) => n + delta);
  const [busy, setBusy] = useState(false);
  const remaining =
    toCents(paid) - items.reduce((sum, r) => sum + toCents(r.amount), 0);
  const field = (
    key:
      | "service"
      | "payment"
      | "provider"
      | "patient"
      | "description"
      | "notes",
    label: string,
    type = "text",
  ) => (
    <TextField
      label={label}
      type={type}
      required={key !== "description" && key !== "notes"}
      value={e[key]}
      onChange={(ev) => set({ ...e, [key]: ev.target.value })}
      multiline={key === "notes"}
      slotProps={{
        inputLabel: { shrink: true },
        htmlInput: {
          maxLength: key === "notes" ? 2000 : key === "description" ? 500 : 200,
        },
      }}
    />
  );
  async function submit(remove = false) {
    if (files || busy) return;
    if (
      remove &&
      !window.confirm(
        "Delete this expense and all its files and reimbursements?",
      )
    )
      return;
    const result = schema.safeParse({
      ...e,
      paid: toCents(paid),
      reimbursements: items.map((r) => ({ ...r, amount: toCents(r.amount) })),
    });
    if (!remove && !result.success) {
      setError(
        remaining < 0
          ? "Withdrawals exceed the amount paid."
          : result.error.issues[0].message,
      );
      return;
    }
    setBusy(true);
    try {
      await save(remove ? initial : result.data!, remove);
      close();
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }
  const amountProps = {
    required: true,
    type: "number",
    slotProps: {
      htmlInput: { step: "0.01", min: "0.01", max: "999999999.99" },
    },
  };
  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={(_, reason) => {
        if (!busy && reason === "escapeKeyDown") close();
      }}
    >
      <DialogTitle>
        {withdrawals
          ? initial.reimbursements.length
            ? "Withdrawals"
            : "Log withdrawal"
          : initial.version
            ? "Edit receipt"
            : "Add receipt"}
      </DialogTitle>
      <Box
        component="form"
        onSubmit={(ev) => {
          ev.preventDefault();
          void submit();
        }}
        sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
      >
        <DialogContent dividers>
          {!withdrawals ? (
            <Stack spacing={2.25} pt={1}>
              <Box sx={grid}>
                {field("provider", "Provider")}
                {field("patient", "Patient")}
                {field("service", "Service date", "date")}
                {field("payment", "Payment date", "date")}
              </Box>
              {field("description", "Description")}
              <Box sx={{ ...grid, alignItems: "center" }}>
                <TextField
                  {...amountProps}
                  label="Amount paid ($)"
                  value={paid}
                  onChange={(ev) => setPaid(ev.target.value)}
                />
                <Attachment
                  expenseId={initial.id}
                  pending={pending}
                  label="Attach receipt"
                  value={e.receipt}
                  change={(receipt) => set((prev) => ({ ...prev, receipt }))}
                />
              </Box>
              <Typography variant="caption" color="text.secondary">
                PDF, JPG or PNG · 3 MB combined per expense
              </Typography>
              {field("notes", "Notes")}
            </Stack>
          ) : (
            <Stack spacing={2.25} pt={1}>
              <Typography variant="body2" color="text.secondary">
                Record money you already took out of your HSA for this receipt.
                This does not transfer funds.
              </Typography>
              <Stack
                direction="row"
                justifyContent="space-between"
                flexWrap="wrap"
                gap={1}
              >
                <Typography fontWeight={600}>
                  {e.provider} · {money(e.paid)} paid
                </Typography>
                <Typography color={remaining < 0 ? "error" : "primary"}>
                  {money(remaining)} remaining
                </Typography>
              </Stack>
              {items.map((item, i) => {
                function patch(update: Partial<typeof item>) {
                  setItems((prev) =>
                    prev.map((r, j) => (j === i ? { ...r, ...update } : r)),
                  );
                }
                return (
                  <Box key={i} sx={grid}>
                    <TextField
                      required
                      type="date"
                      label="Withdrawal date"
                      slotProps={{ inputLabel: { shrink: true } }}
                      value={item.date}
                      onChange={(ev) => patch({ date: ev.target.value })}
                    />
                    <TextField
                      {...amountProps}
                      label="Amount withdrawn ($)"
                      value={item.amount}
                      onChange={(ev) => patch({ amount: ev.target.value })}
                    />
                    {remaining > 0 && !item.amount && (
                      <Button
                        size="small"
                        sx={{ gridColumn: "1 / -1", justifySelf: "end" }}
                        onClick={() => patch({ amount: dollars(remaining) })}
                      >
                        Use full amount ({money(remaining)})
                      </Button>
                    )}
                    {item.proof && (
                      <Attachment
                        expenseId={initial.id}
                        pending={pending}
                        label="Attach proof"
                        value={item.proof}
                        change={(proof) => patch({ proof })}
                      />
                    )}
                    {(items.length > 1 ||
                      initial.reimbursements.length > 0) && (
                      <Button
                        disabled={files > 0}
                        onClick={() =>
                          setItems(items.filter((_, j) => j !== i))
                        }
                      >
                        Remove withdrawal
                      </Button>
                    )}
                  </Box>
                );
              })}
              {remaining > 0 &&
                initial.reimbursements.length > 0 &&
                items.every((item) => item.amount && item.date) &&
                e.receipt && (
                  <Button
                    variant="outlined"
                    onClick={() =>
                      setItems([
                        ...items,
                        {
                          date: "",
                          amount: "",
                          proof: null,
                        },
                      ])
                    }
                  >
                    Add withdrawal
                  </Button>
                )}
            </Stack>
          )}
        </DialogContent>
        {error && <Alert severity="error">{error}</Alert>}
        <DialogActions>
          {!withdrawals && !!initial.version && (
            <Button
              color="error"
              disabled={busy}
              startIcon={<DeleteOutline />}
              sx={{ mr: "auto" }}
              onClick={() => submit(true)}
            >
              Delete
            </Button>
          )}
          <Button disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={busy || files > 0}
            type="submit"
          >
            {withdrawals
              ? initial.reimbursements.length
                ? "Save changes"
                : "Save withdrawal"
              : "Save receipt"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
