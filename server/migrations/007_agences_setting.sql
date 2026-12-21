CREATE TABLE agence (
  id_agence SERIAL PRIMARY KEY,
  nom_agence varchar(150) NOT NULL,
  adresse text,
  localisation varchar(255),
  telephone varchar(30),
  email varchar(254),
  nif varchar(50),
  nis varchar(50),
  numero_article varchar(50),
  numero_registre varchar(100),
  nin varchar(50),
  updated_at timestamptz NOT NULL DEFAULT now()
);