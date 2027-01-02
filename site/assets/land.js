/* Landing page loops: run them only on screen, and step through the Guide states. */
(() => {
  const root = document.documentElement;
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) entry.target.classList.toggle("live", entry.isIntersecting);
  });
  document.querySelectorAll("[data-loop]").forEach((element) => seen.observe(element));

  /* Take the big hand with a mouse or finger: it closes while held, follows the drag
     with some give, and springs back open. Decorative, so there is no keyboard version. */
  const mascot = document.querySelector("[data-mascot]");
  let from = null;
  mascot?.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    event.preventDefault();
    from = { x: event.clientX, y: event.clientY };
    mascot.setPointerCapture(event.pointerId);
    mascot.classList.add("grab");
  });
  mascot?.addEventListener("pointermove", (event) => {
    if (!from) return;
    const give = (distance) => Math.sign(distance) * 130 * (1 - Math.exp(-Math.abs(distance) / 130));
    mascot.style.translate = `${give(event.clientX - from.x).toFixed(1)}px ${give(event.clientY - from.y).toFixed(1)}px`;
  });
  const release = () => {
    if (!from) return;
    from = null;
    mascot.classList.remove("grab");
    mascot.style.translate = "";
  };
  mascot?.addEventListener("pointerup", release);
  mascot?.addEventListener("pointercancel", release);

  const stage = document.querySelector("[data-s]");
  if (!stage) return;
  const bar = stage.querySelector(".gbar");
  const question = bar.querySelector("[data-q]");
  const answer = bar.querySelector("[data-a]");
  const buttons = [...document.querySelectorAll("[data-state-pick]")];
  const pause = document.querySelector("[data-pause-states]");
  const still = matchMedia("(prefers-reduced-motion: reduce)");

  const ASK = "Where do I keep this?";
  const looks = {
    ready: { mode: "idle", q: "Ask Guide…" },
    listen: { mode: "listen", q: "Where do I" },
    think: { mode: "think", q: ASK, a: "Thinking…" },
    allow: { mode: "ask", q: ASK, a: "Share 2 control names and positions with Anthropic?" },
    draw: { mode: "answer", q: ASK, a: "Save keeps this note." },
    fold: { mode: "idle", q: "", fold: true },
  };
  const pick = (name, auto) => {
    const look = looks[name];
    stage.dataset.s = name;
    bar.dataset.mode = look.mode;
    bar.toggleAttribute("data-fold", Boolean(look.fold));
    bar.toggleAttribute("data-shut", !look.a);
    question.textContent = look.q;
    if (look.a) answer.textContent = look.a;
    for (const button of buttons) {
      const on = button.dataset.statePick === name;
      button.setAttribute("aria-pressed", String(on));
      button.toggleAttribute("data-auto", on && auto);
    }
    if (look.fold) window.supahandClap?.(bar);
  };
  buttons.forEach((button, i) => {
    button.addEventListener("click", () => pick(button.dataset.statePick, false));
    button.addEventListener("animationend", () => pick(buttons[(i + 1) % buttons.length].dataset.statePick, true));
  });
  pick("ready", !still.matches);

  /* One pause state for the whole page. The demo's own button owns it. */
  const demoPause = document.querySelector("[data-pause]");
  const paint = () => {
    const paused = root.hasAttribute("data-paused");
    pause.toggleAttribute("data-paused", paused);
    pause.setAttribute("aria-label", paused ? "Play animations" : "Pause animations");
  };
  pause.addEventListener("click", () => demoPause.click());
  new MutationObserver(paint).observe(root, { attributes: true, attributeFilter: ["data-paused"] });
})();
