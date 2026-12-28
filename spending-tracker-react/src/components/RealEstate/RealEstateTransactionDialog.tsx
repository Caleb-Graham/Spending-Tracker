import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  IconButton,
  InputLabel,
  Link,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  AttachFile as AttachFileIcon,
  DeleteOutline as DeleteIcon,
  OpenInNew as OpenIcon,
} from "@mui/icons-material";
import { useAuth } from "../../utils/auth";
import {
  createRealEstateTransaction,
  deleteRealEstateReceipt,
  getRealEstateReceiptUrl,
  REAL_ESTATE_RECEIPT_MAX_FILES,
  updateRealEstateTransaction,
  uploadRealEstateReceipt,
  validateRealEstateReceiptFiles,
  type RealEstateTransaction,
  type RealEstateTransactionType,
} from "../../services/realEstateService";
import type { RecurringFrequency } from "../../services/recurringTransactionService";
import type { RealEstatePageData } from "./RealEstate";

interface Props {
  open: boolean;
  data: RealEstatePageData;
  transaction: RealEstateTransaction | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const today = (): string => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export default function RealEstateTransactionDialog({ open, data, transaction, onClose, onSaved }: Props) {
  const { getAccessToken } = useAuth();
  const [type, setType] = useState<RealEstateTransactionType>("expense");
  const [repeatFrequency, setRepeatFrequency] = useState<RecurringFrequency | "">("");
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [propertyId, setPropertyId] = useState(0);
  const [unitId, setUnitId] = useState(0);
  const [categoryId, setCategoryId] = useState(0);
  const [description, setDescription] = useState("");
  const [vendor, setVendor] = useState("");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [savedTransaction, setSavedTransaction] = useState<RealEstateTransaction | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const nextType: RealEstateTransactionType = transaction?.amount && transaction.amount > 0 ? "income" : "expense";
    setType(nextType);
    setDate(transaction?.date || today());
    setRepeatFrequency(transaction?.repeatFrequency ?? "");
    setAmount(transaction ? String(Math.abs(transaction.amount)) : "");
    setPropertyId(transaction?.realEstatePropertyId || data.properties.find((property) => !property.isArchived)?.realEstatePropertyId || 0);
    setUnitId(transaction?.realEstateUnitId || 0);
    setCategoryId(transaction?.realEstateCategoryId || 0);
    setDescription(transaction?.description || "");
    setVendor(transaction?.vendor || "");
    setNotes(transaction?.notes || "");
    setFiles([]);
    setSavedTransaction(transaction);
    setError(null);
  }, [open, transaction]);

  const units = useMemo(() => data.units.filter((unit) => (
    unit.realEstatePropertyId === propertyId && (!unit.isArchived || unit.realEstateUnitId === unitId)
  )), [data.units, propertyId, unitId]);
  const categories = useMemo(() => data.categories.filter((category) => (
    category.type === type && (!category.isArchived || category.realEstateCategoryId === categoryId)
  )), [categoryId, data.categories, type]);
  const properties = data.properties.filter((property) => !property.isArchived || property.realEstatePropertyId === propertyId);
  const receiptCount = savedTransaction?.receipts.length || 0;
  const canSubmit = Boolean(
    date && Number(amount) > 0 && propertyId && categoryId && description.trim()
    && data.categories.some((category) => category.realEstateCategoryId === categoryId && category.type === type)
  );

  const handleTypeChange = (nextType: RealEstateTransactionType) => {
    setType(nextType);
    if (!data.categories.some((category) => category.realEstateCategoryId === categoryId && category.type === nextType)) {
      setCategoryId(0);
    }
  };

  const chooseFiles = (selected: FileList | null) => {
    if (!selected) return;
    const nextFiles = Array.from(selected);
    if (receiptCount + nextFiles.length > REAL_ESTATE_RECEIPT_MAX_FILES) {
      setError(`A transaction can have up to ${REAL_ESTATE_RECEIPT_MAX_FILES} receipts.`);
      return;
    }
    const validationError = validateRealEstateReceiptFiles(nextFiles);
    if (validationError) {
      setError(validationError);
      return;
    }
    setFiles(nextFiles);
    setError(null);
  };

  const uploadPendingFiles = async (target: RealEstateTransaction) => {
    if (files.length === 0) return true;
    const results = await Promise.allSettled(files.map((file) => uploadRealEstateReceipt(target, file)));
    const uploaded = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    const failedFiles = files.filter((_, index) => results[index].status === "rejected");
    if (uploaded.length > 0) {
      setSavedTransaction((current) => current ? {
        ...current,
        receipts: [...current.receipts, ...uploaded],
      } : current);
    }
    setFiles(failedFiles);
    if (failedFiles.length > 0) {
      setError(`${failedFiles.length} receipt upload${failedFiles.length === 1 ? "" : "s"} failed. The transaction was saved; use Retry uploads to try again.`);
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (isSaving || !data.accountId || (!retryOnly && !canSubmit)) return;
    setIsSaving(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("No access token available");
      const input = {
        date,
        amount: Number(amount),
        type,
        realEstatePropertyId: propertyId,
        realEstateUnitId: unitId || null,
        realEstateCategoryId: categoryId,
        description,
        vendor,
        notes,
        repeatFrequency: data.recurrenceAvailable ? repeatFrequency || null : undefined,
      };
      let target = savedTransaction;
      if (transaction) {
        await updateRealEstateTransaction(transaction.realEstateTransactionId, input, token);
      } else if (!target) {
        target = await createRealEstateTransaction({ ...input, accountId: data.accountId }, token);
        setSavedTransaction(target);
      }
      if (!target) throw new Error("The transaction could not be saved");
      const uploadsComplete = await uploadPendingFiles(target);
      if (uploadsComplete) onClose();
      await onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to save transaction");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteReceipt = async (receiptId: number) => {
    if (isSaving || !window.confirm("Delete this receipt?")) return;
    setIsSaving(true);
    setError(null);
    try {
      const cleanupWarning = await deleteRealEstateReceipt(receiptId);
      setSavedTransaction((current) => current ? {
        ...current,
        receipts: current.receipts.filter((receipt) => receipt.realEstateReceiptId !== receiptId),
      } : current);
      await onSaved();
      if (cleanupWarning) setError(cleanupWarning);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Failed to delete receipt");
    } finally {
      setIsSaving(false);
    }
  };

  const retryOnly = Boolean(savedTransaction && !transaction && files.length > 0);

  return (
    <Dialog open={open} onClose={isSaving ? undefined : onClose} disableScrollLock fullWidth maxWidth="md">
      <DialogTitle>{transaction ? "Edit real estate transaction" : retryOnly ? "Finish receipt uploads" : "Add real estate transaction"}</DialogTitle>
      <DialogContent sx={{ overscrollBehavior: "contain" }}>
        {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
        <Box className="real-estate-entry-grid">
          <FormControl className="real-estate-entry-wide">
            <FormLabel>Transaction type</FormLabel>
            <RadioGroup row value={type} onChange={(event) => handleTypeChange(event.target.value as RealEstateTransactionType)}>
              <FormControlLabel value="income" control={<Radio />} label="Income" disabled={retryOnly} />
              <FormControlLabel value="expense" control={<Radio />} label="Expense" disabled={retryOnly} />
            </RadioGroup>
          </FormControl>
          <TextField required type="date" label="Date" value={date} onChange={(event) => setDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} disabled={retryOnly} />
          <TextField required type="number" label="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }} disabled={retryOnly} />
          <FormControl required disabled={retryOnly}>
            <InputLabel>Property</InputLabel>
            <Select MenuProps={{ disableScrollLock: true }} value={propertyId} label="Property" onChange={(event) => { setPropertyId(Number(event.target.value)); setUnitId(0); }}>
              {properties.map((property) => <MenuItem key={property.realEstatePropertyId} value={property.realEstatePropertyId}>{property.name}{property.isArchived ? " (archived)" : ""}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl disabled={retryOnly}>
            <InputLabel>Unit (optional)</InputLabel>
            <Select MenuProps={{ disableScrollLock: true }} value={unitId} label="Unit (optional)" onChange={(event) => setUnitId(Number(event.target.value))}>
              <MenuItem value={0}>No unit</MenuItem>
              {units.map((unit) => <MenuItem key={unit.realEstateUnitId} value={unit.realEstateUnitId}>{unit.name}{unit.isArchived ? " (archived)" : ""}</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl required disabled={retryOnly}>
            <InputLabel>Category</InputLabel>
            <Select MenuProps={{ disableScrollLock: true }} value={categoryId} label="Category" onChange={(event) => setCategoryId(Number(event.target.value))}>
              {categories.map((category) => <MenuItem key={category.realEstateCategoryId} value={category.realEstateCategoryId}>{category.name}{category.isArchived ? " (archived)" : ""}</MenuItem>)}
            </Select>
          </FormControl>
          <TextField
            select
            label="Repeat"
            value={repeatFrequency}
            onChange={(event) => setRepeatFrequency(event.target.value as RecurringFrequency | "")}
            disabled={retryOnly || !data.recurrenceAvailable}
            slotProps={{ select: { MenuProps: { disableScrollLock: true } } }}
            helperText={data.recurrenceAvailable
              ? "Due entries post when Real Estate opens."
              : "Recurring entries are unavailable right now."}
          >
            <MenuItem value="">Does not repeat</MenuItem>
            <MenuItem value="DAILY">Daily</MenuItem>
            <MenuItem value="WEEKLY">Weekly</MenuItem>
            <MenuItem value="MONTHLY">Monthly</MenuItem>
            <MenuItem value="YEARLY">Yearly</MenuItem>
          </TextField>
          <TextField required label="Description" value={description} onChange={(event) => setDescription(event.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} disabled={retryOnly} />
          <TextField label="Vendor (optional)" value={vendor} onChange={(event) => setVendor(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} disabled={retryOnly} />
          <TextField className="real-estate-entry-wide" multiline minRows={2} label="Notes (optional)" value={notes} onChange={(event) => setNotes(event.target.value)} slotProps={{ htmlInput: { maxLength: 5000 } }} disabled={retryOnly} />
          <Box className="real-estate-entry-wide">
            <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2} flexWrap="wrap">
              <Box>
                <Typography variant="subtitle2">Receipts</Typography>
                <Typography variant="caption" color="text.secondary">Up to five JPEG, PNG, WebP, or PDF files; 10 MB each.</Typography>
              </Box>
              <Button component="label" variant="outlined" startIcon={<AttachFileIcon />} disabled={receiptCount >= REAL_ESTATE_RECEIPT_MAX_FILES || isSaving}>
                Choose files
                <input hidden multiple type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => chooseFiles(event.target.files)} />
              </Button>
            </Stack>
            {files.length > 0 ? (
              <Stack direction="row" gap={1} flexWrap="wrap" sx={{ mt: 1 }}>
                {files.map((file) => <Chip key={`${file.name}-${file.size}`} label={file.name} onDelete={isSaving ? undefined : () => setFiles((current) => current.filter((item) => item !== file))} />)}
              </Stack>
            ) : null}
            {savedTransaction?.receipts.map((receipt) => (
              <Stack key={receipt.realEstateReceiptId} direction="row" alignItems="center" gap={1} sx={{ mt: 1 }}>
                <Link href={getRealEstateReceiptUrl(receipt.realEstateReceiptId)} target="_blank" rel="noreferrer" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                  <OpenIcon fontSize="small" />{receipt.originalFileName}
                </Link>
                <IconButton size="small" disabled={isSaving} aria-label={`Delete ${receipt.originalFileName}`} onClick={() => void handleDeleteReceipt(receipt.realEstateReceiptId)}><DeleteIcon fontSize="small" /></IconButton>
              </Stack>
            ))}
          </Box>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={isSaving}>{retryOnly ? "Close" : "Cancel"}</Button>
        <Button variant="contained" onClick={() => void handleSave()} disabled={(!retryOnly && !canSubmit) || isSaving}>
          {isSaving ? "Saving…" : retryOnly ? "Retry uploads" : "Save transaction"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
