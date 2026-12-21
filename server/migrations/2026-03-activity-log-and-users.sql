CREATE TABLE utilisateurs (
  user_id SERIAL PRIMARY KEY,
  nom VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  mot_de_passe_hash TEXT NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'gestionnaire'
    CHECK (role IN ('administrateur', 'gestionnaire')),
  actif BOOLEAN NOT NULL DEFAULT TRUE,
  date_c TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  date_mod TIMESTAMPTZ
);

CREATE TABLE journal_activite (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES utilisateurs(user_id) ON DELETE SET NULL,
  user_nom VARCHAR(120) NOT NULL,
  action VARCHAR(20) NOT NULL
    CHECK (action IN ('creation', 'modification', 'suppression', 'connexion', 'deconnexion', 'impression', 'export')),
  module VARCHAR(40) NOT NULL,
  entite_id VARCHAR(100),
  entite_libelle VARCHAR(240) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  adresse_ip INET,
  date_action TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX journal_activite_date_action_idx ON journal_activite (date_action DESC);
CREATE INDEX journal_activite_user_id_idx ON journal_activite (user_id);
CREATE INDEX journal_activite_module_idx ON journal_activite (module);
