/* Renders the website's curved backdrops to small WebP files, so the browser
   never has to blur a full-width shape. Run: node scripts/render-curves.mjs */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const out = new URL("../site/assets/curves/", import.meta.url);
const themes = {
  light: {
    rim: "#fffdf6", hi: "#fff3d6", mid: "#f3cb7e", low: "#e2a746",
    wall: ["#d8c9ae", "#efe4cc", "#d9c7a5", "#f0dfbb", "#cdb482", "#f4e0b4", "#c19a56"],
  },
  dark: {
    rim: "#e9b453", hi: "#b27c2c", mid: "#6b4a1e", low: "#221a10",
    wall: ["#1b1917", "#3a2c19", "#1c1916", "#5d431d", "#1d1813", "#845d23", "#241b10"],
  },
};

const stops = (list) =>
  list.map(([color, offset, opacity = 1]) => `<stop stop-color="${color}" offset="${offset}" stop-opacity="${opacity}"/>`).join("");
const gradient = (id, [x1, x2], list) =>
  `<linearGradient id="${id}" x1="${x1}" y1="0" x2="${x2}" y2="1">${stops(list)}</linearGradient>`;
const defs = (c) => `<defs>
  ${gradient("a", [0.3, 0.52], [[c.hi, 0], [c.mid, 0.24], [c.low, 0.86, 0]])}
  ${gradient("b", [0.7, 0.5], [[c.hi, 0], [c.mid, 0.2], [c.low, 0.7], [c.low, 1, 0]])}
  ${gradient("c", [0.4, 0.5], [[c.rim, 0], [c.hi, 0.1], [c.mid, 0.38], [c.low, 1]])}
  ${[1, 2, 3].map((n) => gradient(`w${n}`, [0.62, 0.5], [[c.wall[n * 2 - 1], 0], [c.wall[n * 2], 0.62]])).join("")}
  <filter id="soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="22"/></filter>
  <filter id="edge" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="5"/></filter>
</defs>`;

const layers = {
  back: {
    view: [1400, 1000],
    size: [1120, 800],
    draw: () => `
      <path fill="url(#a)" filter="url(#soft)" opacity=".7" d="M-120 180C60 120 210 40 300-120H-120ZM-120 420C160 400 250 190 560 60L700-120H440C300 60 60 210-120 240Z"/>
      <path fill="url(#a)" filter="url(#soft)" d="M-120 640C180 640 330 250 720 250S1240 130 1520-60V420C1260 520 1010 480 760 640S240 980-120 1020Z"/>
      <path fill="url(#b)" filter="url(#soft)" d="M1520 330C1200 330 1090 620 740 660S190 620-120 880V1120H1520Z"/>`,
  },
  front: {
    view: [1400, 1000],
    size: [1120, 800],
    draw: () => `
      <path fill="url(#c)" filter="url(#edge)" d="M-120 800C150 700 380 880 690 880S1180 620 1520 640V1140H-120Z"/>
      <path fill="url(#c)" filter="url(#edge)" d="M-120 960C200 1010 420 900 760 940S1260 1010 1520 850V1140H-120Z"/>`,
  },
  wall: {
    view: [1120, 590],
    size: [1120, 590],
    draw: (c) => `<rect width="1120" height="590" fill="${c.wall[0]}"/>
      <path fill="url(#w1)" filter="url(#soft)" d="M-60 300C240 330 420 60 760 70S1060 30 1180-60V650H-60Z"/>
      <path fill="url(#w2)" filter="url(#edge)" d="M-60 470C300 500 560 250 820 260S1080 210 1180 130V650H-60Z"/>
      <path fill="url(#w3)" filter="url(#edge)" d="M-60 590C360 610 640 430 860 440S1090 410 1180 350V650H-60Z"/>`,
  },
};

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [theme, colours] of Object.entries(themes)) {
  for (const [name, layer] of Object.entries(layers)) {
    const [width, height] = layer.size;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${layer.view.join(" ")}" preserveAspectRatio="none">${defs(colours)}${layer.draw(colours)}</svg>`;
    const webp = await page.evaluate(
      async ({ svg, width, height }) => {
        const image = new Image();
        image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
        await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), { width, height });
        canvas.getContext("2d").drawImage(image, 0, 0, width, height);
        return canvas.toDataURL("image/webp", 0.9).split(",")[1];
      },
      { svg, width, height },
    );
    writeFileSync(new URL(`${name}-${theme}.webp`, out), Buffer.from(webp, "base64"));
  }
}
await browser.close();
