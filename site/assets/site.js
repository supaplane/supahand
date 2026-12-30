(() => {
  const root = document.documentElement;
  const themeKey = "supahand.site.theme";
  const themeToggle = document.querySelector("[data-theme-toggle]");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const prefersLight = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

  const live = document.createElement("div");
  live.className = "sr-only";
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");
  document.body.append(live);

  const announce = (message) => {
    live.textContent = message;
  };

  const commands = {
    circle: {
      alt: "Actual Electron capture of Circle Save drawing a ring around Save and a label in the practice window.",
      caption: "Actual Electron capture. Circle Save draws a ring around Save.",
    },
    arrow: {
      alt: "Actual Electron capture of Arrow Search drawing an arrow and label toward Search.",
      caption: "Actual Electron capture. Arrow Search points to Search.",
    },
    box: {
      alt: "Actual Electron capture of Box Search drawing a box around Search.",
      caption: "Actual Electron capture. Box Search draws a box around Search.",
    },
  };

  const commandButtons = [...document.querySelectorAll("[data-command]")];
  const commandImage = document.querySelector("[data-command-image]");
  const commandCaption = document.querySelector("[data-command-caption]");
  let currentCommand = commandButtons.find((button) => button.getAttribute("aria-pressed") === "true")?.dataset.command || "arrow";
  let currentTheme = root.dataset.theme === "light" ? "light" : "dark";

  const applyCommandImage = () => {
    if (!commandImage) return;
    const activeButton = commandButtons.find((button) => button.dataset.command === currentCommand);
    const source = currentTheme === "light" ? activeButton?.dataset.light : activeButton?.dataset.dark;
    if (source) commandImage.src = source;
    const command = commands[currentCommand];
    if (command) {
      commandImage.alt = command.alt;
      if (commandCaption) commandCaption.textContent = command.caption;
    }
  };

  const applyTheme = (theme) => {
    currentTheme = theme === "light" ? "light" : "dark";
    root.dataset.theme = currentTheme;
    document.querySelectorAll("[data-theme-image]").forEach((image) => {
      const source = currentTheme === "light" ? image.dataset.light : image.dataset.dark;
      if (source) image.src = source;
    });
    applyCommandImage();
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

  themeToggle?.addEventListener("click", () => {
    const next = currentTheme === "dark" ? "light" : "dark";
    try {
      window.localStorage.setItem(themeKey, next);
    } catch {
      /* Theme still applies for this page view when storage is unavailable. */
    }
    applyTheme(next);
    announce(next === "dark" ? "Dark theme applied." : "Light theme applied.");
  });

  prefersLight?.addEventListener?.("change", (event) => {
    try {
      if (window.localStorage.getItem(themeKey)) return;
    } catch {
      /* Fall through and follow the system theme. */
    }
    applyTheme(event.matches ? "light" : "dark");
  });

  commandButtons.forEach((button) => {
    button.addEventListener("click", () => {
      currentCommand = button.dataset.command;
      commandButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
      applyCommandImage();
    });
  });

  document.querySelectorAll("[data-copy]").forEach((button) => {
    button.addEventListener("click", async () => {
      const code = button.closest(".code-wrap")?.querySelector("code")?.textContent || "";
      try {
        await navigator.clipboard.writeText(code);
        button.textContent = "Copied";
        button.classList.add("copied");
        announce("Setup commands copied.");
        window.setTimeout(() => {
          button.textContent = "Copy";
          button.classList.remove("copied");
        }, 2000);
      } catch {
        announce("Copy failed. Select the command and copy it.");
      }
    });
  });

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
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible) setActive(labelBySection.get(visible.target));
      },
      { rootMargin: "-18% 0px -68% 0px", threshold: 0 },
    );
    sections.forEach((section) => observer.observe(section));
  }
})();
