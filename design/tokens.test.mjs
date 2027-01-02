import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const css = read("fold.css");
const tokens = new Set(
  Array.from(css.matchAll(/(--[\w-]+)\s*:/g), (match) => match[1]),
);

test("all Fold references resolve to declared tokens", () => {
  for (const file of [
    "fold.css",
    "components.css",
    "catalogue.css",
    "../apps/desktop/ui.css",
    "../packages/ink/index.tsx",
    "../packages/ink/manual.ts",
    "../packages/ink/toolbar.tsx",
    "../packages/ink/toolbar.css",
  ]) {
    for (const [, name] of read(file).matchAll(/var\((--[\w-]+)/g)) {
      assert.ok(tokens.has(name), file + " uses missing token " + name);
    }
  }
});

test("controls use semantic colours and a 44px target", () => {
  assert.match(css, /--fold-control-min-height:\s*44px;/);
  assert.doesNotMatch(
    read("components.css"),
    /#[\da-f]{3,8}\b|(?:rgb|hsl)a?\(/i,
  );
  assert.match(
    read("components.css"),
    /min-height:\s*var\(--fold-control-min-height\)/,
  );
  assert.doesNotMatch(
    read("../packages/ink/toolbar.css"),
    /#[\da-f]{3,8}\b|(?:rgb|hsl)a?\(/i,
  );
  assert.match(
    read("../packages/ink/toolbar.css"),
    /min-height:\s*var\(--fold-control-min-height\)/,
  );
  assert.doesNotMatch(
    read("../packages/ink/manual.ts"),
    /#[\da-f]{3,8}\b|(?:rgb|hsl)a?\(/i,
  );
});

test("control and caption sizes follow the type scale", () => {
  let previous = 0;
  for (const role of ["caption", "label", "control", "body", "heading"]) {
    const size = Number(
      css.match(
        new RegExp("--fold-font-size-" + role + ":\\s*([.0-9]+)rem;"),
      )?.[1],
    );
    assert.ok(size > previous, role + " must be larger than the previous step");
    previous = size;
  }
});
