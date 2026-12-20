BEGIN;

DO $migration$
DECLARE
  vehicle_row record;
  new_tariff_id integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'vehicules'
      AND column_name = 'tarif_journalier'
  ) THEN
    RAISE EXCEPTION 'Migration interrompue : la colonne vehicules.tarif_journalier est absente.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tarifications
    WHERE tarif_par_jours IS NULL OR tarif_par_jours < 0
  ) THEN
    RAISE EXCEPTION 'Migration interrompue : corrigez les tarifs journaliers nuls ou négatifs avant la migration.';
  END IF;

  FOR vehicle_row IN
    SELECT vehicule_id, tarif_journalier
    FROM public.vehicules
    WHERE tarif_id IS NULL
    ORDER BY vehicule_id
  LOOP
    INSERT INTO public.tarifications (
      tarif_par_jours, caution, suppliment, timber, tva, statut
    )
    VALUES (
      vehicle_row.tarif_journalier, 0, 0, 0, 0, 'actif'
    )
    RETURNING id_tarif INTO new_tariff_id;

    UPDATE public.vehicules
    SET tarif_id = new_tariff_id
    WHERE vehicule_id = vehicle_row.vehicule_id;
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.vehicules WHERE tarif_id IS NULL) THEN
    RAISE EXCEPTION 'Migration interrompue : au moins un véhicule reste sans tarification.';
  END IF;
END
$migration$;

ALTER TABLE public.tarifications
  ALTER COLUMN tarif_par_jours SET NOT NULL;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.tarifications'::regclass
      AND conname = 'tarifications_tarif_par_jours_check'
  ) THEN
    ALTER TABLE public.tarifications
      ADD CONSTRAINT tarifications_tarif_par_jours_check
      CHECK (tarif_par_jours >= 0);
  END IF;
END
$migration$;

ALTER TABLE public.vehicules
  ALTER COLUMN tarif_id SET NOT NULL,
  DROP CONSTRAINT IF EXISTS vehicules_donnees_valides_check,
  ADD CONSTRAINT vehicules_donnees_valides_check
    CHECK (
      (annee IS NULL OR annee BETWEEN 1900 AND 2100)
      AND (nombre_places IS NULL OR nombre_places > 0)
      AND (kilometrage IS NULL OR kilometrage >= 0)
    ),
  DROP COLUMN tarif_journalier;

COMMIT;
