// Shared by every page: the colour theme and the fog between pages.
//
// Load it in <head>, before the stylesheets and without defer/async:
//   <script src="js/site.js"></script>
// so the theme and the first frame of a page change are set before the
// page paints. Put <div class="veil" aria-hidden="true"></div> first in
// <body>.
//
//   1. Memory     what has to last from one page to the next
//   2. Theme      applies the theme, builds the picker (top right)
//   3. Leaving    fog rolls in (and the landing page zooms), then go
//   4. Arriving   a section page clears its fog once it's on screen
//   5. Coming back to the landing page: the zoom plays in reverse
//
// Colours live in css/themes.css, the fog in css/base.css ("Page
// transitions"), the landing page's zoom in css/landing.css and
// js/landing.js.
//
// Links: <a href="index.html" data-transition> plays the fog on its way
// out. Scripts: window.Site.go(href, zoom, ms) does the same.
// A page without the theme picker sets <body data-theme-picker="off">.

(function () {
  const THEMES = [
    ["natural", "Natural"],
    ["cyberpunk", "Neon cyberpunk"],
    ["mono", "Black and white"],
    ["alien", "Alien"],
    ["winter", "Winter"],
  ];
  const DEFAULT_THEME = "natural";
  const LEAVE_MS = 900; // keep in step with --zoom-speed in css/landing.css

  const root = document.documentElement;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const knownTheme = (value) => THEMES.some(([id]) => id === value);


  // ---- 1. Memory -----------------------------------------------------
  // Three places, because each one fails somewhere:
  // - localStorage lasts between visits, but some previews block it;
  // - window.name lasts for the browser tab, back button included;
  // - the address after the # travels with a link, even where neither of
  //   the others lasts from page to page. go() writes it.

  function tabMemory() {
    try {
      const value = JSON.parse(window.name || "{}");
      return value && typeof value === "object" ? value : {};
    } catch (e) {
      return {};
    }
  }

  function remember(key, value, { lasting = false } = {}) {
    if (lasting) {
      try {
        localStorage.setItem(key, value);
      } catch (e) {}
    }
    const memory = tabMemory();
    if (value) memory[key] = value;
    else delete memory[key];
    window.name = JSON.stringify(memory);
  }

  function recall(key) {
    const fromAddress = new URLSearchParams(location.hash.slice(1)).get(key);
    if (fromAddress) return fromAddress;
    try {
      const stored = localStorage.getItem(key);
      if (stored) return stored;
    } catch (e) {}
    return tabMemory()[key] || null;
  }

  // Changes the address after the #, without a new history entry
  function setInAddress(key, value) {
    const hash = new URLSearchParams(location.hash.slice(1));
    if (value) hash.set(key, value);
    else hash.delete(key);
    const rest = hash.toString();
    try {
      history.replaceState(history.state, "", location.pathname + location.search + (rest ? "#" + rest : ""));
    } catch (e) {}
  }


  // ---- 2. Theme ------------------------------------------------------

  function applyTheme(value) {
    if (!knownTheme(value)) return;
    root.dataset.theme = value;
    const select = document.getElementById("theme");
    if (select) select.value = value;
  }

  function chooseTheme(value) {
    applyTheme(value);
    remember("theme", value, { lasting: true });
    if (location.hash.includes("theme=")) setInAddress("theme", value);
  }

  // Does saved storage last from page to page here? Yes on the real site;
  // not in some previews. Where it does, the address can stay clean.
  const storageLasts = (() => {
    try {
      return knownTheme(localStorage.getItem("theme"));
    } catch (e) {
      return false;
    }
  })();

  // Before the first paint
  const startTheme = recall("theme");
  root.dataset.theme = knownTheme(startTheme) ? startTheme : DEFAULT_THEME;
  remember("theme", root.dataset.theme, { lasting: true });
  if (storageLasts) setInAddress("theme", null);

  function buildPicker() {
    if (document.body.dataset.themePicker === "off") return;
    const label = document.createElement("label");
    label.className = "theme-picker";
    label.append("Theme ");

    const select = document.createElement("select");
    select.id = "theme";
    select.autocomplete = "off"; // the browser mustn't restore an old choice on back
    THEMES.forEach(([id, name]) => select.add(new Option(name, id)));
    select.value = root.dataset.theme || DEFAULT_THEME;
    select.addEventListener("change", () => chooseTheme(select.value));

    label.append(select);
    document.body.prepend(label);
  }


  // ---- 3. Leaving ----------------------------------------------------
  // <html data-leaving="forest|sun|river|fade">: the veil rolls in
  // (css/base.css) and, on the landing page, the picture zooms. The theme,
  // and the section being left, travel in the address.
  // `ms` (optional) is how long the way out takes, for a longer zoom.

  function go(href, zoom, ms) {
    if (root.dataset.leaving) return; // already on the way
    root.dataset.leaving = zoom || "fade";
    const url = new URL(href, location.href);
    const handOver = new URLSearchParams();
    if (!storageLasts) handOver.set("theme", root.dataset.theme);
    if (document.body.dataset.section) handOver.set("from", document.body.dataset.section);
    url.hash = handOver.toString();
    if (storageLasts) url.pathname = url.pathname.replace(/\/index\.html$/, "/");
    setTimeout(() => location.assign(url.href), reduceMotion ? 300 : ms || LEAVE_MS);
  }

  function followTransitionLinks(event) {
    const link = event.target.closest("a[data-transition]");
    if (!link || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(link.href, link.dataset.transition);
  }


  // ---- 4. Arriving ---------------------------------------------------
  // Wait until the page is really on screen: during a cross-document view
  // transition the new page doesn't draw its own frames yet, so an
  // animation started earlier would be missed. Then <html data-arrived>
  // lets a section page's fog clear.

  const revealed = new Promise((resolve) => {
    if ("onpagereveal" in window) {
      addEventListener(
        "pagereveal",
        (event) => {
          const vt = event.viewTransition;
          (vt ? vt.finished.catch(() => {}) : Promise.resolve()).then(resolve);
        },
        { once: true }
      );
    } else {
      addEventListener("DOMContentLoaded", () => requestAnimationFrame(resolve));
    }
  });

  revealed.then(() => {
    root.dataset.arrived = "";
  });


  // ---- 5. Coming back ------------------------------------------------
  // The landing page needs to know which section the visitor comes back
  // from before it paints: <html data-returning="forest"> holds the zoom
  // (css/landing.css), then js/landing.js lets it play back out.
  // "Back to the landscape" hands it over in the address; the browser's
  // back button finds it in the tab's memory.

  // A real site serves the landing page at its plain address too
  if (storageLasts && /\/index\.html$/.test(location.pathname)) {
    try {
      history.replaceState(history.state, "", location.pathname.replace(/index\.html$/, "") + location.search + location.hash);
    } catch (e) {}
  }

  const from = new URLSearchParams(location.hash.slice(1)).get("from") || tabMemory()["return-from"];
  if (/^[a-z]+$/.test(from || "")) root.dataset.returning = from;
  if (location.hash.includes("from=")) setInAddress("from", null); // once only

  // Back/forward can restore a page exactly as it was left: zoomed,
  // fogged, and with the theme of back then. Bring it up to date.
  addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    delete root.dataset.leaving;
    applyTheme(recall("theme"));
    if (!document.body.dataset.section) remember("return-from", null);
  });


  document.addEventListener("DOMContentLoaded", () => {
    buildPicker();
    document.addEventListener("click", followTransitionLinks);

    const section = document.body.dataset.section;
    if (section) {
      remember("return-from", section); // so the landing page can zoom back out of it
      delete root.dataset.returning;
    } else if (root.dataset.returning) {
      remember("return-from", null); // js/landing.js plays the zoom back out
    }
  });

  window.Site = { go: go, revealed: revealed, reduceMotion: reduceMotion };
})();
