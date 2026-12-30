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
  "assets/site.js",
  "assets/favicon.svg",
  "assets/practice.gif",
  "assets/practice-dark.png",
  "assets/practice-light.png",
  "assets/app-preview-dark.png",
  "assets/app-preview-light.png",
  "assets/og-card.png",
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
  if (!html.includes('id="hands-mark"') || !html.includes('href="#hands-mark"')) {
    errors.push(`${file.replace(`${site}/`, "")}: shared hands-mark symbol/use missing`);
  }
  for (const match of html.matchAll(/(?:href|src)=["']([^"']+)["']/g)) {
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
      errors.push(`${file.replace(`${site}/`, "")}: missing local target ${raw}`);
      continue;
    }
    if (fragment && target.endsWith(".html")) {
      checkedFragments += 1;
      const targetHtml = readFileSync(targetPath, "utf8");
      const escaped = fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!new RegExp(`id=["']${escaped}["']`).test(targetHtml)) {
        errors.push(`${file.replace(`${site}/`, "")}: missing fragment #${fragment} in ${target}`);
      }
    }
  }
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
