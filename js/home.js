/* ===================================================================
   ANISORA — home page logic
=================================================================== */

/* BUG CORRIGÉ : la hero section et le rail "tendances" appelaient chacun
   Api.topAnime() séparément (limit 8 puis limit 12) → 2 requêtes pour la
   même donnée. On ne fait plus qu'un seul appel (limit 12, le plus grand
   des deux besoins) et on le partage entre les deux. */
let _topAnimeCache = null;
function getTopAnime() {
  if (!_topAnimeCache) _topAnimeCache = Api.topAnime(12);
  return _topAnimeCache;
}

async function initHero(listPromise) {
  const list = await listPromise;
  if (!list || !list.length) return;
  const pick  = list[Math.floor(Math.random() * Math.min(5, list.length))];
  const title = pick.title_english ?? pick.title;

  document.querySelector(".hero-bg").style.backgroundImage = `url("${poster(pick)}")`;
  document.querySelector(".hero-poster-img").src            = posterSmall(pick);
  document.querySelector(".hero-title").textContent        = title;

  /* BUG 8 CORRIGÉ : troncature propre du synopsis.
     - On tronque d'abord à 220 chars sur une limite de mot (pas en plein milieu d'un mot).
     - On n'ajoute "…" que si le texte original était plus long que ce qu'on affiche.
     - On ne dépend plus du split(". ") qui cassait sur les synopsis sans point. */
  const raw = pick.synopsis || "";
  let synopsis = raw;
  if (raw.length > 220) {
    const cut = raw.slice(0, 220);
    // Reculer jusqu'au dernier espace pour ne pas couper un mot
    const lastSpace = cut.lastIndexOf(" ");
    synopsis = (lastSpace > 0 ? cut.slice(0, lastSpace) : cut) + "…";
  }
  document.querySelector(".hero-lede").textContent = synopsis;

  const meta = document.querySelector(".hero-meta");
  meta.innerHTML = `
    <span class="score"><span data-icon="star" data-fill></span>${pick.score ?? "—"}</span>
    <span class="tag">${statusLabel(pick.status)}</span>
    <span class="tag">${pick.episodes ?? "?"} épisodes</span>
    ${genreNames(pick, 2).map(g => `<span class="tag teal">${escapeHTML(g)}</span>`).join("")}
  `;
  document.querySelector(".hero-watch").href = `anime.html?id=${pick.mal_id}`;
  document.querySelector(".hero-info").href  = `anime.html?id=${pick.mal_id}`;
  paintIcons(document.querySelector(".hero-meta"));
}

async function initRail(selector, loader) {
  const el = document.querySelector(selector);
  if (!el) return;
  renderSkeletons(el, 6);
  const list = await loader();
  if (!list || !list.length) {
    el.innerHTML = `<p class="muted" style="padding:20px 0;">Impossible de charger ces titres pour le moment.</p>`;
    return;
  }
  el.innerHTML = list.map(cardHTML).join("");
  paintIcons(el);
}

function initGenreGrid() {
  const el = document.querySelector(".genre-grid");
  if (!el) return;
  el.innerHTML = GENRES.map(g => `
    <a class="genre-chip" href="catalogue.html?genre=${g.id}">
      <span data-icon="${g.icon}"></span>
      <span>${escapeHTML(g.name)}</span>
    </a>`).join("");
  paintIcons(el);
}

document.addEventListener("DOMContentLoaded", () => {
  initHero(getTopAnime());
  initRail(".rail-trending", () => getTopAnime());
  initRail(".rail-season",   () => Api.seasonNow(12));
  initGenreGrid();
});
