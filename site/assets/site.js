(() => {
  const root = document.documentElement;
  root.classList.add("js");
  const themeKey = "supahand.site.theme";
  const themeToggle = document.querySelector("[data-theme-toggle]");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const prefersLight = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
  const prefersReducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  const live = document.createElement("div");
  live.className = "sr-only";
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  document.body.append(live);
  const announce = (message) => {
    live.textContent = message;
  };

  /* Hands clap: the same 220ms wrist pivot as design/clap.ts, with no sound on the site. */
  const clapHands = (button) => {
    const hands = button.querySelector(".fold-hands");
    if (!hands || hands.getAnimations({ subtree: true }).length) return false;
    const style = window.getComputedStyle(hands);
    const raw = style.getPropertyValue("--fold-motion-land").trim();
    const duration = raw.endsWith("ms")
      ? parseFloat(raw)
      : raw.endsWith("s")
        ? parseFloat(raw) * 1000
        : parseFloat(raw);
    if (!duration) return false;
    const ease = style.getPropertyValue("--fold-ease-out");
    const contact = 0.5;
    for (const palm of hands.querySelectorAll("[data-palm]")) {
      const side = palm.dataset.palm === "front" ? 1 : -1;
      const pose = (x, angle) => `translateX(${side * x}px) rotate(${side * angle}deg)`;
      palm.animate(
        [
          { transform: pose(0, 0), easing: ease },
          { transform: pose(5, 14), offset: 0.32 },
          { transform: pose(-1, -6), offset: contact, easing: ease },
          { transform: pose(1, 4), offset: 0.72, easing: ease },
          { transform: pose(0, 0) },
        ],
        duration,
      );
    }
    hands.querySelector(".fold-impact")?.animate(
      [
        { opacity: 0, transform: "translateY(3px)" },
        { opacity: 1, offset: 0.15 },
        { opacity: 0, transform: "translateY(-3px)" },
      ],
      { delay: duration * contact, duration: duration * (1 - contact) },
    );
    return true;
  };

  window.supahandClap = clapHands;

  document.querySelectorAll("[data-clap]").forEach((button) => {
    button.addEventListener("click", () => {
      if (clapHands(button)) announce("Hands clapped.");
    });
  });

  let currentTheme = root.dataset.theme === "light" ? "light" : "dark";

  const applyTheme = (theme) => {
    currentTheme = theme === "light" ? "light" : "dark";
    root.dataset.theme = currentTheme;
    document.querySelectorAll("[data-theme-image]").forEach((image) => {
      const source = currentTheme === "light" ? image.dataset.light : image.dataset.dark;
      if (source) image.src = source;
    });
    if (themeToggle) {
      themeToggle.setAttribute("aria-label", currentTheme === "dark" ? "Switch to light theme" : "Switch to dark theme");
    }
    if (themeMeta) {
      const background = window.getComputedStyle(document.body).backgroundColor;
      if (background && background !== "rgba(0, 0, 0, 0)") themeMeta.setAttribute("content", background);
    }
  };

  let savedTheme = null;
  try {
    savedTheme = window.localStorage.getItem(themeKey);
  } catch {
    savedTheme = null;
  }
  if (savedTheme !== "dark" && savedTheme !== "light") {
    savedTheme = prefersLight?.matches ? "light" : "dark";
  }
  applyTheme(savedTheme);

  const preloaded = new Set();
  const preloadTheme = (theme) => {
    document.querySelectorAll("[data-theme-image]").forEach((image) => {
      const source = theme === "light" ? image.dataset.light : image.dataset.dark;
      if (!source || preloaded.has(source)) return;
      preloaded.add(source);
      const preload = new Image();
      preload.src = source;
    });
  };
  themeToggle?.addEventListener("pointerenter", () => preloadTheme(currentTheme === "dark" ? "light" : "dark"));
  themeToggle?.addEventListener("focus", () => preloadTheme(currentTheme === "dark" ? "light" : "dark"));
  themeToggle?.addEventListener("pointerdown", () => preloadTheme(currentTheme === "dark" ? "light" : "dark"));

  themeToggle?.addEventListener("click", () => {
    const next = currentTheme === "dark" ? "light" : "dark";
    const swap = () => {
      try {
        window.localStorage.setItem(themeKey, next);
      } catch {
        /* The theme still applies for this page view when storage is unavailable. */
      }
      applyTheme(next);
      announce(next === "dark" ? "Dark theme applied." : "Light theme applied.");
    };
    if (document.startViewTransition && !prefersReducedMotion?.matches) {
      document.startViewTransition(swap);
    } else {
      swap();
    }
  });

  prefersLight?.addEventListener?.("change", (event) => {
    try {
      if (window.localStorage.getItem(themeKey)) return;
    } catch {
      /* Follow the system theme when storage is unavailable. */
    }
    applyTheme(event.matches ? "light" : "dark");
  });

  /* Copy feedback */

  document.querySelectorAll("[data-copy]").forEach((button) => {
    let resetTimer;
    button.addEventListener("click", async () => {
      const codeElement = button.closest(".code-wrap")?.querySelector("code");
      const code = codeElement?.textContent || "";
      window.clearTimeout(resetTimer);
      try {
        await navigator.clipboard.writeText(code);
        button.textContent = "Copied";
        button.classList.remove("failed");
        button.classList.add("copied");
        announce("Setup commands copied.");
        resetTimer = window.setTimeout(() => {
          button.textContent = "Copy";
          button.classList.remove("copied");
        }, 2000);
      } catch {
        button.textContent = "Selected";
        button.classList.remove("copied");
        button.classList.add("failed");
        if (codeElement && window.getSelection) {
          const range = document.createRange();
          range.selectNodeContents(codeElement);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        }
        announce("Copy failed. The commands are selected. Press Ctrl+C or Cmd+C to copy.");
        resetTimer = window.setTimeout(() => {
          button.textContent = "Copy";
          button.classList.remove("failed");
        }, 4000);
      }
    });
  });

  /* Individual element reveals and the one-time ink ring. Content stays visible without JS. */

  const rises = [...document.querySelectorAll(".rise,.rise-media,.ring")];
  if (rises.length) {
    if (!("IntersectionObserver" in window)) {
      rises.forEach((element) => element.classList.add("is-in"));
    } else {
      const riseObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-in");
              riseObserver.unobserve(entry.target);
            }
          });
        },
        { rootMargin: "0px 0px -12% 0px", threshold: 0 },
      );
      rises.forEach((element) => riseObserver.observe(element));
    }
  }

  /* Docs scrollspy against a one-pixel line below the sticky header. */

  const sidebarLinks = [...document.querySelectorAll('.docs-sidebar a[href^="#"]')];
  const sections = sidebarLinks
    .map((link) => document.getElementById(link.getAttribute("href").slice(1)))
    .filter(Boolean);

  if (sidebarLinks.length && sections.length && "IntersectionObserver" in window) {
    const labelBySection = new Map(
      sidebarLinks.map((link) => [document.getElementById(link.getAttribute("href").slice(1)), link]),
    );
    const setActive = (activeLink) => {
      sidebarLinks.forEach((link) => {
        if (link === activeLink) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    };
    const sectionOffset = () => parseFloat(window.getComputedStyle(document.documentElement).scrollPaddingTop) || 88;
    const activateHash = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const link = sidebarLinks.find((item) => item.getAttribute("href") === `#${id}`);
      if (link) setActive(link);
    };
    let observer;
    const observeSections = () => {
      observer?.disconnect();
      const offset = Math.round(sectionOffset());
      const bottom = Math.max(0, Math.round(window.innerHeight - offset - 1));
      observer = new IntersectionObserver(
        (entries) => {
          const atBottom = Math.ceil(window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 2;
          if (atBottom) {
            setActive(sidebarLinks[sidebarLinks.length - 1]);
            return;
          }
          const visible = entries.find((entry) => entry.isIntersecting);
          if (visible) setActive(labelBySection.get(visible.target));
          else if (window.scrollY < 4) setActive(sidebarLinks[0]);
        },
        { rootMargin: `-${offset}px 0px -${bottom}px 0px`, threshold: 0 },
      );
      sections.forEach((section) => observer.observe(section));
    };
    observeSections();
    window.addEventListener("resize", observeSections);
    if (window.location.hash) activateHash();
    window.addEventListener("hashchange", activateHash);
  }
})();
