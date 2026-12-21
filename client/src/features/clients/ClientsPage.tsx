import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { clientsApi, queryKeys } from "../../shared/api";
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
} from "../../shared/components";
import type { Client } from "../../shared/types";
import { toast } from "sonner";
import { formatDateFr } from "../../shared/formatters";

const clientSchema = z.object({
  firstName: z.string().trim().min(1, "Le prénom est obligatoire.").max(100),
  lastName: z.string().trim().min(1, "Le nom est obligatoire.").max(100),
  birthDate: z.string().optional(),
  phone: z.string().trim().min(1, "Le téléphone est obligatoire.").max(30),
  email: z.union([z.literal(""), z.string().email("Adresse courriel invalide.")]),
  address: z.string().max(500),
  city: z.string().max(100),
  identityDocumentNumber: z.string().max(100),
  drivingLicenseNumber: z.string().max(100),
  drivingLicenseExpiry: z.string().optional(),
});
type ClientForm = z.infer<typeof clientSchema>;

const blankClient: ClientForm = {
  firstName: "",
  lastName: "",
  birthDate: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  identityDocumentNumber: "",
  drivingLicenseNumber: "",
  drivingLicenseExpiry: "",
};

export function ClientEditor({
  client,
  onClose,
  onCreated,
  initialName,
  successMessage,
}: {
  client: Client | null;
  onClose: () => void;
  onCreated?: (client: Client) => void;
  initialName?: string;
  successMessage?: string;
}) {
  const queryClient = useQueryClient();
  const nameParts = initialName?.trim().split(/\s+/).filter(Boolean) ?? [];
  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    defaultValues: client
      ? {
          firstName: client.firstName ?? "",
          lastName: client.lastName,
          birthDate: client.birthDate ?? "",
          phone: client.phone ?? "",
          email: client.email ?? "",
          address: client.address ?? "",
          city: client.city ?? "",
          identityDocumentNumber: client.identityDocumentNumber ?? "",
          drivingLicenseNumber: client.drivingLicenseNumber ?? "",
          drivingLicenseExpiry: client.drivingLicenseExpiry ?? "",
        }
      : {
          ...blankClient,
          firstName: nameParts[0] ?? "",
          lastName: nameParts.slice(1).join(" "),
        },
  });
  const save = useMutation({
    mutationFn: (values: ClientForm) => {
      const input = {
        ...values,
        birthDate: values.birthDate || null,
        email: values.email || null,
        address: values.address || null,
        city: values.city || null,
        identityDocumentNumber: values.identityDocumentNumber || null,
        drivingLicenseNumber: values.drivingLicenseNumber || null,
        drivingLicenseExpiry: values.drivingLicenseExpiry || null,
      };
      return client ? clientsApi.update(client.id, input) : clientsApi.create(input);
    },
    onSuccess: async (savedClient) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.clients });
      toast.success(client ? "Client modifié." : successMessage ?? "Client ajouté.");
      if (!client) onCreated?.(savedClient);
      onClose();
    },
    onError: reportError,
  });

  return (
    <Modal title={client ? "Modifier le client" : "Nouveau client"} onClose={onClose}>
      <form className="form-grid" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
        <FormField label="Prénom" error={form.formState.errors.firstName?.message}>
          <input autoFocus {...form.register("firstName")} />
        </FormField>
        <FormField label="Nom" error={form.formState.errors.lastName?.message}>
          <input {...form.register("lastName")} />
        </FormField>
        <FormField label="Date de naissance">
          <input type="date" {...form.register("birthDate")} />
        </FormField>
        <FormField label="Téléphone" error={form.formState.errors.phone?.message}>
          <input type="tel" {...form.register("phone")} />
        </FormField>
        <FormField label="Courriel" error={form.formState.errors.email?.message}>
          <input type="email" {...form.register("email")} />
        </FormField>
        <FormField label="Ville">
          <input {...form.register("city")} />
        </FormField>
        <FormField label="Adresse" className="form-span">
          <input {...form.register("address")} />
        </FormField>
        <FormField label="N° de pièce d’identité">
          <input {...form.register("identityDocumentNumber")} />
        </FormField>
        <FormField label="N° de permis">
          <input {...form.register("drivingLicenseNumber")} />
        </FormField>
        <FormField label="Expiration du permis">
          <input type="date" {...form.register("drivingLicenseExpiry")} />
        </FormField>
        <div className="form-actions form-span">
          <Button type="button" variant="secondary" onClick={onClose}>Annuler</Button>
          <Button type="submit" busy={save.isPending}>Enregistrer</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ClientsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<Client | null | undefined>();
  const queryClient = useQueryClient();
  const clients = useQuery({
    queryKey: [...queryKeys.clients, search, page],
    queryFn: () => clientsApi.list({ q: search || undefined, page, limit: 10 }),
  });
  const remove = useMutation({
    mutationFn: clientsApi.remove,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.clients });
      toast.success("Client supprimé.");
    },
    onError: reportError,
  });

  function confirmRemove(client: Client) {
    if (window.confirm(`Supprimer le client ${client.firstName ?? ""} ${client.lastName} ?`)) {
      remove.mutate(client.id);
    }
  }

  return (
    <div className="page-content">
      <PageHeader
        title="Clients"
        description="Retrouvez les dossiers et coordonnées de vos clients."
        action={<Button onClick={() => setEditor(null)}><Plus size={17} /> Ajouter un client</Button>}
      />
      <div className="toolbar">
        <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Rechercher un client" />
        {clients.data && <span className="result-count">{clients.data.pagination.total} client(s)</span>}
      </div>
      {clients.isPending ? <LoadingState /> : clients.isError ? (
        <div className="error-state">{getErrorMessage(clients.error)}</div>
      ) : clients.data.data.length === 0 ? (
        <EmptyState title={search ? "Aucun client ne correspond à cette recherche." : "Aucun client pour le moment."} action={
          !search && <Button onClick={() => setEditor(null)}><Plus size={16} /> Ajouter un client</Button>
        } />
      ) : (
        <div className="table-scroll">
          <table>
            <thead><tr><th>Client</th><th>Naissance</th><th>Téléphone</th><th>Courriel</th><th>Adresse</th><th>Pièce d’identité</th><th>Permis / expiration</th><th className="actions-heading">Actions</th></tr></thead>
            <tbody>{clients.data.data.map((client) => (
              <tr key={client.id}>
                <td><strong>{client.firstName} {client.lastName}</strong></td>
                <td>{formatDateFr(client.birthDate)}</td>
                <td>{client.phone || "—"}</td>
                <td>{client.email || "—"}</td>
                <td>{[client.address, client.city].filter(Boolean).join(", ") || "—"}</td>
                <td>{client.identityDocumentNumber || "—"}</td>
                <td>{client.drivingLicenseNumber || "—"}<small className="table-subtext">{formatDateFr(client.drivingLicenseExpiry)}</small></td>
                <td className="row-actions">
                  <button className="icon-button" aria-label="Modifier le client" onClick={() => setEditor(client)}><Pencil size={16} /></button>
                  <button className="icon-button danger-icon" aria-label="Supprimer le client" onClick={() => confirmRemove(client)} disabled={remove.isPending}><Trash2 size={16} /></button>
                </td>
              </tr>
            ))}</tbody>
          </table>
          <Pagination page={clients.data.pagination.page} totalPages={clients.data.pagination.totalPages} onChange={setPage} />
        </div>
      )}
      {editor !== undefined && <ClientEditor client={editor} onClose={() => setEditor(undefined)} />}
    </div>
  );
}
