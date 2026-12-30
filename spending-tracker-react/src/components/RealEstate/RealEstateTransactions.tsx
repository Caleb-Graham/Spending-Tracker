import { useEffect, useId, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Add as AddIcon,
  AttachFile as ReceiptIcon,
  DeleteOutline as DeleteIcon,
  EditOutlined as EditIcon,
  Search as SearchIcon,
  Tune as TuneIcon,
} from "@mui/icons-material";
import DateRangeSelector from "../shared/DateRangeSelector";
import { dateRangeOptions } from "../../hooks/useDateRange";
import {
  deleteRealEstateTransaction,
  getRealEstateReceiptUrl,
  exportRealEstateTransactionsCsv,
  filterRealEstateTransactions,
  type RealEstateReceiptFilter,
  type RealEstateTransaction,
  type RealEstateTransactionType,
} from "../../services/realEstateService";
import type { RealEstatePageData } from "./RealEstate";
import RealEstateTransactionDialog from "./RealEstateTransactionDialog";
import { realEstateCurrency } from "./RealEstateTotals";
import { useRealEstateDateRange } from "./useRealEstateDateRange";

const formatDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const ledgerDateRanges = [...dateRangeOptions, { value: "custom", label: "Custom range" }];

interface Props {
  data: RealEstatePageData;
  onRefresh: () => Promise<void>;
}

export default function RealEstateTransactions({ data, onRefresh }: Props) {
  const dateRange = useRealEstateDateRange(data.transactions.at(-1)?.date);
  const [propertyId, setPropertyId] = useState(0);
  const [unitId, setUnitId] = useState(0);
  const [type, setType] = useState<RealEstateTransactionType | "all">("all");
  const [categoryId, setCategoryId] = useState(0);
  const [receipt, setReceipt] = useState<RealEstateReceiptFilter>("all");
  const [search, setSearch] = useState("");
  const [schedulesOnly, setSchedulesOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RealEstateTransaction | null>(null);
  const [error, setError] = useState<string | null>(null);

  const availableUnits = useMemo(() => data.units.filter((unit) => (
    !propertyId || unit.realEstatePropertyId === propertyId
  )), [data.units, propertyId]);
  const availableCategories = useMemo(() => data.categories.filter((category) => (
    type === "all" || category.type === type
  )), [data.categories, type]);

  const start = dateRange.startDate ? formatDate(dateRange.startDate) : "0000-01-01";
  const end = dateRange.endDate ? formatDate(dateRange.endDate) : "9999-12-31";
  const filtered = useMemo(() => filterRealEstateTransactions(
    schedulesOnly ? data.transactions.filter((entry) => entry.repeatFrequency) : data.transactions,
    {
      startDate: schedulesOnly ? undefined : start,
      endDate: schedulesOnly ? undefined : end,
      realEstatePropertyId: propertyId,
      realEstateUnitId: unitId,
      type: type === "all" ? undefined : type,
      realEstateCategoryId: categoryId,
      receipt,
      search,
    },
  ), [categoryId, data.transactions, end, propertyId, receipt, schedulesOnly, search, start, type, unitId]);
  const activeFilterCount = [
    propertyId, unitId, type !== "all", categoryId, receipt !== "all", schedulesOnly,
  ].filter(Boolean).length;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(filtered.length / rowsPerPage) - 1));
  const visibleRows = filtered.slice(currentPage * rowsPerPage, (currentPage + 1) * rowsPerPage);

  useEffect(() => {
    setPage(0);
  }, [start, end]);

  const downloadCsv = () => {
    const csv = exportRealEstateTransactionsCsv(filtered);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "real-estate-transactions.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const resetPage = () => setPage(0);
  const clearFilters = () => {
    setPropertyId(0);
    setUnitId(0);
    setType("all");
    setCategoryId(0);
    setReceipt("all");
    setSchedulesOnly(false);
    resetPage();
  };
  const openAdd = () => { setEditing(null); setDialogOpen(true); };
  const openEdit = (transaction: RealEstateTransaction) => { setEditing(transaction); setDialogOpen(true); };

  const handleDelete = async (transaction: RealEstateTransaction) => {
    const message = transaction.repeatFrequency
      ? `Delete “${transaction.description}” and its receipts, and stop future repeats? Posted repeats stay in the ledger.`
      : `Delete “${transaction.description}” and its receipts?`;
    if (!window.confirm(message)) return;
    setError(null);
    try {
      const cleanupWarning = await deleteRealEstateTransaction(transaction.realEstateTransactionId);
      await onRefresh();
      if (cleanupWarning) setError(cleanupWarning);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete transaction");
    }
  };

  return (
    <Box className="real-estate-section">
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", sm: "center" }} gap={2}>
        <Typography variant="h5">Transactions</Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Button variant="outlined" disabled={filtered.length === 0} onClick={downloadCsv}>Export filtered CSV</Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>Add transaction</Button>
        </Stack>
      </Stack>
      {error ? <Alert severity="error">{error}</Alert> : null}

      <Paper variant="outlined" className="real-estate-filter-panel">
        <div className="real-estate-filter-toolbar">
          <TextField
            className="real-estate-search"
            size="small"
            label="Search transactions"
            value={search}
            onChange={(event) => { setSearch(event.target.value); resetPage(); }}
            slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
          />
          {!schedulesOnly && (
            <div className="real-estate-date-filter">
              <DateRangeSelector
                {...dateRange}
                options={ledgerDateRanges}
                showDatePickers={dateRange.dateRange === "custom"}
              />
            </div>
          )}
          <Button
            variant="outlined"
            color={activeFilterCount ? "primary" : "inherit"}
            startIcon={<TuneIcon />}
            aria-expanded={filtersOpen}
            aria-controls={filtersId}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {activeFilterCount ? `Filters (${activeFilterCount})` : "Filters"}
          </Button>
        </div>
        <Collapse in={filtersOpen} id={filtersId} unmountOnExit>
          <div className="real-estate-filter-details">
            <div className="real-estate-filter-fields">
              <TextField select size="small" label="Property" value={propertyId} onChange={(event) => {
                const next = Number(event.target.value);
                setPropertyId(next);
                if (next && !data.units.some((unit) => unit.realEstateUnitId === unitId && unit.realEstatePropertyId === next)) {
                  setUnitId(0);
                }
                resetPage();
              }}>
                <MenuItem value={0}>All properties</MenuItem>
                {data.properties.map((property) => (
                  <MenuItem key={property.realEstatePropertyId} value={property.realEstatePropertyId}>{property.name}</MenuItem>
                ))}
              </TextField>
              <TextField select size="small" label="Unit" value={unitId}
                onChange={(event) => { setUnitId(Number(event.target.value)); resetPage(); }}>
                <MenuItem value={0}>All units</MenuItem>
                {availableUnits.map((unit) => <MenuItem key={unit.realEstateUnitId} value={unit.realEstateUnitId}>{unit.name}</MenuItem>)}
              </TextField>
              <TextField select size="small" label="Type" value={type} onChange={(event) => {
                const next = event.target.value as RealEstateTransactionType | "all";
                setType(next);
                if (categoryId && !data.categories.some((category) => (
                  category.realEstateCategoryId === categoryId && (next === "all" || category.type === next)
                ))) setCategoryId(0);
                resetPage();
              }}>
                <MenuItem value="all">All types</MenuItem>
                <MenuItem value="income">Income</MenuItem>
                <MenuItem value="expense">Expense</MenuItem>
              </TextField>
              <TextField select size="small" label="Category" value={categoryId}
                onChange={(event) => { setCategoryId(Number(event.target.value)); resetPage(); }}>
                <MenuItem value={0}>All categories</MenuItem>
                {availableCategories.map((category) => (
                  <MenuItem key={category.realEstateCategoryId} value={category.realEstateCategoryId}>{category.name}</MenuItem>
                ))}
              </TextField>
              <TextField select size="small" label="Receipt" value={receipt}
                onChange={(event) => { setReceipt(event.target.value as RealEstateReceiptFilter); resetPage(); }}>
                <MenuItem value="all">Any receipt status</MenuItem>
                <MenuItem value="with">With receipt</MenuItem>
                <MenuItem value="without">Without receipt</MenuItem>
              </TextField>
            </div>
            <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
              {data.recurrenceAvailable && (
                <FormControlLabel
                  control={<Switch size="small" checked={schedulesOnly}
                    onChange={(event) => { setSchedulesOnly(event.target.checked); resetPage(); }} />}
                  label="Recurring schedules only"
                />
              )}
              {activeFilterCount > 0 && <Button size="small" onClick={clearFilters}>Clear filters</Button>}
            </Stack>
          </div>
        </Collapse>
      </Paper>

      <Paper>
        <TableContainer>
          <Table size="small" sx={{ minWidth: 850 }}>
            <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Property / Unit</TableCell><TableCell>Description</TableCell><TableCell>Category</TableCell><TableCell align="right">Amount</TableCell><TableCell align="center">Receipt</TableCell><TableCell align="right">Actions</TableCell></TableRow></TableHead>
            <TableBody>
              {visibleRows.length === 0 ? (
                <TableRow><TableCell colSpan={7} align="center" sx={{ py: 6 }}><Typography color="text.secondary">No real estate transactions match these filters.</Typography></TableCell></TableRow>
              ) : visibleRows.map((transaction) => (
                <TableRow key={transaction.realEstateTransactionId} hover>
                  <TableCell>{new Date(`${transaction.date}T12:00:00`).toLocaleDateString()}</TableCell>
                  <TableCell><Typography variant="body2">{transaction.property.name}</Typography>{transaction.unit ? <Typography variant="caption" color="text.secondary">{transaction.unit.name}</Typography> : null}</TableCell>
                  <TableCell>
                    <Typography variant="body2">{transaction.description}</Typography>
                    {transaction.vendor && <Typography variant="caption" color="text.secondary" display="block">{transaction.vendor}</Typography>}
                    {transaction.repeatFrequency && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        Repeats {transaction.repeatFrequency.toLowerCase()}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell><Chip size="small" label={transaction.category.name} variant="outlined" /></TableCell>
                  <TableCell align="right" sx={{ color: transaction.amount >= 0 ? "success.main" : "error.main", fontWeight: 600 }}>{realEstateCurrency.format(transaction.amount)}</TableCell>
                  <TableCell align="center">{transaction.receipts.length > 0 ? <Tooltip title={transaction.receipts.map((item) => item.originalFileName).join(", ")}><IconButton size="small" component="a" href={getRealEstateReceiptUrl(transaction.receipts[0].realEstateReceiptId)} target="_blank" aria-label={`Open ${transaction.receipts.length} receipt${transaction.receipts.length === 1 ? "" : "s"}`}><ReceiptIcon fontSize="small" /></IconButton></Tooltip> : "—"}</TableCell>
                  <TableCell align="right"><Tooltip title="Edit"><IconButton size="small" aria-label={`Edit ${transaction.description}`} onClick={() => openEdit(transaction)}><EditIcon fontSize="small" /></IconButton></Tooltip><Tooltip title="Delete"><IconButton size="small" aria-label={`Delete ${transaction.description}`} color="error" onClick={() => void handleDelete(transaction)}><DeleteIcon fontSize="small" /></IconButton></Tooltip></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination component="div" count={filtered.length} page={currentPage} onPageChange={(_, nextPage) => setPage(nextPage)} rowsPerPage={rowsPerPage} onRowsPerPageChange={(event) => { setRowsPerPage(Number(event.target.value)); setPage(0); }} rowsPerPageOptions={[10, 25, 50]} />
      </Paper>

      <RealEstateTransactionDialog open={dialogOpen} data={data} transaction={editing} onClose={() => setDialogOpen(false)} onSaved={onRefresh} />
    </Box>
  );
}
