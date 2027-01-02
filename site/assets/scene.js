/* Hero demo. Each scene is one question: Guide hears it, thinks, sends a hand to draw
   on the app while it answers, then the person clicks. Scripted, offline, decorative. */
(() => {
  const stage = document.querySelector("[data-stage]");
  if (!stage) return;
  const $ = (selector) => stage.querySelector(selector);
  const view = $("[data-view]");
  const world = $("[data-world]");
  const ink = $("[data-ink]");
  const hand = $("[data-hand]");
  const pointer = $("[data-ptr]");
  const log = [...stage.querySelectorAll("[data-log] li")];
  const guide = $("[data-guide]");
  const question = $("[data-q]");
  const answer = $("[data-a]");
  const pauseButton = $("[data-pause]");
  const asks = [...stage.querySelectorAll("[data-ask]")];
  const picks = [...stage.querySelectorAll("[data-os-pick]")];
  const layer = $("[data-layer]");
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const DESK = { w: 1120, h: 590 };

  /* Two computers, each with its own copy of the three apps. */
  const rigs = {};
  for (const os of ["mac", "win"]) {
    const rig = $(`[data-rig="${os}"]`);
    rigs[os] = { rig, screen: rig.querySelector(".screen"), x: 0, y: 0 };
  }
  for (const app of rigs.mac.screen.querySelectorAll("[data-scene]")) {
    rigs.win.screen.querySelector(".taskbar").before(app.cloneNode(true));
  }
  for (const [os, { screen }] of Object.entries(rigs)) {
    for (const element of screen.querySelectorAll("[data-mac]")) element.textContent = element.dataset[os];
  }
  let os = "mac";
  let live = null;

  /* Clock: every wait can be paused, resumed or dropped when the scene changes. */
  const timers = new Set();
  let flight = null;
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
    if (paused) flight?.pause();
    else flight?.play();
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
    flight?.cancel();
    flight = null;
  };
  /* With reduced motion a scene stops here, with its marks on screen. */
  const hold = () => (still.matches ? new Promise(() => {}) : Promise.resolve());

  /* Camera. Each beat of a scene gives two shots, [x, y, zoom] on the current desktop:
     one for a wide screen, where Guide covers the right side, and one for a phone,
     where Guide sits across the top. Far away, both computers are in view. */
  let shots = [[560, 295, 1], [560, 295, 1]];
  let far = false;
  const frame = (animate) => {
    const W = view.clientWidth;
    const H = view.clientHeight;
    const phone = W < 620;
    const base = Math.max(W / DESK.w, H / DESK.h);
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

    /* Side by side on a wide screen, stacked on a phone. */
    Object.assign(rigs.mac, { x: 0, y: phone ? 0 : 58 });
    Object.assign(rigs.win, { x: phone ? 0 : 1260, y: phone ? 850 : 0 });
    for (const { rig, x, y } of Object.values(rigs)) rig.style.cssText = `left:${x}px;top:${y}px`;
    layer.style.cssText = `left:${rigs[os].x}px;top:${rigs[os].y}px`;

    let scale;
    let x;
    let y;
    if (far) {
      const [left, top, right, bottom] = phone ? [-60, -40, 1180, 1650] : [-90, -60, 2450, 870];
      scale = Math.min(W / (right - left), H / (bottom - top));
      x = W / 2 - ((left + right) / 2) * scale;
      y = H / 2 - ((top + bottom) / 2) * scale;
    } else {
      const [cx, cy, zoom] = phone ? shots[1] : still.matches ? [560, 295, 1] : shots[0];
      const top = phone ? 96 : 0;
      scale = base * zoom;
      x = clamp(W * (phone ? 0.5 : 0.35) - cx * scale, W - DESK.w * scale, 0) - rigs[os].x * scale;
      y = clamp((H + top) / 2 - cy * scale, H - DESK.h * scale, top) - rigs[os].y * scale;
    }
    view.toggleAttribute("data-far", far);
    /* Cursor size: about 2% of the demo's width, never under 1.15rem or over 1.75rem. */
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const cursor = clamp(W * 0.021, 1.15 * rem, 1.75 * rem);
    layer.style.setProperty("--k", (cursor / 24 / scale).toFixed(4));
    layer.style.setProperty("--z", (far ? 1 : scale / base).toFixed(4));
    view.style.setProperty("--s", phone ? 1 : base.toFixed(4));
    world.classList.toggle("cam", animate);
    world.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${scale.toFixed(4)})`;
  };
  const look = (wide, phone, animate = true) => {
    shots = [wide, phone];
    far = false;
    frame(animate);
  };

  /* Geometry in desktop coordinates, unaffected by the camera. */
  const rect = (name) => {
    const element = typeof name === "string" ? live.querySelector(`[data-t="${name}"]`) : name;
    const base = layer.getBoundingClientRect();
    const scale = base.width / DESK.w;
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

  /* The hand leaves the Guide bar, flies to the spot along a dotted arc and draws the
     mark with its fingertip. */
  const INK_EASE = "cubic-bezier(.6,0,.3,1)";
  let at = null;
  const glide = async (points, ms, easing) => {
    const end = points.at(-1);
    const pose = (p) => `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
    at = end;
    hand.style.transform = pose(end);
    if (still.matches) return;
    flight = hand.animate(points.map((p) => ({ transform: pose(p) })), { duration: ms, easing });
    if (paused) flight.pause();
    await wait(ms);
  };
  const home = () => {
    const r = rect($("[data-hands]"));
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  };
  const fly = async (to) => {
    const from = at ?? home();
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    if (still.matches || distance < 4) {
      at = to;
      return;
    }
    const ms = Math.round(Math.min(900, Math.max(320, distance * 1.9)));
    const lift = Math.min(90, distance * 0.24);
    const bend = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - lift };
    const along = (t) => ({
      x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * bend.x + t * t * to.x,
      y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * bend.y + t * t * to.y,
    });
    const dots = Math.floor(distance / 15);
    if (dots > 3) {
      const trail = mark(
        Array.from({ length: dots - 1 }, (_, i) => {
          const t = (i + 1) / dots;
          const p = along(t);
          const delay = Math.round(ms * (0.2 + t * 0.42));
          return `<circle class="dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(0.9 + t * 1.3).toFixed(2)}" style="animation-delay:${delay}ms"/>`;
        }).join(""),
      );
      trail.classList.add("trail");
      trail.lastElementChild.addEventListener("animationend", () => trail.remove());
    }
    hand.classList.add("on");
    await glide(Array.from({ length: 15 }, (_, i) => along(i / 14)), ms, "cubic-bezier(.5,.05,.25,1)");
  };
  const draw = async (group, ms = 560) => {
    if (still.matches) return;
    const stroke = group.querySelector(".s");
    const length = stroke.getTotalLength();
    const points = Array.from({ length: 25 }, (_, i) => stroke.getPointAtLength((length * i) / 24));
    group.classList.add("wait");
    group.style.setProperty("--d", `${ms}ms`);
    await fly(points[0]);
    group.classList.remove("wait");
    await glide(points, ms, INK_EASE);
  };
  /* Back to the bar before the person's own pointer comes in. */
  const rest = () => {
    if (!at) return;
    fly(home()).then(() => {
      hand.classList.remove("on");
      at = null;
    });
  };

  /* Guide */
  const cheer = () => {
    window.supahandClap?.(guide);
    const mascot = document.querySelector("[data-mascot]");
    if (mascot && !still.matches) window.supahandClap?.(mascot);
  };
  const tick = (done) => {
    log.forEach((item, i) => {
      item.dataset.state = i <= done ? "done" : i === done + 1 ? "now" : "";
    });
  };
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
    tick(0);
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
    await wait(260);
    pointer.classList.remove("down");
  };

  const scenes = {
    sheet: {
      app: "Sheets",
      ask: "Why is this total so low?",
      steps: ["Heard the question", "Read the sheet", "Marked the gap", "You fixed it"],
      reset(app) {
        app.querySelector("[data-range]").textContent = "D7";
        app.querySelector(".formula").classList.remove("edit");
        const total = app.querySelector("[data-total]");
        total.textContent = "3,230";
        total.classList.remove("ok");
      },
      start: [500, 300, 1],
      async play(app) {
        look([610, 345, 1.4], [506, 330, 1.02]);
        await wait(420);
        const counted = span(rect("first"), rect("last"));
        const missed = [rect("miss1"), rect("miss2")];
        const talk = say("The sum stops at row 7. Paint and lighting come after it, so they're not counted.");
        await wait(260);
        await draw(box(counted, -3));
        label(counted.x - 62, counted.y + counted.h * 0.416, "Counted");
        tick(1);
        await wait(260);
        for (const row of missed) await draw(highlight(row), 300);
        label(counted.x - 66, missed[1].y + missed[1].h / 2, "Missed");
        tick(2);
        await talk;
        await hold();
        await wait(1700);

        wipe();
        look([250, 170, 1.5], [236, 250, 1]);
        const formula = rect("formula");
        say("Change D7 to D9 here and both rows will count.");
        await wait(200);
        await draw(ring(formula, 8, 5));
        await draw(
          arrow(
            { x: formula.x + formula.w + 58, y: formula.y + 78 },
            { x: formula.x + formula.w + 6, y: formula.y + 84 },
            { x: formula.x + formula.w - 18, y: formula.y + formula.h + 12 },
          ),
          420,
        );
        label(formula.x + formula.w + 90, formula.y + 78, "To D9");
        await wait(420);
        rest();
        place(480, 470);
        await moveTo(formula.x + formula.w - 8, formula.y + formula.h - 2);
        await click();
        app.querySelector(".formula").classList.add("edit");
        await wait(480);
        app.querySelector("[data-range]").textContent = "D";
        await wait(240);
        app.querySelector("[data-range]").textContent = "D9";
        await wait(560);
        app.querySelector(".formula").classList.remove("edit");
        wipe();
        pointer.classList.remove("on");
        look([610, 380, 1.4], [506, 350, 1.02]);
        await wait(420);
        const total = app.querySelector("[data-total]");
        total.textContent = "5,825";
        total.classList.add("ok");
        say("The total now covers all eight items.");
        tick(3);
        cheer();
        await wait(3200);
      },
    },

    photo: {
      app: "Photos",
      ask: "Blur behind the plant?",
      steps: ["Heard the question", "Found the tools", "Numbered the steps", "You made the change"],
      reset(app) {
        app.removeAttribute("data-sel");
        app.querySelector(".soft").style.opacity = "";
        app.querySelector("[data-blur]").style.setProperty("--v", 0);
        app.querySelectorAll(".hit").forEach((element) => element.classList.remove("hit"));
      },
      start: [330, 300, 1],
      async play(app) {
        look([610, 276, 1.45], [520, 280, 1]);
        await wait(420);
        const subject = rect("subject");
        const invert = rect("invert");
        const blur = rect("blur");
        const talk = say("Select the plant, invert the selection, then turn up the blur.");
        tick(1);
        await wait(260);
        const numbers = [];
        for (const [i, r] of [subject, invert, blur].entries()) {
          await fly({ x: r.x - 20, y: r.y + r.h / 2 });
          numbers.push(step(r.x - 20, r.y + r.h / 2, i + 1));
          await wait(160);
        }
        const circle = ring(subject, 4, 7);
        await draw(circle);
        tick(2);
        await talk;
        await hold();
        await wait(700);

        rest();
        place(430, 500);
        await moveTo(subject.x + subject.w / 2 + 20, subject.y + 18);
        await click();
        app.querySelector('[data-t="subject"]').classList.add("hit");
        app.dataset.sel = "subject";
        look([300, 300, 1.18], [520, 280, 1]);
        wipe(numbers[0], circle);
        await wait(900);
        say("The plant is selected. Now invert it.");
        const circle2 = ring(invert, 4, 7);
        await draw(circle2);
        rest();
        await moveTo(invert.x + invert.w / 2 + 20, invert.y + 18);
        await click();
        app.querySelector('[data-t="invert"]').classList.add("hit");
        app.dataset.sel = "invert";
        wipe(numbers[1], circle2);
        await wait(420);
        say("Drag this until the window looks soft.");
        const circle3 = ring(blur, 4, 7);
        await draw(circle3);
        rest();
        const track = rect(app.querySelector("[data-blur]"));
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
        wipe(numbers[2], circle3);
        await wait(420);
        pointer.classList.remove("on");
        look([250, 292, 1.5], [330, 300, 1]);
        say("The background is blurred and the plant is still sharp.");
        tick(3);
        cheer();
        await wait(3200);
      },
    },

    prefs: {
      app: "System Settings",
      ask: "Why's my screen orange?",
      steps: ["Heard the question", "Found the setting", "Showed the switch", "You turned it off"],
      tint: true,
      reset(app) {
        app.removeAttribute("data-page");
        app.removeAttribute("data-night");
        app.querySelector("[data-night-text]").textContent = "On until 7:00 am";
      },
      start: [420, 290, 1],
      async play(app) {
        look([400, 240, 1.4], [430, 270, 1]);
        await wait(420);
        const mac = os === "mac";
        const display = rect("display");
        const talk = say(mac ? "Night Shift came on at sunset. The switch is under Displays." : "Night light came on at sunset. The switch is under Display.");
        await wait(260);
        await draw(ring({ ...display, w: 210 }, 4, 3));
        tick(1);
        await draw(
          arrow(
            { x: display.x + 300, y: display.y + 34 },
            { x: display.x + 262, y: display.y + 44 },
            { x: display.x + 222, y: display.y + 30 },
          ),
          360,
        );
        label(display.x + 334, display.y + 32, "In here");
        await talk;
        await hold();
        await wait(700);
        rest();
        place(560, 480);
        await moveTo(display.x + 120, display.y + 30);
        await click();
        wipe();
        await wait(190);
        app.dataset.page = "display";
        await wait(260);
        const night = rect("night");
        look([435, 250, 1.45], [520, 270, 1]);
        say("Turn it off here, or change its hours.");
        await wait(200);
        await draw(ring(night, 10, 9));
        label(night.x - 72, night.y + 11, "Switch off");
        tick(2);
        await wait(420);
        rest();
        await moveTo(night.x + 24, night.y + 12);
        await click();
        app.dataset.night = "off";
        app.querySelector("[data-night-text]").textContent = "Off";
        tint(false);
        wipe();
        await wait(520);
        pointer.classList.remove("on");
        look([435, 250, 1.2], [430, 280, 1]);
        say("Your colours are back to normal.");
        tick(3);
        cheer();
        await wait(3200);
      },
    },
  };

  const order = Object.keys(scenes);
  const tint = (on) => {
    rigs[os].screen.toggleAttribute("data-tint", on);
    view.toggleAttribute("data-tint", on);
  };
  /* Puts an app on one of the computers, ready to start. */
  const open = (name, { screen }) => {
    const scene = scenes[name];
    for (const app of screen.querySelectorAll("[data-scene]")) app.hidden = app.dataset.scene !== name;
    for (const tile of screen.querySelectorAll("[data-tile]")) tile.classList.toggle("on", tile.dataset.tile === name);
    screen.toggleAttribute("data-tint", Boolean(scene.tint));
    const app = screen.querySelector(`[data-scene="${name}"]`);
    scene.reset(app);
    return app;
  };

  let run = 0;
  let current = "sheet";
  let chosen = false;
  const show = async (name, next) => {
    const mine = ++run;
    const scene = scenes[name];
    const travel = far || !live || next !== os;
    dropTimers();
    current = name;
    asks.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.ask === name)));
    picks.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.osPick === next)));

    log.forEach((item, i) => {
      item.lastElementChild.textContent = scene.steps[i];
    });
    tick(-1);
    pointer.classList.remove("on", "down");
    hand.classList.remove("on");
    at = null;
    guide.dataset.shut = "";
    wipe();
    if (travel) {
      /* Pull back until both computers show, then move in on the other one. */
      const first = !live;
      const app = open(name, rigs[next]);
      if (first && next === "mac") open("photo", rigs.win);
      if (first && next === "win") open("sheet", rigs.mac);
      far = true;
      frame(!first);
      await wait(first ? 1100 : 1650);
      os = next;
      live = app;
    } else {
      const { screen } = rigs[os];
      screen.setAttribute("data-swap", "");
      await wait(210);
      live = open(name, rigs[os]);
      screen.removeAttribute("data-swap");
    }
    ink.replaceChildren();
    $("[data-appname]").textContent = scene.app;
    view.toggleAttribute("data-tint", Boolean(scene.tint));
    question.textContent = "";
    guide.dataset.mode = "idle";
    look([560, 295, 1], scene.start);
    await wait(travel ? 1150 : 420);
    await hear(scene.ask);
    if (still.matches) question.textContent = scene.ask;
    await scene.play(live);
    if (mine !== run) return;
    /* The demo alternates between the two until the visitor picks one. */
    const other = os === "mac" ? "win" : "mac";
    show(order[(order.indexOf(name) + 1) % order.length], chosen ? os : other);
  };

  /* Playback: runs while visible, stops for the pause button, a hidden tab or scrolling away. */
  let userPaused = false;
  let visible = true;
  const sync = () => setPaused(userPaused || !visible || document.hidden);
  const paintPause = () => {
    pauseButton.toggleAttribute("data-paused", userPaused);
    pauseButton.setAttribute("aria-label", userPaused ? "Play demo" : "Pause demo");
    pauseButton.hidden = still.matches;
    document.documentElement.toggleAttribute("data-paused", userPaused);
  };
  pauseButton.addEventListener("click", () => {
    userPaused = !userPaused;
    paintPause();
    sync();
  });
  const start = (name, next) => {
    userPaused = false;
    paintPause();
    sync();
    show(name, next);
  };
  /* While the camera is between computers, "os" is still the one it left. */
  const target = () => picks.find((button) => button.getAttribute("aria-pressed") === "true").dataset.osPick;
  asks.forEach((button) => button.addEventListener("click", () => start(button.dataset.ask, target())));
  picks.forEach((button) =>
    button.addEventListener("click", () => {
      chosen = true;
      start(current, button.dataset.osPick);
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
    show(current, target());
  });

  paintPause();
  show("sheet", "mac");
})();
