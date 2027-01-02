// Synthetic stdio peer. Never loads native APIs or requests permission.
const scenario = process.argv[2];
const permissions = {
  accessibility: "granted",
  capture: "denied",
  microphone: "unknown",
  input: "denied",
  focus: "available",
};
let blocked = false;

function reply(request) {
  const { operation, epoch, revision } = request;
  if (
    !Object.hasOwn(permissions, operation) ||
    Object.keys(request).length !== 4
  )
    process.exit(2);
  const frame = (overrides) =>
    JSON.stringify({
      ...request,
      status: permissions[operation],
      ...overrides,
    }) + "\n";
  // Acknowledges receipt of the blocked query until the process is replaced.
  if (operation === "input" && blocked)
    return process.stdout.write(frame({ status: "granted" }));
  if (epoch === 0) {
    switch (scenario) {
      case "block":
        if (operation === "focus") {
          blocked = true;
          return;
        }
        break;
      case "revoke":
        return process.stdout.write(frame({ status: "denied" }));
      case "crash":
        process.exit(3);
      case "malformed":
        return process.stdout.write("{\n");
      case "oversize":
        return process.stdout.write(" ".repeat(1025));
      case "extra":
        return process.stdout.write(frame({ action: "click" }));
      case "silent":
        return;
    }
  }
  if (scenario === "stale" && epoch > 0) {
    process.stdout.write(
      frame({ epoch: epoch - 1, status: "denied" }) +
        frame({ revision: revision - 1, status: "denied" }) +
        frame({ operation: "input", status: "denied" }),
    );
  }
  process.stdout.write(frame());
}

let line = "";
process.stdin.on("data", (bytes) => {
  for (const byte of bytes) {
    if (byte === 10) {
      reply(JSON.parse(line));
      line = "";
    } else {
      if (line.length >= 1024) process.exit(2);
      line += String.fromCharCode(byte);
    }
  }
});
