/* ===================================================================
   ANISORA — Watchlist (backend-persisted)
   Toutes les opérations passent par /api/watchlist.
   Cache mémoire local pour éviter les requêtes redondantes.
=================================================================== */

const Watchlist = (() => {
  /* Cache in-memory : { [mal_id]: item } */
  let _cache    = null;
  let _loading  = null; // promise en cours de fetch

  /* ── Helpers API ────────────────────────────────────────────── */
  async function apiFetch(path, opts = {}) {
    const res = await fetch(path, {
      credentials: "include", // envoie le cookie de session
      headers: { "Content-Type": "application/json" },
      ...opts,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.json();
  }

  /* ── Chargement initial ─────────────────────────────────────── */
  async function _ensureLoaded() {
    if (_cache !== null) return;
    if (_loading) return _loading;
    /* BUG CRITIQUE CORRIGÉ : rien n'appelait jamais GET /api/session.
       Côté serveur, requireSession exige req.session.userId, qui n'est
       posé QUE par la route /api/session. Sans cet appel de bootstrap,
       le tout premier GET /api/watchlist d'un nouvel utilisateur recevait
       systématiquement 401 "Session invalide.", et la watchlist entière
       restait cassée (impossible d'ajouter, de lire ou de supprimer quoi
       que ce soit) — c'est le bug qui annulait tous les autres correctifs. */
    _loading = apiFetch("/api/session")
      .then(() => apiFetch("/api/watchlist"))
      .then(data => {
        _cache = {};
        for (const item of data.items) _cache[item.mal_id] = item;
        _loading = null;
      }).catch(err => {
        console.warn("Watchlist: impossible de charger depuis le serveur.", err);
        _cache = {};
        _loading = null;
      });
    return _loading;
  }

  function _emit(id, action) {
    window.dispatchEvent(new CustomEvent("watchlist:change", { detail: { id, action } }));
  }

  /* ── API publique ───────────────────────────────────────────── */
  return {
    async init() {
      await _ensureLoaded();
    },

    async add(anime) {
      await _ensureLoaded();
      const rawPoster = posterSmall(anime);
      /* BUG CORRIGÉ : posterSmall() peut renvoyer PLACEHOLDER_POSTER, une
         data: URI (SVG inline). Le serveur (isValidUrl) n'accepte que des
         URL https:// vers MAL/Jikan et rejette les data: URI → le poster
         était silencieusement enregistré vide ("") côté serveur, et donc
         affiché comme <img src=""> (image cassée) partout où la watchlist
         était relue. On n'envoie donc jamais de data: URI au serveur ;
         une chaîne vide est stockée à la place, et le rendu (cardHTML /
         watchlist-page) retombe sur le même placeholder local. */
      const item = {
        mal_id:  anime.mal_id,
        title:   anime.title_english ?? anime.title,
        poster:  rawPoster.startsWith("data:") ? "" : rawPoster,
        score:   anime.score ?? null,
        status:  anime.status ?? null,
        addedAt: Date.now(),
      };
      // Optimistic update
      _cache[anime.mal_id] = item;
      _emit(anime.mal_id, "add");

      try {
        const data = await apiFetch("/api/watchlist", {
          method: "POST",
          body: JSON.stringify(item),
        });
        // Sync avec la réponse serveur (date preservée)
        _cache[anime.mal_id] = data.item;
      } catch (err) {
        console.warn("Watchlist add failed:", err);
        // Rollback
        delete _cache[anime.mal_id];
        _emit(anime.mal_id, "remove");
      }
    },

    async remove(id) {
      await _ensureLoaded();
      const numId = Number(id);
      const prev  = _cache[numId];
      // Optimistic
      delete _cache[numId];
      _emit(numId, "remove");

      try {
        await apiFetch(`/api/watchlist/${numId}`, { method: "DELETE" });
      } catch (err) {
        console.warn("Watchlist remove failed:", err);
        // Rollback
        if (prev) _cache[numId] = prev;
        _emit(numId, "add");
      }
    },

    toggle(anime) {
      return this.has(anime.mal_id) ? this.remove(anime.mal_id) : this.add(anime);
    },

    has(id) {
      return !!(_cache?.[Number(id)]);
    },

    getAll() {
      if (!_cache) return [];
      return Object.values(_cache).sort((a, b) => b.addedAt - a.addedAt);
    },

    count() {
      return _cache ? Object.keys(_cache).length : 0;
    },

    async clear() {
      await _ensureLoaded();
      /* BUG 5 CORRIGÉ : snapshot du cache avant suppression pour pouvoir rollback */
      const snapshot = { ..._cache };
      _cache = {};
      _emit(null, "clear");
      try {
        await apiFetch("/api/watchlist", { method: "DELETE" });
      } catch (err) {
        console.warn("Watchlist clear failed:", err);
        /* Rollback : restaure le cache si le serveur a refusé */
        _cache = snapshot;
        _emit(null, "restore");
      }
    },
  };
})();
