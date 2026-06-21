/* ===================================================================
   ANISORA — shared nav behaviour (all pages)
=================================================================== */

document.addEventListener("DOMContentLoaded", async () => {
  /* FIX: paintIcons(document) n'était jamais appelé sur index/catalogue/
     watchlist — la loupe, le burger, le bouton "x" du tiroir et les flèches
     "Tout voir" restaient des <span> vides. nav.js est chargé sur toutes les
     pages, donc c'est l'endroit le plus fiable pour peindre le HTML statique
     une seule fois. Le contenu injecté dynamiquement (cards, hero, etc.)
     continue d'être peint localement par chaque script de page. */
  paintIcons(document);

  const burger      = document.querySelector(".nav-burger");
  const drawer      = document.querySelector(".drawer");
  const drawerClose = document.querySelector(".drawer-close");

  if (burger && drawer) {
    function openDrawer() {
      drawer.classList.add("is-open");
      burger.setAttribute("aria-expanded", "true");
      drawer.querySelector(".drawer-close")?.focus();
    }
    function closeDrawer() {
      drawer.classList.remove("is-open");
      burger.setAttribute("aria-expanded", "false");
      burger.focus();
    }

    burger.setAttribute("aria-expanded", "false");
    burger.addEventListener("click", openDrawer);
    drawerClose?.addEventListener("click", closeDrawer);
    drawer.addEventListener("click", (e) => { if (e.target === drawer) closeDrawer(); });

    drawer.addEventListener("keydown", (e) => {
      if (!drawer.classList.contains("is-open")) return;
      if (e.key === "Escape") { closeDrawer(); return; }
      if (e.key === "Tab") {
        const focusable = Array.from(
          drawer.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')
        ).filter(el => el.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last  = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
  }

  /* Nav search */
  const navSearchForm = document.querySelector("[data-nav-search]");
  navSearchForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = navSearchForm.querySelector("input").value.trim();
    window.location.href = `catalogue.html${q ? `?q=${encodeURIComponent(q)}` : ""}`;
  });

  /* Active link highlight */
  const here = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".nav-links a, .drawer-panel a").forEach(a => {
    if (a.getAttribute("href") === here) a.classList.add("active");
  });

  /* Watchlist badge — point visuel uniquement, pas de chiffre */
  await Watchlist.init();

  function updateBadge() {
    document.querySelectorAll(".watchlist-badge").forEach(el => {
      const hasItems = Watchlist.count() > 0;
      el.style.display = hasItems ? "flex" : "none";
      /* Pas de textContent = pas de chiffre */
    });
  }
  updateBadge();
  window.addEventListener("watchlist:change", updateBadge);
});
