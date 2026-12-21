import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Save } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { agencyApi, type AgencySettingsInput } from "../../shared/api";
import { Button, FormField, getErrorMessage, LoadingState, PageHeader, reportError } from "../../shared/components";

const emptyAgency: AgencySettingsInput = {
  name: "",
  address: "",
  location: "",
  phone: "",
  email: "",
  nif: "",
  nis: "",
  articleNumber: "",
  registerNumber: "",
  nin: "",
};

const agencyQueryKey = ["agence"] as const;

export function AgencySettingsPage() {
  const queryClient = useQueryClient();
  const agency = useQuery({ queryKey: agencyQueryKey, queryFn: agencyApi.get });
  const form = useForm<AgencySettingsInput>({ defaultValues: emptyAgency });

  useEffect(() => {
    if (!agency.data) return;
    form.reset({
      name: agency.data.name,
      address: agency.data.address ?? "",
      location: agency.data.location ?? "",
      phone: agency.data.phone ?? "",
      email: agency.data.email ?? "",
      nif: agency.data.nif ?? "",
      nis: agency.data.nis ?? "",
      articleNumber: agency.data.articleNumber ?? "",
      registerNumber: agency.data.registerNumber ?? "",
      nin: agency.data.nin ?? "",
    });
  }, [agency.data, form]);

  const save = useMutation({
    mutationFn: agencyApi.save,
    onSuccess: async (saved) => {
      form.reset({
        name: saved.name,
        address: saved.address ?? "",
        location: saved.location ?? "",
        phone: saved.phone ?? "",
        email: saved.email ?? "",
        nif: saved.nif ?? "",
        nis: saved.nis ?? "",
        articleNumber: saved.articleNumber ?? "",
        registerNumber: saved.registerNumber ?? "",
        nin: saved.nin ?? "",
      });
      toast.success("Informations de l’agence enregistrées.");
      await queryClient.invalidateQueries({ queryKey: agencyQueryKey });
    },
    onError: reportError,
  });

  if (agency.isPending) return <LoadingState />;
  if (agency.isError) return <div className="page-content"><p className="error-state">{getErrorMessage(agency.error)}</p></div>;

  return (
    <div className="page-content agency-settings-page">
      <PageHeader
        title="Paramètres de l’agence"
        description="Configurez les coordonnées et identifiants légaux affichés sur les contrats."
      />
      <form className="agency-settings-card" onSubmit={form.handleSubmit((values) => save.mutate(values))}>
        <section className="agency-settings-section" aria-labelledby="agency-contact-title">
          <div className="agency-settings-section-heading">
            <span className="agency-settings-icon"><Building2 size={18} /></span>
            <div><h2 id="agency-contact-title">Coordonnées de l’agence</h2><p>Ces informations apparaissent dans l’application et les contrats.</p></div>
          </div>
          <div className="agency-settings-grid">
            <FormField label="Nom de l’agence">
              <input required maxLength={150} autoComplete="organization" {...form.register("name")} />
            </FormField>
            <FormField label="Téléphone">
              <input maxLength={30} type="tel" autoComplete="tel" {...form.register("phone")} />
            </FormField>
            <FormField label="Courriel">
              <input maxLength={254} type="email" autoComplete="email" {...form.register("email")} />
            </FormField>
            <FormField label="Localisation">
              <input maxLength={255} {...form.register("location")} />
            </FormField>
            <FormField label="Adresse" className="agency-settings-wide">
              <textarea rows={2} maxLength={1000} autoComplete="street-address" {...form.register("address")} />
            </FormField>
          </div>
        </section>

        <section className="agency-settings-section" aria-labelledby="agency-legal-title">
          <div className="agency-settings-section-heading">
            <div><h2 id="agency-legal-title">Identifiants légaux</h2><p>Les numéros sont conservés comme texte pour préserver les zéros initiaux.</p></div>
          </div>
          <div className="agency-settings-grid">
            <FormField label="N.I.F"><input maxLength={50} {...form.register("nif")} /></FormField>
            <FormField label="N.I.S"><input maxLength={50} {...form.register("nis")} /></FormField>
            <FormField label="Numéro d’article"><input maxLength={50} {...form.register("articleNumber")} /></FormField>
            <FormField label="Numéro du registre de commerce"><input maxLength={100} {...form.register("registerNumber")} /></FormField>
            <FormField label="N.I.N"><input maxLength={50} {...form.register("nin")} /></FormField>
          </div>
        </section>

        <div className="agency-settings-actions">
          <span>{agency.data ? "Fiche agence existante : les modifications mettront à jour cette fiche." : "La première sauvegarde créera la fiche unique de l’agence."}</span>
          <Button type="submit" busy={save.isPending}><Save size={15} /> Enregistrer les paramètres</Button>
        </div>
      </form>
    </div>
  );
}
