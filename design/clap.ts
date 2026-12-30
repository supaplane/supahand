// The two front groups are the palm and its cut-out in the rear palm.
export function clapHands(button: HTMLElement): number | undefined {
  const hands = button.querySelector<SVGSVGElement>(".fold-hands");
  if (!hands || hands.getAnimations({ subtree: true }).length) return;
  const style = getComputedStyle(hands);
  // The production bundler can express the same duration in seconds.
  const duration = CSSNumericValue.parse(
    style.getPropertyValue("--fold-motion-land"),
  ).to("ms").value;
  if (!duration) return 0;

  const ease = style.getPropertyValue("--fold-ease-out");
  const contact = 0.5;
  for (const palm of hands.querySelectorAll<SVGGElement>("[data-palm]")) {
    const side = palm.dataset.palm === "front" ? 1 : -1;
    const pose = (x: number, angle: number) =>
      `translateX(${side * x}px) rotate(${side * angle}deg)`;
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
  return duration * contact;
}
