/* ===================================================================
   ANISORA — shared render helpers
=================================================================== */

function cardHTML(anime) {
  /* FIX: title_engl → title_english (typo corrigé) */
  const title = anime.title_english ?? anime.title;
  const tags  = genreNames(anime, 2);
  const score = typeof anime.score === "number" ? anime.score.toFixed(1) : "—";
  return `
    <a class="card" href="anime.html?id=${anime.mal_id}">
      <div class="card-poster">
        <img src="${posterSmall(anime)}" alt="${escapeHTML(title)}" loading="lazy">
        <div class="card-glitch"></div>
        <div class="card-score score"><span data-icon="star" data-fill></span>${score}</div>
        <div class="card-play"><span data-icon="play" data-fill></span></div>
        <div class="card-body">
          <div class="card-title">${escapeHTML(title)}</div>
          <div class="card-tags">${tags.map(t => `<span class="tag">${escapeHTML(t)}</span>`).join("")}</div>
        </div>
      </div>
    </a>`;
}

function cardSkeletonHTML() {
  return `<div class="card-skel skel"></div>`;
}

function escapeHTML(str = "") {
  return String(str).replace(/[&<>"']/g, m =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m])
  );
}

function renderSkeletons(el, count) {
  el.innerHTML = Array.from({ length: count }, cardSkeletonHTML).join("");
}