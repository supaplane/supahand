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

  document.querySelectorAll("[data-clap]").forEach((button) => {
    button.addEventListener("click", () => {
      if (clapHands(button)) announce("Hands clapped.");
    });
  });

  /* Recording chapters. Times are frame markers from the real Electron recording at 10 fps. */
  const chapters = {
    dark: [
      {
        id: "circle",
        time: 0,
        caption: "Type practice to open the note. Guide circles Save with a ring, arrow and label.",
      },
      {
        id: "saved",
        time: 2.61,
        caption: "Click Save through the ink. The note reports Notes saved.",
      },
      {
        id: "arrow",
        time: 4.22,
        caption: "Arrow Search replaces the ring with an arrow to Search.",
      },
      {
        id: "box",
        time: 8.49,
        caption: "Box Search draws a box around Search.",
      },
    ],
    light: [
      {
        id: "circle",
        time: 0,
        caption: "Type practice to open the note. Guide circles Save with a ring, arrow and label.",
      },
      {
        id: "saved",
        time: 2.28,
        caption: "Click Save through the ink. The note reports Notes saved.",
      },
      {
        id: "arrow",
        time: 3.89,
        caption: "Arrow Search replaces the ring with an arrow to Search.",
      },
      {
        id: "box",
        time: 7.25,
        caption: "Box Search draws a box around Search.",
      },
    ],
  };

  const demo = document.querySelector("[data-demo]");
  const deskView = demo?.querySelector("[data-desk]");
  const video = demo?.querySelector("video");
  const demoToggle = demo?.querySelector("[data-demo-toggle]");
  const demoProgress = demo?.querySelector("[data-demo-progress]");
  const demoTime = demo?.querySelector("[data-demo-time]");
  const demoFullscreen = demo?.querySelector("[data-demo-fullscreen]");
  const demoCaption = demo?.querySelector("[data-demo-caption]");
  const chapterButtons = [...(demo?.querySelectorAll("[data-chapter]") ?? [])];
  let currentTheme = root.dataset.theme === "light" ? "light" : "dark";
  let activeChapter = "circle";
  let pendingChapter = null;
  let userPaused = false;
  let inView = false;
  let metadataReady = false;

  const chapterList = () => chapters[currentTheme] ?? chapters.dark;
  const chapterById = (id) => chapterList().find((chapter) => chapter.id === id) ?? chapterList()[0];
  const restingTime = () => (currentTheme === "light" ? 1.6 : 1.87);
  const seekTarget = (chapterId) => {
    const chapter = chapterById(chapterId);
    if (chapter.id === "circle" && prefersReducedMotion?.matches) return restingTime();
    return chapter.time;
  };
  const formatTime = (value) => {
    const total = Math.max(0, Math.floor(value || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  };

  const syncToggle = () => {
    if (!demoToggle || !video) return;
    const playing = !video.paused && !video.ended;
    demoToggle.textContent = playing ? "Pause" : "Play";
    demoToggle.setAttribute("aria-label", playing ? "Pause app recording" : "Play app recording");
  };

  const syncProgress = () => {
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const current = Math.min(video.currentTime || 0, duration || video.currentTime || 0);
    if (demoProgress) {
      if (duration) demoProgress.max = String(duration);
      if (document.activeElement !== demoProgress || video.paused) demoProgress.value = String(current);
      demoProgress.setAttribute("aria-valuetext", `${formatTime(current)} of ${formatTime(duration || current)}`);
    }
    if (demoTime) demoTime.textContent = `${formatTime(current)} / ${formatTime(duration || current)}`;
  };

  const syncFullscreen = () => {
    if (!demoFullscreen) return;
    const active = Boolean(document.fullscreenElement);
    demoFullscreen.textContent = active ? "Exit fullscreen" : "Fullscreen";
    demoFullscreen.setAttribute("aria-label", active ? "Exit fullscreen recording" : "Fullscreen recording");
  };

  const setChapter = (id, seek = true) => {
    const chapter = chapterById(id);
    activeChapter = chapter.id;
    chapterButtons.forEach((button) => {
      if (button.dataset.chapter === chapter.id) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
    if (demoCaption) demoCaption.textContent = chapter.caption;
    if (video && seek && metadataReady) {
      pendingChapter = null;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const target = seekTarget(chapter.id);
      video.currentTime = duration ? Math.min(target, Math.max(0, duration - 0.05)) : target;
      syncProgress();
    }
  };

  const syncChapterFromTime = () => {
    if (!video) return;
    const list = chapterList();
    let found = list[0];
    for (const chapter of list) {
      if (video.currentTime >= chapter.time - 0.05) found = chapter;
    }
    if (found.id !== activeChapter || demoCaption?.textContent !== found.caption) {
      setChapter(found.id, false);
    }
    syncProgress();
  };

  const canAutoplay = () => !prefersReducedMotion?.matches && inView && !userPaused;

  const attemptPlay = () => {
    if (!video || !metadataReady || !canAutoplay()) return;
    video.play().catch(() => {
      syncToggle();
    });
  };

  const togglePlayback = () => {
    if (!video) return;
    if (video.paused) {
      userPaused = false;
      if (!metadataReady) return;
      video.play().catch(() => syncToggle());
    } else {
      userPaused = true;
      video.pause();
    }
  };

  if (video) {
    video.controls = false;
    video.muted = true;
    video.playsInline = true;
    const onReady = () => {
      metadataReady = true;
      const wantedChapter = pendingChapter ?? activeChapter;
      const chapter = chapterById(wantedChapter);
      pendingChapter = null;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const target = seekTarget(chapter.id);
      if (target > 0 || video.currentTime < chapter.time - 0.05 || video.currentTime > chapter.time + 3) {
        video.currentTime = duration ? Math.min(target, Math.max(0, duration - 0.05)) : target;
      }
      syncProgress();
      syncToggle();
      attemptPlay();
    };
    if (video.readyState >= 1) onReady();
    else video.addEventListener("loadedmetadata", onReady, { once: true });
    video.addEventListener("play", syncToggle);
    video.addEventListener("pause", syncToggle);
    video.addEventListener("loadedmetadata", syncProgress);
    video.addEventListener("timeupdate", syncChapterFromTime);
    video.addEventListener("click", togglePlayback);

    demoToggle?.addEventListener("click", togglePlayback);
    demoProgress?.addEventListener("input", () => {
      if (!video || !metadataReady) return;
      video.currentTime = Number(demoProgress.value);
      syncProgress();
    });

    if (demoFullscreen && document.fullscreenEnabled && demo?.requestFullscreen) {
      demoFullscreen.addEventListener("click", () => {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else {
          demo.requestFullscreen().catch(() => {});
        }
      });
      document.addEventListener("fullscreenchange", syncFullscreen);
    } else {
      demoFullscreen?.setAttribute("hidden", "");
    }

    chapterButtons.forEach((button) => {
      button.addEventListener("click", () => {
        pendingChapter = button.dataset.chapter;
        setChapter(pendingChapter);
        if (!prefersReducedMotion?.matches && !userPaused && metadataReady) {
          video.play().catch(() => syncToggle());
        }
      });
    });

    if ("IntersectionObserver" in window) {
      const videoObserver = new IntersectionObserver(
        (entries) => {
          inView = Boolean(entries[0]?.isIntersecting);
          if (!video) return;
          if (inView) attemptPlay();
          else if (!video.paused) video.pause();
        },
        { threshold: 0.35 },
      );
      videoObserver.observe(deskView ?? video);
    } else {
      inView = true;
    }

    document.addEventListener("visibilitychange", () => {
      if (!video) return;
      if (document.hidden) {
        if (!video.paused) video.pause();
      } else {
        attemptPlay();
      }
    });

    prefersReducedMotion?.addEventListener?.("change", () => {
      if (!video) return;
      if (prefersReducedMotion.matches) {
        if (!video.paused) video.pause();
        if (metadataReady && activeChapter === "circle") {
          const duration = Number.isFinite(video.duration) ? video.duration : 0;
          const target = restingTime();
          video.currentTime = duration ? Math.min(target, Math.max(0, duration - 0.05)) : target;
          syncProgress();
        }
      } else {
        attemptPlay();
      }
      syncToggle();
    });
  }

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
    if (video) {
      const wanted = [`assets/guide-demo-${currentTheme}.mp4`, `assets/guide-demo-${currentTheme}.webm`];
      const poster = currentTheme === "light" ? "assets/guide-poster-light.png" : "assets/guide-poster-dark.png";
      const sources = [...video.querySelectorAll("source")];
      const matches = sources[0]?.getAttribute("src") === wanted[0];
      if (!matches) {
        const wasPlaying = !video.paused && !video.ended;
        const chapterId = pendingChapter ?? activeChapter;
        pendingChapter = null;
        sources.forEach((source, index) => {
          source.src = wanted[index];
        });
        video.poster = poster;
        metadataReady = false;
        video.load();
        const restore = () => {
          metadataReady = true;
          const duration = Number.isFinite(video.duration) ? video.duration : 0;
          const target = seekTarget(chapterId);
          video.currentTime = duration ? Math.min(target, Math.max(0, duration - 0.05)) : target;
          syncProgress();
          syncToggle();
          if (wasPlaying || canAutoplay()) video.play().catch(() => syncToggle());
        };
        video.addEventListener("loadedmetadata", restore, { once: true });
      } else {
        video.poster = poster;
      }
      setChapter(activeChapter, false);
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
