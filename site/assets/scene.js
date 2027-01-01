/* Hero demo. Each scene is one question: Guide hears it, thinks, draws while it
   answers, then reacts when the person clicks. Scripted, offline, decorative. */
(() => {
  const stage = document.querySelector("[data-stage]");
  if (!stage) return;
  const $ = (selector) => stage.querySelector(selector);
  const view = $("[data-view]");
  const world = $("[data-world]");
  const ink = $("[data-ink]");
  const pointer = $("[data-ptr]");
  const guide = $("[data-guide]");
  const question = $("[data-q]");
  const answer = $("[data-a]");
  const pauseButton = $("[data-pause]");
  const asks = [...stage.querySelectorAll("[data-ask]")];
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const WORLD = { w: 1120, h: 590 };

  /* Clock: every wait can be paused, resumed or dropped when the scene changes. */
  const timers = new Set();
  let paused = false;
  const arm = (timer) => {
    timer.from = performance.now();
    timer.id = setTimeout(() => {
      timers.delete(timer);
      timer.done();
    }, timer.left);
  };
  const wait = (ms) =>
    still.matches
      ? Promise.resolve()
      : new Promise((done) => {
          const timer = { left: ms, done };
          timers.add(timer);
          if (!paused) arm(timer);
        });
  const setPaused = (next) => {
    if (next === paused) return;
    paused = next;
    view.toggleAttribute("data-hold", paused);
    for (const timer of timers) {
      if (paused) {
        clearTimeout(timer.id);
        timer.left = Math.max(0, timer.left - (performance.now() - timer.from));
      } else arm(timer);
    }
  };
  const dropTimers = () => {
    for (const timer of timers) clearTimeout(timer.id);
    timers.clear();
  };
  /* With reduced motion a scene stops here, with its marks on screen. */
  const hold = () => (still.matches ? new Promise(() => {}) : Promise.resolve());

  /* Camera */
  let shot = { wide: [560, 295, 1], phone: [560, 295, 1] };
  const frame = (animate) => {
    const W = view.clientWidth;
    const H = view.clientHeight;
    const phone = W < 620;
    const [cx, cy, zoom] = phone ? shot.phone : shot.wide;
    const scale = Math.max(W / WORLD.w, H / WORLD.h) * zoom;
    const top = phone ? 96 : 0;
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const x = clamp(W / 2 - cx * scale, W - WORLD.w * scale, 0);
    const y = clamp((H + top) / 2 - cy * scale, H - WORLD.h * scale, top);
    world.classList.toggle("cam", animate);
    world.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${scale.toFixed(4)})`;
  };
  const look = (wide, phone, animate = true) => {
    shot = { wide, phone };
    frame(animate);
  };

  /* Geometry in desktop coordinates, unaffected by the camera. */
  const rect = (name) => {
    const element = typeof name === "string" ? $(`.app:not([hidden]) [data-t="${name}"]`) : name;
    const scale = world.getBoundingClientRect().width / WORLD.w;
    const base = world.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return {
      x: (box.left - base.left) / scale,
      y: (box.top - base.top) / scale,
      w: box.width / scale,
      h: box.height / scale,
    };
  };
  const span = (a, b) => ({ x: a.x, y: a.y, w: b.x + b.w - a.x, h: b.y + b.h - a.y });

  /* Ink */
  const mark = (html) => {
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.innerHTML = html;
    ink.append(group);
    return group;
  };
  const ring = (r, px = 12, py = 9) =>
    mark(`<ellipse class="s" pathLength="1" cx="${r.x + r.w / 2}" cy="${r.y + r.h / 2}" rx="${r.w / 2 + px}" ry="${r.h / 2 + py}"/>`);
  const box = (r, p = 2) =>
    mark(`<rect class="s" pathLength="1" x="${r.x - p}" y="${r.y - p}" width="${r.w + p * 2}" height="${r.h + p * 2}" rx="8"/>`);
  const highlight = (r) =>
    mark(`<path class="s hl" pathLength="1" d="M${r.x + 12} ${r.y + r.h / 2}H${r.x + r.w - 12}"/>`);
  const label = (x, y, text) => {
    const width = Math.ceil(text.length * 7.8 + 20);
    return mark(`<g class="tag"><rect x="${x - width / 2}" y="${y - 14}" width="${width}" height="28" rx="8"/><text x="${x}" y="${y}">${text}</text></g>`);
  };
  const step = (x, y, n) =>
    mark(`<g class="num"><circle cx="${x}" cy="${y}" r="14"/><text x="${x}" y="${y}">${n}</text></g>`);
  const arrow = (a, c, b) => {
    const angle = Math.atan2(b.y - c.y, b.x - c.x);
    const wing = (turn) => `${b.x - Math.cos(angle + turn) * 12} ${b.y - Math.sin(angle + turn) * 12}`;
    return mark(
      `<path class="s" pathLength="1" d="M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}"/>` +
        `<path class="s h" pathLength="1" d="M${wing(-Math.PI / 6)}L${b.x} ${b.y}L${wing(Math.PI / 6)}"/>`,
    );
  };
  const wipe = (...groups) => {
    for (const group of groups.length ? groups : [...ink.children]) {
      group.classList.add("out");
      setTimeout(() => group.remove(), still.matches ? 0 : 180);
    }
  };

  /* Guide */
  const clap = () => window.supahandClap?.(guide);
  const say = async (text) => {
    answer.replaceChildren(
      ...text.split(" ").flatMap((word) => {
        const piece = document.createElement("span");
        piece.textContent = word;
        return [piece, " "];
      }),
    );
    guide.dataset.mode = "answer";
    guide.removeAttribute("data-shut");
    for (const piece of answer.querySelectorAll("span")) {
      piece.classList.add("on");
      await wait(38);
    }
  };
  const hear = async (text) => {
    guide.dataset.mode = "listen";
    await wait(620);
    let heard = "";
    for (const word of text.split(" ")) {
      heard += (heard ? " " : "") + word;
      question.textContent = heard;
      await wait(190);
    }
    await wait(260);
    guide.dataset.mode = "think";
    answer.textContent = "Thinking…";
    guide.removeAttribute("data-shut");
    await wait(820);
  };

  /* The person's pointer. Guide never moves it. */
  const point = (x, y) => {
    pointer.style.transform = `translate(${x}px,${y}px)`;
  };
  const place = (x, y) => {
    pointer.style.transition = "none";
    point(x, y);
    void pointer.offsetWidth;
    pointer.style.transition = "";
  };
  const moveTo = async (x, y) => {
    pointer.classList.add("on");
    point(x, y);
    await wait(900);
  };
  const click = async () => {
    pointer.classList.add("down");
    await wait(130);
    pointer.classList.remove("down");
  };

  const scenes = {
    sheet: {
      os: "mac",
      app: "Sheets",
      ask: "Why is this total so low?",
      reset(app) {
        app.querySelector("[data-range]").textContent = "D7";
        app.querySelector(".formula").classList.remove("edit");
        const total = app.querySelector("[data-total]");
        total.textContent = "3,230";
        total.classList.remove("ok");
      },
      start: [[560, 295, 1], [840, 300, 1]],
      async play(app) {
        look([800, 350, 1.2], [852, 360, 1.18]);
        const counted = span(rect("first"), rect("last"));
        const missed = [rect("miss1"), rect("miss2")];
        const talk = say("The sum stops at row 7. Paint and lighting come after it, so they're not counted.");
        await wait(420);
        box(counted, -3);
        await wait(420);
        label(counted.x - 62, counted.y + counted.h / 2, "Counted");
        await wait(520);
        for (const row of missed) {
          highlight(row);
          await wait(260);
        }
        label(counted.x - 62, missed[1].y, "Missed");
        await talk;
        await hold();
        await wait(1900);

        wipe();
        look([488, 220, 1.28], [300, 220, 1.2]);
        const formula = rect("formula");
        say("Change D7 to D9 here and both rows will count.");
        await wait(620);
        ring(formula, 8, 5);
        await wait(360);
        arrow(
          { x: formula.x + formula.w + 70, y: formula.y + 78 },
          { x: formula.x + formula.w + 8, y: formula.y + 84 },
          { x: formula.x + formula.w - 18, y: formula.y + formula.h + 12 },
        );
        label(formula.x + formula.w + 104, formula.y + 78, "To D9");
        await wait(900);
        place(560, 420);
        await moveTo(formula.x + formula.w - 24, formula.y + 14);
        await click();
        app.querySelector(".formula").classList.add("edit");
        await wait(520);
        app.querySelector("[data-range]").textContent = "D";
        await wait(260);
        app.querySelector("[data-range]").textContent = "D9";
        await wait(620);
        app.querySelector(".formula").classList.remove("edit");
        wipe();
        pointer.classList.remove("on");
        look([800, 380, 1.2], [852, 400, 1.18]);
        await wait(560);
        const total = app.querySelector("[data-total]");
        total.textContent = "5,825";
        total.classList.add("ok");
        say("That's it. The total now covers all eight items.");
        clap();
        await wait(1500);
        look([560, 295, 1], [840, 300, 1]);
        await wait(1900);
      },
    },

    photo: {
      os: "mac",
      app: "Photos",
      ask: "Blur behind the plant?",
      reset(app) {
        app.removeAttribute("data-sel");
        app.querySelector(".soft").style.opacity = "";
        app.querySelector("[data-blur]").style.setProperty("--v", 0);
        app.querySelectorAll(".hit").forEach((element) => element.classList.remove("hit"));
      },
      start: [[560, 295, 1], [450, 310, 1]],
      async play(app) {
        look([622, 320, 1.22], [862, 320, 1.16]);
        const subject = rect("subject");
        const invert = rect("invert");
        const blur = rect("blur");
        const talk = say("Yes. Pick out the plant, flip the selection to everything else, then turn up the blur.");
        await wait(520);
        const one = step(subject.x - 20, subject.y + 17, 1);
        await wait(620);
        const two = step(invert.x - 20, invert.y + 17, 2);
        await wait(620);
        const three = step(blur.x - 20, blur.y + 15, 3);
        const circle = ring(subject, 4, 7);
        await talk;
        await hold();
        await wait(900);

        place(620, 470);
        await moveTo(subject.x + subject.w / 2 + 20, subject.y + 18);
        await click();
        $('[data-t="subject"]').classList.add("hit");
        app.dataset.sel = "subject";
        wipe(one, circle);
        await wait(700);
        const circle2 = ring(invert, 4, 7);
        say("Got the plant. Now flip it.");
        await wait(620);
        await moveTo(invert.x + invert.w / 2 + 20, invert.y + 18);
        await click();
        $('[data-t="invert"]').classList.add("hit");
        app.dataset.sel = "invert";
        wipe(two, circle2);
        await wait(620);
        const circle3 = ring(blur, 4, 7);
        say("Drag this until the window looks soft.");
        await wait(620);
        const track = rect($("[data-blur]"));
        await moveTo(track.x + 6, track.y + 2);
        pointer.classList.add("down");
        point(track.x + track.w * 0.72, track.y + 2);
        app.querySelector("[data-blur]").style.setProperty("--v", 0.72);
        const soft = app.querySelector(".soft");
        for (const amount of [0.3, 0.6, 0.85, 1]) {
          soft.style.opacity = amount;
          await wait(190);
        }
        pointer.classList.remove("down");
        app.removeAttribute("data-sel");
        wipe(three, circle3);
        await wait(420);
        pointer.classList.remove("on");
        look([545, 300, 1.08], [430, 310, 1.05]);
        say("Done. Only the background changed.");
        clap();
        await wait(3200);
      },
    },

    prefs: {
      os: "win",
      app: "Settings",
      ask: "Why's my screen orange?",
      tint: true,
      reset(app) {
        app.removeAttribute("data-page");
        app.removeAttribute("data-night");
        app.querySelector("[data-night-text]").textContent = "On until 7:00 am";
      },
      start: [[560, 295, 1], [560, 300, 1]],
      async play(app) {
        look([600, 300, 1.16], [556, 290, 1.08]);
        const display = rect("display");
        const talk = say("Night light came on at sunset. The switch is under Display.");
        await wait(560);
        ring({ ...display, w: 210 }, 4, 3);
        await wait(460);
        arrow(
          { x: display.x + 318, y: display.y + 34 },
          { x: display.x + 276, y: display.y + 44 },
          { x: display.x + 222, y: display.y + 30 },
        );
        label(display.x + 352, display.y + 32, "In here");
        await talk;
        await hold();
        await wait(900);
        place(760, 480);
        await moveTo(display.x + 120, display.y + 30);
        await click();
        wipe();
        await wait(190);
        app.dataset.page = "display";
        await wait(260);
        const night = rect("night");
        look([720, 280, 1.3], [792, 290, 1.1]);
        say("Turn this off. You can also give it later hours.");
        await wait(560);
        ring(night, 10, 9);
        await wait(420);
        label(night.x - 72, night.y + 11, "Switch off");
        await wait(420);
        await moveTo(night.x + 24, night.y + 12);
        await click();
        app.dataset.night = "off";
        app.querySelector("[data-night-text]").textContent = "Off";
        view.removeAttribute("data-tint");
        wipe();
        await wait(520);
        pointer.classList.remove("on");
        look([560, 295, 1], [560, 300, 1]);
        say("There you go. Your colours are back to normal.");
        clap();
        await wait(3200);
      },
    },
  };

  const order = Object.keys(scenes);
  let run = 0;
  const show = async (name) => {
    const mine = ++run;
    dropTimers();
    asks.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.ask === name)));
    const scene = scenes[name];
    const app = $(`[data-scene="${name}"]`);

    world.setAttribute("data-swap", "");
    pointer.classList.remove("on", "down");
    guide.dataset.shut = "";
    await wait(210);
    ink.replaceChildren();
    stage.querySelectorAll("[data-scene]").forEach((element) => {
      element.hidden = element !== app;
    });
    scene.reset(app);
    world.dataset.os = scene.os;
    $("[data-appname]").textContent = scene.app;
    view.toggleAttribute("data-tint", Boolean(scene.tint));
    question.textContent = "";
    look(...scene.start, false);
    world.removeAttribute("data-swap");
    await wait(320);
    await hear(scene.ask);
    if (still.matches) question.textContent = scene.ask;
    await scene.play(app);
    if (mine === run) show(order[(order.indexOf(name) + 1) % order.length]);
  };

  /* Playback: runs while visible, stops for the pause button, a hidden tab or scrolling away. */
  let userPaused = false;
  let visible = true;
  const sync = () => setPaused(userPaused || !visible || document.hidden);
  const paintPause = () => {
    pauseButton.toggleAttribute("data-paused", userPaused);
    pauseButton.setAttribute("aria-label", userPaused ? "Play demo" : "Pause demo");
    pauseButton.hidden = still.matches;
  };
  pauseButton.addEventListener("click", () => {
    userPaused = !userPaused;
    paintPause();
    sync();
  });
  asks.forEach((button) =>
    button.addEventListener("click", () => {
      userPaused = false;
      paintPause();
      sync();
      show(button.dataset.ask);
    }),
  );
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }, { threshold: 0.15 }).observe(view);
  new ResizeObserver(() => frame(false)).observe(view);
  still.addEventListener("change", () => {
    paintPause();
    show(asks.find((button) => button.getAttribute("aria-pressed") === "true").dataset.ask);
  });

  paintPause();
  show("sheet");
})();
