/* ===================================================================
   ANISORA — catalogue page logic
=================================================================== */

const state = {
  q:       "",
  genre:   "",
  orderBy: "popularity",
  page:    1,
  loading: false,
  hasMore: true,
};

function readURLParams() {
  const params  = new URLSearchParams(location.search);
  state.q       = params.get("q")      || "";
  state.genre   = params.get("genre")  || "";
  state.orderBy = params.get("order") === "top" ? "score" : "popularity";
}

/* FIX: orderBy est maintenant persisté dans l'URL */
function syncURL() {
  const params = new URLSearchParams();
  if (state.q)                        params.set("q",      state.q);
  if (state.genre)                    params.set("genre",  state.genre);
  if (state.orderBy === "score")      params.set("order",  "top");
  history.replaceState(null, "", `catalogue.html${params.toString() ? "?" + params.toString() : ""}`);
}

function buildGenreOptions() {
  const sel = document.querySelector("#filter-genre");
  sel.innerHTML = `<option value="">Tous les genres</option>` +
    GENRES.map(g => `<option value="${g.id}">${g.name}</option>`).join("");
}

function buildGenreChips() {
  const wrap = document.querySelector(".chips-row");
  wrap.innerHTML = GENRES.slice(0, 8).map(g =>
    `<button type="button" class="chip" data-genre="${g.id}" aria-pressed="false">${g.name}</button>`
  ).join("");
}

function reflectFormState() {
  document.querySelector("#search-input").value       = state.q;
  document.querySelector("#filter-genre").value       = state.genre;
  document.querySelector("#filter-order").value       = state.orderBy === "score" ? "top" : "popularity";
  document.querySelectorAll(".chip").forEach(c => {
    const active = c.dataset.genre === state.genre;
    c.classList.toggle("is-active", active);
    /* FIX: aria-pressed pour l'accessibilité */
    c.setAttribute("aria-pressed", String(active));
  });
}

function showError(grid) {
  grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
    <span data-icon="info"></span>
    <h3>Erreur de chargement</h3>
    <p class="muted">Impossible de contacter l'API. Vérifie ta connexion et réessaie.</p>
    <button class="btn btn-ghost" style="margin-top:18px;" onclick="loadResults()">Réessayer</button>
  </div>`;
  paintIcons(grid);
}

/* FIX RÉEL : les appels concurrents de loadResults() ne sont plus perdus.
   Avant, si l'utilisateur changeait un filtre pendant qu'une requête était
   déjà en vol, l'appel sortait immédiatement (if state.loading return) et
   rien ne relançait jamais cette requête : le filtre changeait visuellement
   mais les résultats restaient ceux de l'ancien filtre. */
let pendingLoad = null;

async function loadResults(opts = { reset: true }) {
  if (state.loading) { pendingLoad = opts; return; }
  state.loading = true;
  await runLoad(opts);
  state.loading = false;

  if (pendingLoad) {
    const next  = pendingLoad;
    pendingLoad = null;
    loadResults(next);
  }
}

async function runLoad({ reset = true } = {}) {
  const grid    = document.querySelector(".grid-cata");
  const loadBtn = document.querySelector("#load-more-btn");

  /* FIX: désactiver le bouton pendant le chargement */
  loadBtn.disabled = true;

  if (reset) {
    state.page    = 1;
    state.hasMore = true;
    renderSkeletons(grid, 10);
  }

  const list = await Api.search({
    q:       state.q,
    genres:  state.genre,
    orderBy: state.orderBy,
    page:    state.page,
    limit:   20,
  });

  loadBtn.disabled = false;

  if (reset) grid.innerHTML = "";

  if (list === null) {
    /* Erreur réseau */
    if (reset) {
      showError(grid);
      loadBtn.style.display = "none";
      document.querySelector("#results-count").textContent = "";
    } else {
      /* FIX RÉEL : avant, en cas d'échec sur "Charger plus", state.page
         restait incrémenté et le bouton disparaissait → page perdue,
         aucun moyen de réessayer. On annule l'incrément et on garde
         le bouton visible pour permettre un nouvel essai. */
      state.page -= 1;
      loadBtn.style.display = "inline-flex";
    }
    return;
  }

  if (!list.length) {
    if (reset) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
        <span data-icon="search"></span>
        <h3>Aucun résultat</h3>
        <p class="muted">Essaie un autre titre ou retire un filtre.</p>
      </div>`;
      paintIcons(grid);
    }
    state.hasMore         = false;
    loadBtn.style.display = "none";
    document.querySelector("#results-count").textContent = "0 résultat";
    return;
  }

  grid.insertAdjacentHTML("beforeend", list.map(cardHTML).join(""));
  paintIcons(grid);

  const n = grid.querySelectorAll(".card").length;
  document.querySelector("#results-count").textContent =
    `${n} titre${n > 1 ? "s" : ""} affiché${n > 1 ? "s" : ""}`;

  state.hasMore         = list.length === 20;
  loadBtn.style.display = state.hasMore ? "inline-flex" : "none";
}

function bindEvents() {
  let debounce;

  document.querySelector("#search-input").addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.q = e.target.value.trim();
      syncURL();
      loadResults();
    }, 420);
  });

  /* FIX: reflectFormState() ajouté sur le handler genre pour syncer les chips */
  document.querySelector("#filter-genre").addEventListener("change", (e) => {
    state.genre = e.target.value;
    reflectFormState();
    syncURL();
    loadResults();
  });

  document.querySelector("#filter-order").addEventListener("change", (e) => {
    state.orderBy = e.target.value === "top" ? "score" : "popularity";
    syncURL();
    loadResults();
  });

  document.querySelector(".chips-row").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    state.genre = state.genre === btn.dataset.genre ? "" : btn.dataset.genre;
    reflectFormState();
    syncURL();
    loadResults();
  });

  document.querySelector("#load-more-btn").addEventListener("click", () => {
    state.page += 1;
    loadResults({ reset: false });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  readURLParams();
  buildGenreOptions();
  buildGenreChips();
  reflectFormState();
  bindEvents();
  loadResults();
});