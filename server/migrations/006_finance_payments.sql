BEGIN;

DROP INDEX IF EXISTS public.comptes_tresorerie_single_account_idx;

ALTER TABLE public.versement
  ADD COLUMN contrat_id integer
    REFERENCES public.contrats(id_contrat) ON DELETE RESTRICT,
  ADD COLUMN reservation_id integer
    REFERENCES public.reservations(reserv_id) ON DELETE RESTRICT,
  ADD COLUMN type_versement varchar(20),
  ADD COLUMN sens varchar(10) NOT NULL DEFAULT 'entree'
    CHECK (sens IN ('entree', 'sortie'));

ALTER TABLE public.versement
  ADD CONSTRAINT versement_type_check
    CHECK (type_versement IS NULL OR type_versement IN ('avance', 'complement', 'solde', 'autre')),
  ADD CONSTRAINT versement_lien_unique_check
    CHECK (contrat_id IS NULL OR reservation_id IS NULL);

CREATE INDEX versement_contrat_date_idx
  ON public.versement (contrat_id, date_v DESC)
  WHERE contrat_id IS NOT NULL;

CREATE INDEX versement_reservation_date_idx
  ON public.versement (reservation_id, date_v DESC)
  WHERE reservation_id IS NOT NULL;

CREATE INDEX versement_compte_date_idx
  ON public.versement (compte_id, date_v DESC);

CREATE INDEX depense_compte_date_idx
  ON public.depense (compte_id, date_depense DESC);

CREATE INDEX depense_date_idx
  ON public.depense (date_depense DESC);

COMMIT;
