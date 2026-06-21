/* ===================================================================
   ANISORA — API client
   BUG CORRIGÉ : avant, ce fichier appelait directement l'API publique
   Jikan (api.jikan.moe) depuis le navigateur de CHAQUE visiteur. Avec
   plusieurs dizaines d'utilisateurs simultanés, ça multipliait des
   appels externes redondants (les mêmes tendances / la même fiche pour
   tout le monde) et risquait de cogner la limite publique de Jikan.

   Maintenant, le navigateur parle uniquement à NOTRE backend
   (/api/anime/...), qui lui-même proxy et cache les réponses de Jikan
   en mémoire et les partage entre tous les visiteurs (voir
   backend/jikan.js). Plus besoin de throttle ni de file d'attente
   côté client : notre propre serveur n'est pas rate-limité comme
   l'était l'API publique.
=================================================================== */

const API_BASE = "/api/anime";

async function getJSON(path) {
  try {
    const r = await fetch(`${API_BASE}${path}`);
    if (!r.ok) throw new Error(`HTTP ${r.status} on ${path}`);
    const json = await r.json();
    return json.data ?? null;
  } catch (err) {
    console.warn("API error:", err);
    return null;
  }
}

const Api = {
  topAnime(limit = 12, filter = "bypopularity") {
    return getJSON(`/top?filter=${filter}&limit=${limit}`);
  },
  seasonNow(limit = 12) {
    return getJSON(`/season-now?limit=${limit}`);
  },
  airing(limit = 10) {
    return getJSON(`/top?filter=airing&limit=${limit}`);
  },
  planning() {
    return getJSON(`/planning`);
  },
  search({ q = "", genres = "", orderBy = "popularity", page = 1, limit = 20 } = {}) {
    /* BUG CORRIGÉ : sur Jikan/MAL, le champ "popularity" est un RANG
       (1 = le plus populaire). Trier en "desc" remontait donc les anime
       les MOINS populaires en premier (rang 9000+, quasi aucune vue).
       Pour "popularity" il faut "asc" (rang 1 d'abord). Seul "score"
       (note moyenne) doit rester en "desc" pour avoir les mieux notés
       en premier. */
    const params = new URLSearchParams({ q, genres, orderBy, page, limit });
    return getJSON(`/search?${params.toString()}`);
  },
  byId(id) {
    return getJSON(`/${id}`);
  },
  episodes(id, page = 1) {
    return getJSON(`/${id}/episodes?page=${page}`);
  },
};

/* Common MAL genre ids */
const GENRES = [
  { id: 1,  name: "Action",      icon: "sword"   },
  { id: 2,  name: "Aventure",    icon: "rocket"  },
  { id: 4,  name: "Comédie",     icon: "sparkle" },
  { id: 8,  name: "Drame",       icon: "drama"   },
  { id: 10, name: "Fantastique", icon: "ghost"   },
  { id: 14, name: "Horreur",     icon: "flame"   },
  { id: 7,  name: "Mystère",     icon: "moon"    },
  { id: 22, name: "Romance",     icon: "heart"   },
  { id: 24, name: "Sci-Fi",      icon: "globe"   },
  { id: 30, name: "Sport",       icon: "trending"},
];

const STATUS_LABELS = {
  "Currently Airing": "En cours",
  "Finished Airing":  "Terminé",
  "Not yet aired":    "À venir",
};

const PLACEHOLDER_POSTER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='600'%3E%3Crect width='100%25' height='100%25' fill='%2315151F'/%3E%3C/svg%3E";

function poster(anime) {
  return anime?.images?.webp?.large_image_url
      || anime?.images?.jpg?.large_image_url
      || PLACEHOLDER_POSTER;
}
function posterSmall(anime) {
  /* BUG CORRIGÉ : on utilisait la vignette basse résolution (~225px) de
     Jikan pour les cards, étirée par le CSS → flou. On utilise la même
     image grand format que sur la fiche détail, le navigateur la
     redimensionne proprement vers le bas (jamais vers le haut). */
  return anime?.images?.webp?.large_image_url
      || anime?.images?.jpg?.large_image_url
      || anime?.images?.webp?.image_url
      || anime?.images?.jpg?.image_url
      || PLACEHOLDER_POSTER;
}
function statusLabel(s) { return STATUS_LABELS[s] || s || "—"; }
function genreNames(anime, max = 3) {
  return (anime.genres || []).slice(0, max).map(g => g.name);
}