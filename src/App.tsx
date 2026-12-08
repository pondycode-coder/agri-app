import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthProvider";
import { I18nProvider } from "./context/I18nProvider";
import { ErrorBoundary } from "./components/ErrorBoundary";
import NotFound from "./pages/NotFound";
import Login from "./pages/Login";
import Register from "./pages/Register";
// Protected pages are code-split: each loads on first navigation.
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Farms = lazy(() => import("./pages/Farms"));
const Plots = lazy(() => import("./pages/Plots"));
const CropCycles = lazy(() => import("./pages/CropCycles"));
const Inventory = lazy(() => import("./pages/Inventory"));
const Workers = lazy(() => import("./pages/Workers"));
const Tasks = lazy(() => import("./pages/Tasks"));
const Financials = lazy(() => import("./pages/Financials"));
const Contacts = lazy(() => import("./pages/Contacts"));
const Investments = lazy(() => import("./pages/Investments"));
const Profile = lazy(() => import("./pages/Profile"));
const BackupRestore = lazy(() => import("./pages/BackupRestore"));
const SaasAdmin = lazy(() => import("./pages/SaasAdmin"));
const HelpPage = lazy(() => import("./pages/HelpPage"));
import { useAuth } from "./context/AuthProvider";
import { RoleGuard } from "./components/RoleGuard";

const PageFallback = () => (
  <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500">
    Chargement…
  </div>
);

// Private route component
const PrivateRoute = ({ children }: { children: React.ReactElement }) => {
  const { user, loading, ready } = useAuth();
  if (loading || !ready) return <div>Loading...</div>;
  return user ? children : <Navigate to="/login" replace />;
};

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <I18nProvider>
      <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <ErrorBoundary>
          <Suspense fallback={<PageFallback />}>
          <Routes>
            {/* Public routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            {/* Protected routes */}
            <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
            <Route path="/dashboard/farms" element={<PrivateRoute><RoleGuard resource="farms"><Farms /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/plots" element={<PrivateRoute><RoleGuard resource="plots"><Plots /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/crops" element={<PrivateRoute><RoleGuard resource="crops"><CropCycles /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/inventory" element={<PrivateRoute><RoleGuard resource="inventory"><Inventory /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/workers" element={<PrivateRoute><RoleGuard resource="workers"><Workers /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/tasks" element={<PrivateRoute><RoleGuard resource="tasks"><Tasks /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/financials" element={<PrivateRoute><RoleGuard resource="financials"><Financials /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/contacts" element={<PrivateRoute><RoleGuard resource="contacts"><Contacts /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/investments" element={<PrivateRoute><RoleGuard resource="investments"><Investments /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/profile" element={<PrivateRoute><RoleGuard resource="profile"><Profile /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/backup" element={<PrivateRoute><RoleGuard resource="profile"><BackupRestore /></RoleGuard></PrivateRoute>} />
            <Route path="/dashboard/help" element={<PrivateRoute><HelpPage /></PrivateRoute>} />
            <Route path="/dashboard/saas-admin" element={<PrivateRoute><SaasAdmin /></PrivateRoute>} />
            {/* Home route - redirect to dashboard if authenticated, else to login */}
            <Route
              path="/"
              element={
                <PrivateRoute>
                  <Navigate to="/dashboard" replace />
                </PrivateRoute>
              }
            />
            {/* Catch-all for 404 */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </ErrorBoundary>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
    </I18nProvider>
  </QueryClientProvider>
);

export default App;