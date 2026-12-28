import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  Add as AddIcon,
  ArchiveOutlined as ArchiveIcon,
  EditOutlined as EditIcon,
  UnarchiveOutlined as RestoreIcon,
} from "@mui/icons-material";
import { useAuth } from "../../utils/auth";
import {
  createRealEstateCategory,
  createRealEstateProperty,
  createRealEstateUnit,
  updateRealEstateCategory,
  updateRealEstateProperty,
  updateRealEstateUnit,
  type RealEstateCategory,
  type RealEstateProperty,
  type RealEstateTransactionType,
  type RealEstateUnit,
} from "../../services/realEstateService";
import type { RealEstatePageData } from "./RealEstate";

type Editor =
  | { kind: "property"; item?: RealEstateProperty }
  | { kind: "unit"; propertyId: number; item?: RealEstateUnit }
  | { kind: "category"; type: RealEstateTransactionType; item?: RealEstateCategory };

interface Props {
  data: RealEstatePageData;
  onRefresh: () => Promise<void>;
}

export default function RealEstateSettings({ data, onRefresh }: Props) {
  const { getAccessToken } = useAuth();
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [categoryType, setCategoryType] = useState<RealEstateTransactionType>("expense");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openEditor = (nextEditor: Editor) => {
    setEditor(nextEditor);
    setName(nextEditor.item?.name || "");
    setAddress(nextEditor.kind === "property" ? nextEditor.item?.address || "" : "");
    setCategoryType(nextEditor.kind === "category" ? nextEditor.item?.type || nextEditor.type : "expense");
    setError(null);
  };

  const saveEditor = async () => {
    if (!editor || !name.trim() || !data.accountId) return;
    setIsSaving(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("No access token available");
      if (editor.kind === "property") {
        if (editor.item) await updateRealEstateProperty(editor.item.realEstatePropertyId, { name, address }, token);
        else await createRealEstateProperty({ accountId: data.accountId, name, address }, token);
      } else if (editor.kind === "unit") {
        if (editor.item) await updateRealEstateUnit(editor.item.realEstateUnitId, { name }, token);
        else await createRealEstateUnit({ accountId: data.accountId, realEstatePropertyId: editor.propertyId, name }, token);
      } else if (editor.item) {
        await updateRealEstateCategory(editor.item.realEstateCategoryId, { name }, token);
      } else {
        await createRealEstateCategory({ accountId: data.accountId, name, type: categoryType }, token);
      }
      setEditor(null);
      await onRefresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to save real estate setting");
    } finally {
      setIsSaving(false);
    }
  };

  const toggleArchive = async (kind: "property" | "unit" | "category", id: number, isArchived: boolean) => {
    if (isArchived && !window.confirm("Archive this item? It will remain visible on historical transactions.")) return;
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("No access token available");
      if (kind === "property") await updateRealEstateProperty(id, { isArchived }, token);
      if (kind === "unit") await updateRealEstateUnit(id, { isArchived }, token);
      if (kind === "category") await updateRealEstateCategory(id, { isArchived }, token);
      await onRefresh();
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : "Failed to update archive state");
    }
  };

  const visibleProperties = data.properties.filter((property) => showArchived || !property.isArchived);
  const visibleCategories = data.categories.filter((category) => showArchived || !category.isArchived);

  return (
    <Box className="real-estate-section">
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ xs: "stretch", sm: "center" }} gap={2}>
        <Box><Typography variant="h5">Real Estate settings</Typography><Typography color="text.secondary">Properties, optional units, and categories used only by the real estate ledger.</Typography></Box>
        <Button variant={showArchived ? "contained" : "outlined"} onClick={() => setShowArchived((current) => !current)}>{showArchived ? "Hide archived" : "Show archived"}</Button>
      </Stack>
      {error ? <Alert severity="error">{error}</Alert> : null}

      <Box className="real-estate-settings-grid">
        <Paper className="real-estate-panel">
          <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
            <Box><Typography variant="h6">Properties & units</Typography><Typography variant="body2" color="text.secondary">Use units only when a property needs separate tracking.</Typography></Box>
            <Button startIcon={<AddIcon />} onClick={() => openEditor({ kind: "property" })}>Property</Button>
          </Stack>
          <List disablePadding sx={{ mt: 1 }}>
            {visibleProperties.map((property, index) => {
              const units = data.units.filter((unit) => unit.realEstatePropertyId === property.realEstatePropertyId && (showArchived || !unit.isArchived));
              return (
                <Box key={property.realEstatePropertyId}>
                  {index > 0 ? <Divider /> : null}
                  <ListItem className="real-estate-setting-row" secondaryAction={
                    <Stack direction="row">
                      {!property.isArchived ? <Tooltip title="Add unit"><IconButton aria-label={`Add unit to ${property.name}`} onClick={() => openEditor({ kind: "unit", propertyId: property.realEstatePropertyId })}><AddIcon /></IconButton></Tooltip> : null}
                      <Tooltip title="Edit"><IconButton aria-label={`Edit ${property.name}`} onClick={() => openEditor({ kind: "property", item: property })}><EditIcon /></IconButton></Tooltip>
                      <Tooltip title={property.isArchived ? "Restore" : "Archive"}><IconButton aria-label={`${property.isArchived ? "Restore" : "Archive"} ${property.name}`} onClick={() => void toggleArchive("property", property.realEstatePropertyId, !property.isArchived)}>{property.isArchived ? <RestoreIcon /> : <ArchiveIcon />}</IconButton></Tooltip>
                    </Stack>
                  }>
                    <ListItemText primary={<Stack direction="row" alignItems="center" gap={1}>{property.name}{property.isArchived ? <Chip label="Archived" size="small" /> : null}</Stack>} secondary={property.address || "No address"} />
                  </ListItem>
                  {units.map((unit) => (
                    <ListItem key={unit.realEstateUnitId} className="real-estate-unit-row" secondaryAction={
                      <Stack direction="row"><IconButton aria-label={`Edit ${unit.name}`} onClick={() => openEditor({ kind: "unit", propertyId: property.realEstatePropertyId, item: unit })}><EditIcon fontSize="small" /></IconButton><IconButton aria-label={`${unit.isArchived ? "Restore" : "Archive"} ${unit.name}`} onClick={() => void toggleArchive("unit", unit.realEstateUnitId, !unit.isArchived)}>{unit.isArchived ? <RestoreIcon fontSize="small" /> : <ArchiveIcon fontSize="small" />}</IconButton></Stack>
                    }><ListItemText primary={<Stack direction="row" alignItems="center" gap={1}>{unit.name}{unit.isArchived ? <Chip label="Archived" size="small" /> : null}</Stack>} /></ListItem>
                  ))}
                </Box>
              );
            })}
          </List>
        </Paper>

        <Paper className="real-estate-panel">
          <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1}>
            <Box><Typography variant="h6">Categories</Typography><Typography variant="body2" color="text.secondary">Category type controls whether amounts are stored as income or expense.</Typography></Box>
            <Button startIcon={<AddIcon />} onClick={() => openEditor({ kind: "category", type: "expense" })}>Category</Button>
          </Stack>
          {(["income", "expense"] as const).map((type) => (
            <Box key={type} sx={{ mt: 2 }}>
              <Typography variant="overline" color="text.secondary">{type}</Typography>
              <List disablePadding>
                {visibleCategories.filter((category) => category.type === type).map((category) => (
                  <ListItem key={category.realEstateCategoryId} className="real-estate-setting-row" secondaryAction={
                    <Stack direction="row"><IconButton aria-label={`Edit ${category.name}`} onClick={() => openEditor({ kind: "category", type, item: category })}><EditIcon fontSize="small" /></IconButton><IconButton aria-label={`${category.isArchived ? "Restore" : "Archive"} ${category.name}`} onClick={() => void toggleArchive("category", category.realEstateCategoryId, !category.isArchived)}>{category.isArchived ? <RestoreIcon fontSize="small" /> : <ArchiveIcon fontSize="small" />}</IconButton></Stack>
                  }><ListItemText primary={<Stack direction="row" alignItems="center" gap={1}>{category.name}{category.isArchived ? <Chip label="Archived" size="small" /> : null}</Stack>} /></ListItem>
                ))}
              </List>
            </Box>
          ))}
        </Paper>
      </Box>

      <Dialog open={Boolean(editor)} onClose={() => setEditor(null)} fullWidth maxWidth="sm">
        <DialogTitle>{editor?.item ? "Edit" : "Add"} {editor?.kind}</DialogTitle>
        <DialogContent>
          <TextField autoFocus required fullWidth label="Name" value={name} onChange={(event) => setName(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} sx={{ mt: 1 }} />
          {editor?.kind === "property" ? <TextField fullWidth label="Address (optional)" value={address} onChange={(event) => setAddress(event.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} sx={{ mt: 2 }} /> : null}
          {editor?.kind === "category" && !editor.item ? <FormControl fullWidth sx={{ mt: 2 }}><InputLabel>Type</InputLabel><Select value={categoryType} label="Type" onChange={(event) => setCategoryType(event.target.value as RealEstateTransactionType)}><MenuItem value="income">Income</MenuItem><MenuItem value="expense">Expense</MenuItem></Select></FormControl> : null}
        </DialogContent>
        <DialogActions><Button onClick={() => setEditor(null)}>Cancel</Button><Button variant="contained" disabled={!name.trim() || isSaving} onClick={() => void saveEditor()}>{isSaving ? "Saving…" : "Save"}</Button></DialogActions>
      </Dialog>
    </Box>
  );
}
