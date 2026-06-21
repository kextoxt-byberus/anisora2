/* ===================================================================
   ANISORA — lecteur vidéo (UI uniquement)

   IMPORTANT : ce module ne stocke, n'héberge et n'embarque AUCUNE
   vidéo. L'élément <video> n'a pas de `src` tant qu'une source n'est
   pas explicitement fournie via Player.load(sources, opts) — typiquement
   une URL vers un hébergeur externe que vous contrôlez (Cloudflare R2,
   Bunny Stream, Mux, etc.) ou un embed officiel. Sans appel à
   Player.load(), le lecteur reste à l'état "Pas de source" et tous
   les contrôles restent désactivés.

   API :
     Player.load({ vf: "https://…/ep1-vf.mp4", vo: "https://…/ep1-vo.mp4" }, {
       poster:   "https://…jpg",
       title:    "Nom de l'anime",
       epLabel:  "Épisode 01 — Titre",
       lang:     "vf" | "vo"            (langue de départ, défaut "vf")
       subtitles: [{ src, srclang, label, default }]   (optionnel, pour la VO)
       chapters:  [{ time, label }]                     (optionnel)
     })
     Player.unload(message)   → état vide avec message contextuel
=================================================================== */

const Player = (() => {
  let video, overlay, bigPlay, controls, progress, progressFill,
      progressBuffered, progressHandle, progressTooltip, progressChapters,
      playBtn, skipBackBtn, skipForwardBtn,
      muteBtn, volumeRange, timeEl, statusEl, speedBtn, speedMenu, fullscreenBtn,
      frame, topbar, topbarTitle, epBadge, langPillMini,
      langToggle, captionsBtn, settingsBtn, settingsMenu, pipBtn, theaterBtn,
      bufferOverlay, kbdHint, playerRoot;

  let hasSource   = false;
  let idleTimer   = null;
  let dragging    = false;
  let kbdHintShown = false;
  let sources     = null;   // { vf, vo }
  let currentLang = "vf";
  let chapters    = [];

  function fmt(t) {
    if (!isFinite(t) || t < 0) t = 0;
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function setControlsEnabled(enabled) {
    [playBtn, skipBackBtn, skipForwardBtn, muteBtn, volumeRange, speedBtn,
     fullscreenBtn, bigPlay, captionsBtn, settingsBtn, pipBtn, theaterBtn]
      .forEach(el => { if (el) el.disabled = !enabled; });
    langToggle?.querySelectorAll(".player-lang-btn").forEach(b => { b.disabled = !enabled; });
  }

  function setStatus(text) { statusEl.textContent = text; }

  function paintPlayIcon(playing) {
    [bigPlay, playBtn].forEach(btn => {
      const span = btn.querySelector("span[data-icon]");
      span.setAttribute("data-icon", playing ? "pause" : "play");
    });
    paintIcons(bigPlay);
    paintIcons(playBtn);
  }

  function paintVolumeIcon() {
    const v = video.muted ? 0 : video.volume;
    muteBtn.classList.toggle("is-muted", v === 0);
  }

  function showOverlay(show) { overlay.classList.toggle("is-hidden", !show); }

  function resetIdle() {
    frame.classList.remove("is-idle");
    clearTimeout(idleTimer);
    if (!video.paused) {
      idleTimer = setTimeout(() => frame.classList.add("is-idle"), 2600);
    }
  }

  function togglePlay() {
    if (!hasSource) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
    maybeShowKbdHint();
  }

  function maybeShowKbdHint() {
    if (kbdHintShown || !kbdHint) return;
    kbdHintShown = true;
    kbdHint.hidden = false;
    // relance l'animation CSS proprement si elle a déjà tourné
    kbdHint.style.animation = "none";
    void kbdHint.offsetWidth;
    kbdHint.style.animation = "";
    setTimeout(() => { if (kbdHint) kbdHint.hidden = true; }, 3600);
  }

  function seekBy(delta) {
    if (!hasSource) return;
    video.currentTime = Math.min(Math.max(0, video.currentTime + delta), video.duration || 0);
  }

  function ratioFromClientX(clientX) {
    const rect = progress.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }

  function seekToClientX(clientX) {
    if (!hasSource || !video.duration) return;
    const ratio = ratioFromClientX(clientX);
    video.currentTime = ratio * video.duration;
    updateProgressUI(ratio);
  }

  function updateProgressUI(ratio) {
    const pct = Math.round(ratio * 1000) / 10;
    progressFill.style.width   = pct + "%";
    progressHandle.style.left  = pct + "%";
    progress.setAttribute("aria-valuenow", String(Math.round(pct)));
  }

  function updateHoverTooltip(clientX) {
    if (!progressTooltip || !hasSource || !video.duration) return;
    const ratio = ratioFromClientX(clientX);
    const rect  = progress.getBoundingClientRect();
    progressTooltip.hidden = false;
    progressTooltip.textContent = fmt(ratio * video.duration);
    progressTooltip.style.left = (clientX - rect.left) + "px";
  }

  function renderChapterMarkers() {
    if (!progressChapters) return;
    if (!chapters.length || !video.duration) { progressChapters.innerHTML = ""; return; }
    progressChapters.innerHTML = chapters.map(c => {
      const pct = Math.min(100, Math.max(0, (c.time / video.duration) * 100));
      return `<span class="player-chapter-mark" style="left:${pct}%" title="${(c.label || "").replace(/"/g, "&quot;")}"></span>`;
    }).join("");
  }

  function setSpeed(rate) {
    video.playbackRate = rate;
    speedBtn.textContent = rate + "x";
    speedMenu.querySelectorAll("button").forEach(b =>
      b.classList.toggle("is-active", Number(b.dataset.speed) === rate)
    );
    closeMenu(speedMenu, speedBtn);
  }

  function openMenu(menu, btn)  { closeAllMenus(); menu.hidden = false; btn.setAttribute("aria-expanded", "true"); }
  function closeMenu(menu, btn) { menu.hidden = true;  btn.setAttribute("aria-expanded", "false"); }
  function closeAllMenus() {
    closeMenu(speedMenu, speedBtn);
    closeMenu(settingsMenu, settingsBtn);
  }

  function setQuality(label, btnEl) {
    settingsMenu.querySelectorAll("button[data-quality]").forEach(b => b.classList.toggle("is-active", b === btnEl));
    setStatus(label === "auto" ? "" : `Qualité : ${label}p`);
    closeMenu(settingsMenu, settingsBtn);
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) frame.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  }

  function togglePip() {
    if (!hasSource) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture?.().catch(() => {});
    } else if (document.pictureInPictureEnabled) {
      video.requestPictureInPicture?.().catch(() => {});
    }
  }

  function toggleTheater() {
    const active = document.body.classList.toggle("theater-mode");
    theaterBtn.setAttribute("aria-pressed", String(active));
  }

  function toggleCaptions() {
    if (!video.textTracks.length) return;
    const track = video.textTracks[0];
    const on = track.mode !== "showing";
    track.mode = on ? "showing" : "hidden";
    captionsBtn.setAttribute("aria-pressed", String(on));
  }

  /* Bascule VF / VO en conservant la position de lecture en cours. */
  function setLanguage(lang, { resume = true } = {}) {
    if (!sources || !sources[lang]) return;
    currentLang = lang;
    langToggle.querySelectorAll(".player-lang-btn").forEach(b =>
      b.classList.toggle("is-active", b.dataset.lang === lang)
    );
    if (langPillMini) {
      langPillMini.hidden = false;
      langPillMini.textContent = lang === "vf" ? "VF" : "VOSTFR";
    }
    if (!hasSource) return;
    const wasPlaying = !video.paused;
    const t = video.currentTime;
    video.src = sources[lang];
    if (resume) {
      const onReady = () => {
        video.currentTime = t;
        if (wasPlaying) video.play().catch(() => {});
        video.removeEventListener("loadedmetadata", onReady);
      };
      video.addEventListener("loadedmetadata", onReady);
    }
    video.load();
  }

  function bindEvents() {
    bigPlay.addEventListener("click", togglePlay);
    playBtn.addEventListener("click", togglePlay);
    skipBackBtn.addEventListener("click", () => seekBy(-10));
    skipForwardBtn.addEventListener("click", () => seekBy(10));

    muteBtn.addEventListener("click", () => {
      video.muted = !video.muted;
      paintVolumeIcon();
    });
    volumeRange.addEventListener("input", () => {
      video.volume = Number(volumeRange.value);
      video.muted  = video.volume === 0;
      paintVolumeIcon();
    });

    progress.addEventListener("pointerdown", (e) => {
      if (!hasSource) return;
      dragging = true;
      seekToClientX(e.clientX);
    });
    window.addEventListener("pointermove", (e) => {
      if (dragging) seekToClientX(e.clientX);
      if (progress.matches(":hover") || dragging) updateHoverTooltip(e.clientX);
    });
    window.addEventListener("pointerup", () => { dragging = false; });
    progress.addEventListener("pointerleave", () => { if (progressTooltip) progressTooltip.hidden = true; });
    progress.addEventListener("keydown", (e) => {
      if (!hasSource) return;
      if (e.key === "ArrowRight") seekBy(5);
      if (e.key === "ArrowLeft")  seekBy(-5);
    });

    speedBtn.addEventListener("click", () => speedMenu.hidden ? openMenu(speedMenu, speedBtn) : closeMenu(speedMenu, speedBtn));
    speedMenu.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-speed]");
      if (btn) setSpeed(Number(btn.dataset.speed));
    });

    settingsBtn.addEventListener("click", () => settingsMenu.hidden ? openMenu(settingsMenu, settingsBtn) : closeMenu(settingsMenu, settingsBtn));
    settingsMenu.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-quality]");
      if (btn) setQuality(btn.dataset.quality, btn);
    });

    document.addEventListener("click", (e) => {
      if (!speedBtn.contains(e.target) && !speedMenu.contains(e.target)) closeMenu(speedMenu, speedBtn);
      if (!settingsBtn.contains(e.target) && !settingsMenu.contains(e.target)) closeMenu(settingsMenu, settingsBtn);
    });

    langToggle.addEventListener("click", (e) => {
      const btn = e.target.closest(".player-lang-btn");
      if (!btn || btn.disabled) return;
      setLanguage(btn.dataset.lang);
    });

    captionsBtn.addEventListener("click", toggleCaptions);
    pipBtn.addEventListener("click", togglePip);
    theaterBtn.addEventListener("click", toggleTheater);
    fullscreenBtn.addEventListener("click", toggleFullscreen);

    video.addEventListener("play",  () => { paintPlayIcon(true);  showOverlay(false); resetIdle(); });
    video.addEventListener("pause", () => { paintPlayIcon(false); frame.classList.remove("is-idle"); });
    video.addEventListener("timeupdate", () => {
      if (!video.duration) return;
      updateProgressUI(video.currentTime / video.duration);
      timeEl.textContent = `${fmt(video.currentTime)} / ${fmt(video.duration)}`;
    });
    video.addEventListener("loadedmetadata", renderChapterMarkers);
    video.addEventListener("progress", () => {
      if (!video.duration || !video.buffered.length) return;
      const end = video.buffered.end(video.buffered.length - 1);
      progressBuffered.style.width = Math.min(100, (end / video.duration) * 100) + "%";
    });
    video.addEventListener("volumechange", paintVolumeIcon);
    video.addEventListener("ended", () => { frame.classList.remove("is-idle"); showOverlay(true); });
    video.addEventListener("waiting", () => { setStatus("Mise en mémoire tampon…"); bufferOverlay.hidden = false; });
    video.addEventListener("playing", () => { setStatus(""); bufferOverlay.hidden = true; });
    video.addEventListener("canplay", () => { bufferOverlay.hidden = true; });

    frame.addEventListener("mousemove", resetIdle);
    frame.addEventListener("mouseleave", () => { if (!video.paused) frame.classList.add("is-idle"); });

    /* Double-clic / double-tap : recule ou avance de 10s selon le côté de l'écran. */
    frame.addEventListener("dblclick", (e) => {
      if (!hasSource) return;
      const rect = frame.getBoundingClientRect();
      const isRight = (e.clientX - rect.left) > rect.width / 2;
      seekBy(isRight ? 10 : -10);
    });

    document.addEventListener("fullscreenchange", () => {
      fullscreenBtn.setAttribute("aria-pressed", String(!!document.fullscreenElement));
    });

    document.addEventListener("keydown", (e) => {
      if (!hasSource) return;
      if (!document.activeElement || document.activeElement === document.body || frame.contains(document.activeElement)) {
        if (e.code === "Space") { e.preventDefault(); togglePlay(); }
        if (e.key === "f") toggleFullscreen();
        if (e.key === "m") { video.muted = !video.muted; paintVolumeIcon(); }
        if (e.key === "t") toggleTheater();
      }
    });
  }

  return {
    init() {
      playerRoot       = document.getElementById("player");
      frame            = document.querySelector(".player-frame");
      video            = document.getElementById("player-video");
      overlay          = document.getElementById("player-overlay");
      bigPlay          = document.getElementById("player-big-play");
      controls         = document.getElementById("player-controls");
      progress         = document.getElementById("player-progress");
      progressFill     = document.getElementById("player-progress-fill");
      progressBuffered = document.getElementById("player-buffered");
      progressHandle   = document.getElementById("player-progress-handle");
      progressTooltip  = document.getElementById("player-progress-tooltip");
      progressChapters = document.getElementById("player-progress-chapters");
      playBtn          = document.getElementById("player-play");
      skipBackBtn      = document.getElementById("player-skip-back");
      skipForwardBtn   = document.getElementById("player-skip-forward");
      muteBtn          = document.getElementById("player-mute");
      volumeRange      = document.getElementById("player-volume-range");
      timeEl           = document.getElementById("player-time");
      statusEl         = document.getElementById("player-status");
      speedBtn         = document.getElementById("player-speed");
      speedMenu        = document.getElementById("player-speed-menu");
      fullscreenBtn    = document.getElementById("player-fullscreen");
      topbar           = document.getElementById("player-topbar");
      topbarTitle      = document.getElementById("player-topbar-title");
      epBadge          = document.getElementById("player-ep-badge");
      langPillMini     = document.getElementById("player-lang-pill-mini");
      langToggle       = document.getElementById("player-lang-toggle");
      captionsBtn      = document.getElementById("player-captions");
      settingsBtn      = document.getElementById("player-settings");
      settingsMenu     = document.getElementById("player-settings-menu");
      pipBtn           = document.getElementById("player-pip");
      theaterBtn       = document.getElementById("player-theater");
      bufferOverlay    = document.getElementById("player-buffer-overlay");
      kbdHint          = document.getElementById("player-kbd-hint");

      if (!video) return;

      /* Si PiP n'est pas supporté par le navigateur, on masque le bouton
         plutôt que de laisser un contrôle qui ne fera jamais rien. */
      if (!document.pictureInPictureEnabled) pipBtn.style.display = "none";

      bindEvents();
      setControlsEnabled(false);
      showOverlay(true);
    },

    /**
     * Branche une vraie source.
     * @param {string|{vf?:string, vo?:string}} src  URL unique, ou objet { vf, vo } pour activer le switch de langue.
     * @param {object} opts
     */
    load(src, opts = {}) {
      if (!video) return;
      const { poster = "", title = "", epLabel = "", lang = "vf", subtitles = null, chapters: chs = [] } = opts;

      sources = typeof src === "string" ? { vf: src } : (src || {});
      chapters = Array.isArray(chs) ? chs : [];

      const hasVF = !!sources.vf, hasVO = !!sources.vo;
      langToggle.querySelectorAll(".player-lang-btn").forEach(b => {
        const avail = b.dataset.lang === "vf" ? hasVF : hasVO;
        b.style.display = avail ? "" : "none";
      });
      langToggle.style.display = (hasVF && hasVO) ? "" : "none";

      const startLang = sources[lang] ? lang : (hasVF ? "vf" : "vo");

      video.pause();
      video.poster = poster;
      hasSource = true;
      setControlsEnabled(true);
      setStatus("");
      showOverlay(true);
      document.getElementById("player-empty-msg").parentElement
        .querySelector(".player-empty-art")?.style.setProperty("display", "none");

      if (topbarTitle) topbarTitle.textContent = title;
      if (epBadge && epLabel) epBadge.textContent = epLabel;

      /* Sous-titres (pertinents surtout en VOSTFR) */
      video.querySelectorAll("track").forEach(t => t.remove());
      if (Array.isArray(subtitles)) {
        subtitles.forEach(s => {
          const track = document.createElement("track");
          track.kind = "subtitles";
          track.src = s.src;
          track.srclang = s.srclang || "fr";
          track.label = s.label || "Français";
          if (s.default) track.default = true;
          video.appendChild(track);
        });
      }
      captionsBtn.style.display = subtitles?.length ? "" : "none";

      setLanguage(startLang, { resume: false });
    },

    /* Remet le lecteur à l'état "pas de source", avec un message
       contextuel (ex : titre de l'épisode sélectionné). */
    unload(message) {
      if (!video) return;
      video.pause();
      video.removeAttribute("src");
      video.querySelectorAll("track").forEach(t => t.remove());
      video.load();
      hasSource = false;
      sources = null;
      bufferOverlay.hidden = true;
      setControlsEnabled(false);
      setStatus("Pas de source");
      showOverlay(true);
      const msgEl = document.getElementById("player-empty-msg");
      const art   = document.querySelector(".player-empty-art");
      if (art) art.style.display = "";
      if (langPillMini) langPillMini.hidden = true;
      if (msgEl) {
        const p = msgEl.querySelector("p") || msgEl;
        p.innerHTML = message || "Aucune source vidéo configurée pour le moment.";
      }
    },
  };
})();

document.addEventListener("DOMContentLoaded", () => Player.init());
