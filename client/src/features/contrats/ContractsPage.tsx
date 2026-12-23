import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Download, Eye, FileDown, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ClientEditor } from "../clients/ClientsPage";
import { clientsApi, contractsApi, queryKeys, reservationsApi, tresorerieApi } from "../../shared/api";
import type { Client, Contract, ContractStatus } from "../../shared/types";
import {
  Button,
  EmptyState,
  FormField,
  getErrorMessage,
  Modal,
  PageHeader,
  Pagination,
  reportError,
  SearchField,
} from "../../shared/components";
import { toast } from "sonner";
import { useDateRangeFilter } from "../../shared/useDateRangeFilter";
import { formatDa, formatDateFr, formatScheduleDateTimeFr } from "../../shared/formatters";

const nullableNumber = z.preprocess(
  (value) => value === "" || (typeof value === "number" && Number.isNaN(value)) ? null : value,
  z.number().min(0, "La valeur doit être positive ou nulle.").max(99999999.99).nullable(),
);
const nullablePositive = z.preprocess(
  (value) => value === "" || value === null || (typeof value === "number" && Number.isNaN(value)) ? null : Number(value),
  z.number().int().positive().nullable(),
);
const nullableCount = z.preprocess(
  (value) => value === "" || value === null || (typeof value === "number" && Number.isNaN(value)) ? null : value,
  z.coerce.number().int().min(0).nullable(),
);
const nullableText = z.preprocess(
  (value) => value === "" ? null : value,
  z.string().trim().max(100).nullable(),
);

const contractFormSchema = z.object({
  clientId: z.coerce.number().int().positive("Sélectionnez un client."),
  vehicleId: z.coerce.number().int().positive("Sélectionnez un véhicule."),
  tariffId: z.coerce.number().int().positive("Aucune tarification applicable à ce véhicule."),
  dailyRate: z.coerce.number().min(0).max(99999999.99),
  includedDays: nullableCount,
  caution: z.coerce.number().min(0).max(99999999.99),
  extraKmRate: z.coerce.number().min(0).max(99999999.99),
  stampAmount: z.coerce.number().min(0).max(99999999.99),
  vatRate: z.coerce.number().min(0).max(100),
  paymentMethod: nullableText,
  accountId: nullablePositive,
  reservationId: nullableNumber,
  startDateTime: z.string().min(1, "La date et l’heure de départ sont obligatoires."),
  endDateTime: z.string().min(1, "La date et l’heure de retour sont obligatoires."),
  departureMileage: z.coerce.number().min(0, "Le kilométrage ne peut pas être négatif.").max(99999999.99),
  allowedMileage: z.coerce.number().min(0, "Le forfait ne peut pas être négatif.").max(99999999.99),
  returnMileage: nullableNumber,
  nextServiceMileage: nullableNumber,
  status: z.enum(["brouillon", "actif", "annule", "termine"]),
}).refine((value) => value.endDateTime > value.startDateTime, {
  path: ["endDateTime"],
  message: "Le retour doit être postérieur au départ.",
}).refine(
  (value) => value.returnMileage === null || value.returnMileage >= value.departureMileage,
  {
    path: ["returnMileage"],
    message: "Le kilométrage au retour doit être supérieur ou égal au kilométrage de départ.",
  },
).refine((value) => value.caution <= calculateAmount(
  daysBetween(value.startDateTime, value.endDateTime),
  value.departureMileage,
  value.allowedMileage,
  value.returnMileage,
  value.dailyRate,
  value.extraKmRate,
  value.stampAmount,
  value.vatRate,
).total, {
  path: ["caution"],
  message: "L’avance (caution) ne peut pas dépasser le montant total.",
}).refine((value) => value.reservationId !== null || value.caution <= 0 || value.accountId !== null, {
  path: ["accountId"],
  message: "Choisissez le compte qui reçoit l’avance.",
});

type ContractFormInput = z.input<typeof contractFormSchema>;
type ContractForm = z.output<typeof contractFormSchema>;

function addOneDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return parsed.toISOString().slice(0, 10);
}

function today(): string {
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

function contractDefaults(contract?: Contract): ContractFormInput {
  const startDateTime = contract?.startDateTime ?? `${today()}T09:00`;
  return {
    clientId: contract?.clientId ?? 0,
    vehicleId: contract?.vehicleId ?? 0,
    tariffId: contract?.tariffId ?? 0,
    dailyRate: Number(contract?.tariffSnapshot.dailyRate ?? contract?.dailyRate ?? 0),
    includedDays: contract?.tariffSnapshot.includedDays ?? null,
    caution: Number(contract?.tariffSnapshot.caution ?? 0),
    extraKmRate: Number(contract?.tariffSnapshot.extraKmRate ?? 0),
    stampAmount: Number(contract?.tariffSnapshot.stampAmount ?? 0),
    vatRate: Number(contract?.tariffSnapshot.vatRate ?? 0),
    paymentMethod: contract?.tariffSnapshot.paymentMethod ?? "",
    accountId: null,
    reservationId: contract?.reservationId ?? null,
    startDateTime,
    endDateTime: contract?.endDateTime ?? `${addOneDay(today())}T09:00`,
    departureMileage: Number(contract?.departureMileage ?? 0),
    allowedMileage: Number(contract?.allowedMileage ?? 0),
    returnMileage: contract?.returnMileage === null || contract?.returnMileage === undefined
      ? null
      : Number(contract.returnMileage),
    nextServiceMileage: contract?.nextServiceMileage === null || contract?.nextServiceMileage === undefined
      ? null
      : Number(contract.nextServiceMileage),
    status: contract?.status ?? "actif",
  };
}

function calculateAmount(
  days: number,
  departureMileage: number,
  allowedMileage: number,
  returnMileage: number | null,
  dailyRate: number,
  extraKmRate: number,
  stampAmount: number,
  vatRate: number,
) {
  const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const dailyAmount = roundMoney(days * dailyRate);
  const extraKilometers = returnMileage === null
    ? 0
    : Math.max(0, returnMileage - departureMileage - allowedMileage);
  const extraKmAmount = roundMoney(extraKilometers * extraKmRate);
  const subtotal = roundMoney(dailyAmount + extraKmAmount + stampAmount);
  const vatAmount = roundMoney(subtotal * vatRate / 100);
  return {
    extraKilometers,
    dailyAmount,
    extraKmAmount,
    stampAmount,
    vatAmount,
    total: roundMoney(subtotal + vatAmount),
  };
}

function statusLabel(status: ContractStatus): string {
  const labels: Record<ContractStatus, string> = {
    brouillon: "Brouillon",
    actif: "Actif",
    annule: "Annulé",
    termine: "Terminé",
  };
  return labels[status];
}

function paymentStatusLabel(status: Contract["paymentStatus"]): string {
  const labels = {
    non_regle: "Non réglé",
    partiellement_regle: "Partiellement réglé",
    regle: "Réglé",
  };
  return labels[status];
}

function ContractEditor({
  contract,
  onClose,
}: {
  contract?: Contract;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [clientSearch, setClientSearch] = useState("");
  const [reservationSearch, setReservationSearch] = useState("");
  const [clientEditorOpen, setClientEditorOpen] = useState(false);
  const loadedTariffKey = useRef("");
  const form = useForm<ContractFormInput, unknown, ContractForm>({
    resolver: zodResolver(contractFormSchema),
    defaultValues: contractDefaults(contract),
    mode: "onChange",
  });
  const startDateTime = useWatch({ control: form.control, name: "startDateTime" });
  const endDateTime = useWatch({ control: form.control, name: "endDateTime" });
  const clientId = useWatch({ control: form.control, name: "clientId" });
  const vehicleId = useWatch({ control: form.control, name: "vehicleId" });
  const tariffId = useWatch({ control: form.control, name: "tariffId" });
  const reservationId = useWatch({ control: form.control, name: "reservationId" });
  const departureMileage = useWatch({ control: form.control, name: "departureMileage" });
  const allowedMileage = useWatch({ control: form.control, name: "allowedMileage" });
  const returnMileage = useWatch({ control: form.control, name: "returnMileage" });
  const dailyRate = useWatch({ control: form.control, name: "dailyRate" });
  const extraKmRate = useWatch({ control: form.control, name: "extraKmRate" });
  const stampAmount = useWatch({ control: form.control, name: "stampAmount" });
  const vatRate = useWatch({ control: form.control, name: "vatRate" });
  const caution = useWatch({ control: form.control, name: "caution" });
  const accountId = useWatch({ control: form.control, name: "accountId" });
  const days = daysBetween(startDateTime, endDateTime);
  const periodValid = Boolean(startDateTime && endDateTime && endDateTime > startDateTime);

  const clients = useQuery({
    queryKey: [...queryKeys.clients, "contract-options", clientSearch],
    queryFn: () => clientsApi.list({ q: clientSearch || undefined, page: 1, limit: 100 }),
  });
  const accounts = useQuery({ queryKey: [...queryKeys.tresorerie, "payment-options"], queryFn: tresorerieApi.activePaymentAccounts });
  const selectedClient = useQuery({
    queryKey: [...queryKeys.clients, "contract-selected", clientId],
    queryFn: () => clientsApi.get(Number(clientId)),
    enabled: Number(clientId) > 0,
  });
  const reservations = useQuery({
    queryKey: [...queryKeys.reservations, "contract-options", reservationSearch],
    queryFn: () => reservationsApi.list({ q: reservationSearch || undefined, page: 1, limit: 100 }),
  });
  const selectedReservationQuery = useQuery({
    queryKey: [...queryKeys.reservations, "contract-selected", reservationId],
    queryFn: () => reservationsApi.get(Number(reservationId)),
    enabled: Number(reservationId) > 0,
  });
  const selectedReservation = selectedReservationQuery.data
    ?? reservations.data?.data.find((item) => item.id === Number(reservationId));
  const advanceAmount = selectedReservation
    ? Number(selectedReservation.caution)
    : Number(caution) || 0;
  const alreadyPaidAmount = selectedReservation
    ? Number(selectedReservation.paidAmount)
    : Number(caution) || 0;
  const otherPayments = Math.max(0, alreadyPaidAmount - advanceAmount);
  const availableVehicles = useQuery({
    queryKey: [...queryKeys.contracts, "available-vehicles", startDateTime, endDateTime, reservationId, contract?.id],
    queryFn: () => contractsApi.availableVehicles(startDateTime, endDateTime, Number(reservationId) || undefined, contract?.id),
    enabled: periodValid,
  });
  const tariffs = useQuery({
    queryKey: [...queryKeys.contracts, "tariffs", vehicleId],
    queryFn: () => contractsApi.tariffsForVehicle(Number(vehicleId)),
    enabled: Number(vehicleId) > 0 && (
      !contract || Number(vehicleId) !== contract.vehicleId || Number(tariffId) !== contract.tariffId
    ),
  });
  const selectedVehicle = availableVehicles.data?.find((vehicle) => vehicle.id === Number(vehicleId));
  const selectedTariff = contract
    && Number(vehicleId) === contract.vehicleId
    && Number(tariffId) === contract.tariffId
    ? contract.tariffSnapshot
    : tariffs.data?.find((tariff) => tariff.id === Number(tariffId));
  const amount = calculateAmount(
    days,
    Number(departureMileage) || 0,
    Number(allowedMileage) || 0,
    returnMileage === null || returnMileage === undefined || Number.isNaN(Number(returnMileage))
      ? null
      : Number(returnMileage),
    Number(dailyRate) || 0,
    Number(extraKmRate) || 0,
    Number(stampAmount) || 0,
    Number(vatRate) || 0,
  );
  const remainingAmount = Math.max(0, amount.total - alreadyPaidAmount);
  const save = useMutation({
    mutationFn: (values: ContractForm) => contract
      ? contractsApi.update(contract.id, values)
      : contractsApi.create(values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.contracts });
      await queryClient.invalidateQueries({ queryKey: queryKeys.reservations });
      toast.success(contract ? "Contrat modifié." : "Contrat créé.");
      onClose();
    },
    onError: reportError,
  });

  useEffect(() => {
    if (accountId === null && Number(caution) > 0 && !reservationId && accounts.data?.length) {
      const activeAccount = accounts.data.find((item) => item.active);
      if (activeAccount) form.setValue("accountId", activeAccount.id, { shouldValidate: true });
    }
  }, [accountId, accounts.data, caution, form, reservationId]);

  useEffect(() => {
    if (!contract && selectedVehicle) {
      if (selectedVehicle.mileage !== null) {
        form.setValue("departureMileage", selectedVehicle.mileage, { shouldValidate: true });
      }
      if (selectedVehicle.tariffId !== null) {
        form.setValue("tariffId", selectedVehicle.tariffId, { shouldDirty: true, shouldValidate: true });
      }
    }
  }, [contract, form, selectedVehicle?.id, selectedVehicle?.mileage, selectedVehicle?.tariffId]);

  useEffect(() => {
    if (!selectedTariff || !tariffId) return;
    const key = `${vehicleId}:${tariffId}:${reservationId ?? ""}:${selectedReservation?.dailyRate ?? ""}:${selectedReservation?.caution ?? ""}`;
    if (loadedTariffKey.current === key) return;
    loadedTariffKey.current = key;
    const isExistingContractTariff = contract
      && Number(vehicleId) === contract.vehicleId
      && Number(tariffId) === contract.tariffId;
    if (isExistingContractTariff && !selectedReservation) return;
    form.setValue("dailyRate", Number(selectedReservation?.dailyRate ?? selectedTariff.dailyRate ?? 0));
    form.setValue("includedDays", selectedTariff.includedDays);
    form.setValue("caution", Number(selectedReservation?.caution ?? selectedTariff.caution ?? 0));
    form.setValue("extraKmRate", Number(selectedTariff.extraKmRate ?? 0));
    form.setValue("stampAmount", Number(selectedTariff.stampAmount ?? 0));
    form.setValue("vatRate", Number(selectedTariff.vatRate ?? 0));
    form.setValue("paymentMethod", selectedTariff.paymentMethod ?? "");
  }, [contract, form, reservationId, selectedReservation, selectedTariff, tariffId, vehicleId]);

  function clearReservationLink() {
    if (form.getValues("reservationId") !== null) {
      form.setValue("reservationId", null, { shouldDirty: true });
    }
  }

  function chooseReservation(id: string) {
    if (!id) {
      form.setValue("reservationId", null, { shouldDirty: true });
      return;
    }
    const reservation = reservations.data?.data.find((item) => item.id === Number(id))
      ?? (selectedReservation?.id === Number(id) ? selectedReservation : undefined);
    if (!reservation) return;
    form.setValue("reservationId", reservation.id, { shouldDirty: true });
    if (reservation.dailyRate !== null) {
      form.setValue("dailyRate", Number(reservation.dailyRate), { shouldDirty: true, shouldValidate: true });
    }
    form.setValue("caution", Number(reservation.caution), { shouldDirty: true, shouldValidate: true });
    form.setValue("clientId", reservation.clientId, { shouldDirty: true, shouldValidate: true });
    form.setValue("vehicleId", reservation.vehicleId, { shouldDirty: true, shouldValidate: true });
    form.setValue("startDateTime", reservation.startDateTime, { shouldDirty: true, shouldValidate: true });
    form.setValue("endDateTime", reservation.endDateTime, { shouldDirty: true, shouldValidate: true });
    if (reservation.mileage !== null) {
      form.setValue("departureMileage", reservation.mileage, { shouldDirty: true, shouldValidate: true });
    }
    const vehicle = availableVehicles.data?.find((item) => item.id === reservation.vehicleId);
    if (vehicle?.tariffId) {
      form.setValue("tariffId", vehicle.tariffId, { shouldDirty: true, shouldValidate: true });
    }
  }

  function requestClose() {
    if (form.formState.isDirty && !window.confirm("Les modifications non enregistrées seront perdues. Quitter le formulaire ?")) {
      return;
    }
    onClose();
  }

  const listedReservationOptions = reservations.data?.data.filter((item) =>
    item.id === contract?.reservationId
    || (
      ["en_attente", "confirmee", "en_cours"].includes(item.status)
      && (item.contractId === null || item.contractId === contract?.id)
    ),
  ) ?? [];
  const reservationOptions = selectedReservation
    && !listedReservationOptions.some((item) => item.id === selectedReservation.id)
    ? [selectedReservation, ...listedReservationOptions]
    : listedReservationOptions;
  const clientOptions = clients.data?.data ?? [];
  const selectedClientIsListed = clientOptions.some((client) => client.id === Number(clientId));
  const displayedClient = selectedClient.data;

  return (
    <>
      <Modal title={contract ? "Modifier le contrat" : "Nouveau contrat"} onClose={requestClose}>
        <form className="form-grid contract-form" onSubmit={form.handleSubmit((values) => {
          const linkedReservation = selectedReservation?.id === Number(values.reservationId)
            ? selectedReservation
            : undefined;
          save.mutate(linkedReservation ? {
            ...values,
            clientId: linkedReservation.clientId,
            vehicleId: linkedReservation.vehicleId,
            startDateTime: linkedReservation.startDateTime,
            endDateTime: linkedReservation.endDateTime,
            dailyRate: Number(linkedReservation.dailyRate ?? values.dailyRate),
            caution: Number(linkedReservation.caution),
          } : values);
        })}>
          <div className="contract-meta form-span">
            <div><span>Date de création</span><strong>{formatDateFr(contract?.createdAt ?? today())}</strong></div>
            <div><span>Numéro de contrat</span><strong>{contract?.contractNumber ?? "Attribué à l’enregistrement"}</strong></div>
          </div>

          <section className="contract-form-section form-span">
            <h3>Client</h3>
            <div className="contract-client-tools">
              <SearchField value={clientSearch} onChange={setClientSearch} placeholder="Rechercher nom, prénom ou téléphone" />
              <Button type="button" variant="secondary" onClick={() => setClientEditorOpen(true)}>
                <Plus size={15} />
                {clientSearch.trim() && clients.data?.data.length === 0
                  ? `Créer « ${clientSearch.trim()} »`
                  : "Créer un nouveau client"}
              </Button>
            </div>
            <FormField label="Client" error={form.formState.errors.clientId?.message}>
              <select id="contract-client-select" disabled={Boolean(reservationId)} {...form.register("clientId", { onChange: clearReservationLink })}>
                <option value={0}>Choisir un client</option>
                {!selectedClientIsListed && displayedClient && (
                  <option value={displayedClient.id}>{displayedClient.firstName} {displayedClient.lastName}</option>
                )}
                {clientOptions.map((client) => (
                  <option key={client.id} value={client.id}>{client.firstName} {client.lastName} · {client.phone || "Téléphone absent"}</option>
                ))}
              </select>
            </FormField>
            {displayedClient && Number(clientId) === displayedClient.id && (
              <div className="contract-client-card">
                <strong>{displayedClient.firstName} {displayedClient.lastName}</strong>
                <span>{[displayedClient.address, displayedClient.city].filter(Boolean).join(", ") || "Adresse non renseignée"}</span>
                <span>{displayedClient.phone || "Téléphone non renseigné"} · {displayedClient.email || "Courriel non renseigné"}</span>
              </div>
            )}
          </section>

          <section className="contract-form-section form-span">
            <h3>Véhicule et réservation</h3>
            <FormField label="Réservation existante (facultatif)">
              <select value={Number(reservationId) || ""} onChange={(event) => chooseReservation(event.target.value)}>
                <option value="">Aucune réservation liée</option>
                {reservationOptions.map((reservation) => (
                  <option key={reservation.id} value={reservation.id}>
                    {reservation.number} · {reservation.clientName} · {reservation.vehicleBrand} {reservation.vehicleModel} · {formatScheduleDateTimeFr(reservation.startDateTime)}
                  </option>
                ))}
              </select>
            </FormField>
            <div className="contract-client-tools">
              <SearchField value={reservationSearch} onChange={setReservationSearch} placeholder="Rechercher une réservation" />
              {reservations.isError && <span className="field-error">{getErrorMessage(reservations.error)}</span>}
              {!reservations.isPending && !reservations.isError && reservationOptions.length === 0 && (
                <span className="field-hint">Aucune réservation active sans contrat à lier.</span>
              )}
            </div>
            <FormField label="Véhicule disponible sur la période" error={form.formState.errors.vehicleId?.message}>
              <select disabled={Boolean(reservationId)} {...form.register("vehicleId", {
                onChange: (event) => {
                  clearReservationLink();
                  const vehicle = availableVehicles.data?.find((item) => item.id === Number(event.target.value));
                  form.setValue("tariffId", vehicle?.tariffId ?? 0, { shouldDirty: true, shouldValidate: true });
                },
              })}>
                <option value={0}>Choisir un véhicule</option>
                {availableVehicles.data?.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id} disabled={!vehicle.tariffId}>
                    {vehicle.brand} {vehicle.model} · {vehicle.registration || "Immatriculation absente"}
                    {!vehicle.tariffId ? " · Tarification manquante" : ""}
                  </option>
                ))}
              </select>
              {availableVehicles.isPending && periodValid && <span className="field-hint">Recherche des véhicules disponibles…</span>}
              {availableVehicles.isError && <span className="field-error">{getErrorMessage(availableVehicles.error)}</span>}
              {!periodValid && <span className="field-hint">Choisissez une période valide pour rechercher les véhicules.</span>}
              {periodValid && availableVehicles.data?.length === 0 && <span className="field-hint">Aucun véhicule disponible sur cette période.</span>}
            </FormField>
            {selectedVehicle && (
              <div className="contract-vehicle-card">
                {selectedVehicle.photoUrl
                  ? <img src={selectedVehicle.photoUrl} alt={`${selectedVehicle.brand ?? ""} ${selectedVehicle.model ?? ""}`} />
                  : <div className="contract-vehicle-placeholder" aria-hidden="true" />}
                <div>
                  <strong>{selectedVehicle.brand} {selectedVehicle.model}</strong>
                  <span>{selectedVehicle.registration || "Immatriculation non renseignée"}</span>
                  <span>{selectedVehicle.mileage === null ? "Kilométrage non renseigné" : `${selectedVehicle.mileage.toLocaleString("fr-FR")} km`}</span>
                </div>
              </div>
            )}
          </section>

          <section className="contract-form-section form-span">
            <h3>Période</h3>
            <FormField label="Départ (date et heure)" error={form.formState.errors.startDateTime?.message}>
              <input type="datetime-local" step="300" disabled={Boolean(reservationId)} {...form.register("startDateTime", { onChange: clearReservationLink })} />
            </FormField>
            <FormField label="Retour (date et heure)" error={form.formState.errors.endDateTime?.message}>
              <input type="datetime-local" step="300" min={startDateTime || undefined} disabled={Boolean(reservationId)} {...form.register("endDateTime", { onChange: clearReservationLink })} />
            </FormField>
            <div className="contract-days-summary"><span>Durée calculée</span><strong>{days} jour{days > 1 ? "s" : ""}</strong></div>
          </section>

          <section className="contract-form-section form-span">
            <h3>Kilométrage</h3>
            <FormField label="Km de départ" error={form.formState.errors.departureMileage?.message}>
              <input type="number" min="0" step="1" {...form.register("departureMileage", { valueAsNumber: true })} />
            </FormField>
            <FormField label="Km autorisé (forfait inclus)" error={form.formState.errors.allowedMileage?.message}>
              <input type="number" min="0" step="1" {...form.register("allowedMileage", { valueAsNumber: true })} />
            </FormField>
            <FormField label="Km au retour (facultatif)" error={form.formState.errors.returnMileage?.message}>
              <input type="number" min={Number(departureMileage) || 0} step="1" {...form.register("returnMileage", { valueAsNumber: true })} />
            </FormField>
            <FormField label="Prochain entretien (km)">
              <input type="number" min="0" step="1" {...form.register("nextServiceMileage", { valueAsNumber: true })} />
            </FormField>
            <div className="contract-days-summary form-span">
              <span>Supplément = max(0, retour − départ − forfait)</span>
              <strong>{returnMileage == null ? "À calculer au retour" : `${amount.extraKilometers.toLocaleString("fr-FR")} km`}</strong>
            </div>
          </section>

          <section className="contract-form-section form-span">
            <h3>Tarification applicable</h3>
            {selectedTariff ? (
              <>
                <input type="hidden" {...form.register("tariffId", { valueAsNumber: true })} />
                <div className="contract-tariff-grid">
                  <FormField label="Prix journalier (DA)" error={form.formState.errors.dailyRate?.message}>
                    <input type="number" min="0" step="0.01" readOnly={Boolean(reservationId)} {...form.register("dailyRate", { valueAsNumber: true })} />
                  </FormField>
                  <FormField label="Jours inclus (informatif)" error={form.formState.errors.includedDays?.message}>
                    <input type="number" min="0" step="1" {...form.register("includedDays", { valueAsNumber: true })} />
                  </FormField>
                  <FormField
                    label="Avance (caution) (DA)"
                    error={typeof form.formState.errors.caution?.message === "string"
                      ? form.formState.errors.caution.message
                      : undefined}
                  >
                    <input type="number" min="0" step="0.01" readOnly={Boolean(contract || reservationId)} {...form.register("caution", { valueAsNumber: true })} />
                    {Boolean(contract || reservationId) && <span className="field-hint">L’avance enregistrée est conservée pour préserver l’historique des versements.</span>}
                  </FormField>
                  {!reservationId && (
                    <FormField
                      label="Compte de réception"
                      error={typeof form.formState.errors.accountId?.message === "string"
                        ? form.formState.errors.accountId.message
                        : undefined}
                    >
                      <select {...form.register("accountId")}>
                        <option value="">Choisir un compte</option>
                        {accounts.data?.filter((item) => item.active).map((account) => (
                          <option key={account.id} value={account.id}>{account.name}</option>
                        ))}
                      </select>
                      {accounts.isError && <span className="field-error">{getErrorMessage(accounts.error)}</span>}
                    </FormField>
                  )}
                  <FormField label="Prix du km supplémentaire (DA)" error={form.formState.errors.extraKmRate?.message}>
                    <input type="number" min="0" step="0.01" {...form.register("extraKmRate", { valueAsNumber: true })} />
                  </FormField>
                  <FormField label="Timbre fixe (DA)" error={form.formState.errors.stampAmount?.message}>
                    <input type="number" min="0" step="0.01" {...form.register("stampAmount", { valueAsNumber: true })} />
                  </FormField>
                  <FormField label="TVA (%)" error={form.formState.errors.vatRate?.message}>
                    <input type="number" min="0" max="100" step="0.01" {...form.register("vatRate", { valueAsNumber: true })} />
                  </FormField>
                  <FormField label="Mode de paiement">
                    <input {...form.register("paymentMethod")} placeholder="Espèces, carte…" />
                  </FormField>
                  <div><span>Statut tarifaire</span><strong>{selectedTariff.status || "—"}</strong></div>
                  <div><span>Montant catalogue (non utilisé)</span><strong>{formatDa(selectedTariff.catalogTotal)}</strong></div>
                </div>
                <p className="contract-tariff-note form-span">
                  Ces valeurs sont enregistrées dans le contrat sans modifier la tarification du véhicule.
                </p>
              </>
            ) : (
              <p className="field-hint">
                {Number(vehicleId) > 0
                  ? tariffs.isPending ? "Chargement de la tarification…" : "Aucune tarification n’est liée à ce véhicule."
                  : "Sélectionnez un véhicule pour afficher sa tarification."}
              </p>
            )}
          </section>

          <FormField label="Statut du contrat">
            <select {...form.register("status")}>
              <option value="brouillon">Brouillon</option>
              <option value="actif">Actif</option>
              <option value="annule">Annulé</option>
              <option value="termine">Terminé</option>
            </select>
          </FormField>

          <div className="contract-total form-span">
            <div><span>Location</span><strong>{formatDa(amount.dailyAmount)}</strong></div>
            <div><span>Kilométrage supplémentaire</span><strong>{formatDa(amount.extraKmAmount)}</strong></div>
            <div><span>Timbre</span><strong>{formatDa(amount.stampAmount)}</strong></div>
            <div><span>TVA</span><strong>{formatDa(amount.vatAmount)}</strong></div>
            <div className="contract-total-final"><span>Total recalculé au serveur</span><strong>{formatDa(amount.total)}</strong></div>
            <div><span>Avance (caution)</span><strong>{formatDa(advanceAmount)}</strong></div>
            <div><span>Autres versements</span><strong>{formatDa(otherPayments)}</strong></div>
            <div className="contract-total-final"><span>Reste à payer</span><strong>{formatDa(remainingAmount)}</strong></div>
          </div>
          <p className="contract-total-note form-span">
            L’avance est déduite des versements liés. Pour un contrat issu d’une réservation, les paiements déjà enregistrés sont repris.
          </p>
          <div className="form-actions form-span">
            <Button type="button" variant="secondary" onClick={requestClose}>Annuler</Button>
            <Button
              type="submit"
              busy={save.isPending}
              disabled={!form.formState.isValid || !selectedTariff || clients.isError || (Boolean(reservationId) && selectedReservationQuery.isPending)}
            >
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>
      {clientEditorOpen && (
        <ClientEditor
          client={null}
          initialName={clientSearch.trim()}
          successMessage="Client ajouté au contrat."
          onClose={() => {
            setClientEditorOpen(false);
            window.requestAnimationFrame(() => document.getElementById("contract-client-select")?.focus());
          }}
          onCreated={(client: Client) => {
            form.setValue("clientId", client.id, { shouldDirty: true, shouldValidate: true });
            setClientSearch(`${client.firstName ?? ""} ${client.lastName}`.trim());
          }}
        />
      )}
    </>
  );
}

function ContractDetails({
  contract,
  onClose,
}: {
  contract: Contract;
  onClose: () => void;
}) {
  return (
    <Modal title={`Contrat ${contract.contractNumber}`} onClose={onClose}>
      <div className="contract-details">
        <div><span>Client</span><strong>{contract.clientName}</strong></div>
        <div><span>Téléphone</span><strong>{contract.clientPhone || "—"}</strong></div>
        <div><span>Adresse</span><strong>{[contract.clientAddress, contract.clientCity].filter(Boolean).join(", ") || "—"}</strong></div>
        <div><span>Véhicule</span><strong>{contract.vehicleBrand} {contract.vehicleModel} · {contract.registration || "—"}</strong></div>
        <div><span>Période</span><strong>{formatScheduleDateTimeFr(contract.startDateTime)} au {formatScheduleDateTimeFr(contract.endDateTime)} ({contract.days} jours)</strong></div>
        <div><span>Créé le</span><strong>{formatDateFr(contract.createdAt)}</strong></div>
        <div><span>Kilométrage départ / autorisé</span><strong>{contract.departureMileage} km / {contract.allowedMileage} km</strong></div>
        <div><span>Kilométrage retour / supplémentaire</span><strong>
          {contract.returnMileage === null ? "Non renseigné" : `${contract.returnMileage} km`}
          {" / "}
          {contract.extraKilometers === null ? "—" : `${contract.extraKilometers} km`}
        </strong></div>
        <div><span>Tarif journalier figé</span><strong>{formatDa(contract.dailyRate)}</strong></div>
        <div><span>Jours inclus</span><strong>{contract.tariffSnapshot.includedDays ?? "—"}</strong></div>
        <div><span>Avance (caution)</span><strong>{formatDa(contract.caution)}</strong></div>
        <div><span>Tarif du km supplémentaire</span><strong>{formatDa(contract.tariffSnapshot.extraKmRate)}</strong></div>
        <div><span>Timbre</span><strong>{formatDa(contract.tariffSnapshot.stampAmount)}</strong></div>
        <div><span>TVA</span><strong>{Number(contract.tariffSnapshot.vatRate ?? 0).toLocaleString("fr-FR")}%</strong></div>
        <div><span>Mode de paiement</span><strong>{contract.tariffSnapshot.paymentMethod || "—"}</strong></div>
        <div><span>Total</span><strong>{formatDa(contract.totalAmount)}</strong></div>
        <div><span>Autres versements</span><strong>{formatDa(Math.max(0, Number(contract.paidAmount) - Number(contract.caution)))}</strong></div>
        <div><span>Total versé</span><strong>{formatDa(contract.paidAmount)}</strong></div>
        <div><span>Reste à payer</span><strong>{formatDa(contract.balanceDue)}</strong></div>
        <div><span>Règlement</span><strong>{paymentStatusLabel(contract.paymentStatus)}</strong></div>
        <div><span>Statut</span><strong>{statusLabel(contract.status)}</strong></div>
      </div>
      <div className="form-actions">
        <Button variant="secondary" onClick={onClose}>Fermer</Button>
      </div>
    </Modal>
  );
}

function ContractTableSkeleton() {
  return (
    <div className="table-scroll contract-table-skeleton" aria-label="Chargement des contrats">
      {Array.from({ length: 5 }, (_, index) => <div key={index} className="contract-skeleton-row" />)}
    </div>
  );
}

function ContractPdfPreview({ contract, onClose }: { contract: Contract; onClose: () => void }) {
  const url = contractsApi.pdfUrl(contract.id);
  return (
    <Modal title={`Aperçu du contrat ${contract.contractNumber}`} onClose={onClose}>
      <div className="contract-preview-toolbar">
        <div><strong>{contract.clientName}</strong><span>{contract.vehicleBrand} {contract.vehicleModel} · {contract.registration}</span></div>
        <div className="form-actions">
          <a className="button button-secondary" href={contractsApi.pdfUrl(contract.id, true)} target="_blank" rel="noreferrer">
            <Download size={15} /> Télécharger le PDF
          </a>
          <Button variant="secondary" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
            <Printer size={15} /> Imprimer
          </Button>
        </div>
      </div>
      <iframe className="contract-preview-frame" title={`Aperçu PDF du contrat ${contract.contractNumber}`} src={url} />
    </Modal>
  );
}

export function ContractsPage() {
  const [search, setSearch] = useState("");
  const dateRange = useDateRangeFilter();
  const [sort, setSort] = useState<"numero" | "date_creation" | "date_depart" | "montant_total">("date_creation");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Contract | null | undefined>();
  const [selectedContract, setSelectedContract] = useState<Contract>();
  const [pdfContract, setPdfContract] = useState<Contract>();
  const queryClient = useQueryClient();
  const contracts = useQuery({
    queryKey: [...queryKeys.contracts, "list", search, dateRange.from, dateRange.to, sort, order, page],
    queryFn: () => contractsApi.list({
      q: search || undefined,
      debut: dateRange.from || undefined,
      fin: dateRange.to || undefined,
      sort,
      order,
      page,
      limit: 10,
    }),
    enabled: !dateRange.error,
  });
  useEffect(() => {
    dateRange.updateMeta(contracts.data?.meta);
  }, [dateRange.updateMeta, contracts.data?.meta.dateMin, contracts.data?.meta.dateMax]);
  const cancel = useMutation({
    mutationFn: contractsApi.cancel,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.contracts });
      toast.success("Contrat annulé. Il reste conservé dans l’historique.");
    },
    onError: reportError,
  });
  const removeDraft = useMutation({
    mutationFn: contractsApi.removeDraft,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.contracts });
      await queryClient.invalidateQueries({ queryKey: queryKeys.reservations });
      toast.success("Brouillon supprimé.");
    },
    onError: reportError,
  });

  function confirmCancel(contract: Contract) {
    if (window.confirm(`Annuler le contrat ${contract.contractNumber} ? Il sera conservé dans l’historique.`)) {
      cancel.mutate(contract.id);
    }
  }

  function confirmDeleteDraft(contract: Contract) {
    if (window.confirm(`Supprimer définitivement le brouillon ${contract.contractNumber} ?`)) {
      removeDraft.mutate(contract.id);
    }
  }

  return (
    <div className="page-content">
      <PageHeader
        title="Contrats"
        description="Consultez et gérez les contrats de location."
        action={<Button className="contract-create-button" onClick={() => setEditor(null)}><Plus size={16} /> Nouveau contrat</Button>}
      />
      <div className="toolbar contract-filters">
        <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="N° de contrat, client ou véhicule" />
        <label className="date-filter">
          <span>Du</span>
          <input type="date" aria-label="Date de création à partir du" value={dateRange.from} onChange={(event) => { dateRange.changeFrom(event.target.value); setPage(1); }} />
        </label>
        <label className="date-filter">
          <span>Au</span>
          <input type="date" aria-label="Date de création jusqu’au" value={dateRange.to} onChange={(event) => { dateRange.changeTo(event.target.value); setPage(1); }} />
        </label>
        <button type="button" className="date-range-reset" onClick={() => { dateRange.reset(); setPage(1); }}>Réinitialiser</button>
        <select className="toolbar-select" aria-label="Trier les contrats" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
          <option value="date_creation">Trier par création</option>
          <option value="date_depart">Trier par départ</option>
          <option value="numero">Trier par numéro</option>
          <option value="montant_total">Trier par montant</option>
        </select>
        <select className="toolbar-select" aria-label="Ordre de tri" value={order} onChange={(event) => setOrder(event.target.value as typeof order)}>
          <option value="desc">Décroissant</option>
          <option value="asc">Croissant</option>
        </select>
        {contracts.data && <span className="result-count">{contracts.data.pagination.total} contrat(s)</span>}
      </div>
      {dateRange.error && <p className="field-error" role="alert">{dateRange.error}</p>}
      {dateRange.error ? null : contracts.isPending ? <ContractTableSkeleton /> : contracts.isError ? (
        <div className="error-state">{getErrorMessage(contracts.error)}</div>
      ) : contracts.data.data.length === 0 ? (
        <EmptyState
          title={search ? "Aucun contrat ne correspond à ces critères." : "Aucun contrat pour le moment."}
          action={<Button onClick={() => setEditor(null)}><Plus size={16} /> Nouveau contrat</Button>}
        />
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>N° contrat</th><th>Client</th><th>Véhicule</th><th>Départ</th><th>Retour</th><th>Total / reste</th><th>Créé le</th><th>Statut</th><th>Règlement</th><th className="actions-heading">Actions</th></tr>
            </thead>
            <tbody>
              {contracts.data.data.map((contract) => (
                <tr key={contract.id}>
                  <td><strong>{contract.contractNumber}</strong></td>
                  <td>{contract.clientName}<small className="table-subtext">{contract.clientPhone || "Téléphone non renseigné"}</small></td>
                  <td>{contract.vehicleBrand} {contract.vehicleModel}<small className="table-subtext">{contract.registration || "Immatriculation non renseignée"}</small></td>
                  <td>{formatScheduleDateTimeFr(contract.startDateTime)}</td>
                  <td>{formatScheduleDateTimeFr(contract.endDateTime)}</td>
                  <td>{formatDa(contract.totalAmount)}<small className="table-subtext">Avance : {formatDa(contract.caution)}</small><small className="table-subtext">Autres versements : {formatDa(Math.max(0, Number(contract.paidAmount) - Number(contract.caution)))}</small><small className="table-subtext">Reste : {formatDa(contract.balanceDue)}</small></td>
                  <td>{formatDateFr(contract.createdAt)}</td>
                  <td><span className={`status-badge contract-status-${contract.status}`}>{statusLabel(contract.status)}</span></td>
                  <td>{paymentStatusLabel(contract.paymentStatus)}</td>
                  <td className="row-actions">
                    <button className="icon-button" aria-label={`Consulter ${contract.contractNumber}`} title="Consulter" onClick={() => setSelectedContract(contract)}><Eye size={16} /></button>
                    <button className="icon-button" aria-label={`Aperçu du contrat ${contract.contractNumber} en PDF`} title="Aperçu et impression PDF" onClick={() => setPdfContract(contract)}><FileDown size={16} /></button>
                    <button className="icon-button" aria-label={`Modifier ${contract.contractNumber}`} title="Modifier" onClick={() => setEditor(contract)}><Pencil size={16} /></button>
                    {contract.status === "brouillon" ? (
                      <button className="icon-button danger-icon" aria-label={`Supprimer ${contract.contractNumber}`} title="Supprimer le brouillon" onClick={() => confirmDeleteDraft(contract)} disabled={removeDraft.isPending}><Trash2 size={16} /></button>
                    ) : contract.status === "actif" ? (
                      <button className="icon-button danger-icon" aria-label={`Annuler ${contract.contractNumber}`} title="Annuler le contrat" onClick={() => confirmCancel(contract)} disabled={cancel.isPending}><Ban size={16} /></button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pagination page={contracts.data.pagination.page} totalPages={contracts.data.pagination.totalPages} onChange={setPage} />
        </div>
      )}
      {editor !== undefined && <ContractEditor contract={editor ?? undefined} onClose={() => setEditor(undefined)} />}
      {selectedContract && <ContractDetails contract={selectedContract} onClose={() => setSelectedContract(undefined)} />}
      {pdfContract && <ContractPdfPreview contract={pdfContract} onClose={() => setPdfContract(undefined)} />}
    </div>
  );
}
