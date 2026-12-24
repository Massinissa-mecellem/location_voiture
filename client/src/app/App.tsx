import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LoaderCircle, LogOut, Menu } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast, Toaster } from "sonner";
import { authApi, authKeys, setAuthExpiredHandler, type AuthUser } from "../shared/api";
import { getErrorMessage, LoadingState } from "../shared/components";
import { HeaderClock } from "../shared/HeaderClock";
import logo160 from "../assets/logo-fmcar-160.png";
import logo320 from "../assets/logo-fmcar-320.png";
import { Sidebar, sidebarNavigation, useSidebarState } from "./Sidebar";

const ClientsPage = lazy(() => import("../features/clients/ClientsPage").then((module) => ({ default: module.ClientsPage })));
const ContractsPage = lazy(() => import("../features/contrats/ContractsPage").then((module) => ({ default: module.ContractsPage })));
const ReservationsPage = lazy(() => import("../features/reservations/ReservationsPage").then((module) => ({ default: module.ReservationsPage })));
const ReservationsListPage = lazy(() => import("../features/reservations/ReservationsPage").then((module) => ({ default: module.ReservationsListPage })));
const VehiclesPage = lazy(() => import("../features/vehicules/VehiclesPage").then((module) => ({ default: module.VehiclesPage })));
const TresoreriePage = lazy(() => import("../features/tresorerie/TresoreriePage").then((module) => ({ default: module.TresoreriePage })));
const ActivityPage = lazy(() => import("../features/journal/ActivityPage").then((module) => ({ default: module.ActivityPage })));
const AgencySettingsPage = lazy(() => import("../features/agence/AgencySettingsPage").then((module) => ({ default: module.AgencySettingsPage })));
const UsersPage = lazy(() => import("../features/admin/UsersPage").then((module) => ({ default: module.UsersPage })));
const AuthPage = lazy(() => import("../features/auth/AuthPage").then((module) => ({ default: module.AuthPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 20_000, retry: 1, refetchOnWindowFocus: false },
  },
});

function Workspace({
  user,
  logoutPending,
  onLogout,
}: {
  user: AuthUser;
  logoutPending: boolean;
  onLogout: () => void;
}) {
  const { isDrawer, mobileOpen, setMobileOpen } = useSidebarState();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const sectionName = location.pathname === "/parametres/agence"
    ? "Paramètres de l’agence"
    : sidebarNavigation.find(({ to }) => location.pathname === to)?.label ?? "Gestion";
  const closeMobile = useCallback(() => setMobileOpen(false), [setMobileOpen]);
  const toggleSidebar = () => setMobileOpen((open) => !open);

  return (
    <div className={`app-shell ${isDrawer ? "app-shell-drawer" : "app-shell-desktop"}`}>
      <header className="topbar">
        {isDrawer && (
          <button
            ref={menuButtonRef}
            type="button"
            className="sidebar-menu-button icon-button"
            aria-label={mobileOpen ? "Fermer le menu" : "Ouvrir le menu"}
            aria-expanded={mobileOpen}
            aria-controls="primary-sidebar"
            onClick={toggleSidebar}
          >
            <Menu size={20} />
          </button>
        )}
        <Link to="/" className="brand-link">
          <img
            className="brand-logo"
            src={logo160}
            srcSet={`${logo160} 160w, ${logo320} 320w`}
            sizes="72px"
            alt="FMCAR, retour à l'accueil"
          />
        </Link>
        <div className="topbar-divider" />
        <span className="topbar-section">{sectionName}</span>
        <div className="topbar-spacer" />
        <HeaderClock />
        <button
          type="button"
          className="topbar-logout"
          aria-label="Se déconnecter"
          title="Se déconnecter"
          onClick={onLogout}
          disabled={logoutPending}
        >
          {logoutPending
            ? <LoaderCircle size={16} className="spin" aria-hidden="true" />
            : <LogOut size={16} aria-hidden="true" />}
          <span>Se déconnecter</span>
        </button>
      </header>
      <div className="workspace-body">
        {isDrawer && mobileOpen && (
          <button type="button" className="mobile-backdrop" aria-label="Fermer le menu" onClick={closeMobile} />
        )}
        <Sidebar
          isDrawer={isDrawer}
          mobileOpen={mobileOpen}
          user={user}
          logoutPending={logoutPending}
          onLogout={onLogout}
          menuButtonRef={menuButtonRef}
          onCloseMobile={closeMobile}
        />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<Navigate to="/reservations" replace />} />
            <Route path="/reservations" element={<Suspense fallback={<LoadingState />}><ReservationsPage /></Suspense>} />
            <Route path="/reservations/liste" element={<Suspense fallback={<LoadingState />}><ReservationsListPage /></Suspense>} />
            <Route path="/contrats" element={<Suspense fallback={<LoadingState />}><ContractsPage /></Suspense>} />
            {user.role === "administrateur" && <Route path="/tresorerie" element={<Suspense fallback={<LoadingState />}><TresoreriePage /></Suspense>} />}
            <Route path="/vehicules" element={<Suspense fallback={<LoadingState />}><VehiclesPage /></Suspense>} />
            <Route path="/clients" element={<Suspense fallback={<LoadingState />}><ClientsPage /></Suspense>} />
            {user.role === "administrateur" && <Route path="/journal" element={<Suspense fallback={<LoadingState />}><ActivityPage currentUser={user} /></Suspense>} />}
            {user.role === "administrateur" && <Route path="/parametres/agence" element={<Suspense fallback={<LoadingState />}><AgencySettingsPage /></Suspense>} />}
            {user.role === "administrateur" && <Route path="/administration/utilisateurs" element={<Suspense fallback={<LoadingState />}><UsersPage /></Suspense>} />}
            <Route path="*" element={<Navigate to="/reservations" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

function AuthenticatedApp() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const logoutInProgress = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const [logoutPending, setLogoutPending] = useState(false);
  const auth = useQuery({ queryKey: authKeys.me, queryFn: authApi.me, retry: false });

  const logout = useCallback((options?: {
    reason?: "manual" | "expired" | "remote";
    revokeServer?: boolean;
    broadcast?: boolean;
  }) => {
    if (logoutInProgress.current) return;
    logoutInProgress.current = true;
    const reason = options?.reason ?? "manual";
    if (reason === "manual") setLogoutPending(true);

    const serverLogout = options?.revokeServer === false
      ? Promise.resolve(true)
      : authApi.logout().then(() => true).catch(() => false);
    try {
      queryClient.clear();
      queryClient.setQueryData(authKeys.me, null);

      if (options?.broadcast !== false) {
        channelRef.current?.postMessage({ type: "logout" });
        try {
          window.localStorage.setItem("fm-care-auth-logout", String(Date.now()));
        } catch {
          // BroadcastChannel still synchronizes tabs when storage is unavailable.
        }
      }

      navigate("/login", { replace: true });
    } catch (error) {
      logoutInProgress.current = false;
      setLogoutPending(false);
      throw error;
    }

    if (reason === "expired") {
      toast.error("Session expirée, veuillez vous reconnecter.", { id: "session-expired" });
    }
    void serverLogout.then((succeeded) => {
      if (reason === "manual" && succeeded) toast.success("Vous êtes déconnecté.");
      else if (reason !== "remote" && !succeeded) {
        toast.error("Déconnexion locale effectuée, mais la session serveur n’a pas pu être révoquée.");
      }
    }).finally(() => {
      logoutInProgress.current = false;
      setLogoutPending(false);
    });
  }, [navigate, queryClient]);

  useEffect(() => {
    setAuthExpiredHandler(() => {
      void logout({ reason: "expired" });
    });
    return () => setAuthExpiredHandler(null);
  }, [logout]);

  useEffect(() => {
    const channel = typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel("fm-care-auth");
    channelRef.current = channel;
    const receiveLogout = () => {
      void logout({ reason: "remote", revokeServer: false, broadcast: false });
    };
    const handleMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === "logout") receiveLogout();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === "fm-care-auth-logout" && event.newValue) receiveLogout();
    };
    channel?.addEventListener("message", handleMessage);
    window.addEventListener("storage", handleStorage);
    return () => {
      channel?.removeEventListener("message", handleMessage);
      channel?.close();
      channelRef.current = null;
      window.removeEventListener("storage", handleStorage);
    };
  }, [logout]);

  if (auth.isPending) return <LoadingState />;
  if (auth.isError) return <main className="auth-page"><p className="error-state">{getErrorMessage(auth.error)}</p></main>;

  return (
    <Routes>
      <Route
        path="/login"
        element={auth.data
          ? <Navigate to="/reservations" replace />
          : <Suspense fallback={<LoadingState />}>
            <AuthPage onAuthenticated={() => { void queryClient.invalidateQueries({ queryKey: authKeys.me }); }} />
          </Suspense>}
      />
      <Route
        path="*"
        element={auth.data
          ? <Workspace user={auth.data} logoutPending={logoutPending} onLogout={() => { void logout(); }} />
          : <Navigate to="/login" replace />}
      />
    </Routes>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthenticatedApp />
      <Toaster position="top-right" richColors closeButton />
    </QueryClientProvider>
  );
}
