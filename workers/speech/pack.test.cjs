const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdir, mkdtemp, rm, readFile, writeFile } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { createHash } = require("node:crypto");
const { voicePack } = require("./pack.cjs");
const sample = "transcription";
const manifest = [
  ["stub", sample.length, createHash("sha256").update(sample).digest("hex")],
];
const install = (pack) => pack.install(new AbortController().signal, () => {});
async function scratch(t) {
  await mkdir(".tmp", { recursive: true });
  const root = await mkdtemp(resolve(".tmp/pack-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
test("only verified bytes activate, offline reuse needs no request, removal works", async (t) => {
  const root = await scratch(t);
  let calls = 0;
  const pack = voicePack(root, manifest, async () => {
    calls++;
    return new Response(calls === 1 ? "!".repeat(sample.length) : sample);
  });
  await assert.rejects(install(pack), /verification/);
  assert.equal(await pack.ready(), false);
  await install(pack);
  await install(pack);
  assert.equal(calls, 2);
  assert.equal(await pack.ready(), true);
  await pack.remove();
  assert.equal(await pack.ready(), false);
});
test("an interrupted download resumes by byte range", async (t) => {
  const root = await scratch(t);
  let calls = 0;
  const pack = voicePack(root, manifest, async (_, options) => {
    if (!calls++) return new Response(sample.slice(0, 4));
    assert.equal(options.headers.Range, "bytes=4-");
    return new Response(sample.slice(4), {
      status: 206,
      headers: { "content-range": "bytes 4-12/13" },
    });
  });
  await assert.rejects(install(pack), /incomplete/);
  await install(pack);
  assert.equal(await pack.ready(), true);
});
test("low disk and cancellation leave earlier versions in place", async (t) => {
  const root = await scratch(t);
  const earlier = join(root, "earlier");
  await writeFile(earlier, "working");
  const pack = voicePack(
    root,
    manifest,
    () => assert.fail("unexpected request"),
    async () => ({ bavail: 0, bsize: 1 }),
  );
  await assert.rejects(install(pack), /disk/);
  await assert.rejects(pack.install(AbortSignal.abort(), () => {}));
  await pack.remove();
  assert.equal(await readFile(earlier, "utf8"), "working");
});
