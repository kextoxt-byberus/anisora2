# ANISORA Backend

## Setup

```bash
cd backend
npm install
npm start       # prod
npm run dev     # dev (hot reload)
```

Accessible sur `http://localhost:3000`.  
Le frontend est servi statiquement depuis le dossier parent.

## Variables d'environnement

| Variable         | Défaut                  | Description                                    |
|------------------|-------------------------|------------------------------------------------|
| `PORT`           | `3000`                  | Port d'écoute                                  |
| `SESSION_SECRET` | UUID aléatoire au boot  | **Définir en prod** sinon les sessions expirent au redémarrage |
| `NODE_ENV`       | —                       | Mettre `production` pour activer `secure` sur le cookie (HTTPS obligatoire) |

## En production (exemple systemd)

```ini
[Service]
Environment=NODE_ENV=production
Environment=SESSION_SECRET=CHANGE_MOI_PAR_UNE_VRAIE_VALEUR_LONGUE
Environment=PORT=3000
ExecStart=/usr/bin/node /srv/anisora/backend/server.js
```

## Données

Stockées dans `backend/data/watchlists.json` — un objet `{ sessionId: { mal_id: {...} } }`.  
Sauvegarde/restauration : copier ce fichier suffit.

## Cache Jikan (réduction des appels API externes)

Le frontend ne parle **jamais** directement à `api.jikan.moe`. Tous les
appels passent par ce backend (`/api/anime/...`), qui les proxy via
`jikan.js` avec un cache mémoire partagé entre tous les visiteurs :

| Donnée                     | Fraîcheur cache (TTL) | Cache navigateur |
|-----------------------------|------------------------|------------------|
| Tendances / accueil (`top`) | 15 min                 | 10 min           |
| Saison en cours              | 30 min                 | 15 min           |
| Recherche / catalogue        | 10 min                 | 5 min            |
| Fiche détail anime           | 1h                     | 30 min           |
| Liste d'épisodes             | 1h                     | 30 min           |

Conséquence concrète : que 1, 50 ou 500 utilisateurs ouvrent la page
d'accueil **en même temps**, le nombre d'appels sortants vers Jikan reste
le même — au pire 3 appels au tout premier démarrage du serveur (déjà
couvert par le préchauffage automatique), puis quasiment 0 tant que le
cache est valide. Les requêtes concurrentes pour une même donnée non
encore en cache sont fusionnées en un seul appel réel ("coalescing").

Si Jikan est temporairement indisponible, le cache sert la dernière
version connue (jusqu'à 6h) plutôt que de renvoyer une erreur à
l'utilisateur.

⚠️ Le cache est en mémoire (pas persisté) : il se reconstruit à chaque
redémarrage du serveur, mais grâce au préchauffage automatique
(`warmHomeCache`) ça reste invisible pour les visiteurs.

## Rate limiting

Le rate limit ne s'applique qu'aux routes `/api/*` (300 req/min/IP en
lecture, 40 req/min/IP en écriture sur la watchlist) — les fichiers
statiques (html/css/js/images) n'y sont pas soumis, pour éviter de
bloquer des visiteurs légitimes derrière une IP partagée (réseau
d'entreprise, CGNAT…) lors de pics de fréquentation.

