import PageLoading from "../shared/PageLoading";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Container,
  MenuItem,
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
  const [withdrawals, setWithdrawals] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All expenses");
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
  const paid = rows.reduce((sum, e) => sum + e.paid, 0);
  const returned = rows.reduce((sum, e) => sum + reimbursed(e), 0);
  const balance = rows.reduce((sum, e) => sum + available(e), 0);
  const visible = rows
    .filter((e) => {
      const match = [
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
      return (
        match &&
        (filter === "All expenses" ||
          (filter === "Missing receipt"
            ? !e.receipt
            : filter === "Fully withdrawn"
              ? reimbursed(e) === e.paid
              : available(e) > 0))
      );
    })
    .sort((a, b) => b.service.localeCompare(a.service));
  async function open(
    id: string,
    mode: "expense" | "withdrawals" | "download",
  ) {
    setBusy(true);
    setError("");
    try {
      const expense = await store.get(id);
      if (mode === "download") {
        const file = expense.receipt;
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
        setWithdrawals(mode === "withdrawals");
        setEdit(expense);
      }
    } catch (err) {
      setWarning(String(err));
    } finally {
      setBusy(false);
    }
  }
  if (busy && !rows.length) return <PageLoading label="Loading HSA receipts" />;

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
          <Button
            variant="contained"
            startIcon={<Add />}
            disabled={busy}
            onClick={() => {
              setWithdrawals(false);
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
            gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" },
            gap: 2,
          }}
        >
          {[
            ["Available to reimburse", money(balance)],
            ["Total paid", money(paid)],
            ["Withdrawn", money(returned)],
            ["Missing receipts", rows.filter((e) => !e.receipt).length],
          ].map(([label, value], i) => (
            <Box
              key={label}
              sx={{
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
                {error ? "—" : value}
              </Typography>
            </Box>
          ))}
        </Box>
        <Typography variant="body2" color="text.secondary">
          Only expenses with receipts count toward the available amount. Each
          logged withdrawal reduces it.
        </Typography>
        <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden" }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} p={2}>
            <TextField
              size="small"
              fullWidth
              label="Search provider, patient or description"
              value={search}
              onChange={(ev) => setSearch(ev.target.value)}
            />
            <TextField
              select
              label="Show"
              size="small"
              sx={{ minWidth: 200 }}
              value={filter}
              onChange={(ev) => setFilter(ev.target.value)}
            >
              {[
                "All expenses",
                "Available",
                "Fully withdrawn",
                "Missing receipt",
              ].map((f) => (
                <MenuItem key={f} value={f}>
                  {f}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          {busy && <PageLoading label="Loading receipt" />}
          {visible.length ? (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {[
                      "Provider / patient",
                      "Service date",
                      "Paid",
                      "Withdrawn",
                      "Available",
                      "Receipt",
                      "",
                    ].map((h, i) => (
                      <TableCell
                        key={h}
                        align={i >= 2 && i <= 4 ? "right" : "left"}
                      >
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
                        {new Date(e.service + "T00:00:00").toLocaleDateString(
                          "en-US",
                        )}
                      </TableCell>
                      <TableCell align="right">{money(e.paid)}</TableCell>
                      <TableCell align="right">
                        {money(reimbursed(e))}
                      </TableCell>
                      <TableCell align="right">
                        <strong>{e.receipt ? money(available(e)) : "—"}</strong>
                      </TableCell>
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
                        <Stack
                          direction="row"
                          justifyContent="flex-end"
                          spacing={1}
                        >
                          <Button
                            disabled={busy}
                            onClick={() => open(e.id, "expense")}
                          >
                            Edit
                          </Button>
                          {(e.receipt || e.reimbursements.length > 0) && (
                            <Button
                              variant="outlined"
                              size="small"
                              sx={{ whiteSpace: "nowrap" }}
                              disabled={busy}
                              onClick={() => open(e.id, "withdrawals")}
                            >
                              {e.reimbursements.length
                                ? "Withdrawals"
                                : "Log withdrawal"}
                            </Button>
                          )}
                        </Stack>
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
                  {rows.length ? "No matching expenses" : "No expenses yet"}
                </Typography>
                <Typography color="text.secondary">
                  {rows.length
                    ? "Try another search or filter."
                    : "Attach your first receipt to start tracking your available amount."}
                </Typography>
              </Box>
            )
          )}
        </Paper>
      </Stack>
      {edit && (
        <Editor
          initial={edit}
          withdrawals={withdrawals}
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
