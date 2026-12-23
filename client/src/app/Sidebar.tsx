import { Building2, CalendarRange, CarFront, ClipboardList, FileText, List, LoaderCircle, LogOut, Users, Wallet, UserCog } from "lucide-react";
import { useEffect, useRef, useState, type FocusEvent, type RefObject } from "react";
import { NavLink } from "react-router-dom";
import type { AuthUser } from "../shared/api";

export const sidebarNavigation = [
  { to: "/vehicules", label: "Véhicules", icon: CarFront },
  { to: "/clients", label: "Clients", icon: Users },
  { to: "/reservations", label: "Planning des réservations", icon: CalendarRange },
  { to: "/reservations/liste", label: "Liste des réservations", icon: List },
  { to: "/contrats", label: "Contrats", icon: FileText },
  { to: "/administration/utilisateurs", label: "Utilisateurs", icon: UserCog, adminOnly: true },
  { to: "/tresorerie", label: "Trésorerie et dépenses", icon: Wallet, adminOnly: true },
  { to: "/journal", label: "Journal d’activité", icon: ClipboardList, adminOnly: true },
];

const roleLabels: Record<AuthUser["role"], string> = {
  administrateur: "Administrateur",
  gestionnaire: "Gestionnaire",
};

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase("fr-FR") ?? "").join("");
}

export function useSidebarState() {
  const [isDrawer, setIsDrawer] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px), (hover: none)");
    const updateViewport = () => {
      setIsDrawer(media.matches);
      if (!media.matches) setMobileOpen(false);
    };
    updateViewport();
    media.addEventListener("change", updateViewport);
    return () => media.removeEventListener("change", updateViewport);
  }, []);

  return { isDrawer, mobileOpen, setMobileOpen };
}

export function Sidebar({
  isDrawer,
  mobileOpen,
  user,
  logoutPending,
  onLogout,
  menuButtonRef,
  onCloseMobile,
}: {
  isDrawer: boolean;
  mobileOpen: boolean;
  user: AuthUser;
  logoutPending: boolean;
  onLogout: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onCloseMobile: () => void;
}) {
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const wasMobileOpen = useRef(false);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const isExpanded = isDrawer ? mobileOpen : hoverOpen || focusOpen;

  useEffect(() => {
    if (!isDrawer) {
      wasMobileOpen.current = false;
      return;
    }
    let focusFrame: number | undefined;
    if (mobileOpen && !wasMobileOpen.current) {
      focusFrame = requestAnimationFrame(() => firstLinkRef.current?.focus());
    } else if (!mobileOpen && wasMobileOpen.current) {
      menuButtonRef.current?.focus();
    }
    wasMobileOpen.current = mobileOpen;
    return () => {
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    };
  }, [isDrawer, menuButtonRef, mobileOpen]);

  useEffect(() => {
    if (!isDrawer || !mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseMobile();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isDrawer, mobileOpen, onCloseMobile]);

  useEffect(() => () => {
    if (openTimer.current !== undefined) window.clearTimeout(openTimer.current);
    if (closeTimer.current !== undefined) window.clearTimeout(closeTimer.current);
  }, []);

  const scheduleOpen = () => {
    if (isDrawer) return;
    if (closeTimer.current !== undefined) window.clearTimeout(closeTimer.current);
    openTimer.current = window.setTimeout(() => setHoverOpen(true), 80);
  };
  const scheduleClose = () => {
    if (isDrawer) return;
    if (openTimer.current !== undefined) window.clearTimeout(openTimer.current);
    closeTimer.current = window.setTimeout(() => setHoverOpen(false), 150);
  };
  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusOpen(false);
  };

  return (
    <aside
      id="primary-sidebar"
      className={`sidebar ${isExpanded ? "sidebar-expanded" : "sidebar-collapsed"}${mobileOpen ? " sidebar-open" : ""}`}
      aria-label="Navigation principale"
      aria-hidden={isDrawer && !mobileOpen}
      inert={isDrawer && !mobileOpen}
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onFocusCapture={() => { if (!isDrawer) setFocusOpen(true); }}
      onBlurCapture={handleBlur}
    >
      <div className="sidebar-heading">
        <span className="sidebar-heading-rule" aria-hidden="true" />
      </div>
      <nav aria-label="Sections de gestion">
        {sidebarNavigation.filter((item) => !item.adminOnly || user.role === "administrateur").map(({ to, label, icon: Icon }, index) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/reservations"}
            ref={index === 0 ? firstLinkRef : undefined}
            className={({ isActive }) => `nav-link ${isActive ? "nav-link-active" : ""}`}
            aria-label={label}
            onClick={() => {
              if (isDrawer) onCloseMobile();
            }}
          >
            <span className="nav-link-icon"><Icon size={20} strokeWidth={1.8} /></span>
            <span className="nav-link-label">{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className={`sidebar-footer${isExpanded ? " sidebar-footer-expanded" : " sidebar-footer-collapsed"}`}>
        <div className="sidebar-user">
          <span className="sidebar-avatar" aria-hidden="true">{initials(user.name)}</span>
          <span className="sidebar-user-copy">
            <span className="sidebar-user-name" title={user.name}>{user.name}</span>
            <span className="sidebar-user-role">{roleLabels[user.role]}</span>
          </span>
        </div>
        {user.role === "administrateur" && (
          <NavLink
            to="/parametres/agence"
            className={({ isActive }) => `sidebar-settings ${isActive ? "sidebar-settings-active" : ""}`}
            aria-label="Paramètres de l’agence"
            title={isExpanded ? undefined : "Paramètres de l’agence"}
            onClick={() => { if (isDrawer) onCloseMobile(); }}
          >
            <Building2 size={17} aria-hidden="true" />
            {isExpanded && <span>Paramètres de l’agence</span>}
          </NavLink>
        )}
        <button
          type="button"
          className="sidebar-logout"
          aria-label="Se déconnecter"
          title={isExpanded ? undefined : "Se déconnecter"}
          onClick={onLogout}
          disabled={logoutPending}
        >
          {logoutPending
            ? <LoaderCircle size={17} className="spin" aria-hidden="true" />
            : <LogOut size={17} aria-hidden="true" />}
          {isExpanded && <span>Se déconnecter</span>}
        </button>
      </div>
    </aside>
  );
}
