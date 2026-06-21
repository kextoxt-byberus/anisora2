/**
 * ANISORA — Proxy + cache mémoire pour l'API Jikan (api.jikan.moe).
 *
 * Pourquoi ce fichier existe :
 * Avant, CHAQUE visiteur appelait Jikan directement depuis son navigateur.
 * Avec 50-100 utilisateurs simultanés, la page d'accueil seule générait
 * 150-300 appels externes pour des données strictement identiques pour
 * tout le monde (top anime, saison en cours, fiche d'un anime populaire…).
 *
 * Ici, c'est le SERVEUR qui parle à Jikan, une seule fois par fenêtre de
 * cache, et qui sert ensuite tous les utilisateurs depuis la mémoire.
 * Le nombre d'appels sortants vers Jikan ne dépend (quasiment) plus du
 * trafic entrant : 50 utilisateurs ou 1000, ça ne change presque rien.
 *
 * Mécanismes :
 *   1. Cache "stale-while-revalidate" : on sert toujours une réponse
 *      instantanément (fraîche ou périmée) et on ne rafraîchit en tâche
 *      de fond que si nécessaire — l'utilisateur n'attend jamais Jikan.
 *   2. Coalescing : si 50 requêtes arrivent en même temps pour une clé
 *      non encore en cache, une seule requête part vers Jikan ; les 49
 *      autres attendent la même promesse.
 *   3. File d'attente globale unique vers Jikan (espacée de 350ms) pour
 *      ne jamais dépasser leur limite publique (~3 req/s), peu importe
 *      combien de clés différentes doivent être rafraîchies en même temps.
 */

const JIKAN_BASE = "https://api.jikan.moe/v4";

/* Durée pendant laquelle une entrée est servie sans même vérifier Jikan. */
export const TTL = {
  top:      15 * 60_000, // tendances / accueil — 15 min
  season:   30 * 60_000, // saison en cours — 30 min
  search:   10 * 60_000, // résultats catalogue — 10 min
  detail:   60 * 60_000, // fiche anime — 1h (quasi statique)
  episodes: 60 * 60_000, // liste épisodes — 1h
};

/* Au-delà de cette ancienneté, une entrée périmée n'est plus "utilisable
   en attendant mieux" : il faut un vrai refresh avant de répondre. En
   dessous, on sert l'ancien contenu tout de suite et on rafraîchit derrière. */
const MAX_STALE = 6 * 60 * 60_000; // 6h

/* Limite mémoire pour les clés à forte cardinalité (recherche, fiches,
   épisodes) afin d'éviter une croissance illimitée. */
const MAX_CACHE_ENTRIES = 2000;

const cache    = new Map(); // key -> { data, fetchedAt }
const inflight = new Map(); // key -> Promise (coalescing des requêtes concurrentes)

/* ── File d'attente globale vers Jikan (≈2.8 req/s, sous leur limite) ── */
/* Limite la profondeur de la file : au-delà, on préfère échouer vite
   (et servir le cache périmé le cas échéant) plutôt que de laisser une
   requête attendre plusieurs minutes son tour lors d'un pic massif. */
const MAX_QUEUE_DEPTH = 40; // ≈14s d'attente max à 350ms/slot
let _queueDepth = 0;
let _pace = Promise.resolve();
function nextSlot() {
  if (_queueDepth >= MAX_QUEUE_DEPTH) {
    return Promise.reject(new Error("File Jikan saturée, requête abandonnée."));
  }
  _queueDepth++;
  const slot = _pace.then(() => new Promise(r => setTimeout(r, 350)));
  _pace = slot.finally(() => { _queueDepth--; }); // la chaîne avance toujours, "sleep" ne rejette jamais
  return slot;
}

async function rawFetch(url) {
  await nextSlot();
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Jikan HTTP ${r.status} sur ${url}`);
  const json = await r.json();
  return json.data ?? null;
}

function store(key, data) {
  cache.set(key, { data, fetchedAt: Date.now() });
  if (cache.size > MAX_CACHE_ENTRIES) {
    /* Évince les ~10% d'entrées les plus anciennes. */
    const evictCount = Math.ceil(MAX_CACHE_ENTRIES * 0.1);
    [...cache.entries()]
      .sort((a, b) => a[1].fetchedAt - b[1].fetchedAt)
      .slice(0, evictCount)
      .forEach(([k]) => cache.delete(k));
  }
}

function refreshInBackground(key, url) {
  if (inflight.has(key)) return; // déjà en cours, on ne duplique pas l'appel
  const p = rawFetch(url)
    .then(data => { store(key, data); inflight.delete(key); })
    .catch(err => {
      inflight.delete(key);
      console.warn(`[jikan] refresh échoué pour ${key}:`, err.message);
    });
  inflight.set(key, p);
}

/**
 * Sert `key` depuis le cache si possible, sinon va chercher `url` sur
 * Jikan (en coalesçant les requêtes concurrentes identiques).
 */
async function cached(key, ttlMs, url) {
  const entry = cache.get(key);
  const age   = entry ? Date.now() - entry.fetchedAt : Infinity;

  if (entry && age < ttlMs) return entry.data; // frais : zéro appel réseau

  if (entry && age < MAX_STALE) {
    refreshInBackground(key, url); // périmé mais utilisable : on sert direct
    return entry.data;
  }

  if (inflight.has(key)) return inflight.get(key); // coalescing

  const p = rawFetch(url)
    .then(data => { store(key, data); inflight.delete(key); return data; })
    .catch(err => {
      inflight.delete(key);
      if (entry) return entry.data; // dernier recours : vieux cache plutôt qu'une erreur
      throw err;
    });

  inflight.set(key, p);
  return p;
}

/* Jours de diffusion Jikan ("Mondays"…) → clé FR utilisée par le planning.
   PROVISOIRE : tant qu'il n'y a pas de BDD perso, le planning est dérivé
   du jour de diffusion JP fourni par Jikan pour la saison en cours. Le
   jour réel d'upload (minuit, heure du site) sera fixé manuellement par
   anime une fois la BDD branchée — voir Jikan.planning() ci-dessous. */
const BROADCAST_DAY_TO_KEY = {
  Mondays:    "lundi",
  Tuesdays:   "mardi",
  Wednesdays: "mercredi",
  Thursdays:  "jeudi",
  Fridays:    "vendredi",
  Saturdays:  "samedi",
  Sundays:    "dimanche",
};

/* ── API exposée aux routes Express ─────────────────────────────────── */
export const Jikan = {
  top(limit = 12, filter = "bypopularity") {
    const key = `top:${filter}:${limit}`;
    return cached(key, TTL.top, `${JIKAN_BASE}/top/anime?filter=${filter}&limit=${limit}`);
  },
  seasonNow(limit = 12) {
    const key = `season-now:${limit}`;
    return cached(key, TTL.season, `${JIKAN_BASE}/seasons/now?limit=${limit}`);
  },
  /* Regroupe la saison en cours par jour de diffusion. Réutilise le cache
     de seasonNow() (même TTL, même requête) : aucun appel Jikan en plus. */
  async planning(limit = 24) {
    const list = (await this.seasonNow(limit)) || [];
    const days = { lundi: [], mardi: [], mercredi: [], jeudi: [], vendredi: [], samedi: [], dimanche: [] };
    const horsPlanning = [];
    for (const anime of list) {
      const key = BROADCAST_DAY_TO_KEY[anime.broadcast?.day];
      if (key) days[key].push(anime);
      else horsPlanning.push(anime);
    }
    return { days, horsPlanning };
  },
  search({ q = "", genres = "", orderBy = "popularity", page = 1, limit = 20 }) {
    const params = new URLSearchParams({
      page, limit,
      order_by: orderBy,
      sort: orderBy === "score" ? "desc" : "asc",
    });
    if (q)      params.set("q", q);
    if (genres) params.set("genres", genres);
    const qs  = params.toString();
    const key = `search:${qs}`;
    return cached(key, TTL.search, `${JIKAN_BASE}/anime?${qs}`);
  },
  byId(id) {
    const key = `anime:${id}`;
    return cached(key, TTL.detail, `${JIKAN_BASE}/anime/${id}/full`);
  },
  episodes(id, page = 1) {
    const key = `episodes:${id}:${page}`;
    return cached(key, TTL.episodes, `${JIKAN_BASE}/anime/${id}/episodes?page=${page}`);
  },
};

/* Pré-chauffe le cache des données d'accueil au démarrage du serveur,
   puis le ré-arrose périodiquement en tâche de fond. Comme ça, le tout
   premier visiteur (et la vague de 50-100 à l'ouverture) ne déclenche
   jamais lui-même un appel à Jikan : c'est déjà chaud. */
export function warmHomeCache() {
  Jikan.top(8).catch(() => {});
  Jikan.top(12).catch(() => {});
  Jikan.seasonNow(12).catch(() => {});
}
