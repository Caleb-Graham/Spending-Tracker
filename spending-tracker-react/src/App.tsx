import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { HexclaveProvider, HexclaveTheme, HexclaveHandler } from '@hexclave/react';
import './App.css';
import PageLoading from './components/shared/PageLoading';
import Header from './components/shared/Header';
import Summary from './components/Summary/Summary';
import Transactions from './components/Transactions/Transactions';
import Categories from './components/Categories/Categories';
import NetWorth from './components/NetWorth/NetWorth';
import Planning from './components/Planning/Planning';
import { hexclaveApp, useAuth } from './utils/auth';
import { ThemeProvider } from './context/ThemeContext';

const Hsa = lazy(() => import('./components/Hsa/Hsa'));
const RealEstate = lazy(() => import('./components/RealEstate/RealEstate'));

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isPending } = useAuth();
  
  if (isPending) {
    return <PageLoading label="Checking sign-in" />;
  }
  
  if (!isAuthenticated) {
    return <Navigate to="/handler/sign-in" replace />;
  }
  
  return <Suspense fallback={<PageLoading />}>{children}</Suspense>;
}

function AuthHandler() {
  const { pathname } = useLocation();
  return <HexclaveHandler app={hexclaveApp} location={pathname} fullPage />;
}

function AppRoutes() {
  return (
    <div className="App">
      <div className="main-content">
        <Header />
        <Routes>
          <Route path="/" element={<Navigate to="/summary" replace />} />
          <Route path="/summary" element={<ProtectedRoute><Summary /></ProtectedRoute>} />
          <Route path="/spending" element={<ProtectedRoute><Transactions /></ProtectedRoute>} />
          <Route path="/categories" element={<ProtectedRoute><Categories /></ProtectedRoute>} />
          <Route path="/networth" element={<ProtectedRoute><NetWorth /></ProtectedRoute>} />
          <Route path="/hsa" element={<ProtectedRoute><Hsa /></ProtectedRoute>} />
          <Route path="/planning" element={<ProtectedRoute><Planning /></ProtectedRoute>} />
          <Route path="/real-estate/*" element={<ProtectedRoute><RealEstate /></ProtectedRoute>} />
          <Route path="/handler/*" element={<AuthHandler />} />
        </Routes>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Router>
        <HexclaveProvider app={hexclaveApp}>
          <HexclaveTheme>
            <ThemeProvider>
              <AppRoutes />
            </ThemeProvider>
          </HexclaveTheme>
        </HexclaveProvider>
      </Router>
    </Suspense>
  );
}
