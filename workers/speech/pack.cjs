const { createHash } = require("node:crypto");
const { createReadStream, createWriteStream } = require("node:fs");
const { mkdir, rename, rm, stat, statfs } = require("node:fs/promises");
const { join } = require("node:path");
const { pipeline } = require("node:stream/promises");

const revision = "1b9656b62082e659d631466eedad15e7fa75b2e0";
const origin =
  "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8";
const files = [
  [
    "tokens.txt",
    93939,
    "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d",
  ],
  [
    "decoder.int8.onnx",
    11845274,
    "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5",
  ],
  [
    "joiner.int8.onnx",
    6355277,
    "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98",
  ],
  [
    "encoder.int8.onnx",
    653312901,
    "75746d7d8c3c386eb12e4a853f97bc821c577f2635aba078777ed3466c5dfd2f",
  ],
];
const size = async (path) => (await stat(path).catch(() => null))?.size ?? 0;
async function valid(path, bytes, hash) {
  if ((await size(path)) !== bytes) return false;
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest("hex") === hash;
}

function voicePack(root, manifest = files, request = fetch, space = statfs) {
  const folder = join(root, revision);
  const staging = folder + ".part";
  const total = manifest.reduce((n, [, bytes]) => n + bytes, 0);

  async function ready() {
    for (const [name, bytes, hash] of manifest)
      if (!(await valid(join(folder, name), bytes, hash))) return false;
    return true;
  }

  async function install(signal, progress) {
    if (await ready()) return;
    await mkdir(staging, { recursive: true });
    let done = 0;
    for (const [name, bytes, hash] of manifest) {
      signal.throwIfAborted();
      const target = join(staging, name);
      if (!(await valid(target, bytes, hash))) {
        let offset = await size(target);
        if (offset >= bytes) offset = 0;
        const { bavail, bsize } = await space(staging);
        if (bavail * bsize < bytes - offset) throw new Error("disk");
        const response = await request(
          origin + "/resolve/" + revision + "/" + name,
          {
            signal,
            headers: offset ? { Range: "bytes=" + offset + "-" } : {},
          },
        );
        if (response.status === 200) offset = 0;
        else if (
          response.status !== 206 ||
          !response.headers
            .get("content-range")
            ?.startsWith("bytes " + offset + "-")
        )
          throw new Error("network");
        let received = offset;
        await pipeline(
          response.body,
          async function* (chunks) {
            for await (const data of chunks) {
              received += data.length;
              if (received > bytes) throw new Error("size");
              progress(Math.floor((100 * (done + received)) / total));
              yield data;
            }
          },
          createWriteStream(target, { flags: offset ? "a" : "w", mode: 0o600 }),
          { signal },
        );
        if (received !== bytes) throw new Error("incomplete");
        if (!(await valid(target, bytes, hash))) {
          await rm(target, { force: true });
          throw new Error("verification");
        }
      }
      done += bytes;
    }
    signal.throwIfAborted();
    // Only an invalid copy of this exact revision can exist here.
    await rm(folder, { recursive: true, force: true });
    await rename(staging, folder);
  }
  async function remove() {
    for (const dir of [folder, staging])
      await rm(dir, { recursive: true, force: true });
  }
  return { folder, total, ready, install, remove };
}
module.exports = { voicePack };
