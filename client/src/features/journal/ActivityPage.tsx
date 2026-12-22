import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { toast } from "sonner";
import { activityApi, activityKeys, authApi, type ActivityFilters, type AuthUser } from "../../shared/api";
import { Button, EmptyState, FormField, getErrorMessage, LoadingState, PageHeader, Pagination, reportError, SearchField } from "../../shared/components";
import type { ActivityRecord } from "../../shared/types";
import { useDateRangeFilter } from "../../shared/useDateRangeFilter";
import { formatDateTimeFr } from "../../shared/formatters";

const actionLabels: Record<string, string> = {
  creation: "Création",
  modification: "Modification",
  suppression: "Suppression",
  connexion: "Connexion",
  deconnexion: "Déconnexion",
  impression: "Impression",
  export: "Export",
};
const moduleLabels: Record<string, string> = {
  authentification: "Authentification",
  clients: "Clients",
  contrats: "Contrats",
  vehicules: "Véhicules",
  reservations: "Réservations",
  comptes: "Comptes de trésorerie",
  versements: "Versements",
  depenses: "Dépenses",
  familles_depense: "Familles de dépense",
  tiers: "Tiers",
  journal: "Journal d’activité",
  agence: "Paramètres de l’agence",
};
const fieldLabels: Record<string, string> = {
  amount: "Montant",
  date: "Date",
  type: "Type",
  status: "Statut",
  startDate: "Date de début",
  endDate: "Date de fin",
  dailyRate: "Tarif journalier",
  caution: "Avance (caution)",
  deposit: "Autre versement",
  totalAmount: "Montant total",
  direction: "Sens",
  label: "Libellé",
  reference: "Référence",
  time: "Heure",
  familyId: "Famille",
  accountId: "Compte",
  tierId: "Tiers",
  name: "Nom",
  address: "Adresse",
  active: "Actif",
  from: "Du",
  to: "Au",
  userId: "Utilisateur",
  module: "Module",
  action: "Action",
  search: "Recherche",
};

function valueLabel(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function ActivityDetails({ details }: { details: Record<string, unknown> }) {
  const entries = Object.entries(details);
  if (!entries.length) return <span className="activity-details-empty">Aucun détail complémentaire.</span>;
  return (
    <dl className="activity-detail-list">
      {entries.map(([field, value]) => {
        const change = typeof value === "object" && value !== null && "before" in value && "after" in value
          ? value as { before: unknown; after: unknown }
          : null;
        return (
          <div key={field}>
            <dt>{fieldLabels[field] ?? field}</dt>
            <dd>{change
              ? <><span>Avant : {valueLabel(change.before)}</span><span>Après : {valueLabel(change.after)}</span></>
              : valueLabel(value)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function ActivityRow({ item }: { item: ActivityRecord }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <tr>
        <td><time dateTime={item.dateAction}>{formatDateTimeFr(item.dateAction)}</time></td>
        <td>{item.userName}</td>
        <td><span className={`activity-action-badge activity-action-${item.action}`}>{actionLabels[item.action] ?? item.action}</span></td>
        <td>{moduleLabels[item.module] ?? item.module}</td>
        <td>{item.entityLabel}</td>
        <td>
          <button
            type="button"
            className="activity-expand-button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            {expanded ? "Réduire" : "Détails"}
          </button>
        </td>
      </tr>
      {expanded && (
        <tr className="activity-details-row">
          <td colSpan={6}><ActivityDetails details={item.details ?? {}} /></td>
        </tr>
      )}
    </>
  );
}

const userSchema = z.object({
  name: z.string().trim().min(2, "Saisissez le nom de l’utilisateur.").max(120),
  email: z.string().trim().email("Saisissez une adresse courriel valide."),
  password: z.string().min(12, "Le mot de passe doit contenir au moins 12 caractères.").max(128),
  role: z.enum(["administrateur", "gestionnaire"]),
});
type UserForm = z.infer<typeof userSchema>;

function UserCreationPanel() {
  const queryClient = useQueryClient();
  const form = useForm<UserForm>({
    resolver: zodResolver(userSchema),
    defaultValues: { name: "", email: "", password: "", role: "gestionnaire" },
  });
  const create = useMutation({
    mutationFn: authApi.createUser,
    onSuccess: async () => {
      toast.success("Utilisateur créé.");
      form.reset({ name: "", email: "", password: "", role: "gestionnaire" });
      await queryClient.invalidateQueries({ queryKey: activityKeys.all });
    },
    onError: reportError,
  });

  return (
    <details className="activity-user-management">
      <summary>Créer un utilisateur</summary>
      <form className="form-grid" onSubmit={form.handleSubmit((values) => create.mutate(values))}>
        <FormField label="Nom" error={form.formState.errors.name?.message}>
          <input autoComplete="name" {...form.register("name")} />
        </FormField>
        <FormField label="Adresse courriel" error={form.formState.errors.email?.message}>
          <input type="email" autoComplete="username" {...form.register("email")} />
        </FormField>
        <FormField label="Mot de passe" error={form.formState.errors.password?.message}>
          <input type="password" autoComplete="new-password" {...form.register("password")} />
        </FormField>
        <FormField label="Rôle">
          <select {...form.register("role")}>
            <option value="gestionnaire">Gestionnaire</option>
            <option value="administrateur">Administrateur</option>
          </select>
        </FormField>
        <div className="form-actions form-span">
          <Button type="submit" busy={create.isPending}>Créer l’utilisateur</Button>
        </div>
      </form>
    </details>
  );
}

export function ActivityPage({ currentUser }: { currentUser: AuthUser }) {
  const queryClient = useQueryClient();
  const dateRange = useDateRangeFilter();
  const [userId, setUserId] = useState("");
  const [module, setModule] = useState("");
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const options = useQuery({ queryKey: [...activityKeys.all, "options"], queryFn: activityApi.options });
  const filters: ActivityFilters = {
    from: dateRange.from || undefined,
    to: dateRange.to || undefined,
    userId: userId ? Number(userId) : undefined,
    module: module || undefined,
    action: action || undefined,
    q: search.trim() || undefined,
  };
  const entries = useQuery({
    queryKey: [...activityKeys.all, "list", filters, page],
    queryFn: () => activityApi.list({ ...filters, page, limit: 20 }),
    enabled: !dateRange.error,
  });
  useEffect(() => {
    dateRange.updateMeta(entries.data?.meta);
  }, [dateRange.updateMeta, entries.data?.meta.dateMin, entries.data?.meta.dateMax]);
  const exportReport = useMutation({
    mutationFn: () => activityApi.exportPdf(filters),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "bilan-activite.pdf";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Bilan téléchargé.");
      void queryClient.invalidateQueries({ queryKey: activityKeys.all });
    },
    onError: reportError,
  });

  function resetPage(actionChange?: () => void) {
    setPage(1);
    actionChange?.();
  }

  return (
    <div className="page-content">
      <PageHeader
        title="Journal d’activité"
        description="Consultez les actions enregistrées dans l’espace de gestion."
        action={<Button type="button" variant="secondary" busy={exportReport.isPending} disabled={Boolean(dateRange.error)} onClick={() => exportReport.mutate()}>
          <Download size={15} /> Imprimer le bilan
        </Button>}
      />
      {currentUser.role === "administrateur" && <UserCreationPanel />}
      <div className="toolbar activity-filters">
        <label className="date-filter"><span>Du</span><input type="date" value={dateRange.from} onChange={(event) => { dateRange.changeFrom(event.target.value); setPage(1); }} /></label>
        <label className="date-filter"><span>Au</span><input type="date" value={dateRange.to} onChange={(event) => { dateRange.changeTo(event.target.value); setPage(1); }} /></label>
        <button type="button" className="date-range-reset" onClick={() => { dateRange.reset(); setPage(1); }}>Réinitialiser</button>
        <label className="activity-filter-field">
          <span className="sr-only">Utilisateur</span>
          <select aria-label="Filtrer par utilisateur" value={userId} onChange={(event) => resetPage(() => setUserId(event.target.value))}>
            <option value="">Tous les utilisateurs</option>
            {options.data?.users.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
          </select>
        </label>
        <label className="activity-filter-field">
          <span className="sr-only">Module</span>
          <select aria-label="Filtrer par module" value={module} onChange={(event) => resetPage(() => setModule(event.target.value))}>
            <option value="">Tous les modules</option>
            {options.data?.modules.map((item) => <option key={item} value={item}>{moduleLabels[item] ?? item}</option>)}
          </select>
        </label>
        <label className="activity-filter-field">
          <span className="sr-only">Action</span>
          <select aria-label="Filtrer par action" value={action} onChange={(event) => resetPage(() => setAction(event.target.value))}>
            <option value="">Toutes les actions</option>
            {options.data?.actions.map((item) => <option key={item} value={item}>{actionLabels[item] ?? item}</option>)}
          </select>
        </label>
        <SearchField value={search} onChange={(value) => resetPage(() => setSearch(value))} placeholder="Rechercher dans le journal" />
      </div>
      {dateRange.error && <p className="field-error" role="alert">{dateRange.error}</p>}
      {dateRange.error ? null : entries.isPending ? <LoadingState /> : entries.isError ? (
        <div className="error-state">{getErrorMessage(entries.error)}</div>
      ) : entries.data?.data.length ? (
        <>
          <div className="table-scroll">
            <table className="data-table activity-table">
              <thead><tr>
                <th>Date et heure</th><th>Utilisateur</th><th>Action</th><th>Module</th><th>Élément concerné</th><th>Détails</th>
              </tr></thead>
              <tbody>{entries.data.data.map((item) => <ActivityRow key={item.id} item={item} />)}</tbody>
            </table>
          </div>
          <Pagination page={entries.data.pagination.page} totalPages={entries.data.pagination.totalPages} onChange={setPage} />
        </>
      ) : (
        <EmptyState title={search || module || action || userId ? "Aucune activité ne correspond à ces filtres." : "Aucune activité enregistrée pour cette période."} />
      )}
    </div>
  );
}
