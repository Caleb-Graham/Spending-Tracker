import PageLoading from "../shared/PageLoading";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  Tabs,
  Tab,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Add, ReceiptLong, Download } from "@mui/icons-material";
import { useAuth } from "../../utils/auth";
import {
  Expense,
  available,
  money,
  reimbursed,
  Row,
  summary,
} from "../../../shared/hsaExpense";
import {
  isLocalPreview,
  createHsaService,
  downloadHsaFile,
} from "../../services/hsaService";
import Editor from "./Editor";
import WithdrawalDialog from "./WithdrawalDialog";
import {
  withdrawalHistory,
  type WithdrawalCommand,
} from "../../../shared/hsaWithdrawals";

export default function Hsa() {
  const { user } = useAuth();
  return user ? <Tracker key={user.id} user={user.id} /> : null;
}
function Tracker({ user }: { user: string }) {
  const store = useMemo(() => createHsaService(user), [user]);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(true);
  const [warning, setWarning] = useState("");
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Expense>();
  const [logging, setLogging] = useState(false);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"receipts" | "withdrawals">("receipts");
  useEffect(() => {
    let active = true;
    store
      .list()
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((err) => {
        if (active) setError(String(err));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [store]);
  const history = withdrawalHistory(rows);
  const paid = rows.reduce((sum, e) => sum + e.paid, 0);
  const returned = rows.reduce((sum, e) => sum + reimbursed(e), 0);
  const balance = rows.reduce((sum, e) => sum + available(e), 0);
  const loadingReceipts = busy && !rows.length;
  const visible = rows
    .filter((e) => {
      return [
        e.provider,
        e.patient,
        e.description,
        e.notes,
        e.service,
        e.payment,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim());
    })
    .sort((a, b) => b.service.localeCompare(a.service));
  async function withdraw(command: WithdrawalCommand) {
    const result = await store.withdraw(command);
    setRows(result.rows);
    setWarning(
      result.cleanupWarning
        ? "The withdrawal was removed but its proof could not be deleted from storage."
        : "",
    );
  }
  async function removeWithdrawal(
    id: string,
    amount: number,
    hasProof: boolean,
  ) {
    if (
      !window.confirm(
        "Remove the " +
          money(amount) +
          " withdrawal" +
          (hasProof ? " and its proof file" : "") +
          " from your history?",
      )
    )
      return;
    setBusy(true);
    try {
      await withdraw({ action: "remove", id });
    } catch (err) {
      setWarning(String(err));
    } finally {
      setBusy(false);
    }
  }
  async function open(
    id: string,
    mode: "expense" | "download",
    proofIndex?: number,
  ) {
    setBusy(true);
    setError("");
    try {
      const expense = await store.get(id);
      if (mode === "download") {
        const file =
          proofIndex === undefined
            ? expense.receipt
            : expense.reimbursements[proofIndex]?.proof;
        if (!file)
          throw new Error(
            "This receipt has changed. Reload to see the latest version.",
          );
        if ("fileId" in file) await downloadHsaFile(id, file.fileId, file.name);
        else {
          const link = document.createElement("a");
          link.href = file.data;
          link.download = file.name;
          link.click();
        }
      } else {
        setEdit(expense);
      }
    } catch (err) {
      setWarning(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          flexWrap="wrap"
          gap={2}
        >
          <Box>
            <Typography variant="h4" component="h1" fontWeight={650}>
              HSA Receipts
            </Typography>
            <Typography color="text.secondary">
              Save receipts now and track how much you can reimburse yourself
              later.
            </Typography>
          </Box>
          <Stack direction="row" gap={1.5} flexWrap="wrap">
            <Button
              variant="outlined"
              disabled={busy || balance <= 0}
              onClick={() => setLogging(true)}
            >
              Log withdrawal
            </Button>
            <Button
              variant="contained"
              startIcon={
                busy && !loadingReceipts ? (
                  <CircularProgress size={18} aria-label="Loading receipt" />
                ) : (
                  <Add />
                )
              }
              disabled={busy}
              onClick={() => {
                setEdit({
                  id: crypto.randomUUID(),
                  version: 0,
                  patient: "",
                  provider: "",
                  service: "",
                  payment: "",
                  paid: 0,
                  receipt: null,
                  notes: "",
                  description: "",
                  reimbursements: [],
                });
              }}
            >
              Add receipt
            </Button>
          </Stack>
        </Stack>
        {warning && (
          <Alert severity="warning" onClose={() => setWarning("")}>
            {warning}
          </Alert>
        )}
        {isLocalPreview && (
          <Alert severity="info">
            Local preview · Saved only in this browser. Use sample files here.
            Clearing site data removes these records.
          </Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(3, 1fr)" },
            gap: 2,
          }}
        >
          {[
            ["Available to reimburse", money(balance)],
            ["Total paid", money(paid)],
            ["Withdrawn", money(returned)],
          ].map(([label, value], i) => (
            <Box
              key={label}
              sx={{
                gridColumn: { xs: i === 0 ? "1 / -1" : "auto", sm: "auto" },
                p: { xs: 1.5, sm: 2.5 },
                borderRadius: 2,
                border: 1,
                borderColor: i === 0 ? "primary.main" : "divider",
                bgcolor: (theme) =>
                  i === 0
                    ? theme.palette.mode === "dark"
                      ? "#152d42"
                      : "#e8f3ff"
                    : "background.paper",
                color: i === 0 ? "primary.main" : "text.primary",
                "& .MuiTypography-root": { color: "inherit" },
              }}
            >
              <Typography variant="body2">{label}</Typography>
              <Typography
                variant="h5"
                fontWeight={600}
                sx={{ mt: 1, overflowWrap: "anywhere" }}
              >
                {loadingReceipts || error ? "—" : value}
              </Typography>
            </Box>
          ))}
        </Box>
        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden" }}>
          <Tabs
            value={view}
            onChange={(_, next) => setView(next)}
            aria-label="HSA activity"
            sx={{ borderBottom: 1, borderColor: "divider" }}
          >
            <Tab value="receipts" label="Receipts" />
            <Tab value="withdrawals" label="Withdrawals" />
          </Tabs>
          {view === "withdrawals" ? (
            loadingReceipts ? (
              <PageLoading label="Loading withdrawals" />
            ) : history.length ? (
              <TableContainer>
                <Table aria-label="Withdrawal history">
                  <TableHead>
                    <TableRow>
                      <TableCell>Withdrawal date</TableCell>
                      <TableCell align="right">Amount</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {history.map(({ id, amount, date, proof }) => (
                      <TableRow key={id}>
                        <TableCell>
                          {new Date(date + "T00:00:00").toLocaleDateString(
                            "en-US",
                          )}
                        </TableCell>
                        <TableCell align="right">{money(amount)}</TableCell>
                        <TableCell align="right">
                          {proof && (
                            <Button
                              disabled={busy}
                              onClick={() =>
                                open(proof.expenseId, "download", proof.index)
                              }
                            >
                              Download proof
                            </Button>
                          )}
                          <Button
                            color="error"
                            disabled={busy}
                            onClick={() =>
                              removeWithdrawal(id, amount, !!proof)
                            }
                          >
                            Remove
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              !error && (
                <Typography
                  color="text.secondary"
                  sx={{ py: 6, textAlign: "center" }}
                >
                  No withdrawals logged yet.
                </Typography>
              )
            )
          ) : (
            <>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2} p={2}>
                <TextField
                  size="small"
                  fullWidth
                  label="Search provider, patient or description"
                  value={search}
                  onChange={(ev) => setSearch(ev.target.value)}
                />
              </Stack>
              {loadingReceipts && <PageLoading label="Loading HSA receipts" />}
              {visible.length ? (
                <TableContainer>
                  <Table>
                    <TableHead>
                      <TableRow>
                        {[
                          "Provider / patient",
                          "Service date",
                          "Paid",
                          "Receipt",
                          "",
                        ].map((h, i) => (
                          <TableCell key={h} align={i === 2 ? "right" : "left"}>
                            {h}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {visible.map((e) => (
                        <TableRow hover key={e.id}>
                          <TableCell
                            sx={{ maxWidth: 300, overflowWrap: "anywhere" }}
                          >
                            <strong>{e.provider}</strong>
                            <Typography variant="body2" color="text.secondary">
                              {e.patient}
                              {e.description ? " · " + e.description : ""}
                            </Typography>
                          </TableCell>
                          <TableCell sx={{ whiteSpace: "nowrap" }}>
                            {new Date(
                              e.service + "T00:00:00",
                            ).toLocaleDateString("en-US")}
                          </TableCell>
                          <TableCell align="right">{money(e.paid)}</TableCell>
                          <TableCell>
                            {e.receipt ? (
                              <Button
                                size="small"
                                startIcon={<Download />}
                                disabled={busy}
                                onClick={() => open(e.id, "download")}
                              >
                                Download
                              </Button>
                            ) : (
                              <Button
                                size="small"
                                color="warning"
                                disabled={busy}
                                onClick={() => open(e.id, "expense")}
                              >
                                Attach
                              </Button>
                            )}
                          </TableCell>
                          <TableCell align="right">
                            <Button
                              disabled={busy}
                              onClick={() => open(e.id, "expense")}
                            >
                              Edit
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                !busy &&
                !error && (
                  <Box textAlign="center" sx={{ py: 7, px: 2 }}>
                    <ReceiptLong color="primary" sx={{ fontSize: 44, mb: 1 }} />
                    <Typography variant="h6">
                      {rows.length ? "No matching receipts" : "No receipts yet"}
                    </Typography>
                    <Typography color="text.secondary">
                      {rows.length
                        ? "Try another search."
                        : "Attach your first receipt to start tracking your available amount."}
                    </Typography>
                  </Box>
                )
              )}
            </>
          )}
        </Paper>
      </Stack>
      {logging && (
        <WithdrawalDialog
          balance={balance}
          close={() => setLogging(false)}
          save={withdraw}
        />
      )}
      {edit && (
        <Editor
          initial={edit}
          close={() => setEdit(undefined)}
          save={async (e, remove) => {
            const message = await store.write(e, remove);
            setWarning(message || "");
            setRows((prev) => [
              ...(remove ? [] : [summary({ ...e, version: e.version + 1 })]),
              ...prev.filter((r) => r.id !== e.id),
            ]);
          }}
        />
      )}
    </Container>
  );
}
