// Landing page: Forest · Sun · River
// Opening a section on hover or focus is pure CSS (css/landing.css, "Open state").
// This script only adds:
//  1. Soft seam lines along the three dividing edges (read from the CSS variables).
//  2. Tap-to-open on touch screens, where there is no hover.
//  3. Entering a section: a click on an open section zooms into it and goes
//     to its page; coming back, the zoom plays in reverse.
// The theme picker and the fog between pages are shared: see js/site.js.

(function () {
  const stage = document.querySelector(".stage");
  const panels = document.querySelectorAll(".panel");

  // ---- 1. Seam lines -------------------------------------------------
  function drawSeams() {
    const styles = getComputedStyle(document.documentElement);
    const meetX = parseFloat(styles.getPropertyValue("--meet-x"));
    const meetY = parseFloat(styles.getPropertyValue("--meet-y"));
    const edgeY = parseFloat(styles.getPropertyValue("--edge-y"));

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "seams");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");

    const lines = [
      [0, edgeY, meetX, meetY],     // left edge  -> centre
      [100, edgeY, meetX, meetY],   // right edge -> centre
      [meetX, meetY, meetX, 100],   // centre     -> bottom
    ];

    lines.forEach(([x1, y1, x2, y2]) => {
      const line = document.createElementNS(svgNS, "line");
      line.setAttribute("x1", x1);
      line.setAttribute("y1", y1);
      line.setAttribute("x2", x2);
      line.setAttribute("y2", y2);
      svg.appendChild(line);
    });

    stage.appendChild(svg);
  }

  // ---- 2 and 3. Opening and entering ---------------------------------
  // Mouse: hover opens a section (CSS), a click enters it.
  // Touch: the first tap opens a section and closes the others,
  //        a second tap on the open one enters it.
  // Keyboard: Tab to a section's link opens it (CSS), Enter enters it.
  const root = document.documentElement;

  // The forest and the sun zoom straight in toward a spot in the picture
  // (viewBox units; the zoom itself is CSS, css/landing.css section 8).
  const ZOOM_AT = {
    forest: [1000, 430],  // into the leaves of the big pine in front
    sun: [384, 800],      // the campfire's flames
  };

  // The river's camera dives in and follows the right-hand stream off the
  // edge of the screen: where the camera looks (viewBox units) and how far
  // it's zoomed in, at each point along the way. Played by script, because
  // a path can't be written as a single CSS zoom.
  const RIVER_PATH = [
    { at: 0, look: null, zoom: 1 },          // null: the view as it is
    { at: 0.3, look: [1250, 760], zoom: 1.8 },
    { at: 0.65, look: [1420, 845], zoom: 2.8 },
    { at: 1, look: [1720, 1000], zoom: 3.8 },
  ];
  const RIVER_MS = 1300;
  const reduceMotion = window.Site.reduceMotion;

  const picture = document.querySelector(".landscape");

  // Where a viewBox point lands on screen. Worked out from the picture's
  // size and its "xMidYMid slice" fit rather than measured, because the
  // picture may be zoomed at the time.
  function onScreen([x, y]) {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    const scale = Math.max(w / 1600, h / 1000);
    return [(w - 1600 * scale) / 2 + x * scale, (h - 1000 * scale) / 2 + y * scale];
  }

  // Sets --zoom-at on the picture to the section's spot on screen
  function aimZoom(name) {
    const clamp = (v, size) => Math.min(Math.max(v, size * 0.1), size * 0.9);
    const [x, y] = onScreen(ZOOM_AT[name]);
    // Kept on screen: on a narrow phone the spot can be cropped away
    const sx = clamp(x, stage.clientWidth);
    const sy = clamp(y, stage.clientHeight);
    picture.style.setProperty("--zoom-at", `${sx}px ${sy}px`);
  }

  // The river dive, ready to play forwards (going in) or backwards
  // (coming back). It holds its last frame until cancelled.
  let riverDive = null;

  function makeRiverDive() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    // Keep the camera inside the picture (the svg's own box, which crops
    // the picture), so its edge never shows: the stream runs off the
    // screen, the camera doesn't run off the picture.
    const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
    const frames = RIVER_PATH.map(({ at, look, zoom }) => {
      const [x, y] = look ? onScreen(look) : [w / 2, h / 2];
      const dx = clamp(w / 2 - x * zoom, w - w * zoom, 0);
      const dy = clamp(h / 2 - y * zoom, h - h * zoom, 0);
      return { offset: at, transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${zoom})` };
    });
    riverDive = picture.animate(frames, {
      duration: RIVER_MS,
      easing: "cubic-bezier(0.45, 0, 0.7, 0.3)",
      fill: "both",
    });
    return riverDive;
  }

  function diveBackOut() {
    if (!riverDive) return;
    riverDive.updatePlaybackRate(-1);
    riverDive.play();
    riverDive.finished.then(() => {
      riverDive.cancel();
      riverDive = null;
    });
  }

  const sectionOf = (panel) => panel.className.match(/panel--(\w+)/)[1];

  function enter(panel) {
    if (root.dataset.leaving) return; // already on the way
    const link = panel.querySelector(".panel__enter");
    const name = sectionOf(panel);
    if (name === "river") {
      if (!reduceMotion) makeRiverDive();
      return window.Site.go(link.href, name, RIVER_MS);
    }
    aimZoom(name);
    window.Site.go(link.href, name);
  }

  panels.forEach((panel) => {
    panel.addEventListener("pointerup", (event) => {
      if (event.button !== 0) return;
      if (event.pointerType === "mouse") return enter(panel);
      const wasOpen = panel.classList.contains("is-open");
      if (wasOpen) return enter(panel);
      panels.forEach((p) => p.classList.remove("is-open"));
      panel.classList.add("is-open");
    });

    // Keyboard (and screen readers): the section's own link
    panel.querySelector(".panel__enter").addEventListener("click", (event) => {
      event.preventDefault();
      enter(panel);
    });
  });

  // Coming back from a section page: start zoomed in, then zoom back out.
  // Back/forward can also restore this page still zoomed in; then
  // js/site.js clears data-leaving and the same reverse zoom plays.
  // The section you came back from stays open for a moment while the
  // camera pulls back out of it.
  function zoomBackOut() {
    const from = root.dataset.returning;
    if (!from) return;
    const panel = document.querySelector(`.panel--${from}`);
    if (ZOOM_AT[from]) aimZoom(from);
    if (from === "river" && !reduceMotion) {
      makeRiverDive().pause();
      riverDive.currentTime = RIVER_MS; // start at the end of the dive
    }
    window.Site.revealed.then(() => {
      if (panel) panel.classList.add("is-open");
      delete root.dataset.returning;
      diveBackOut();
      setTimeout(() => panel && panel.classList.remove("is-open"), 1800);
    });
  }

  // Back/forward restored this page mid-dive: play it back out
  addEventListener("pageshow", (event) => {
    if (event.persisted) diveBackOut();
  });

  drawSeams();
  zoomBackOut();
})();
