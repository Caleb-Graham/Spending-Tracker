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
import { format } from "date-fns";
import { money, toCents } from "../../../shared/hsaExpense";
import type { WithdrawalCommand } from "../../../shared/hsaWithdrawals";

export default function WithdrawalDialog({
  balance,
  close,
  save,
}: {
  balance: number;
  close: () => void;
  save: (command: WithdrawalCommand) => Promise<void>;
}) {
  const today = format(new Date(), "yyyy-MM-dd");
  const [id] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(today);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const amount = toCents(value);
  const valid = amount > 0 && amount <= balance && !!date && date <= today;
  return (
    <Dialog open fullWidth maxWidth="xs" onClose={() => !saving && close()}>
      <DialogTitle>Log withdrawal</DialogTitle>
      <Box
        component="form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (saving || !valid) return;
          setSaving(true);
          try {
            await save({ action: "log", id, date, amount });
            close();
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
            setSaving(false);
          }
        }}
      >
        <DialogContent dividers>
          <Stack spacing={2.5}>
            <Typography variant="body2" color="text.secondary">
              Record a withdrawal you already made. No funds will move.
            </Typography>
            <TextField
              required
              type="date"
              label="Withdrawal date"
              value={date}
              slotProps={{
                inputLabel: { shrink: true },
                htmlInput: { max: today },
              }}
              onChange={(event) => setDate(event.target.value)}
            />
            <TextField
              autoFocus
              required
              type="number"
              label="Amount withdrawn ($)"
              value={value}
              slotProps={{
                htmlInput: {
                  min: "0.01",
                  step: "0.01",
                  max: (balance / 100).toFixed(2),
                },
              }}
              error={amount > balance}
              helperText={
                amount > balance
                  ? "Amount exceeds available balance."
                  : undefined
              }
              onChange={(event) => setValue(event.target.value)}
            />
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
            >
              <Typography variant="body2">
                Available · {money(balance)}
              </Typography>
              <Button
                size="small"
                onClick={() => setValue((balance / 100).toFixed(2))}
              >
                Use full amount
              </Button>
            </Stack>
            {valid && (
              <Typography color="primary" fontWeight={600}>
                Remaining after withdrawal · {money(balance - amount)}
              </Typography>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={close}>
            Cancel
          </Button>
          <Button variant="contained" type="submit" disabled={!valid || saving}>
            Save withdrawal
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
