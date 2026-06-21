/* ===================================================================
   ANISORA — anime detail page logic
=================================================================== */

function getId() {
  return new URLSearchParams(location.search).get("id");
}

/* ===================================================================
   Bande-annonce officielle : Jikan fournit déjà l'identifiant YouTube
   du trailer pour la plupart des fiches (champ `trailer.youtube_id`),
   aucune recherche ni clé API nécessaire. On affiche d'abord une simple
   vignette statique (thumbnail YouTube), et on ne charge l'iframe
   (youtube-nocookie.com) qu'au clic — ça évite de déclencher une
   requête vers YouTube juste en visitant la fiche. */
function renderTrailer(anime) {
  const box   = document.querySelector("#trailer-box");
  const thumb = document.querySelector("#trailer-thumb");
  const img   = document.querySelector("#trailer-thumb-img");

  const youtubeId = anime.trailer?.youtube_id;
  if (!youtubeId) { box.style.display = "none"; return; }

  box.style.display = "";
  img.src = anime.trailer?.images?.medium_image_url
    || `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`;
  img.alt = "Bande-annonce";

  thumb.addEventListener("click", () => {
    box.innerHTML = `
      <div class="trailer-embed-wrap">
        <iframe
          src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}?autoplay=1&rel=0"
          title="Bande-annonce"
          allow="autoplay; encrypted-media; picture-in-picture"
          allowfullscreen
          frameborder="0"
        ></iframe>
      </div>`;
  }, { once: true });
}

async function renderInfo(anime) {
  const title = anime.title_english ?? anime.title;

  document.title = `${title} — ANISORA`;
  document.querySelector(".detail-bg").style.backgroundImage = `url("${poster(anime)}")`;

  const img = document.querySelector(".detail-poster img");
  img.src = poster(anime);
  img.alt = title;

  document.querySelector(".detail-title").textContent = title;
  renderTrailer(anime);
  document.querySelector(".detail-sub").textContent =
    [anime.type, anime.year, anime.studios?.[0]?.name].filter(Boolean).join(" · ");

  document.querySelector(".detail-tags").innerHTML =
    (anime.genres || []).map(g => `<span class="tag teal">${escapeHTML(g.name)}</span>`).join("") +
    `<span class="tag coral">${escapeHTML(statusLabel(anime.status))}</span>`;

  const stats = [
    { num: anime.score ?? "—",                                           lbl: "Score"      },
    { num: anime.rank  ? `#${anime.rank}` : "—",                        lbl: "Classement" },
    { num: anime.episodes ?? "?",                                        lbl: "Épisodes"   },
    { num: anime.duration ? anime.duration.replace(" per ep","") : "—", lbl: "Durée"      },
  ];
  document.querySelector(".detail-stats").innerHTML = stats.map(s =>
    `<div class="stat"><div class="num">${escapeHTML(String(s.num))}</div><div class="lbl">${s.lbl}</div></div>`
  ).join("");

  document.querySelector(".synopsis").textContent = anime.synopsis || "Synopsis non disponible.";

  /* Bouton Lecture → scroll vers épisodes */
  document.querySelector(".btn-lecture")?.addEventListener("click", () => {
    document.querySelector(".episodes")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  /* Watchlist button */
  await Watchlist.init();
  const watchlistBtn = document.querySelector(".btn-watchlist");
  if (watchlistBtn) {
    function syncWatchlistBtn() {
      const inList = Watchlist.has(anime.mal_id);
      watchlistBtn.innerHTML = `<span data-icon="${inList ? "check" : "bookmark"}"></span>${inList ? "Dans ma liste" : "Ma liste"}`;
      watchlistBtn.classList.toggle("is-active", inList);
      paintIcons(watchlistBtn);
    }
    syncWatchlistBtn();
    watchlistBtn.addEventListener("click", async () => {
      watchlistBtn.disabled = true;
      await Watchlist.toggle(anime);
      watchlistBtn.disabled = false;
      syncWatchlistBtn();
    });
    window.addEventListener("watchlist:change", syncWatchlistBtn);
  }

  /* Like (heart) button — stocké en localStorage (feature locale) */
  const heartBtn = document.querySelector(".btn-heart");
  if (heartBtn) {
    const LIKED_KEY = "anisora_liked";
    function getLiked() {
      try { return JSON.parse(localStorage.getItem(LIKED_KEY)) || {}; } catch { return {}; }
    }
    function syncHeart() {
      const liked = !!getLiked()[anime.mal_id];
      heartBtn.classList.toggle("is-liked", liked);
      heartBtn.setAttribute("aria-label", liked ? "Retirer des favoris" : "Ajouter aux favoris");
      const icon = heartBtn.querySelector("span[data-icon]");
      if (liked) icon?.setAttribute("data-fill", "");
      else icon?.removeAttribute("data-fill");
      paintIcons(heartBtn);
    }
    syncHeart();
    heartBtn.addEventListener("click", () => {
      const data = getLiked();
      if (data[anime.mal_id]) delete data[anime.mal_id];
      else data[anime.mal_id] = true;
      localStorage.setItem(LIKED_KEY, JSON.stringify(data));
      syncHeart();
    });
  }

  paintIcons(document);
}

function epLabel(ep, i) {
  const title = ep.title || `Épisode ${ep.mal_id ?? i + 1}`;
  return `${String(i + 1).padStart(2, "0")} — ${title}`;
}

function epCardHTML(ep, i) {
  const title = ep.title || `Épisode ${ep.mal_id ?? i + 1}`;
  const aired = ep.aired
    ? new Date(ep.aired).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    : "Date inconnue";
  const badges = [
    ep.filler ? `<span class="tag">Filler</span>` : "",
    ep.recap  ? `<span class="tag">Recap</span>`  : "",
  ].join("");

  return `
    <div class="ep-card-num">${String(i + 1).padStart(2, "0")}</div>
    <div class="ep-card-body">
      <div class="ep-card-title">${escapeHTML(title)}</div>
      <div class="ep-card-meta">${escapeHTML(aired)}${badges}</div>
    </div>`;
}

async function renderEpisodes(id, totalEpisodes) {
  const select = document.querySelector("#ep-select");
  const card   = document.querySelector("#ep-card");

  const episodes = await Api.episodes(id);

  let list;
  if (!episodes || !episodes.length) {
    const count = Math.min(totalEpisodes || 12, 12);
    list = Array.from({ length: count }, (_, i) => ({ mal_id: i + 1, title: null }));
  } else {
    list = episodes;
  }

  select.disabled  = false;
  select.innerHTML = list.map((ep, i) =>
    `<option value="${i}">${escapeHTML(epLabel(ep, i))}</option>`
  ).join("");

  function syncCard() {
    const i = Number(select.value || 0);
    card.innerHTML = epCardHTML(list[i], i);
    /* Aucune vidéo n'est stockée par ANISORA : on met juste à jour le
       message du lecteur avec l'épisode choisi. Player.load(url, opts)
       reste le point d'entrée pour brancher une vraie source plus tard. */
    Player.unload(`Aucune source vidéo configurée pour : <strong>${escapeHTML(epLabel(list[i], i))}</strong>`);
  }
  syncCard();
  select.addEventListener("change", syncCard);
}

document.addEventListener("DOMContentLoaded", async () => {
  const id = getId();
  const errorHTML = (msg) => `
    <div class="empty-state container">
      <h3>Anime introuvable</h3>
      <p class="muted">${msg}</p>
      <a class="btn btn-primary" href="catalogue.html" style="margin-top:18px;">Retour au catalogue</a>
    </div>`;

  if (!id) {
    document.querySelector("main").innerHTML = errorHTML("Aucun identifiant fourni.");
    return;
  }
  const anime = await Api.byId(id);
  if (!anime) {
    document.querySelector("main").innerHTML = errorHTML("Cette fiche n'a pas pu être chargée.");
    return;
  }
  await renderInfo(anime);
  /* BUG 6 CORRIGÉ : await ajouté pour capturer les erreurs de renderEpisodes */
  try {
    await renderEpisodes(id, anime.episodes);
  } catch (err) {
    console.warn("renderEpisodes a échoué :", err);
    const select = document.querySelector("#ep-select");
    const card   = document.querySelector("#ep-card");
    if (select) select.innerHTML = `<option>Épisodes indisponibles</option>`;
    if (card)   card.innerHTML   = `<p class="muted">Impossible de charger la liste des épisodes pour le moment.</p>`;
  }
});
