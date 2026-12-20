BEGIN;

ALTER TABLE public.client
  ALTER COLUMN telephone TYPE varchar(30)
  USING telephone::text;

ALTER TABLE public.client
  ADD COLUMN IF NOT EXISTS date_naissance date,
  ADD COLUMN IF NOT EXISTS prenom_client varchar(100),
  ADD COLUMN IF NOT EXISTS numero_piece_identite varchar(100),
  ADD COLUMN IF NOT EXISTS numero_permis varchar(100),
  ADD COLUMN IF NOT EXISTS date_expiration_permis date;

ALTER TABLE public.vehicules
  ADD COLUMN IF NOT EXISTS immatriculation varchar(30),
  ADD COLUMN IF NOT EXISTS annee smallint,
  ADD COLUMN IF NOT EXISTS couleur varchar(50),
  ADD COLUMN IF NOT EXISTS nombre_places smallint,
  ADD COLUMN IF NOT EXISTS kilometrage integer,
  ADD COLUMN IF NOT EXISTS tarif_journalier numeric(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS statut varchar(20) NOT NULL DEFAULT 'disponible';

ALTER TABLE public.reservations
  ADD COLUMN IF NOT EXISTS statut varchar(20) NOT NULL DEFAULT 'confirmee',
  ADD COLUMN IF NOT EXISTS acompte numeric(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS caution numeric(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS kilometrage_depart integer,
  ADD COLUMN IF NOT EXISTS carburant_depart text,
  ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.vehicules
  DROP CONSTRAINT IF EXISTS vehicules_marque_key,
  DROP CONSTRAINT IF EXISTS vehicules_model_key;

UPDATE public.reservations
SET numero = 'RES-' || lpad(reserv_id::text, 6, '0')
WHERE numero IS NULL OR btrim(numero) = '';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.reservations
    WHERE date_fin <= date_debut
  ) THEN
    RAISE EXCEPTION 'Migration interrompue : certaines réservations ont une date de fin antérieure ou égale à leur date de début.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.reservations
    WHERE client_id IS NULL OR vehicule_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Migration interrompue : chaque réservation doit déjà être liée à un client et à un véhicule.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.reservations r
    LEFT JOIN public.client c ON c.client_id = r.client_id
    LEFT JOIN public.vehicules v ON v.vehicule_id = r.vehicule_id
    WHERE c.client_id IS NULL OR v.vehicule_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Migration interrompue : des réservations référencent un client ou un véhicule inexistant.';
  END IF;
END $$;

ALTER TABLE public.reservations
  ALTER COLUMN numero SET NOT NULL,
  ALTER COLUMN client_id SET NOT NULL,
  ALTER COLUMN vehicule_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.reservations'::regclass AND conname = 'reservations_client_id_fkey'
  ) THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_client_id_fkey
      FOREIGN KEY (client_id) REFERENCES public.client(client_id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.reservations'::regclass AND conname = 'reservations_vehicule_id_fkey'
  ) THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_vehicule_id_fkey
      FOREIGN KEY (vehicule_id) REFERENCES public.vehicules(vehicule_id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.reservations'::regclass AND conname = 'reservations_dates_valides_check'
  ) THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_dates_valides_check CHECK (date_fin > date_debut);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.reservations'::regclass AND conname = 'reservations_statut_check'
  ) THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_statut_check
      CHECK (statut IN ('en_attente', 'confirmee', 'en_cours', 'terminee', 'annulee'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.vehicules'::regclass AND conname = 'vehicules_statut_check'
  ) THEN
    ALTER TABLE public.vehicules
      ADD CONSTRAINT vehicules_statut_check
      CHECK (statut IN ('disponible', 'loue', 'maintenance', 'hors_service'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.reservations'::regclass AND conname = 'reservations_montants_positifs_check'
  ) THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_montants_positifs_check
      CHECK (COALESCE(tarif_par_jour, 0) >= 0
        AND COALESCE(montant_total, 0) >= 0
        AND acompte >= 0
        AND caution >= 0);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.vehicules'::regclass AND conname = 'vehicules_donnees_valides_check'
  ) THEN
    ALTER TABLE public.vehicules
      ADD CONSTRAINT vehicules_donnees_valides_check
      CHECK (
        tarif_journalier >= 0
        AND (annee IS NULL OR annee BETWEEN 1900 AND 2100)
        AND (nombre_places IS NULL OR nombre_places > 0)
        AND (kilometrage IS NULL OR kilometrage >= 0)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.reservations'::regclass AND conname = 'reservations_kilometrage_depart_check'
  ) THEN
    ALTER TABLE public.reservations
      ADD CONSTRAINT reservations_kilometrage_depart_check
      CHECK (kilometrage_depart IS NULL OR kilometrage_depart >= 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS vehicules_immatriculation_unique
  ON public.vehicules (lower(immatriculation))
  WHERE immatriculation IS NOT NULL AND btrim(immatriculation) <> '';

CREATE INDEX IF NOT EXISTS reservations_vehicule_dates_idx
  ON public.reservations (vehicule_id, date_debut, date_fin)
  WHERE statut <> 'annulee';

CREATE INDEX IF NOT EXISTS reservations_client_id_idx
  ON public.reservations (client_id);

COMMIT;
