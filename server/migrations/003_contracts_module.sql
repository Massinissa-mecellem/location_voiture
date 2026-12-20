BEGIN;

ALTER TABLE public.contrats
  ADD COLUMN IF NOT EXISTS date_creation timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS montant_total numeric(10, 2),
  ADD COLUMN IF NOT EXISTS tarification_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS statut varchar(20) NOT NULL DEFAULT 'actif',
  ADD COLUMN IF NOT EXISTS reserv_id integer,
  ADD COLUMN IF NOT EXISTS km_retour numeric(10, 2);

ALTER TABLE public.contrats
  ALTER COLUMN date_depart SET NOT NULL,
  ALTER COLUMN date_retour SET NOT NULL,
  ALTER COLUMN km_depart SET NOT NULL,
  ALTER COLUMN km_autorise SET DEFAULT 0,
  ALTER COLUMN km_autorise SET NOT NULL,
  ALTER COLUMN client_id SET NOT NULL,
  ALTER COLUMN vehicule_id SET NOT NULL,
  ALTER COLUMN id_tarif SET NOT NULL,
  ALTER COLUMN montant_total SET NOT NULL,
  ALTER COLUMN tarification_snapshot SET NOT NULL,
  ADD CONSTRAINT contrats_dates_valides_check
    CHECK (date_retour > date_depart),
  ADD CONSTRAINT contrats_kilometrages_valides_check
    CHECK (
      km_depart >= 0
      AND km_autorise >= 0
      AND (km_retour IS NULL OR km_retour >= km_depart)
      AND (km_prochain IS NULL OR km_prochain >= 0)
      AND (km_plus IS NULL OR km_plus >= 0)
    ),
  ADD CONSTRAINT contrats_montant_positif_check
    CHECK (montant_total >= 0),
  ADD CONSTRAINT contrats_statut_check
    CHECK (statut IN ('brouillon', 'actif', 'annule', 'termine')),
  ADD CONSTRAINT contrats_client_id_fkey
    FOREIGN KEY (client_id) REFERENCES public.client(client_id) ON DELETE RESTRICT,
  ADD CONSTRAINT contrats_vehicule_id_fkey
    FOREIGN KEY (vehicule_id) REFERENCES public.vehicules(vehicule_id) ON DELETE RESTRICT,
  ADD CONSTRAINT contrats_id_tarif_fkey
    FOREIGN KEY (id_tarif) REFERENCES public.tarifications(id_tarif) ON DELETE RESTRICT,
  ADD CONSTRAINT contrats_reserv_id_fkey
    FOREIGN KEY (reserv_id) REFERENCES public.reservations(reserv_id) ON DELETE SET NULL;

ALTER TABLE public.vehicules
  ADD CONSTRAINT vehicules_tarif_id_fkey
    FOREIGN KEY (tarif_id) REFERENCES public.tarifications(id_tarif) ON DELETE RESTRICT;

CREATE UNIQUE INDEX contrats_reserv_id_unique
  ON public.contrats (reserv_id)
  WHERE reserv_id IS NOT NULL;

CREATE INDEX contrats_date_creation_idx
  ON public.contrats (date_creation);

CREATE INDEX contrats_vehicule_dates_idx
  ON public.contrats (vehicule_id, date_depart, date_retour)
  WHERE statut = 'actif';

COMMIT;
