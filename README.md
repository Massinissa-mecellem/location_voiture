# FM_CARE

FM_CARE est une application de gestion de location de véhicules. Le dépôt utilise un monorepo avec `server/` pour l’API Express/PostgreSQL et `client/` pour l’interface React/Vite.

## Pré-requis

- Node.js 20 ou plus récent
- PostgreSQL
- La base PostgreSQL existante `Location_voiture`

## Structure du projet

```text
client/
  index.html, vite.config.ts, tsconfig.json, tailwind.config.js, postcss.config.js
  src/
    main.tsx                       # Point d’entrée React et React Router
    app/App.tsx                    # Routes, barre latérale, React Query, notifications
    styles.css                     # Charte graphique et styles responsive
    shared/
      api.ts                       # Axios et fonctions typées d’accès à l’API
      types.ts                     # Types partagés côté interface
      components.tsx               # Boutons, formulaires, modales, états et pagination
    features/
      clients/ClientsPage.tsx      # Liste et formulaires des clients
      vehicules/VehiclesPage.tsx   # Liste, cartes et formulaires des véhicules
      reservations/
        ReservationsPage.tsx       # Tableau, filtres et formulaire de réservation
        ReservationPlanning.tsx   # Planning en matrice par véhicule et par jour
      contrats/ContractPreview.tsx # Aperçu, ouverture et téléchargement du contrat
server/
  package.json, tsconfig.json
  migrations/                       # Migrations additives du schéma PostgreSQL existant
  src/
    index.ts                       # Démarrage et arrêt propre de l’API
    app.ts                         # Express, CORS, Helmet, routes et fichiers uploadés
    config/
      env.ts                       # Lecture et validation de .env
      database.ts                  # Pool de connexions PostgreSQL (pg)
    middleware/                    # Erreurs API centralisées et route 404
    errors/app-error.ts            # Erreurs métier avec codes HTTP
    utils/                         # Validation d’ID, dates et pagination
    modules/
      auth/                         # Session sécurisée, connexion et compte initial
      journal/                      # Journal en lecture seule et bilan PDF
      clients/                     # Routes -> contrôleur -> service -> repository
      vehicules/                   # Même organisation, upload photo dans les routes
      reservations/                # Même organisation, transactions et chevauchements
      planning/                    # Endpoint groupé du planning sur une période
      contrats/contract.pdf.ts      # Génération A4 côté serveur avec PDFKit
.env.example                       # Exemple des paramètres backend
README.md                          # Installation, commandes et endpoints
```

`package.json` décrit les dépendances et scripts ; `package-lock.json` verrouille les versions installées. `node_modules/` et `dist/` sont créés localement et ne font pas partie des sources à modifier.

## Configuration et lancement de l’API

1. La base `Location_voiture` existe déjà : ne la recréez pas et ne réimportez pas le dump si les tables et données sont déjà présentes.
2. Copiez `.env.example` vers `.env`, puis remplacez `VOTRE_MOT_DE_PASSE` par le mot de passe de l’utilisateur PostgreSQL. L’URL par défaut correspond à PostgreSQL local, port `5432`, utilisateur `postgres` et base `Location_voiture`. Modifiez l’hôte, le port ou l’utilisateur s’ils diffèrent. Si le mot de passe contient des caractères spéciaux (`@`, `:`, `/`, `#`), encodez-les pour une URL ou demandez à votre administrateur une chaîne de connexion adaptée.
3. Sauvegardez la base, puis appliquez uniquement les migrations qui ne l’ont pas encore été, dans l’ordre. Ne relancez jamais une migration déjà appliquée. La migration `005_tresorerie.sql` est historique et crée l’ancien modèle de mouvements ; elle ne doit pas être rejouée sur la base FM_CARE actuelle, où `mouvements_tresorerie` a été supprimée et où les tables `versement` et `depense` existent déjà. Pour cette base, vérifiez l’état réel du schéma et appliquez uniquement `006_finance_payments.sql` après sauvegarde :

   ```powershell
   psql -U postgres -d Location_voiture -v ON_ERROR_STOP=1 -f server/migrations/006_finance_payments.sql
   ```

   `001` et `002` ajoutent les champs et règles de disponibilité. `003` ajoute les données et relations des contrats. `004` copie les anciens prix journaliers des véhicules dans `tarifications`, lie les véhicules à ces lignes, puis supprime la colonne redondante `vehicules.tarif_journalier`. Les réservations existantes conservent leur prix enregistré. Si `001`, `002` et `003` sont déjà appliquées dans votre environnement, exécutez uniquement `004`.
4. Après sauvegarde, appliquez `2026-03-activity-log-and-users.sql` une seule fois pour créer les comptes utilisateurs et le journal. Cette migration est fournie mais n’est pas exécutée automatiquement. Configurez `AUTH_SECRET` dans `.env` avec une valeur aléatoire d’au moins 32 caractères. Sous PowerShell, générez-la avec :

   ```powershell
   $bytes = New-Object byte[] 32
   $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
   $rng.GetBytes($bytes)
   [Convert]::ToBase64String($bytes)
   ```

   Copiez la valeur obtenue dans `.env` après `AUTH_SECRET=` sans la partager ni la committer.

5. Après sauvegarde et application de la migration utilisateurs/journal, appliquez `2026-03-auth-sessions.sql` une seule fois. Cette migration ajoute le stockage des sessions nécessaires à leur révocation côté serveur ; elle n’est pas exécutée automatiquement.

   Après avoir créé la table `public.agence` avec ses colonnes, appliquez aussi `2026-12-agence-singleton.sql` une seule fois. Cette contrainte réserve l’identifiant `1` à l’unique fiche agence.

   Après sauvegarde, appliquez aussi `008_reservation_datetime.sql` une seule fois. Elle ajoute les dates et heures exactes aux réservations et contrats, conserve les colonnes historiques et initialise les anciens dossiers à 09 h (heure d’Alger). Les périodes sont facturées par tranches de 24 heures commencées : une minute au-delà de 24 heures ajoute un jour. Les contrôles de chevauchement autorisent deux locations qui se touchent exactement, par exemple un retour à 09 h et un départ à 09 h.

6. Installez et démarrez l’API. Lors de la première visite, l’application propose de créer le compte administrateur initial. Les routes de gestion nécessitent ensuite une session authentifiée. Un administrateur peut gérer les comptes depuis « Utilisateurs » et configurer les informations de l’agence depuis « Paramètres de l’agence » dans la barre latérale.

   ```powershell
   npm install --prefix server
   npm run dev --prefix server
   ```

   L’API est disponible sur `http://localhost:4000`. `GET /api/health` vérifie également qu’une requête PostgreSQL fonctionne.

### Comment l’API se connecte à PostgreSQL

Le navigateur React **ne se connecte jamais directement à PostgreSQL**. Le flux est :

```text
Interface React -> requête HTTP JSON avec Axios -> API Express
  -> route -> contrôleur -> service -> repository -> pool pg -> PostgreSQL
```

`server/src/config/env.ts` lit et valide `DATABASE_URL`. `server/src/config/database.ts` crée un pool `pg`, c’est-à-dire un groupe de connexions réutilisables. Les repositories exécutent les requêtes SQL paramétrées (par exemple `WHERE client_id = $1`, avec l’identifiant transmis séparément), les services appliquent les règles métier et les transactions, et les contrôleurs renvoient le résultat JSON. Les erreurs sont converties en réponses HTTP cohérentes par `server/src/middleware/error-handler.ts`.

Pour vérifier la connexion, lancez le backend puis exécutez :

```powershell
Invoke-RestMethod http://localhost:4000/api/health
```

Une réponse `status: ok` et `database: connected` confirme que l’API a pu interroger PostgreSQL. Si le serveur refuse de démarrer, vérifiez d’abord `DATABASE_URL`, que le service PostgreSQL est démarré, que le port est correct et que l’utilisateur a accès à `Location_voiture`.

## Lancement de l’interface

Dans un autre terminal, configurez l’URL de l’API si nécessaire (`client/.env.local`, variable `VITE_API_URL=http://localhost:4000/api`, et `VITE_API_ORIGIN=http://localhost:4000`), puis lancez Vite :

```powershell
npm install --prefix client
npm run dev --prefix client
```

Ouvrez `http://localhost:5173`.

## API disponible

Toutes les listes acceptent `page` et `limit` (maximum 100).

- `GET /api/clients?q=...`, `GET /api/clients/:id`, `POST /api/clients`, `PATCH /api/clients/:id`, `DELETE /api/clients/:id`
- `GET /api/vehicules?q=...&status=...`, `GET /api/vehicules/disponibilite?debut=AAAA-MM-JJ&fin=AAAA-MM-JJ`, `GET /api/vehicules/:id`, `POST /api/vehicules`, `PATCH /api/vehicules/:id`, `DELETE /api/vehicules/:id`
- `GET /api/planning?from=AAAA-MM-JJ&to=AAAA-MM-JJ` renvoie les véhicules et leurs réservations sur la période (62 jours maximum inclus).
- `GET /api/reservations?q=...&statut=...&debut=...&fin=...&sort=date_debut&order=desc`, `GET /api/reservations/:id`, `POST /api/reservations`, `PATCH /api/reservations/:id`, `DELETE /api/reservations/:id`
- `GET /api/reservations/:id/contrat` pour les données d’aperçu et `GET /api/reservations/:id/contrat.pdf` pour afficher le PDF dans le navigateur (`?download=1` pour le télécharger).
- `GET /api/tresorerie/comptes`, `POST/PATCH/DELETE /api/tresorerie/comptes`, `GET /api/tresorerie/comptes/:id/operations`, `GET /api/tresorerie/resume`, `GET/POST /api/tresorerie/versements`, `GET/POST/PATCH/DELETE /api/tresorerie/depenses`, ainsi que les routes CRUD `familles` et `tiers`. Les soldes sont calculés en SQL à partir du solde initial, des versements et des dépenses. Les avances et acomptes de réservation sont enregistrés automatiquement dans `versement`.
- La migration `006_finance_payments.sql` ajoute les liens entre versements, contrats et réservations. Elle doit être appliquée après les migrations précédentes avant d’utiliser les nouvelles routes. Elle n’importe ni ne modifie les versements historiques.
- `POST /api/auth/bootstrap` crée le premier compte administrateur seulement si aucun utilisateur n’existe. `POST /api/auth/login`, `POST /api/auth/logout` et `GET /api/auth/me` gèrent la session HttpOnly.
- `POST /api/auth/users` permet à un administrateur connecté de créer un utilisateur avec un rôle.
- `GET /api/agence` et `PUT /api/agence` permettent à un administrateur connecté de lire et modifier la fiche unique de l’agence.
- `GET /api/journal` accepte les filtres `from`, `to`, `userId`, `module`, `action` et `q`, avec pagination côté serveur. `GET /api/journal/export.pdf` produit le bilan PDF des filtres appliqués, limité à 5 000 lignes.
- Aucun endpoint de transfert entre comptes n’existait. Sans table de mouvements, les transferts ne sont pas représentables comme une opération liée ; il faudrait une table dédiée ou deux écritures atomiques avec une référence commune.

Les routes de création et modification attendent les champs en camelCase. Les photos de véhicules sont envoyées en multipart sous le champ `photo`, avec les autres champs du véhicule. Les fichiers JPEG, PNG et WebP sont limités à 5 Mo et accessibles sous `/uploads`. Le contrat A4 est produit côté serveur avec PDFKit pour garder une mise en page uniforme entre navigateurs.

Le prix journalier de référence est `tarifications.tarif_par_jours`, associé au véhicule par `vehicules.tarif_id`. Le formulaire Véhicules crée ou met à jour cette ligne tarifaire ; une modification de tarif partagé crée une ligne distincte pour le véhicule modifié. À la création, une réservation copie le prix journalier lié dans `reservations.tarif_par_jour` et calcule son total côté serveur ; les réservations existantes gardent leur prix historique. Le contrat recalcule son total côté serveur à partir de la tarification sélectionnée et conserve une copie des montants appliqués.

La disponibilité et les chevauchements utilisent les périodes semi-ouvertes `[date de début, date de fin)` et ne considèrent que les réservations `en_attente`, `confirmee` ou `en_cours`. Les écritures de réservation verrouillent le véhicule dans une transaction PostgreSQL et conservent le tarif enregistré sur chaque réservation, même si le tarif du véhicule change. Le statut affiché `loue` est calculé si une réservation `en_cours` a commencé selon le jour d’Alger ; il reste ainsi loué en cas de retard et ne passe jamais à loué pour une réservation future. `maintenance` et `hors_service` demeurent des états manuels et excluent le véhicule des disponibilités. Un véhicule associé à une réservation, même passée ou annulée, ne peut pas être supprimé ; l’API répond HTTP 409.

## Vérification de l’API

Dans un second terminal, après avoir lancé le serveur et configuré la même base :

```powershell
npm run typecheck --prefix server
npm run build --prefix server
npm run typecheck --prefix client
npm run build --prefix client
Invoke-RestMethod http://localhost:4000/api/health
```

Exemple de création d’un client :

```powershell
$client = @{
  firstName = "Samira"
  lastName = "Martin"
  phone = "0601020304"
  email = "samira@example.fr"
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/clients `
  -ContentType "application/json" -Body $client
```
