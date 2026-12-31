import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Container,
  LinearProgress,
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
import { Add, ReceiptLong } from "@mui/icons-material";
import { useAuth } from "../../utils/auth";
import {
  Expense,
  money,
  reimbursed,
  Row,
  summary,
} from "../../../shared/hsaExpense";
import { isLocalPreview, createHsaService } from "../../services/hsaService";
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
            : filter === "Reimbursed"
              ? reimbursed(e) === e.paid
              : reimbursed(e) < e.paid))
      );
    })
    .sort((a, b) => b.service.localeCompare(a.service));
  async function open(id: string) {
    setBusy(true);
    setError("");
    try {
      setEdit(await store.get(id));
    } catch (err) {
      setError(String(err));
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
              Track out-of-pocket expenses and record reimbursements when you
              take them.
            </Typography>
          </Box>
          <Button
            variant="contained"
            startIcon={<Add />}
            disabled={busy}
            onClick={() =>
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
              })
            }
          >
            Add expense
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
            ["Remaining", money(paid - returned)],
            ["Total paid", money(paid)],
            ["Reimbursed", money(returned)],
            ["Missing receipts", rows.filter((e) => !e.receipt).length],
          ].map(([label, value], i) => (
            <Paper
              key={label}
              variant="outlined"
              sx={{
                p: { xs: 1.5, sm: 2.5 },
                borderRadius: 2,
                ...(i === 0 && {
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                }),
              }}
            >
              <Typography variant="body2">{label}</Typography>
              <Typography
                variant="h5"
                fontWeight={600}
                sx={{ mt: 1, overflowWrap: "anywhere" }}
              >
                {busy || error ? "—" : value}
              </Typography>
            </Paper>
          ))}
        </Box>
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
                "Outstanding",
                "Reimbursed",
                "Missing receipt",
              ].map((f) => (
                <MenuItem key={f} value={f}>
                  {f}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          {busy && <LinearProgress />}
          {visible.length ? (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {[
                      "Provider / patient",
                      "Service date",
                      "Paid",
                      "Reimbursed",
                      "Remaining",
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
                        <strong>{money(e.paid - reimbursed(e))}</strong>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          variant="outlined"
                          color={e.receipt ? "success" : "warning"}
                          label={e.receipt ? "Attached" : "Missing"}
                        />
                      </TableCell>
                      <TableCell>
                        <Button disabled={busy} onClick={() => open(e.id)}>
                          Manage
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
                  {rows.length ? "No matching expenses" : "No expenses yet"}
                </Typography>
                <Typography color="text.secondary">
                  {rows.length
                    ? "Try another search or filter."
                    : "Add an expense and attach your receipt. You can record a reimbursement later."}
                </Typography>
              </Box>
            )
          )}
        </Paper>
      </Stack>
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
