(() => {
  const demo = document.querySelector("[data-demo]");
  const desk = demo?.querySelector("[data-desk]");
  const world = desk?.querySelector("[data-desk-world]");
  const guide = desk?.querySelector("[data-desk-guide]");
  const video = guide?.querySelector("video");
  const tools = demo?.querySelector("[data-desk-tools]");
  if (!world || !video || !tools) return;

  const STOPS = [1, 1.25, 1.5, 1.75, 2];
  const OPEN_AT = { light: 22 / 15, dark: 26 / 15 };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const cam = { z: 1, x: 0, y: 0, panned: false };
  let touched = false;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const button = (name) => tools.querySelector(`[data-zoom="${name}"]`);
  const status = tools.querySelector("[data-desk-status]");
  const say = (text) => { status.textContent = text; };

  const paint = (ease = false) => {
    const w = desk.clientWidth;
    const h = desk.clientHeight;
    cam.x = clamp(cam.x, w * (1 - cam.z), 0);
    cam.y = clamp(cam.y, h * (1 - cam.z), 0);
    const next = cam.z === 1 ? "none" : `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`;
    const move = ease && !calm.matches;
    world.classList.toggle("is-eased", move);
    if (move && next !== world.style.transform) world.classList.add("is-moving");
    world.style.transform = next;
    desk.toggleAttribute("data-pan", cam.z > 1);
    const guideScale = parseFloat(getComputedStyle(guide).scale) || 1;
    demo.toggleAttribute("data-wide-guide", guide.offsetWidth * guideScale * cam.z > w);
    const percent = `${Math.round(cam.z * 100)}%`;
    const reset = button("reset");
    reset.textContent = percent;
    reset.setAttribute("aria-label", `${percent}, reset zoom`);
    button("in").setAttribute("aria-disabled", String(cam.z >= STOPS.at(-1)));
    button("out").setAttribute("aria-disabled", String(cam.z <= STOPS[0]));
  };
  const settle = () => world.classList.remove("is-moving");
  world.addEventListener("transitionend", (event) => { if (event.target === world) settle(); });
  world.addEventListener("transitioncancel", (event) => { if (event.target === world) settle(); });

  /* Until the visitor pans, zoom is pinned to the top centre, where Guide opens. */
  const zoomTo = (z) => {
    const fx = desk.clientWidth / 2;
    const fy = cam.panned ? desk.clientHeight / 2 : 0;
    const ratio = z / cam.z;
    cam.x = fx - (fx - cam.x) * ratio;
    cam.y = fy - (fy - cam.y) * ratio;
    cam.z = z;
    if (z === 1) cam.panned = false;
    paint(true);
  };
  const act = (action) => {
    touched = true;
    const before = cam.z;
    const next =
      action === "in" ? STOPS.find((s) => s > cam.z + 0.001)
      : action === "out" ? STOPS.findLast((s) => s < cam.z - 0.001)
      : 1;
    if (next) zoomTo(next);
    if (cam.z !== before) say(`Zoom ${Math.round(cam.z * 100)}%`);
  };
  const pan = (dx, dy, ease = true) => {
    const { x, y } = cam;
    cam.x += dx;
    cam.y += dy;
    paint(ease);
    const moved = cam.x !== x || cam.y !== y;
    if (moved) { touched = true; cam.panned = true; }
    return moved;
  };

  tools.addEventListener("click", (event) => {
    const target = event.target.closest("button");
    if (target?.dataset.zoom) act(target.dataset.zoom);
    if (target?.dataset.nudge) pan(Number(target.dataset.nudge) * desk.clientWidth * -0.5, 0);
  });
  tools.addEventListener("change", (event) => {
    if (event.target.name === "desk-os") desk.dataset.os = event.target.value;
  });

  desk.addEventListener("keydown", (event) => {
    if (event.target !== desk || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.shiftKey ? 160 : 64;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const zooms = { "+": "in", "=": "in", "-": "out", 0: "reset" };
    if (moves[event.key]) { if (pan(...moves[event.key])) event.preventDefault(); }
    else if (zooms[event.key]) { event.preventDefault(); act(zooms[event.key]); }
  });

  /* Drag past 4px pans. Anything shorter stays a click, which plays or pauses. */
  let drag = null;
  let swallow = false;
  desk.addEventListener("pointerdown", (event) => {
    swallow = false;
    if (cam.z > 1 && event.isPrimary && event.button === 0) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, on: false };
  });
  desk.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.on = true;
      swallow = true;
      desk.setPointerCapture(event.pointerId);
      desk.classList.add("is-dragging");
      world.classList.add("is-moving");
    }
    pan(dx, dy, false);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  const drop = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    if (drag.on) { desk.classList.remove("is-dragging"); settle(); }
    drag = null;
  };
  desk.addEventListener("pointerup", drop);
  desk.addEventListener("pointercancel", drop);
  desk.addEventListener("click", (event) => {
    if (swallow) { swallow = false; event.preventDefault(); event.stopPropagation(); }
  }, true);

  /* Crop follows the native window height, frame by frame. The poster shows the open note. */
  let started = false;
  const fit = (time) => {
    if (!started) return;
    const theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    const looping = !video.paused && video.duration - time < 2 / 15;
    guide.dataset.note = time < OPEN_AT[theme] - 0.01 || looping ? "closed" : "open";
    if (!touched && !calm.matches && !video.paused && desk.clientWidth >= 700 && guide.dataset.note === "open") {
      touched = true;
      zoomTo(1.5);
    }
  };
  video.addEventListener("playing", () => { started = true; });
  video.addEventListener("seeked", () => { started = true; fit(video.currentTime); });
  video.addEventListener("emptied", () => { started = false; guide.dataset.note = "open"; });
  if ("requestVideoFrameCallback" in video) {
    const tick = (_, frame) => { fit(frame.mediaTime); video.requestVideoFrameCallback(tick); };
    video.requestVideoFrameCallback(tick);
  } else video.addEventListener("timeupdate", () => fit(video.currentTime));

  new ResizeObserver(() => paint()).observe(desk);
  paint();
})();
