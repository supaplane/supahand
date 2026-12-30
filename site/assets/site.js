(() => {
  const root = document.documentElement;
  root.classList.add("js");
  const themeKey = "supahand.site.theme";
  const themeButton = document.querySelector("[data-theme-toggle]");
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function applyTheme(theme, persist = true) {
    const next = theme === "light" ? "light" : "dark";
    root.dataset.theme = next;
    if (persist) {
      try {
        localStorage.setItem(themeKey, next);
      } catch {
        /* The theme still applies for this page. */
      }
    }
    if (themeButton) {
      const nextLabel =
        next === "light" ? "Switch to dark theme" : "Switch to light theme";
      themeButton.setAttribute("aria-label", nextLabel);
    }
    if (themeMeta) {
      themeMeta.setAttribute("content", next === "light" ? "#f5f0e8" : "#121212");
    }
  }

  try {
    const saved = localStorage.getItem(themeKey);
    if (saved === "light" || saved === "dark") applyTheme(saved, false);
    else applyTheme("dark", false);
  } catch {
    applyTheme("dark", false);
  }

  themeButton?.addEventListener("click", () => {
    applyTheme(root.dataset.theme === "light" ? "dark" : "light");
  });

  const header = document.querySelector(".site-header");
  if (header) {
    const syncHeader = () => {
      header.dataset.scrolled = window.scrollY > 8 ? "true" : "false";
    };
    syncHeader();
    window.addEventListener("scroll", syncHeader, { passive: true });
  }

  const demo = document.querySelector("[data-demo]");
  const replayButton = document.querySelector("[data-replay-demo]");
  const demoStatus = document.querySelector("[data-demo-status]");
  const commandButtons = [...document.querySelectorAll("[data-demo-command]")];
  const actionButtons = [...document.querySelectorAll("[data-demo-action]")];
  const guideCommand = demo?.querySelector(".demo-guide-command");
  const demoDesc = document.querySelector("#demo-desc");
  const ring = demo?.querySelector(".ink-ring");
  const box = demo?.querySelector(".ink-box");
  const arrow = demo?.querySelector(".ink-arrow");
  const arrowhead = demo?.querySelector(".ink-arrowhead");
  const label = demo?.querySelector(".ink-label");
  const labelRect = label?.querySelector("rect");
  const labelText = label?.querySelector("text");

  const paths = {
    save: {
      shaft: "M474 200C550 196 606 152 614 92",
      head: "M602 104L614 88L628 102",
      labelRectX: 574,
      labelTextX: 614,
    },
    search: {
      shaft: "M474 200C530 196 560 152 512 92",
      head: "M500 104L512 88L526 102",
      labelRectX: 472,
      labelTextX: 512,
    },
  };

  let currentCommand = "circle";
  let initialTimer = 0;

  function stopInitialTimer() {
    window.clearTimeout(initialTimer);
    initialTimer = 0;
  }

  function describe(command) {
    if (command === "clear") {
      return "A synthetic practice note with Search and Save buttons. The ink is cleared. A floating Guide bar below reads Clear.";
    }
    if (command === "box") {
      return "A synthetic practice note with Search and Save buttons. A box is drawn around Search. A floating Guide bar below reads Box Search.";
    }
    if (command === "arrow") {
      return "A synthetic practice note with Search and Save buttons. An arrow and Search label point at Search. A floating Guide bar below reads Arrow Search.";
    }
    return "A synthetic practice note with Search and Save buttons. A ring, arrow and Save label appear around Save. A floating Guide bar below reads Circle Save.";
  }

  function playInk() {
    if (!demo || currentCommand === "clear") return;
    if (reducedMotion.matches) {
      demo.classList.add("is-playing");
      return;
    }
    demo.classList.remove("is-playing");
    void demo.getBoundingClientRect();
    demo.classList.add("is-playing");
  }

  function setDemoCommand(command, { animate = true } = {}) {
    if (!demo) return;
    currentCommand =
      command === "clear"
        ? "clear"
        : ["circle", "arrow", "box"].includes(command)
          ? command
          : "circle";

    commandButtons.forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.demoCommand === currentCommand),
      );
    });

    demo.classList.remove("is-cleared");
    if (demoDesc) demoDesc.textContent = describe(currentCommand);

    if (currentCommand === "clear") {
      demo.classList.remove("is-playing");
      demo.classList.add("is-cleared");
      if (guideCommand) guideCommand.textContent = "Clear";
      if (demoStatus) demoStatus.textContent = "Ink cleared.";
      return;
    }

    const isCircle = currentCommand === "circle";
    const isBox = currentCommand === "box";
    const target = isCircle ? "Save" : "Search";
    const route = isCircle ? paths.save : paths.search;

    if (guideCommand) {
      guideCommand.textContent = `${isBox ? "Box" : isCircle ? "Circle" : "Arrow"} ${target}`;
    }
    if (ring) ring.style.display = isCircle ? "" : "none";
    if (box) box.style.display = isBox ? "inline" : "none";
    if (arrow) {
      arrow.style.display = isBox ? "none" : "";
      arrow.setAttribute("d", route.shaft);
    }
    if (arrowhead) {
      arrowhead.style.display = isBox ? "none" : "";
      arrowhead.setAttribute("d", route.head);
    }
    if (label) label.style.display = isBox ? "none" : "";
    if (labelRect) labelRect.setAttribute("x", String(route.labelRectX));
    if (labelText) {
      labelText.textContent = target;
      labelText.setAttribute("x", String(route.labelTextX));
    }
    if (demoStatus) {
      demoStatus.textContent = isCircle
        ? "Try Save through the ring."
        : isBox
          ? "Boxed Search."
          : "The arrow points to Search.";
    }
    if (animate) playInk();
    else demo.classList.add("is-playing");
  }

  commandButtons.forEach((button) => {
    button.addEventListener("click", () => {
      stopInitialTimer();
      setDemoCommand(button.dataset.demoCommand);
    });
  });

  actionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      stopInitialTimer();
      if (button.dataset.demoAction === "save") {
        if (demoStatus) demoStatus.textContent = "Notes saved.";
      } else if (button.dataset.demoAction === "search") {
        if (demoStatus) demoStatus.textContent = "Search opened.";
      }
    });
  });

  replayButton?.addEventListener("click", () => {
    stopInitialTimer();
    setDemoCommand(currentCommand === "clear" ? "circle" : currentCommand);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !demo) return;
    const rect = demo.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) return;
    event.preventDefault();
    stopInitialTimer();
    setDemoCommand("clear");
  });

  if (demo) {
    if (reducedMotion.matches) setDemoCommand("circle", { animate: false });
    else initialTimer = window.setTimeout(() => setDemoCommand("circle"), 320);
  }

  const previewImage = document.querySelector("[data-preview-image]");
  const previewToggle = document.querySelector("[data-preview-toggle]");
  let previewPaused = false;

  function setPreviewPaused(paused) {
    previewPaused = paused;
    if (!previewImage) return;
    previewImage.src = paused
      ? previewImage.dataset.still
      : previewImage.dataset.animated;
    if (previewToggle) {
      previewToggle.setAttribute("aria-pressed", String(paused));
      previewToggle.textContent = paused ? "Play preview" : "Pause preview";
    }
  }

  previewToggle?.addEventListener("click", () => {
    setPreviewPaused(!previewPaused);
  });

  if (previewImage && reducedMotion.matches) {
    setPreviewPaused(true);
    if (previewToggle) previewToggle.hidden = true;
  }

  const revealNodes = [...document.querySelectorAll("[data-reveal]")];
  if (revealNodes.length) {
    if (reducedMotion.matches || !("IntersectionObserver" in window)) {
      revealNodes.forEach((node) => node.classList.add("is-visible"));
    } else {
      const revealObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          });
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
      );
      revealNodes.forEach((node) => revealObserver.observe(node));
    }
  }

  document.addEventListener("focusin", (event) => {
    const reveal = event.target.closest?.("[data-reveal]");
    if (reveal) reveal.classList.add("is-visible");
  });

  const liveRegion = document.createElement("span");
  liveRegion.className = "sr-only";
  liveRegion.setAttribute("role", "status");
  liveRegion.setAttribute("aria-live", "polite");
  document.body.append(liveRegion);

  document.querySelectorAll("[data-copy]").forEach((button) => {
    const originalText = button.textContent.trim();
    const originalLabel =
      button.getAttribute("aria-label") || `Copy ${originalText.toLowerCase()}`;
    let resetTimer = 0;
    button.addEventListener("click", async () => {
      const wrap = button.closest(".code-wrap");
      const code = wrap?.querySelector("code");
      const text = code?.textContent?.trim() ?? "";
      if (!text) return;
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          copied = true;
        }
      } catch {
        copied = false;
      }
      if (!copied) {
        try {
          const range = document.createRange();
          range.selectNodeContents(code);
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
          copied = document.execCommand("copy");
        } catch {
          copied = false;
        }
      }
      button.textContent = copied ? "Copied" : "Select";
      button.classList.toggle("copied", copied);
      button.setAttribute(
        "aria-label",
        copied
          ? `${originalLabel} — copied`
          : "Copy failed. Select the command and copy it manually.",
      );
      liveRegion.textContent = copied
        ? "Copied to clipboard."
        : "Copy failed. Select the command and copy it manually.";
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        button.textContent = originalText;
        button.setAttribute("aria-label", originalLabel);
        button.classList.remove("copied");
      }, 1800);
    });
  });

  const docNav = document.querySelector("[data-doc-nav]");
  const docSections = [...document.querySelectorAll("[data-doc-section]")];
  if (docNav && docSections.length) {
    const links = new Map(
      [...docNav.querySelectorAll('a[href^="#"]')].map((link) => [
        link.getAttribute("href").slice(1),
        link,
      ]),
    );
    const setActive = (id) => {
      links.forEach((link, key) => {
        if (key === id) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    };
    setActive(docSections[0].id);
    if ("IntersectionObserver" in window) {
      const sectionObserver = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible[0]) setActive(visible[0].target.id);
        },
        { rootMargin: "-18% 0px -68% 0px", threshold: 0 },
      );
      docSections.forEach((section) => sectionObserver.observe(section));
    }
  }
})();
