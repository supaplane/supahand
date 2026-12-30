(() => {
  const root = document.documentElement;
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
      themeButton.setAttribute("title", nextLabel);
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

  function playDemo() {
    if (!demo) return;
    if (reducedMotion.matches) {
      demo.classList.add("is-playing");
      return;
    }
    demo.classList.remove("is-playing");
    void demo.getBoundingClientRect();
    demo.classList.add("is-playing");
  }

  if (demo) {
    if (reducedMotion.matches) demo.classList.add("is-playing");
    else window.setTimeout(playDemo, 320);
    replayButton?.addEventListener("click", playDemo);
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

  document.querySelectorAll("[data-copy]").forEach((button) => {
    const original = button.textContent.trim();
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
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        button.textContent = original;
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
        if (key === id) link.setAttribute("aria-current", "true");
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
