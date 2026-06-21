/**
 * ANISORA — Backend
 * Sessions cookie httpOnly + watchlist persistée en JSON sur disque.
 * Pas de DB externe : un simple fichier data/watchlists.json.
 *
 * Routes :
 *   GET  /api/session              → crée ou retourne la session courante
 *   GET  /api/watchlist            → liste les items de la watchlist
 *   POST /api/watchlist            → ajoute un anime  { mal_id, title, poster, score, status }
 *   DELETE /api/watchlist/:id      → retire un anime
 *   DELETE /api/watchlist          → vide toute la watchlist
 *
 *   GET  /api/anime/top            → proxy+cache Jikan (tendances)
 *   GET  /api/anime/season-now     → proxy+cache Jikan (saison en cours)
 *   GET  /api/anime/search         → proxy+cache Jikan (catalogue/recherche)
 *   GET  /api/anime/:id            → proxy+cache Jikan (fiche détail)
 *   GET  /api/anime/:id/episodes   → proxy+cache Jikan (épisodes)
 *
 * Le proxy Jikan (backend/jikan.js) mutualise les appels externes pour
 * tous les utilisateurs via un cache mémoire : voir ce fichier pour le détail.
 */

import express from "express";
import session from "express-session";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import { Jikan, warmHomeCache, TTL } from "./jikan.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR  = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "watchlists.json");

/* ── Persistence helpers ─────────────────────────────────────────── */
function loadAll() {
  try {
    if (!fs.existsSync(DATA_FILE)) return {};
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch { return {}; }
}

function saveAll(data) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

/* BUG 4 CORRIGÉ : verrou mutex pour éviter les race conditions sur le fichier JSON.
   Toutes les écritures passent par cette file d'attente séquentielle. */
let _writeLock = Promise.resolve();
function withLock(fn) {
  _writeLock = _writeLock.then(fn).catch(err => console.error("Write lock error:", err));
  return _writeLock;
}

function getWL(sessionId) {
  const all = loadAll();
  return all[sessionId] || {};
}

function setWL(sessionId, wl) {
  const all = loadAll();
  all[sessionId] = wl;
  saveAll(all);
}

/* ── App ─────────────────────────────────────────────────────────── */
const app = express();

/* Sécurité headers */
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      /* BUG 7 CORRIGÉ : fonts.googleapis.com retiré de scriptSrc (ne sert pas de scripts) */
      scriptSrc:  ["'self'", "'unsafe-inline'"],
      styleSrc:   ["'self'", "'unsafe-inline'", "fonts.googleapis.com", "fonts.gstatic.com"],
      fontSrc:    ["'self'", "fonts.gstatic.com"],
      /* BUG CORRIGÉ : le frontend ne parle plus jamais directement à Jikan
         (c'est le backend qui proxy), donc plus besoin de l'autoriser ici.
         imgSrc reste ouvert vers les CDN MAL/Jikan : les posters restent
         chargés directement par le navigateur (ça ne coûte aucun appel
         API, juste de la bande passante d'images, pas de raison de les
         faire transiter par notre serveur). */
      imgSrc:     ["'self'", "data:", "https://cdn.myanimelist.net", "https://cdn.jikan.moe", "https://img.youtube.com", "https://i.ytimg.com"],
      connectSrc: ["'self'"],
      /* frame-src : autorise l'embed officiel YouTube pour le trailer de
         chaque anime. L'URL vient directement de Jikan (trailer.embed_url),
         aucune recherche ni scraping côté client. */
      frameSrc:   ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com"],
    },
  },
  crossOriginResourcePolicy: { policy: "same-origin" },
}));

/* BUG CORRIGÉ : le rate limiting global s'appliquait à TOUTES les requêtes,
   y compris les fichiers statiques (html/css/js/images). Avec 50-100
   visiteurs simultanés derrière une même box/IP (réseau partagé, proxy
   d'entreprise, CGNAT…), le simple fait de charger quelques pages pouvait
   déclencher des 429 sur du contenu statique inoffensif. On limite
   maintenant uniquement les routes /api, qui sont les seules sensibles
   (écritures sur la watchlist, appels proxysés vers Jikan). */
const apiLimiter = rateLimit({
  windowMs: 60_000,
  max: 300, // généreux : ces routes sont maintenant servies depuis le cache mémoire, donc très bon marché
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Trop de requêtes, réessaie dans une minute." },
});

/* Rate limit strict sur les écrits (ajout/suppression watchlist) */
const writeLimiter = rateLimit({
  windowMs: 60_000,
  max: 40,
  message: { error: "Trop de modifications, ralentis." },
});

app.use(express.json({ limit: "16kb" }));

/* Session cookie httpOnly sécurisé */
const SESSION_SECRET = process.env.SESSION_SECRET || randomUUID() + randomUUID();

app.use(session({
  secret: SESSION_SECRET,
  name: "anisora_sid",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production", // true en prod (HTTPS)
    sameSite: "lax",
    maxAge: 365 * 24 * 60 * 60 * 1000, // 1 an
  },
}));

/* Servir le frontend statique (non soumis au rate limit) */
app.use(express.static(path.join(__dirname, "..")));

/* Rate limit appliqué uniquement aux routes API */
app.use("/api", apiLimiter);

/* ── Middleware session ───────────────────────────────────────────── */
/* BUG 3 CORRIGÉ : on vérifie req.session.userId (propriété applicative)
   et non req.session.id (toujours défini par express-session).
   La session est initialisée via GET /api/session qui pose userId. */
function requireSession(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: "Session invalide." });
  next();
}

/* ── Validation helpers ──────────────────────────────────────────── */
function sanitizeStr(v, max = 256) {
  if (typeof v !== "string") return "";
  return v.trim().slice(0, max);
}

function isValidMalId(id) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 && n < 100_000_000;
}

function isValidUrl(url) {
  if (typeof url !== "string") return false;
  try {
    const u = new URL(url);
    return ["https:"].includes(u.protocol) &&
      (u.hostname.endsWith("myanimelist.net") || u.hostname.endsWith("jikan.moe") || u.hostname.endsWith("ytimg.com"));
  } catch { return false; }
}

function clampInt(v, def, min, max) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

/* ── Routes ──────────────────────────────────────────────────────── */

/* GET /api/session — initialise la session si nécessaire */
app.get("/api/session", (req, res) => {
  /* BUG 3 CORRIGÉ : on initialise userId sur la session si absent,
     c'est cette propriété qu'on vérifie dans requireSession. */
  if (!req.session.userId) {
    req.session.userId = randomUUID();
  }
  res.json({ sessionId: req.session.userId });
});

/* GET /api/watchlist */
app.get("/api/watchlist", requireSession, (req, res) => {
  const wl = getWL(req.session.userId);
  const items = Object.values(wl).sort((a, b) => b.addedAt - a.addedAt);
  res.json({ items, count: items.length });
});

/* POST /api/watchlist */
app.post("/api/watchlist", requireSession, writeLimiter, (req, res) => {
  const { mal_id, title, poster, score, status } = req.body ?? {};

  if (!isValidMalId(mal_id)) {
    return res.status(400).json({ error: "mal_id invalide." });
  }

  const cleanTitle  = sanitizeStr(title, 512);
  const cleanPoster = isValidUrl(poster) ? poster : "";
  const cleanScore  = typeof score === "number" && score >= 0 && score <= 10 ? score : null;
  const cleanStatus = sanitizeStr(status, 64);

  /* BUG 4 CORRIGÉ : écriture via withLock pour sérialiser les accès */
  withLock(() => {
    const wl = getWL(req.session.userId);
    if (Object.keys(wl).length >= 500) {
      res.status(429).json({ error: "Limite de 500 anime atteinte." });
      return;
    }

    const id = String(mal_id);
    wl[id] = {
      mal_id:  Number(mal_id),
      title:   cleanTitle,
      poster:  cleanPoster,
      score:   cleanScore,
      status:  cleanStatus,
      addedAt: wl[id]?.addedAt ?? Date.now(),
    };
    setWL(req.session.userId, wl);
    res.json({ ok: true, item: wl[id] });
  });
});

/* DELETE /api/watchlist/:id */
app.delete("/api/watchlist/:id", requireSession, writeLimiter, (req, res) => {
  const id = req.params.id;
  if (!isValidMalId(id)) return res.status(400).json({ error: "id invalide." });

  /* BUG 4 CORRIGÉ : écriture via withLock */
  withLock(() => {
    const wl = getWL(req.session.userId);
    delete wl[String(id)];
    setWL(req.session.userId, wl);
    res.json({ ok: true });
  });
});

/* DELETE /api/watchlist — tout vider */
app.delete("/api/watchlist", requireSession, writeLimiter, (req, res) => {
  /* BUG 4 CORRIGÉ : écriture via withLock */
  withLock(() => {
    setWL(req.session.userId, {});
    res.json({ ok: true });
  });
});

/* ── Routes proxy Jikan (cache mémoire, mutualisé entre tous les users) ──
   IMPORTANT : les routes littérales (top, season-now, search) doivent être
   déclarées AVANT /api/anime/:id, sinon Express interpréterait "top" comme
   un :id. */

/* GET /api/anime/top?limit=&filter=bypopularity|airing */
app.get("/api/anime/top", async (req, res) => {
  const limit  = clampInt(req.query.limit, 12, 1, 25);
  const filter = req.query.filter === "airing" ? "airing" : "bypopularity";
  try {
    const data = await Jikan.top(limit, filter);
    res.set("Cache-Control", "public, max-age=600"); // 10 min côté navigateur — posé seulement en cas de succès
    res.json({ data });
  } catch {
    res.status(502).json({ error: "Service externe momentanément indisponible." });
  }
});

/* GET /api/anime/season-now?limit= */
app.get("/api/anime/season-now", async (req, res) => {
  const limit = clampInt(req.query.limit, 12, 1, 25);
  try {
    const data = await Jikan.seasonNow(limit);
    res.set("Cache-Control", "public, max-age=900"); // 15 min côté navigateur
    res.json({ data });
  } catch {
    res.status(502).json({ error: "Service externe momentanément indisponible." });
  }
});

/* GET /api/anime/search?q=&genres=&orderBy=popularity|score&page=&limit= */
app.get("/api/anime/search", async (req, res) => {
  const q       = sanitizeStr(req.query.q, 128);
  const genres  = sanitizeStr(req.query.genres, 64);
  const orderBy = req.query.orderBy === "score" ? "score" : "popularity";
  const page    = clampInt(req.query.page, 1, 1, 500);
  const limit   = clampInt(req.query.limit, 20, 1, 25);
  try {
    const data = await Jikan.search({ q, genres, orderBy, page, limit });
    res.set("Cache-Control", "public, max-age=300"); // 5 min côté navigateur
    res.json({ data });
  } catch {
    res.status(502).json({ error: "Service externe momentanément indisponible." });
  }
});

/* GET /api/anime/planning — calendrier de sortie groupé par jour.
   PROVISOIRE : dérivé du jour de diffusion JP (saison en cours, via
   Jikan). Une fois la BDD perso branchée, à remplacer par le jour
   d'upload réel défini par anime — le frontend (js/planning.js) n'aura
   rien à changer tant que la forme { days: {lundi:[...], ...} } est
   conservée. */
app.get("/api/anime/planning", async (req, res) => {
  try {
    const data = await Jikan.planning(24);
    res.set("Cache-Control", "public, max-age=900"); // 15 min, comme season-now
    res.json({ data });
  } catch {
    res.status(502).json({ error: "Service externe momentanément indisponible." });
  }
});

/* GET /api/anime/:id — fiche détail */
app.get("/api/anime/:id", async (req, res) => {
  if (!isValidMalId(req.params.id)) return res.status(400).json({ error: "id invalide." });
  try {
    const data = await Jikan.byId(req.params.id);
    res.set("Cache-Control", "public, max-age=1800"); // 30 min côté navigateur
    res.json({ data });
  } catch {
    res.status(502).json({ error: "Service externe momentanément indisponible." });
  }
});

/* GET /api/anime/:id/episodes?page= */
app.get("/api/anime/:id/episodes", async (req, res) => {
  if (!isValidMalId(req.params.id)) return res.status(400).json({ error: "id invalide." });
  const page = clampInt(req.query.page, 1, 1, 100);
  try {
    const data = await Jikan.episodes(req.params.id, page);
    res.set("Cache-Control", "public, max-age=1800"); // 30 min côté navigateur
    res.json({ data });
  } catch {
    res.status(502).json({ error: "Service externe momentanément indisponible." });
  }
});

/* 404 API */
app.use("/api", (req, res) => res.status(404).json({ error: "Route inconnue." }));

/* ── Start ────────────────────────────────────────────────────────── */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`ANISORA backend → http://localhost:${PORT}`);
  console.log(`SESSION_SECRET: ${SESSION_SECRET.slice(0,8)}… (défini automatiquement)`);
  console.log(`Data: ${DATA_FILE}`);

  /* Préchauffe le cache des données d'accueil dès le démarrage, puis le
     ré-arrose périodiquement en tâche de fond : la toute première vague
     de visiteurs (même 100 en même temps) trouve déjà un cache chaud et
     ne déclenche jamais elle-même d'appel à Jikan. */
  warmHomeCache();
  setInterval(warmHomeCache, TTL.top);
});
