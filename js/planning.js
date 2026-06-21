/* ===================================================================
   ANISORA — page Planning (calendrier de sortie)

   PROVISOIRE : les données viennent de /api/anime/planning, qui groupe
   pour l'instant la saison en cours par jour de diffusion JP (Jikan).
   Une fois la BDD perso branchée côté backend, ce fichier n'aura rien à
   changer tant que la forme de réponse { days: { lundi:[...], ... },
   horsPlanning:[...] } est conservée — seul jikan.js/server.js change.
=================================================================== */

const PLANNING_DAYS = [
  { key: "lundi",    label: "Lundi"    },
  { key: "mardi",    label: "Mardi"    },
  { key: "mercredi", label: "Mercredi" },
  { key: "jeudi",    label: "Jeudi"    },
  { key: "vendredi", label: "Vendredi" },
  { key: "samedi",   label: "Samedi"   },
  { key: "dimanche", label: "Dimanche" },
];

/* JS: getDay() → 0=dimanche…6=samedi. On remappe vers l'ordre FR (0=lundi). */
function todayKey() {
  const idx = (new Date().getDay() + 6) % 7;
  return PLANNING_DAYS[idx].key;
}

function planningItemHTML(anime) {
  const title = anime.title_english ?? anime.title;
  const time  = anime.broadcast?.time;
  return `
    <a class="planning-item" href="anime.html?id=${anime.mal_id}">
      <img src="${posterSmall(anime)}" alt="" loading="lazy">
      <div class="planning-item-body">
        <div class="planning-item-title">${escapeHTML(title)}</div>
        <div class="planning-item-meta">
          ${time ? `<span class="mono">${escapeHTML(time)} (JST)</span>` : ""}
          <span class="tag">EP ${anime.episodes ?? "?"}</span>
        </div>
      </div>
    </a>`;
}

function dayColumnHTML(day, items) {
  const isToday = day.key === todayKey();
  const body = items.length
    ? items.map(planningItemHTML).join("")
    : `<p class="planning-empty muted">Rien de prévu.</p>`;
  return `
    <div class="planning-day${isToday ? " is-today" : ""}">
      <div class="planning-day-head">
        <h3>${day.label}</h3>
        ${isToday ? `<span class="tag coral">Aujourd'hui</span>` : ""}
      </div>
      <div class="planning-day-list">${body}</div>
    </div>`;
}

function skeletonColumnHTML(day) {
  return `
    <div class="planning-day">
      <div class="planning-day-head"><h3>${day.label}</h3></div>
      <div class="planning-day-list">
        <div class="skel" style="height:64px;border-radius:8px;"></div>
        <div class="skel" style="height:64px;border-radius:8px;"></div>
      </div>
    </div>`;
}

async function renderPlanning() {
  const grid = document.querySelector(".planning-grid");
  if (!grid) return;

  grid.innerHTML = PLANNING_DAYS.map(skeletonColumnHTML).join("");

  const result = await Api.planning();
  if (!result) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">
      <span data-icon="info"></span>
      <h3>Planning indisponible</h3>
      <p class="muted">Impossible de charger le calendrier pour le moment. Réessaie dans un instant.</p>
    </div>`;
    paintIcons(grid);
    return;
  }

  grid.innerHTML = PLANNING_DAYS.map(d => dayColumnHTML(d, result.days?.[d.key] || [])).join("");
  paintIcons(grid);
}

document.addEventListener("DOMContentLoaded", renderPlanning);
