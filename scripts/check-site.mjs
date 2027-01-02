import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "site");
const errors = [];

const designTokens = join(root, "design", "fold.css");
const siteTokens = join(site, "assets", "fold.css");
if (!existsSync(siteTokens)) {
  errors.push("Missing site/assets/fold.css");
} else if (readFileSync(designTokens, "utf8") !== readFileSync(siteTokens, "utf8")) {
  errors.push("site/assets/fold.css is out of sync with design/fold.css");
}

for (const asset of [
  "index.html",
  "404.html",
  "docs/index.html",
  "privacy/index.html",
  "security/index.html",
  "terms/index.html",
  "accessibility/index.html",
  "credits/index.html",
  "assets/site.css",
  "assets/lit.css",
  "assets/scene.css",
  "assets/land.css",
  "assets/site.js",
  "assets/scene.js",
  "assets/land.js",
  "assets/curves/back-dark.webp",
  "assets/curves/back-light.webp",
  "assets/curves/front-dark.webp",
  "assets/curves/front-light.webp",
  "assets/curves/photo-soft.webp",
  "assets/curves/wall-dark.webp",
  "assets/curves/wall-light.webp",
  "assets/curves/win-dark.webp",
  "assets/curves/win-light.webp",
  "assets/favicon.svg",
  "assets/app-bar-dark.png",
  "assets/app-bar-light.png",
  "assets/app-answer-dark.png",
  "assets/app-answer-light.png",
  "assets/app-consent-dark.png",
  "assets/app-consent-light.png",
  "assets/app-models-dark.png",
  "assets/app-models-light.png",
  "assets/app-options-dark.png",
  "assets/app-options-light.png",
  "assets/og-card.png",
  "assets/logos/ATTRIBUTION.md",
  "assets/logos/nvidia.svg",
  "assets/logos/openai.svg",
  "assets/logos/anthropic.svg",
  "assets/logos/gemini.svg",
  "assets/logos/openrouter.svg",
  "assets/logos/ollama.svg",
  "assets/logos/lmstudio.svg",
  "assets/logos/deepseek.svg",
  "assets/logos/huggingface.svg",
  "assets/logos/githubcopilot.svg",
  "assets/logos/qwen.svg",
  "assets/logos/kimi.svg",
  "assets/logos/minimax.svg",
  "assets/logos/grok.svg",
  "assets/logos/apple.svg",
  "assets/logos/electron.svg",
  "assets/logos/react.svg",
  "assets/logos/bun.svg",
  "assets/logos/nodejs.svg",
  ".nojekyll",
]) {
  if (!existsSync(join(site, asset))) errors.push(`Missing required site file: ${asset}`);
}

function htmlFiles(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) return htmlFiles(full);
    return entry.endsWith(".html") ? [full] : [];
  });
}

let checkedLinks = 0;
let checkedFragments = 0;
const files = htmlFiles(site);
for (const file of files) {
  const html = readFileSync(file, "utf8");
  const relative = file.replace(`${site}/`, "");
  if (!html.includes('id="hands-seam"') || !html.includes('class="fold-hands"') || !html.includes('data-palm="front"') || !html.includes('data-palm="back"')) {
    errors.push(`${relative}: shared Hands mark or palm groups missing`);
  }
  if (/[—–]|&mdash;|&ndash;/.test(html)) {
    errors.push(`${relative}: contains an em dash or en dash`);
  }
  if (relative === "index.html" && /\bFold\b/.test(html)) {
    errors.push(`${relative}: landing page should not mention Fold`);
  }
  if (/class="(?:eyebrow|kicker)\b/.test(html)) {
    errors.push(`${relative}: contains an eyebrow or kicker label`);
  }
  if ((html.match(/<h1[\s>]/g) || []).length !== 1) {
    errors.push(`${relative}: expected exactly one h1`);
  }
  for (const match of html.matchAll(/(?:href|src|poster)=["']([^"']+)["']/g)) {
    const raw = match[1];
    if (/^(?:https?:|mailto:|data:|javascript:|#)/i.test(raw)) continue;
    const [beforeQuery] = raw.split("?");
    const hashIndex = beforeQuery.indexOf("#");
    const target = hashIndex >= 0 ? beforeQuery.slice(0, hashIndex) : beforeQuery;
    const fragment = hashIndex >= 0 ? beforeQuery.slice(hashIndex + 1) : "";
    if (!target) continue;
    checkedLinks += 1;
    const projectBase = "/supahand/";
    const targetPath = target.startsWith(projectBase)
      ? resolve(site, target.slice(projectBase.length))
      : resolve(dirname(file), target);
    if (!existsSync(targetPath)) {
      errors.push(`${relative}: missing local target ${raw}`);
      continue;
    }
    if (fragment && target.endsWith(".html")) {
      checkedFragments += 1;
      const targetHtml = readFileSync(targetPath, "utf8");
      const escaped = fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!new RegExp(`id=["']${escaped}["']`).test(targetHtml)) {
        errors.push(`${relative}: missing fragment #${fragment} in ${target}`);
      }
    }
  }
}

for (const name of ["site.js", "scene.js"]) {
  const script = readFileSync(join(site, "assets", name), "utf8");
  if (/[—–]/.test(script)) errors.push(`site/assets/${name} contains an em dash or en dash`);
}

const expectedPages = 8;
if (files.length < expectedPages) {
  errors.push(`Expected at least ${expectedPages} HTML pages, found ${files.length}`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

console.log(
  `Site check passed: ${files.length} pages, ${checkedLinks} local links (${checkedFragments} fragments), Fold tokens in sync, all required assets present.`,
);
