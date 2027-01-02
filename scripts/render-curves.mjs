/* Renders the website's curved backdrops, and the blurred photo in the demo, to small
   WebP files, so the browser never has to blur anything while the page is moving. Run: node scripts/render-curves.mjs */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const out = new URL("../site/assets/curves/", import.meta.url);
const themes = {
  light: {
    rim: "#fffdf6", hi: "#fff3d6", mid: "#f3cb7e", low: "#e2a746",
    wall: ["#d8c9ae", "#efe4cc", "#d9c7a5", "#f0dfbb", "#cdb482", "#f4e0b4", "#c19a56"],
    win: ["#c5d2cf", "#e3ebe4", "#bccbc7", "#d2e2da", "#a3bab4", "#e6f0e4", "#7fa39b"],
  },
  dark: {
    rim: "#e9b453", hi: "#b27c2c", mid: "#6b4a1e", low: "#221a10",
    wall: ["#1b1917", "#3a2c19", "#1c1916", "#5d431d", "#1d1813", "#845d23", "#241b10"],
    win: ["#12191b", "#1f3236", "#141c1e", "#2c4c50", "#152123", "#4a7771", "#16282a"],
  },
};

const stops = (list) =>
  list.map(([color, offset, opacity = 1]) => `<stop stop-color="${color}" offset="${offset}" stop-opacity="${opacity}"/>`).join("");
const gradient = (id, [x1, x2], list) =>
  `<linearGradient id="${id}" x1="${x1}" y1="0" x2="${x2}" y2="1">${stops(list)}</linearGradient>`;
const defs = (c, wall = c.wall) => `<defs>
  ${gradient("a", [0.3, 0.52], [[c.hi, 0], [c.mid, 0.24], [c.low, 0.86, 0]])}
  ${gradient("b", [0.7, 0.5], [[c.hi, 0], [c.mid, 0.2], [c.low, 0.7], [c.low, 1, 0]])}
  ${gradient("c", [0.4, 0.5], [[c.rim, 0], [c.hi, 0.1], [c.mid, 0.38], [c.low, 1]])}
  ${[1, 2, 3].map((n) => gradient(`w${n}`, [0.62, 0.5], [[wall[n * 2 - 1], 0], [wall[n * 2], 0.62]])).join("")}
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
  win: {
    view: [1120, 590],
    size: [1120, 590],
    wall: "win",
    draw: (c) => `<rect width="1120" height="590" fill="${c.win[0]}"/>
      <path fill="url(#w1)" filter="url(#soft)" d="M-60-20C120 260 420 330 620 210S960-10 1180 40V650H-60Z"/>
      <path fill="url(#w2)" filter="url(#edge)" d="M-60 190C140 420 440 470 660 350S1000 190 1180 260V650H-60Z"/>
      <path fill="url(#w3)" filter="url(#edge)" d="M-60 390C160 560 460 590 700 510S1020 400 1180 450V650H-60Z"/>`,
  },
};

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const render = async (file, svg, width, height, grain = false) => {
  const webp = await page.evaluate(
    async ({ svg, width, height, grain }) => {
      const image = new Image();
      image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width, height });
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, width, height);
      if (grain) {
        /* A little noise stops the smooth wallpaper from banding when it is enlarged. */
        const pixels = context.getImageData(0, 0, width, height);
        let seed = 7;
        for (let i = 0; i < pixels.data.length; i += 4) {
          seed = (seed * 16807) % 2147483647;
          const shift = (seed / 2147483647 - 0.5) * 7;
          for (let channel = 0; channel < 3; channel++) pixels.data[i + channel] += shift;
        }
        context.putImageData(pixels, 0, 0);
      }
      return canvas.toDataURL("image/webp", 0.9).split(",")[1];
    },
    { svg, width, height, grain },
  );
  writeFileSync(new URL(file, out), Buffer.from(webp, "base64"));
};
for (const [theme, colours] of Object.entries(themes)) {
  for (const [name, layer] of Object.entries(layers)) {
    const [width, height] = layer.size;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${layer.view.join(" ")}" preserveAspectRatio="none">${defs(colours, colours[layer.wall ?? "wall"])}${layer.draw(colours)}</svg>`;
    await render(`${name}-${theme}.webp`, svg, width, height, height === 590);
  }
}
const home = readFileSync(new URL("../site/index.html", import.meta.url), "utf8");
const sky = home.match(/<linearGradient id="sky".*?<\/linearGradient>/s)[0];
const photo = home.match(/<g id="pic-bg">.*?<\/g>/s)[0];
await render(
  "photo-soft.webp",
  `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="800" viewBox="0 0 560 400"><defs>${sky}<filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="9"/></filter></defs><g filter="url(#soft)">${photo}</g></svg>`,
  1120,
  800,
);
await browser.close();
