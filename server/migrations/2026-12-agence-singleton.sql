ALTER TABLE public.agence
  ADD CONSTRAINT agence_singleton_id_check CHECK (id_agence = 1);
