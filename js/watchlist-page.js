/* ===================================================================
   ANISORA — page Ma liste
=================================================================== */

async function renderWatchlistGrid() {
  const grid     = document.querySelector("#wl-grid");
  const countEl  = document.querySelector("#wl-count");
  const clearBtn = document.querySelector("#wl-clear-btn");

  await Watchlist.init();
  const items = Watchlist.getAll();

  if (!items.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1;">
        <span data-icon="bookmark"></span>
        <h3>Ta liste est vide</h3>
        <p class="muted">Ajoute des anime depuis le catalogue ou les fiches détaillées.</p>
        <a class="btn btn-primary" href="catalogue.html" style="margin-top:18px;">Explorer le catalogue</a>
      </div>`;
    paintIcons(grid);
    countEl.textContent    = "Aucun titre";
    clearBtn.style.display = "none";
    return;
  }

  const n = items.length;
  countEl.textContent    = `${n} titre${n > 1 ? "s" : ""}`;
  clearBtn.style.display = "inline-flex";

  grid.innerHTML = items.map(item => `
    <div class="card-wl" style="position:relative;">
      <a class="card" href="anime.html?id=${item.mal_id}">
        <div class="card-poster">
          <img src="${escapeHTML(item.poster || PLACEHOLDER_POSTER)}" alt="${escapeHTML(item.title)}" loading="lazy">
          <div class="card-glitch"></div>
          <div class="card-score score">
            <span data-icon="star" data-fill></span>${typeof item.score === "number" ? item.score.toFixed(1) : "—"}
          </div>
          <div class="card-play"><span data-icon="play" data-fill></span></div>
          <div class="card-body">
            <div class="card-title">${escapeHTML(item.title)}</div>
          </div>
        </div>
      </a>
      <button
        class="btn-remove-wl"
        data-id="${item.mal_id}"
        aria-label="Retirer ${escapeHTML(item.title)} de ma liste"
        title="Retirer de ma liste"
      ><span data-icon="x"></span></button>
    </div>`
  ).join("");

  paintIcons(grid);

  grid.querySelectorAll(".btn-remove-wl").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      btn.disabled = true;
      /* BUG CORRIGÉ : Watchlist.remove() émet déjà "watchlist:change", qui
         relance renderWatchlistGrid() via le listener global ci-dessous.
         Rappeler la fonction ici en plus provoquait un double rendu
         (deux re-render successifs pour une seule action utilisateur). */
      await Watchlist.remove(btn.dataset.id);
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  renderWatchlistGrid();

  document.querySelector("#wl-clear-btn").addEventListener("click", async () => {
    if (confirm("Effacer toute ta liste ?")) {
      /* Watchlist.clear() émet "watchlist:change" → renderWatchlistGrid()
         est déjà relancé par le listener global, pas besoin de le refaire. */
      await Watchlist.clear();
    }
  });

  window.addEventListener("watchlist:change", renderWatchlistGrid);
});
