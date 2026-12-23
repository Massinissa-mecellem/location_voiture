BEGIN;

ALTER TABLE public.reservations
  ADD COLUMN date_heure_depart timestamptz,
  ADD COLUMN date_heure_retour timestamptz;

UPDATE public.reservations
SET date_heure_depart = (date_debut::timestamp + TIME '09:00') AT TIME ZONE 'Africa/Algiers',
    date_heure_retour = (date_fin::timestamp + TIME '09:00') AT TIME ZONE 'Africa/Algiers';

ALTER TABLE public.reservations
  ALTER COLUMN date_heure_depart SET NOT NULL,
  ALTER COLUMN date_heure_retour SET NOT NULL,
  DROP CONSTRAINT reservations_dates_valides_check,
  ADD CONSTRAINT reservations_periode_valide_check
    CHECK (date_heure_retour > date_heure_depart);

ALTER TABLE public.contrats
  ADD COLUMN date_heure_depart timestamptz,
  ADD COLUMN date_heure_retour timestamptz;

UPDATE public.contrats
SET date_heure_depart = (date_depart::timestamp + TIME '09:00') AT TIME ZONE 'Africa/Algiers',
    date_heure_retour = (date_retour::timestamp + TIME '09:00') AT TIME ZONE 'Africa/Algiers';

UPDATE public.contrats c
SET date_heure_depart = r.date_heure_depart,
    date_heure_retour = r.date_heure_retour
FROM public.reservations r
WHERE c.reserv_id = r.reserv_id;

ALTER TABLE public.contrats
  ALTER COLUMN date_heure_depart SET NOT NULL,
  ALTER COLUMN date_heure_retour SET NOT NULL,
  DROP CONSTRAINT contrats_dates_valides_check,
  ADD CONSTRAINT contrats_periode_valide_check
    CHECK (date_heure_retour > date_heure_depart);

CREATE INDEX reservations_vehicule_datetime_active_idx
  ON public.reservations (vehicule_id, date_heure_depart, date_heure_retour)
  WHERE statut IN ('en_attente', 'confirmee', 'en_cours');

CREATE INDEX contrats_vehicule_datetime_active_idx
  ON public.contrats (vehicule_id, date_heure_depart, date_heure_retour)
  WHERE statut = 'actif';

COMMIT;
