import { pathToFileURL } from "node:url";

function utcDate(date) {
  return [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  ].join(".");
}

// A release PR for today may be refreshed, but a merged version is final.
export function nextVersion(current, now = new Date()) {
  const today = utcDate(now);
  if (current === "0.0.0") return today;
  if (!/^\d{4}\.\d{1,2}\.\d{1,2}$/.test(current)) {
    throw new Error("Expected version.txt to contain a UTC calendar version");
  }
  const [year, month, day] = current.split(".").map(Number);
  const last = new Date(Date.UTC(year, month - 1, day));
  if (utcDate(last) !== current) throw new Error("Invalid calendar version");
  if (last > now) throw new Error("The version on main is in the future");
  return current === today ? "" : today;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log(nextVersion(process.argv[2]));
}
