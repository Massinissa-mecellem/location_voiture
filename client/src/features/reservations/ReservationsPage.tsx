import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { clientsApi, planningApi, queryKeys, reservationsApi, tresorerieApi, vehiclesApi } from "../../shared/api";
import { ContractPreview } from "../contrats/ContractPreview";
import {
  ReservationPlanning,
  ReservationPlanningSkeleton,
  reservationPlanningStatuses,
} from "./ReservationPlanning";
import {
  Button,
  EmptyState,
  FormField,
  getErrorMessage,
  LoadingState,
  Modal,
  PageHeader,
  Pagination,
  reportError,
  SearchField,
  StatusBadge,
} from "../../shared/components";
import type { Reservation } from "../../shared/types";
import { toast } from "sonner";
import { useDateRangeFilter } from "../../shared/useDateRangeFilter";
import { ClientEditor } from "../clients/ClientsPage";
import type { Client } from "../../shared/types";
import { formatDa, formatScheduleDateTimeFr } from "../../shared/formatters";

const reservationSchema = z.object({
  clientId: z.coerce.number().int().positive("Sélectionnez un client."),
  vehicleId: z.coerce.number().int().positive("Sélectionnez un véhicule."),
  startDateTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Renseignez la date et l’heure de départ."),
  endDateTime: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Renseignez la date et l’heure de retour."),
  dailyRate: z.coerce.number().min(0, "Le prix doit être positif."),
  deposit: z.coerce.number().min(0, "L’acompte ne peut pas être négatif."),
  caution: z.coerce.number().min(0, "La caution ne peut pas être négative."),
  accountId: z.preprocess(
    (value) => value === "" || value === null ? null : Number(value),
    z.number().int().positive().nullable(),
  ),
  notes: z.string().max(5000),
  status: z.enum(["en_attente", "confirmee", "en_cours", "terminee", "annulee"]),
}).refine((value) => value.endDateTime > value.startDateTime, {
  path: ["endDateTime"],
  message: "La date et l’heure de retour doivent être postérieures au départ.",
}).refine((value) => value.caution <= daysBetween(value.startDateTime, value.endDateTime) * value.dailyRate, {
  path: ["caution"],
  message: "L’avance (caution) ne peut pas dépasser le montant total.",
}).refine((value) => !(value.deposit > 0 || value.caution > 0) || value.accountId !== null, {
  path: ["accountId"],
  message: "Choisissez le compte qui reçoit le paiement.",
});
type ReservationForm = z.infer<typeof reservationSchema>;

function addOneDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

function addDays(date: string, count: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + count);
  return parsed.toISOString().slice(0, 10);
}

function algeriaToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Algiers",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
}

function daysBetween(start: string, end: string): number {
  if (!start || !end || end <= start) return 0;
  return Math.ceil((Date.parse(`${end}:00Z`) - Date.parse(`${start}:00Z`)) / 86_400_000);
}

function ReservationEditor({
  reservation,
  initialStart,
  initialEndDate,
  initialVehicleId,
  initialDailyRate,
  onClose,
}: {
  reservation: Reservation | null;
  initialStart?: string;
  initialEndDate?: string;
  initialVehicleId?: number;
  initialDailyRate?: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [clientSearch, setClientSearch] = useState("");
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [activeClientIndex, setActiveClientIndex] = useState(0);
  const [clientEditorOpen, setClientEditorOpen] = useState(false);
  const clientSearchRef = useRef<HTMLInputElement>(null);
  const today = algeriaToday();
  const defaults: ReservationForm = {
    clientId: reservation?.clientId ?? 0,
    vehicleId: reservation?.vehicleId ?? initialVehicleId ?? 0,
    startDateTime: reservation?.startDateTime ?? `${initialStart ?? today}T09:00`,
    endDateTime: reservation?.endDateTime ?? `${initialEndDate ?? addOneDay(initialStart ?? today)}T09:00`,
    dailyRate: Number(reservation?.dailyRate ?? initialDailyRate ?? 0),
    deposit: Number(reservation?.deposit ?? 0),
    caution: Number(reservation?.caution ?? 0),
    accountId: null,
    notes: reservation?.notes ?? "",
    status: reservation?.status ?? "en_attente",
  };
  const form = useForm<z.input<typeof reservationSchema>, unknown, ReservationForm>({
    resolver: zodResolver(reservationSchema),
    defaultValues: defaults,
  });
  const startDateTime = useWatch({ control: form.control, name: "startDateTime" });
  const endDateTime = useWatch({ control: form.control, name: "endDateTime" });
  const dailyRate = useWatch({ control: form.control, name: "dailyRate" });
  const deposit = useWatch({ control: form.control, name: "deposit" });
  const caution = useWatch({ control: form.control, name: "caution" });
  const accountId = useWatch({ control: form.control, name: "accountId" });
  const clientId = useWatch({ control: form.control, name: "clientId" });
  const days = daysBetween(startDateTime, endDateTime);
  const accounts = useQuery({ queryKey: [...queryKeys.tresorerie, "payment-options"], queryFn: tresorerieApi.activePaymentAccounts });
  const totalAmount = days * (Number(dailyRate) || 0);
  const remainingAmount = totalAmount - (Number(caution) || 0) - (Number(deposit) || 0);
  useEffect(() => {
    if (accountId === null && accounts.data?.length) {
      const activeAccount = accounts.data.find((item) => item.active);
      if (activeAccount) form.setValue("accountId", activeAccount.id, { shouldValidate: true });
    }
  }, [accountId, accounts.data, form]);
  const clients = useQuery({
    queryKey: [...queryKeys.clients, "reservation-options", clientSearch],
    queryFn: () => clientsApi.list({ q: clientSearch.trim() || undefined, limit: 100 }),
  });
  const selectedClient = useQuery({
    queryKey: [...queryKeys.clients, "reservation-selected", clientId],
    queryFn: () => clientsApi.get(Number(clientId)),
    enabled: Number(clientId) > 0,
  });
  const selectedClientOption = clients.data?.data.find((client) => client.id === Number(clientId));
  const selectedClientLabel = selectedClientOption
    ? `${selectedClientOption.firstName ?? ""} ${selectedClientOption.lastName}`.trim()
    : selectedClient.data
      ? `${selectedClient.data.firstName ?? ""} ${selectedClient.data.lastName}`.trim()
      : "";
  const clientOptions = clients.data?.data ?? [];
  function chooseClient(client: Client) {
    form.setValue("clientId", client.id, { shouldDirty: true, shouldValidate: true });
    setClientSearch(`${client.firstName ?? ""} ${client.lastName}`.trim());
    setClientPickerOpen(false);
    setActiveClientIndex(0);
  }
  function openClientEditor() {
    setClientPickerOpen(false);
    setClientEditorOpen(true);
  }
  function closeClientEditor() {
    setClientEditorOpen(false);
    window.requestAnimationFrame(() => clientSearchRef.current?.focus());
  }
  const vehicles = useQuery({
    queryKey: [...queryKeys.vehicles, "available", startDateTime, endDateTime, reservation?.id],
    queryFn: () => vehiclesApi.available(startDateTime, endDateTime, reservation?.id),
    enabled: Boolean(startDateTime && endDateTime && endDateTime > startDateTime),
  });
  const save = useMutation({
    mutationFn: (values: ReservationForm) => {
      const input = {
        ...values,
        notes: values.notes || null,
      };
      return reservation ? reservationsApi.update(reservation.id, input) : reservationsApi.create(input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.reservations });
      await queryClient.invalidateQueries({ queryKey: queryKeys.vehicles });
      await queryClient.invalidateQueries({ queryKey: queryKeys.planning });
      toast.success(reservation ? "Réservation modifiée." : "Réservation créée.");
      onClose();
    },
    onError: reportError,
  });
  const submitReservation = form.handleSubmit(
    (values) => save.mutate(values),
    (errors) => {
      const firstError = Object.values(errors).find((error) => error?.message);
      if (firstError?.message) toast.error(String(firstError.message));
    },
  );

  return (
    <>
    <Modal title={reservation ? "Modifier la réservation" : "Nouvelle réservation"} onClose={onClose}>
      <form className="form-grid" onSubmit={submitReservation}>
        <div className="form-field client-picker-field">
          <label htmlFor="reservation-client-search">Client</label>
          <input type="hidden" {...form.register("clientId")} />
          <div className="client-picker">
              <input
              ref={clientSearchRef}
              id="reservation-client-search"
              type="search"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={clientPickerOpen}
              aria-controls="reservation-client-options"
              aria-activedescendant={clientPickerOpen
                ? activeClientIndex === 0
                  ? "reservation-create-client-option"
                  : `reservation-client-option-${clientOptions[activeClientIndex - 1]?.id ?? ""}`
                : undefined}
              aria-label="Rechercher ou choisir un client"
              autoFocus
                disabled={Boolean(reservation?.contractId)}
              value={clientSearch || selectedClientLabel}
              placeholder="Rechercher un client"
              onFocus={() => setClientPickerOpen(true)}
              onChange={(event) => {
                setClientSearch(event.target.value);
                form.setValue("clientId", 0, { shouldDirty: true, shouldValidate: true });
                setClientPickerOpen(true);
                setActiveClientIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" && clientPickerOpen) {
                  event.preventDefault();
                  setActiveClientIndex((current) => Math.min(current + 1, clientOptions.length));
                } else if (event.key === "ArrowUp" && clientPickerOpen) {
                  event.preventDefault();
                  setActiveClientIndex((current) => Math.max(current - 1, 0));
                } else if (event.key === "Enter" && clientPickerOpen) {
                  event.preventDefault();
                  if (activeClientIndex === 0) openClientEditor();
                  else {
                    const client = clientOptions[activeClientIndex - 1];
                    if (client) chooseClient(client);
                  }
                } else if (event.key === "Escape" && clientPickerOpen) {
                  event.preventDefault();
                  setClientPickerOpen(false);
                }
              }}
            />
            {clientPickerOpen && (
              <div id="reservation-client-options" className="client-picker-options" role="listbox" aria-label="Clients disponibles">
                <button
                  id="reservation-create-client-option"
                  type="button"
                  role="option"
                  aria-selected={activeClientIndex === 0}
                  className={activeClientIndex === 0 ? "client-picker-option is-active" : "client-picker-option"}
                  onMouseEnter={() => setActiveClientIndex(0)}
                  onClick={openClientEditor}
                >
                  <Plus size={15} /> Créer un client
                </button>
                {clientOptions.map((client, index) => (
                  <button
                    id={`reservation-client-option-${client.id}`}
                    key={client.id}
                    type="button"
                    role="option"
                    aria-selected={activeClientIndex === index + 1}
                    className={activeClientIndex === index + 1 ? "client-picker-option is-active" : "client-picker-option"}
                    onMouseEnter={() => setActiveClientIndex(index + 1)}
                    onClick={() => chooseClient(client)}
                  >
                    {client.firstName} {client.lastName}
                  </button>
                ))}
                {!clients.isPending && clientSearch.trim() && clientOptions.length === 0 && (
                  <button
                    type="button"
                    className="client-picker-option"
                    onClick={openClientEditor}
                  >
                    <Plus size={15} /> Créer « {clientSearch.trim()} »
                  </button>
                )}
                {clients.isPending && <span className="client-picker-message">Recherche des clients…</span>}
                {clients.isError && <span className="field-error">{getErrorMessage(clients.error)}</span>}
              </div>
            )}
          </div>
          {form.formState.errors.clientId?.message && <span className="field-error" role="alert">{form.formState.errors.clientId.message}</span>}
        </div>
        <FormField label="Véhicule disponible sur la période" error={form.formState.errors.vehicleId?.message}>
          <select disabled={Boolean(reservation?.contractId)} {...form.register("vehicleId", {
            onChange: (event) => {
              const selected = vehicles.data?.find((vehicle) => vehicle.id === Number(event.target.value));
              if (selected) form.setValue("dailyRate", Number(selected.dailyRate), { shouldValidate: true });
            },
          })} defaultValue={defaults.vehicleId || ""}>
            <option value="" disabled>
              {vehicles.isPending ? "Recherche des disponibilités…" : "Choisir un véhicule"}
            </option>
            {vehicles.data?.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.brand} {vehicle.model} · {vehicle.registration} · {formatDa(vehicle.dailyRate)}/jour
              </option>
            ))}
          </select>
          {vehicles.isError && <span className="field-error">{getErrorMessage(vehicles.error)}</span>}
          {vehicles.data?.length === 0 && <span className="field-hint">Aucun véhicule disponible sur cette période.</span>}
        </FormField>
        <FormField label="Départ (date et heure)" error={form.formState.errors.startDateTime?.message}>
          <input type="datetime-local" step="300" disabled={Boolean(reservation?.contractId)} {...form.register("startDateTime")} />
        </FormField>
        <FormField label="Retour prévu (date et heure)" error={form.formState.errors.endDateTime?.message}>
          <input type="datetime-local" step="300" min={startDateTime || undefined} disabled={Boolean(reservation?.contractId)} {...form.register("endDateTime")} />
        </FormField>
        <FormField label="Prix journalier appliqué (DA)" error={form.formState.errors.dailyRate?.message}>
          <input type="number" step="0.01" min="0" readOnly {...form.register("dailyRate")} />
        </FormField>
        <FormField label="Statut">
          <select {...form.register("status")}>
            <option value="en_attente">En attente</option><option value="confirmee">Confirmée</option>
            <option value="en_cours">En cours</option><option value="terminee">Terminée</option><option value="annulee">Annulée</option>
          </select>
        </FormField>
        <FormField label="Autre versement encaissé (DA)" error={form.formState.errors.deposit?.message}>
          <input type="number" step="0.01" min="0" {...form.register("deposit")} />
          <span className="field-hint">Enregistré comme complément dans le compte sélectionné.</span>
        </FormField>
        <FormField label="Avance (caution) (DA)" error={form.formState.errors.caution?.message}>
          <input type="number" step="0.01" min="0" {...form.register("caution")} />
        </FormField>
        <FormField label="Compte de réception" error={form.formState.errors.accountId?.message}>
          <select {...form.register("accountId")}>
            <option value="">Choisir un compte</option>
            {accounts.data?.filter((item) => item.active).map((account) => (
              <option key={account.id} value={account.id}>{account.name}</option>
            ))}
          </select>
          {accounts.isError && <span className="field-error">{getErrorMessage(accounts.error)}</span>}
        </FormField>
        <FormField label="Notes" className="form-span"><textarea rows={3} {...form.register("notes")} /></FormField>
        <div className="total-summary form-span">
          <span>{days} jour{days > 1 ? "s" : ""}</span>
          <div className="reservation-payment-summary">
            <span>Montant total <strong>{formatDa(totalAmount)}</strong></span>
            <span>Avance (caution) <strong>{formatDa(Number(caution) || 0)}</strong></span>
            <span>Autres versements <strong>{formatDa(Number(deposit) || 0)}</strong></span>
            <span>Reste à payer <strong>{formatDa(remainingAmount)}</strong></span>
          </div>
        </div>
        <div className="form-actions form-span">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" busy={save.isPending}>
            {reservation ? "Enregistrer" : "Créer la réservation"}
          </Button>
        </div>
      </form>
    </Modal>
      {clientEditorOpen && (
        <ClientEditor
          client={null}
          initialName={clientSearch.trim()}
          onClose={closeClientEditor}
          onCreated={(client) => {
            chooseClient(client);
          }}
          successMessage="Client ajouté à la réservation."
        />
      )}
    </>
  );
}

export function ReservationsPage() {
  const [editor, setEditor] = useState<Reservation | null | undefined>();
  const [initialStart, setInitialStart] = useState<string>();
  const [initialEndDate, setInitialEndDate] = useState<string>();
  const [initialVehicleId, setInitialVehicleId] = useState<number>();
  const [initialDailyRate, setInitialDailyRate] = useState<number>();
  const [planningFrom, setPlanningFrom] = useState(algeriaToday);
  const [planningTo, setPlanningTo] = useState(() => addDays(algeriaToday(), 13));
  const periodDays = daysBetween(planningFrom, planningTo) + 1;
  const periodError = !planningFrom || !planningTo
    ? "Choisissez une date de début et une date de fin."
    : planningTo <= planningFrom
      ? "La date de fin doit être postérieure à la date de début."
      : periodDays > 62
        ? "La période ne peut pas dépasser 62 jours."
        : "";
  const planning = useQuery({
    queryKey: [...queryKeys.planning, planningFrom, planningTo],
    queryFn: () => planningApi.get(planningFrom, planningTo),
    enabled: !periodError,
  });
  async function refreshPlanning() {
    const result = await planning.refetch();
    if (result.isError) reportError(result.error);
    else toast.success("Planning actualisé.");
  }
  function openNew(start?: string, vehicleId?: number, endDate?: string, dailyRate?: number) {
    setInitialStart(start);
    setInitialEndDate(endDate);
    setInitialVehicleId(vehicleId);
    setInitialDailyRate(dailyRate);
    setEditor(null);
  }
  function openEdit(reservation: Reservation) {
    setInitialStart(undefined);
    setInitialEndDate(undefined);
    setInitialVehicleId(undefined);
    setInitialDailyRate(undefined);
    setEditor(reservation);
  }

  return (
    <div className="page-content">
      <PageHeader title="Planning des réservations" description="Consultez les locations par véhicule et par période." />
      <div className="planning-toolbar">
        <label className="date-filter"><span>Du</span><input aria-label="Début de la période du planning" type="date" value={planningFrom} onChange={(event) => setPlanningFrom(event.target.value)} /></label>
        <label className="date-filter"><span>Au</span><input aria-label="Fin de la période du planning" type="date" value={planningTo} min={planningFrom || undefined} onChange={(event) => setPlanningTo(event.target.value)} /></label>
        <Button type="button" variant="secondary" disabled={Boolean(periodError) || planning.isFetching} onClick={() => void refreshPlanning()}>
          <RefreshCw size={15} className={planning.isFetching ? "spin" : ""} /> Actualiser
        </Button>
        <Button className="planning-new-reservation" onClick={() => openNew()}><Plus size={16} /> Nouvelle réservation</Button>
      </div>
      {periodError && <p className="planning-period-error" role="alert">{periodError}</p>}
      <div className="calendar-panel">
        {periodError ? null : planning.isError
          ? <div className="error-state">{getErrorMessage(planning.error)}</div>
          : planning.isFetching || !planning.data
            ? <ReservationPlanningSkeleton from={planningFrom} to={planningTo} />
            : planning.data.length === 0
              ? <EmptyState title="Aucun véhicule n’a encore été ajouté." />
              : <ReservationPlanning
                  vehicles={planning.data}
                  from={planningFrom}
                  to={planningTo}
                  onCellSelected={(vehicleId, startDate, endDateExclusive, dailyRate) =>
                    openNew(startDate, vehicleId, endDateExclusive, dailyRate)}
                  onReservationSelected={openEdit}
                />}
      </div>
      <div className="calendar-legend">
        {reservationPlanningStatuses.map(([value, label]) => (
          <span key={value}><i className={`planning-legend-${value}`} />{label}</span>
        ))}
      </div>
      {editor !== undefined && (
        <ReservationEditor
          reservation={editor}
          initialStart={initialStart}
          initialEndDate={initialEndDate}
          initialVehicleId={initialVehicleId}
          initialDailyRate={initialDailyRate}
          onClose={() => setEditor(undefined)}
        />
      )}
    </div>
  );
}

export function ReservationsListPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const dateRange = useDateRangeFilter();
  const [sort, setSort] = useState<"numero" | "date_debut" | "date_fin" | "montant_total">("date_debut");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Reservation | null | undefined>();
  const [contractReservation, setContractReservation] = useState<Reservation>();
  const queryClient = useQueryClient();
  const reservations = useQuery({
    queryKey: [...queryKeys.reservations, search, status, dateRange.from, dateRange.to, sort, order, page],
    queryFn: () => reservationsApi.list({
      q: search || undefined,
      statut: status || undefined,
      debut: dateRange.from || undefined,
      fin: dateRange.to || undefined,
      sort,
      order,
      page,
      limit: 100,
    }),
    enabled: !dateRange.error,
  });
  useEffect(() => {
    dateRange.updateMeta(reservations.data?.meta);
  }, [dateRange.updateMeta, reservations.data?.meta.dateMin, reservations.data?.meta.dateMax]);
  const remove = useMutation({
    mutationFn: reservationsApi.remove,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.reservations });
      await queryClient.invalidateQueries({ queryKey: queryKeys.vehicles });
      await queryClient.invalidateQueries({ queryKey: queryKeys.planning });
      toast.success("Réservation supprimée.");
    },
    onError: reportError,
  });

  return (
    <div className="page-content">
      <PageHeader
        title="Liste des réservations"
        description="Recherchez, filtrez et gérez les dossiers de location."
        action={<Button onClick={() => setEditor(null)}><Plus size={16} /> Nouvelle réservation</Button>}
      />
      <div className="toolbar reservation-filters">
        <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="N°, client ou véhicule" />
        <select className="toolbar-select" aria-label="Filtrer par statut" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Tous les statuts</option><option value="en_attente">En attente</option><option value="confirmee">Confirmée</option>
          <option value="en_cours">En cours</option><option value="terminee">Terminée</option><option value="annulee">Annulée</option>
        </select>
        <label className="date-filter"><span>Du</span><input aria-label="Début de période" type="date" value={dateRange.from} onChange={(event) => { dateRange.changeFrom(event.target.value); setPage(1); }} /></label>
        <label className="date-filter"><span>Au</span><input aria-label="Fin de période" type="date" value={dateRange.to} onChange={(event) => { dateRange.changeTo(event.target.value); setPage(1); }} /></label>
        <button type="button" className="date-range-reset" onClick={() => { dateRange.reset(); setPage(1); }}>Réinitialiser</button>
        <select className="toolbar-select" aria-label="Trier les réservations" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
          <option value="date_debut">Trier par début</option><option value="date_fin">Trier par fin</option>
          <option value="numero">Trier par numéro</option><option value="montant_total">Trier par montant</option>
        </select>
        <select className="toolbar-select" aria-label="Ordre de tri" value={order} onChange={(event) => setOrder(event.target.value as typeof order)}>
          <option value="desc">Décroissant</option><option value="asc">Croissant</option>
        </select>
      </div>
      {dateRange.error && <p className="field-error" role="alert">{dateRange.error}</p>}
      {dateRange.error ? null : reservations.isPending ? <LoadingState /> : reservations.isError ? <div className="error-state">{getErrorMessage(reservations.error)}</div> :
        reservations.data.data.length === 0 ? <EmptyState title="Aucune réservation ne correspond à ces critères." action={
          <Button onClick={() => setEditor(null)}><Plus size={16} /> Nouvelle réservation</Button>
        } /> : (
          <div className="table-scroll">
            <table><thead><tr><th>N°</th><th>Client</th><th>Véhicule</th><th>Dates</th><th>Statut</th><th>Montant</th><th className="actions-heading">Actions</th></tr></thead>
              <tbody>{reservations.data.data.map((reservation) => (
                <tr key={reservation.id}>
                  <td><strong>{reservation.number}</strong></td>
                  <td>{reservation.clientName}</td>
                  <td>{reservation.vehicleBrand} {reservation.vehicleModel}<small className="table-subtext">{reservation.registration}</small></td>
                  <td>{formatScheduleDateTimeFr(reservation.startDateTime)}<small className="table-subtext">au {formatScheduleDateTimeFr(reservation.endDateTime)}</small></td>
                  <td><StatusBadge value={reservation.status} /></td>
                  <td>
                    {formatDa(reservation.totalAmount)}
                    <small className="table-subtext">Avance (caution) : {formatDa(reservation.caution)}</small>
                    <small className="table-subtext">Autres versements : {formatDa(Math.max(0, Number(reservation.paidAmount) - Number(reservation.caution)))}</small>
                    <small className="table-subtext">Reste : {formatDa(reservation.balanceDue)}</small>
                  </td>
                  <td className="row-actions">
                    <button className="icon-button" onClick={() => setContractReservation(reservation)} aria-label="Prévisualiser le contrat"><FileText size={16} /></button>
                    <button className="icon-button" aria-label="Modifier la réservation" onClick={() => setEditor(reservation)}><Pencil size={16} /></button>
                    <button className="icon-button danger-icon" aria-label="Supprimer la réservation" onClick={() => {
                      if (window.confirm(`Supprimer la réservation ${reservation.number} ?`)) remove.mutate(reservation.id);
                    }}><Trash2 size={16} /></button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
            <Pagination page={reservations.data.pagination.page} totalPages={reservations.data.pagination.totalPages} onChange={setPage} />
          </div>
        )}
      {editor !== undefined && <ReservationEditor reservation={editor} onClose={() => setEditor(undefined)} />}
      {contractReservation && (
        <ContractPreview reservation={contractReservation} onClose={() => setContractReservation(undefined)} />
      )}
    </div>
  );
}
