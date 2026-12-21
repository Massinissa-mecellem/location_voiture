import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, List, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { vehiclesApi, queryKeys } from "../../shared/api";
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
import type { Vehicle } from "../../shared/types";
import { toast } from "sonner";
import { formatDa } from "../../shared/formatters";

const vehicleSchema = z.object({
  brand: z.string().trim().min(1, "La marque est obligatoire."),
  model: z.string().trim().min(1, "Le modèle est obligatoire."),
  serialNumber: z.coerce.number().int().positive("Le numéro de série est obligatoire."),
  horsepower: z.coerce.number().int().positive("La puissance doit être positive."),
  fuel: z.string(),
  transmission: z.string(),
  registration: z.string().trim().min(1, "L’immatriculation est obligatoire."),
  year: z.preprocess(
    (value) => value === "" || value === null ? null : Number(value),
    z.number().int().min(1900).max(new Date().getFullYear() + 1).nullable(),
  ),
  color: z.string(),
  seats: z.preprocess(
    (value) => value === "" || value === null ? null : Number(value),
    z.number().int().min(1).nullable(),
  ),
  mileage: z.preprocess(
    (value) => value === "" || value === null ? null : Number(value),
    z.number().int().min(0).nullable(),
  ),
  dailyRate: z.coerce.number().min(0, "Le tarif doit être positif."),
  status: z.enum(["disponible", "maintenance", "hors_service"]),
});
type VehicleForm = z.infer<typeof vehicleSchema>;

const blankVehicle: VehicleForm = {
  brand: "",
  model: "",
  serialNumber: 1,
  horsepower: 1,
  fuel: "",
  transmission: "",
  registration: "",
  year: new Date().getFullYear(),
  color: "",
  seats: 5,
  mileage: 0,
  dailyRate: 0,
  status: "disponible",
};

function VehicleEditor({ vehicle, onClose }: { vehicle: Vehicle | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [photo, setPhoto] = useState<File>();
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const form = useForm<z.input<typeof vehicleSchema>, unknown, VehicleForm>({
    resolver: zodResolver(vehicleSchema),
    defaultValues: vehicle
      ? {
          brand: vehicle.brand ?? "",
          model: vehicle.model ?? "",
          serialNumber: vehicle.serialNumber,
          horsepower: vehicle.horsepower,
          fuel: vehicle.fuel ?? "",
          transmission: vehicle.transmission ?? "",
          registration: vehicle.registration ?? "",
          year: vehicle.year,
          color: vehicle.color ?? "",
          seats: vehicle.seats,
          mileage: vehicle.mileage,
          dailyRate: Number(vehicle.dailyRate),
          status: vehicle.status === "loue" ? "disponible" : vehicle.status,
        }
      : blankVehicle,
  });
  const save = useMutation({
    mutationFn: (values: VehicleForm) => {
      const input = {
        ...values,
        fuel: values.fuel || null,
        transmission: values.transmission || null,
        color: values.color || null,
      };
      return vehicle ? vehiclesApi.update(vehicle.id, input, photo) : vehiclesApi.create(input, photo);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.vehicles });
      toast.success(vehicle ? "Véhicule modifié." : "Véhicule ajouté.");
      onClose();
    },
    onError: reportError,
  });
  const photoUrl = vehicle?.photoUrl
    ? `${import.meta.env.VITE_API_ORIGIN ?? "http://localhost:4000"}${vehicle.photoUrl}`
    : null;

  return (
    <Modal title={vehicle ? "Modifier le véhicule" : "Ajouter un véhicule"} onClose={onClose}>
      <form className="form-grid" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
        <FormField label="Marque" error={form.formState.errors.brand?.message}><input autoFocus {...form.register("brand")} /></FormField>
        <FormField label="Modèle" error={form.formState.errors.model?.message}><input {...form.register("model")} /></FormField>
        <FormField label="Immatriculation" error={form.formState.errors.registration?.message}><input {...form.register("registration")} /></FormField>
        <FormField label="Année"><input type="number" {...form.register("year")} /></FormField>
        <FormField label="N° de série" error={form.formState.errors.serialNumber?.message}><input type="number" {...form.register("serialNumber")} /></FormField>
        <FormField label="Puissance (ch)" error={form.formState.errors.horsepower?.message}><input type="number" {...form.register("horsepower")} /></FormField>
        <FormField label="Carburant"><input {...form.register("fuel")} /></FormField>
        <FormField label="Boîte de vitesses"><input {...form.register("transmission")} /></FormField>
        <FormField label="Couleur"><input {...form.register("color")} /></FormField>
        <FormField label="Nombre de places"><input type="number" {...form.register("seats")} /></FormField>
        <FormField label="Kilométrage"><input type="number" {...form.register("mileage")} /></FormField>
        <FormField label="Prix par jour (DA)" error={form.formState.errors.dailyRate?.message}><input type="number" step="0.01" min="0" {...form.register("dailyRate")} /></FormField>
        <FormField label="Statut">
          <select {...form.register("status")}>
            <option value="disponible">Disponible</option>
            <option value="maintenance">Maintenance</option><option value="hors_service">Hors service</option>
          </select>
        </FormField>
        <FormField label="Photo (JPEG, PNG ou WebP, 5 Mo max)" className="form-span">
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPhoto(event.target.files?.[0])} />
        </FormField>
        {(preview || photoUrl) && <img className="vehicle-preview form-span" src={preview ?? photoUrl ?? ""} alt="Aperçu du véhicule" />}
        <div className="form-actions form-span">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" busy={save.isPending}>Enregistrer</Button>
        </div>
      </form>
    </Modal>
  );
}

export function VehiclesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Vehicle | null | undefined>();
  const [view, setView] = useState<"cards" | "table">("cards");
  const queryClient = useQueryClient();
  const vehicles = useQuery({
    queryKey: [...queryKeys.vehicles, search, status, page],
    queryFn: () => vehiclesApi.list({ q: search || undefined, status: status || undefined, page, limit: 10 }),
  });
  const remove = useMutation({
    mutationFn: vehiclesApi.remove,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.vehicles });
      toast.success("Véhicule supprimé.");
    },
    onError: reportError,
  });

  function confirmRemove(vehicle: Vehicle) {
    const name = `${vehicle.brand ?? ""} ${vehicle.model ?? ""}`.trim();
    if (window.confirm(`Supprimer le véhicule ${name} (${vehicle.registration}) ?`)) {
      remove.mutate(vehicle.id);
    }
  }

  return (
    <div className="page-content">
      <PageHeader title="Véhicules" description="Gérez votre parc et consultez les disponibilités."
        action={<Button onClick={() => setEditor(null)}><Plus size={17} /> Ajouter un véhicule</Button>} />
      <div className="toolbar">
        <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Marque, modèle ou immatriculation" />
        <select className="toolbar-select" aria-label="Filtrer par statut" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Tous les statuts</option><option value="disponible">Disponible</option>
          <option value="loue">Loué</option><option value="maintenance">Maintenance</option><option value="hors_service">Hors service</option>
        </select>
        <div className="view-switch" aria-label="Mode d’affichage">
          <button className={view === "cards" ? "selected" : ""} aria-label="Vue en cartes" onClick={() => setView("cards")}><LayoutGrid size={17} /></button>
          <button className={view === "table" ? "selected" : ""} aria-label="Vue en tableau" onClick={() => setView("table")}><List size={17} /></button>
        </div>
      </div>
      {vehicles.isPending ? <LoadingState /> : vehicles.isError ? <div className="error-state">{getErrorMessage(vehicles.error)}</div> :
        vehicles.data.data.length === 0 ? <EmptyState title="Aucun véhicule ne correspond à ces critères." action={
          <Button onClick={() => setEditor(null)}><Plus size={16} /> Ajouter un véhicule</Button>
        } /> : (
          view === "cards" ? (
            <div className="vehicle-grid">
              {vehicles.data.data.map((vehicle) => (
                <article className="vehicle-card" key={vehicle.id}>
                  {vehicle.photoUrl ? <img src={`${import.meta.env.VITE_API_ORIGIN ?? "http://localhost:4000"}${vehicle.photoUrl}`} alt={`${vehicle.brand} ${vehicle.model}`} /> : <div className="vehicle-placeholder" aria-hidden="true">FM</div>}
                  <div className="vehicle-card-body">
                    <div className="vehicle-title"><div><h2>{vehicle.brand} {vehicle.model}</h2><span>{vehicle.registration ?? "Immatriculation non renseignée"}</span></div><StatusBadge value={vehicle.status} /></div>
                    <div className="vehicle-facts"><span>{vehicle.year ?? "—"}</span><span>{vehicle.fuel || "—"}</span><span>{vehicle.seats ? `${vehicle.seats} places` : "—"}</span></div>
                    <div className="vehicle-card-footer"><strong>{formatDa(vehicle.dailyRate)} <small>/ jour</small></strong><div className="row-actions"><button className="icon-button" aria-label="Modifier le véhicule" onClick={() => setEditor(vehicle)}><Pencil size={16} /></button><span title={vehicle.hasReservations ? "Impossible de supprimer un véhicule lié à une réservation." : undefined}><button className="icon-button danger-icon" aria-label={vehicle.hasReservations ? "Suppression impossible : véhicule lié à une réservation" : "Supprimer le véhicule"} disabled={vehicle.hasReservations} onClick={() => confirmRemove(vehicle)}><Trash2 size={16} /></button></span></div></div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="table-scroll"><table><thead><tr><th>Véhicule</th><th>Immatriculation</th><th>Année</th><th>Prix / jour</th><th>Statut</th><th className="actions-heading">Actions</th></tr></thead>
              <tbody>{vehicles.data.data.map((vehicle) => <tr key={vehicle.id}><td><strong>{vehicle.brand} {vehicle.model}</strong></td><td>{vehicle.registration ?? "—"}</td><td>{vehicle.year ?? "—"}</td><td>{formatDa(vehicle.dailyRate)}</td><td><StatusBadge value={vehicle.status} /></td><td className="row-actions"><button className="icon-button" aria-label="Modifier le véhicule" onClick={() => setEditor(vehicle)}><Pencil size={16} /></button><span title={vehicle.hasReservations ? "Impossible de supprimer un véhicule lié à une réservation." : undefined}><button className="icon-button danger-icon" aria-label={vehicle.hasReservations ? "Suppression impossible : véhicule lié à une réservation" : "Supprimer le véhicule"} disabled={vehicle.hasReservations} onClick={() => confirmRemove(vehicle)}><Trash2 size={16} /></button></span></td></tr>)}</tbody>
            </table></div>
          )
        )}
      {vehicles.data && <Pagination page={vehicles.data.pagination.page} totalPages={vehicles.data.pagination.totalPages} onChange={setPage} />}
      {editor !== undefined && <VehicleEditor vehicle={editor} onClose={() => setEditor(undefined)} />}
    </div>
  );
}
