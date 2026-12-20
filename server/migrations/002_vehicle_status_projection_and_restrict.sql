BEGIN;

UPDATE public.vehicules
SET statut = 'disponible'
WHERE statut = 'loue';

ALTER TABLE public.vehicules
  DROP CONSTRAINT IF EXISTS vehicules_statut_check;

ALTER TABLE public.vehicules
  ADD CONSTRAINT vehicules_statut_check
  CHECK (statut IN ('disponible', 'maintenance', 'hors_service'));

ALTER TABLE public.reservations
  DROP CONSTRAINT IF EXISTS reservations_vehicule_id_fkey;

ALTER TABLE public.reservations
  ADD CONSTRAINT reservations_vehicule_id_fkey
  FOREIGN KEY (vehicule_id)
  REFERENCES public.vehicules(vehicule_id)
  ON DELETE RESTRICT;

DROP INDEX IF EXISTS public.reservations_vehicule_dates_idx;

CREATE INDEX reservations_vehicule_dates_idx
  ON public.reservations (vehicule_id, date_debut, date_fin)
  WHERE statut IN ('en_attente', 'confirmee', 'en_cours');

COMMIT;
