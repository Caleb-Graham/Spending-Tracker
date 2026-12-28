import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import { AddHome as AddHomeIcon } from "@mui/icons-material";
import { useAuth } from "../../utils/auth";
import { findUserAccountId } from "../../utils/accountUtils";
import {
  getRealEstateCategories,
  getRealEstateProperties,
  getRealEstateTransactions,
  getRealEstateUnits,
  initializeRealEstateAccount,
  postDueRealEstateTransactions,
  type RealEstateCategory,
  type RealEstateProperty,
  type RealEstateTransaction,
  type RealEstateUnit,
} from "../../services/realEstateService";
import RealEstateDashboard from "./RealEstateDashboard";
import RealEstateTransactions from "./RealEstateTransactions";
import RealEstateSettings from "./RealEstateSettings";
import "./RealEstate.css";

export interface RealEstatePageData {
  accountId: number | null;
  properties: RealEstateProperty[];
  units: RealEstateUnit[];
  categories: RealEstateCategory[];
  transactions: RealEstateTransaction[];
  recurrenceAvailable: boolean;
}

const EMPTY_DATA: RealEstatePageData = {
  accountId: null,
  properties: [],
  units: [],
  categories: [],
  transactions: [],
  recurrenceAvailable: false,
};

const LOAD_TIMEOUT_MS = 15_000;

function withTimeout<T>(promise: Promise<T>, label: string, timeoutMs = LOAD_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeoutId = window.setTimeout(
      () => reject(new Error(`${label} timed out. Check your connection and try again.`)),
      timeoutMs,
    );
    promise.then(resolve, reject).finally(() => window.clearTimeout(timeoutId));
  });
}

export default function RealEstate() {
  const { user, isAuthenticated, getAccessToken } = useAuth();
  const location = useLocation();
  const [data, setData] = useState<RealEstatePageData>(EMPTY_DATA);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recurrenceWarning, setRecurrenceWarning] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupName, setSetupName] = useState("");
  const [setupAddress, setSetupAddress] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const loadPromiseRef = useRef<Promise<void> | null>(null);
  const getAccessTokenRef = useRef(getAccessToken);

  useEffect(() => {
    getAccessTokenRef.current = getAccessToken;
  }, [getAccessToken]);

  const loadData = useCallback((): Promise<void> => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return Promise.resolve();
    }
    if (loadPromiseRef.current) return loadPromiseRef.current;

    const request = (async () => {
      setIsLoading(true);
      setError(null);
      setRecurrenceWarning(false);
      try {
        const accessToken = await getAccessTokenRef.current();
        if (!accessToken) throw new Error("No access token available");
        const accountId = await withTimeout(findUserAccountId(accessToken), "Account lookup");
        if (accountId === null) {
          setData(EMPTY_DATA);
          return;
        }
        const [properties, units, categories, ledger] = await withTimeout(Promise.all([
          getRealEstateProperties(accountId, accessToken),
          getRealEstateUnits(accountId, accessToken),
          getRealEstateCategories(accountId, accessToken),
          (async () => {
            let recurrenceAvailable = false;
            try {
              recurrenceAvailable = await withTimeout(
                postDueRealEstateTransactions(accountId), "Recurring transactions", 5_000,
              );
            } catch {
              setRecurrenceWarning(true);
            }
            return { recurrenceAvailable, transactions: await getRealEstateTransactions(accountId, accessToken) };
          })(),
        ]), "Real Estate data loading");
        setData({ accountId, properties, units, categories, ...ledger });
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load real estate accounting");
      } finally {
        setIsLoading(false);
      }
    })();

    loadPromiseRef.current = request;
    void request.finally(() => {
      if (loadPromiseRef.current === request) loadPromiseRef.current = null;
    });
    return request;
  }, [isAuthenticated, user?.id]);

  useEffect(() => { void loadData(); }, [loadData]);

  const handleSetup = async () => {
    if (!data.accountId || !setupName.trim()) return;
    setIsSaving(true);
    try {
      const accessToken = await getAccessToken();
      if (!accessToken) throw new Error("No access token available");
      await initializeRealEstateAccount({
        accountId: data.accountId,
        name: setupName,
        address: setupAddress,
      }, accessToken);
      setSetupOpen(false);
      setSetupName("");
      setSetupAddress("");
      await loadData();
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : "Failed to set up real estate accounting");
    } finally {
      setIsSaving(false);
    }
  };

  const section = location.pathname.split("/").filter(Boolean).at(-1);
  const activeTab = section === "settings" || section === "transactions"
    ? `/real-estate/${section}`
    : "/real-estate/dashboard";

  return (
    <main className="real-estate-container">
      <Box className="real-estate-page-header">
        <Typography variant="h4" component="h1">Real Estate</Typography>
        <Tabs variant="scrollable" value={activeTab} aria-label="Real Estate accounting sections">
          <Tab label="Dashboard" value="/real-estate/dashboard" component={Link} to="/real-estate/dashboard" />
          <Tab label="Transactions" value="/real-estate/transactions" component={Link} to="/real-estate/transactions" />
          <Tab label="Settings" value="/real-estate/settings" component={Link} to="/real-estate/settings" />
        </Tabs>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void loadData()}>Retry</Button>}>
          Real Estate accounting could not be loaded: {error}
        </Alert>
      )}
      {recurrenceWarning && !error && (
        <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void loadData()}>Retry</Button>}>
          Recurring entries could not be posted. Totals show the transactions already recorded.
        </Alert>
      )}
      {isLoading && !data.accountId ? (
        <Box className="real-estate-loading"><CircularProgress aria-label="Loading real estate accounting" /></Box>
      ) : !data.accountId ? (
        error ? null : <Alert severity="info">Create or join an account before setting up real estate accounting.</Alert>
      ) : data.properties.length === 0 ? (
        <Box className="real-estate-empty-state">
          <AddHomeIcon color="primary" sx={{ fontSize: 52 }} />
          <Typography variant="h5">Set up your first property</Typography>
          <Typography color="text.secondary">
            Add a property to start tracking income, expenses, and receipts.
          </Typography>
          <Button variant="contained" startIcon={<AddHomeIcon />} onClick={() => setSetupOpen(true)}>
            Add first property
          </Button>
        </Box>
      ) : (
        <Routes>
          <Route path="transactions" element={<RealEstateTransactions data={data} onRefresh={loadData} />} />
          <Route path="dashboard" element={<RealEstateDashboard data={data} />} />
          <Route path="insights" element={<Navigate to="/real-estate/dashboard" replace />} />
          <Route path="settings" element={<RealEstateSettings data={data} onRefresh={loadData} />} />
          <Route path="*" element={<Navigate to="/real-estate/dashboard" replace />} />
        </Routes>
      )}

      <Dialog open={setupOpen} onClose={() => setSetupOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Set up Real Estate</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            This creates your first property and an editable starter set of real estate categories.
          </Typography>
          <TextField autoFocus required fullWidth label="Property name" value={setupName}
            onChange={(event) => setSetupName(event.target.value)} slotProps={{ htmlInput: { maxLength: 200 } }} sx={{ mb: 2 }} />
          <TextField fullWidth label="Address (optional)" value={setupAddress}
            onChange={(event) => setSetupAddress(event.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSetupOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={!setupName.trim() || isSaving} onClick={handleSetup}>
            {isSaving ? "Creating…" : "Create property"}
          </Button>
        </DialogActions>
      </Dialog>
    </main>
  );
}
