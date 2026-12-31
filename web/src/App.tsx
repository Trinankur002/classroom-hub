import React, { Suspense, lazy } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { TooltipProvider } from "./components/ui/tooltip";
import { Toaster } from "./components/ui/toaster";

import NotFound from "./pages/NotFound";
import { AuthLayout } from "./components/auth/AuthLayout";
import { Login } from "./components/auth/Login";
import { SignUp } from "./components/auth/SignUp";
import { ForgotPassword } from "./components/auth/ForgotPassword";
import { ResetPassword } from "./components/auth/ResetPassword";
import { AppLayout } from "./components/layout/AppLayout";
import { AdminLayout } from "./components/admin/AdminLayout";
import { AuthProvider, getDefaultRouteForRole, useAuth } from "./hooks/AuthContext";
import { useThemeStore } from "./lib/store";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import PublicRoute from "./components/auth/PublicRoute";
import { LiveSessionProvider } from "./components/live/LiveSessionContext";
import { MiniLiveOverlay } from "./components/live/MiniLiveOverlay";
import { useToast } from "./hooks/use-toast";
import { getPWAUpdateEventName, refreshPWA } from "./utils/pwa";

// Lazy-loaded application pages (reduces initial bundle size)
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Classrooms = lazy(() => import("./pages/Classrooms"));
const Class = lazy(() => import("./pages/Class"));
const AllMaterials = lazy(() => import("./pages/AllMaterials"));
const AllAssignments = lazy(() => import("./pages/AllAssignments"));
const AllNotesPage = lazy(() => import("./pages/AllNotesPage"));
const Settings = lazy(() => import("./pages/Settings"));
const LiveClassesPage = lazy(() => import("./pages/live/LiveClassesPage"));
const LiveClassPage = lazy(() => import("./pages/LiveClassPage"));
const ClassroomLivePage = lazy(() => import("./pages/ClassroomLivePage"));

// Lazy-loaded Super Admin console pages
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminInstitutions = lazy(() => import("./pages/admin/AdminInstitutions"));
const AdminInstitutionDetails = lazy(() => import("./pages/admin/AdminInstitutionDetails"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminAdmins = lazy(() => import("./pages/admin/AdminAdmins"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminAuditLogs = lazy(() => import("./pages/admin/AdminAuditLogs"));
const AdminAuthLogs = lazy(() => import("./pages/admin/AdminAuthLogs"));
const AdminSystemHealth = lazy(() => import("./pages/admin/AdminSystemHealth"));
const InstitutionPortal = lazy(() => import("./pages/institution/InstitutionPortal"));
const Forbidden = lazy(() => import("./pages/Forbidden"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));

const queryClient = new QueryClient();

function PageFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6">
      <span className="text-sm text-muted-foreground">Loading...</span>
    </div>
  );
}

function RoleHomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={getDefaultRouteForRole(user?.role)} replace />;
}

function ThemeProvider() {
  const { theme } = useThemeStore();

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  return null;
}

function AppContent() {
  const { toast } = useToast();

  React.useEffect(() => {
    const eventName = getPWAUpdateEventName();

    const handleUpdateAvailable = () => {
      toast({
        title: "New version available",
        description: "Refresh to update Classroom Hub.",
        action: (
          <button
            className="inline-flex h-8 items-center rounded-md border px-3 text-xs"
            onClick={() => {
              void refreshPWA();
            }}
          >
            Refresh
          </button>
        ),
      });
    };

    window.addEventListener(eventName, handleUpdateAvailable);
    return () => {
      window.removeEventListener(eventName, handleUpdateAvailable);
    };
  }, [toast]);

  return (
    <LiveSessionProvider>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Super Admin Console routes (strictly SuperAdmin) */}
          <Route element={<ProtectedRoute allowedRoles={["SuperAdmin"]} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="institutions" element={<AdminInstitutions />} />
              <Route path="institutions/:id" element={<AdminInstitutionDetails />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="admins" element={<AdminAdmins />} />
              <Route path="settings" element={<AdminSettings />} />
              <Route path="audit-logs" element={<AdminAuditLogs />} />
              <Route path="auth-logs" element={<AdminAuthLogs />} />
              <Route path="system" element={<AdminSystemHealth />} />
              <Route path="account" element={<Settings />} />
            </Route>
          </Route>

          {/* Institution Admin Portal routes */}
          <Route element={<ProtectedRoute allowedRoles={["InstitutionAdmin", "SuperAdmin"]} />}>
            <Route path="/institution" element={<AppLayout />}>
              <Route index element={<InstitutionPortal />} />
            </Route>
          </Route>

          {/* Protected App routes */}
          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<RoleHomeRedirect />} />
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="classrooms" element={<Classrooms />} />
              <Route path="classrooms/:id" element={<Class />} />
              <Route path="allmaterials" element={<AllMaterials />}>
                <Route index element={<Navigate to="assignments" replace />} />
                <Route path="assignments" element={<AllAssignments />} />
                <Route path="notes" element={<AllNotesPage />} />
              </Route>
              <Route path="allassignments" element={<Navigate to="/allmaterials/assignments" replace />} />
              <Route path="notes" element={<Navigate to="/allmaterials/notes" replace />} />
              <Route path="settings" element={<Settings />} />
              <Route path="live" element={<LiveClassesPage />} />
              <Route path="live-class" element={<LiveClassPage />} />
              <Route path="classrooms/:classroomId/live" element={<ClassroomLivePage />} />
            </Route>
          </Route>

          {/* Public (auth) routes */}
          <Route element={<PublicRoute />}>
            <Route element={<AuthLayout />}>
              <Route path="login" element={<Login />} />
              <Route path="signup" element={<SignUp />} />
              <Route path="forgot-password" element={<ForgotPassword />} />
              <Route path="reset-password" element={<ResetPassword />} />
            </Route>
          </Route>

          {/* Accessible regardless of auth state */}
          <Route element={<AuthLayout />}>
            <Route path="verify-email" element={<VerifyEmail />} />
          </Route>
          <Route path="/403" element={<Forbidden />} />

          {/* 404 */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      <MiniLiveOverlay />
    </LiveSessionProvider>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <AuthProvider>
        <TooltipProvider>
          <ThemeProvider />
          <Toaster />
          <AppContent />
        </TooltipProvider>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>
);

export default App;
