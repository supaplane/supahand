import { getModel, listProvidersByTier, type LocalId } from "./catalog";
import { record, withDeadline, type Fetch } from "./transport";

export function assertLoopbackUrl(url: string): string {
  // Check the spelling too. URL canonicalises decimal, octal and abbreviated IPv4.
  const allowed =
    /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/[^?#\\]*)?$/i;
  if (!allowed.test(url)) throw new Error("Choose a loopback HTTP endpoint.");
  const parsed = new URL(url);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname))
    throw new Error("Choose a loopback HTTP endpoint.");
  return parsed.href.replace(/\/+$/, "");
}

export type MemoryBudget = { maxMemoryGb?: number; speechHeadroomGb?: number };

export function memoryError(
  estimate: number | undefined,
  budget: MemoryBudget,
) {
  // The active shell and Parakeet RSS target in docs/validation.md.
  const reserve = budget.speechHeadroomGb ?? 1.2;
  const max = budget.maxMemoryGb ?? 32;
  if (
    !Number.isFinite(max) ||
    max <= 0 ||
    !Number.isFinite(reserve) ||
    reserve < 0
  )
    return "Choose a valid memory budget and Parakeet allowance.";
  if (!estimate)
    return "Memory size unavailable. Check the installed model size.";
  if (estimate + reserve > max)
    return `Choose a smaller model. Allow ${estimate} GB for vision and ${reserve} GB for Parakeet.`;
}

export type LocalOptions = MemoryBudget & {
  fetch?: Fetch;
  baseUrls?: Partial<Record<LocalId, string>>;
  timeoutMs?: number;
  signal?: AbortSignal;
};
export type LocalModel = {
  id: string;
  vision: boolean;
  structured: boolean;
  estimatedMemoryGb?: number;
  error?: string;
};
export type LocalDiscovery = {
  providerId: LocalId;
  baseUrl: string;
  models: LocalModel[];
  error?: string;
};

// A synthetic 32x32 red PNG. A probe never includes window data or downloads weights.
const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKElEQVR4nO3NsQ0AAAzCMP5/un0CNkuZ41wybXsHAAAAAAAAAAAAxR4yw/wuPL6QkAAAAABJRU5ErkJggg==";
const textOnly = "This model cannot read images. Choose a vision model.";
const unstructured =
  "Choose a model and runtime that support structured JSON output.";

function capability(info: Record<string, unknown>, ...keys: string[]) {
  const flags = record(info.capabilities);
  for (const key of keys) {
    const value = flags[key] ?? info[key];
    if (typeof value === "boolean") return value;
    if (Array.isArray(info.capabilities) && info.capabilities.includes(key))
      return true;
  }
}

async function discover(
  providerId: LocalId,
  baseUrl: string,
  options: LocalOptions,
  signal: AbortSignal,
): Promise<LocalDiscovery> {
  const ollama = providerId === "ollama";
  const models: LocalModel[] = [];
  async function query(path: string, body?: unknown) {
    signal.throwIfAborted();
    const response = await (options.fetch ?? fetch)(baseUrl + path, {
      signal,
      redirect: "error",
      credentials: "omit",
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok || response.redirected)
      throw new Error("Local request failed.");
    return record(await response.json());
  }
  const listing = await query(ollama ? "/api/tags" : "/models");
  const entries = ollama ? listing.models : listing.data;
  if (!Array.isArray(entries)) throw new Error("Invalid local model list.");
  for (const entry of entries) {
    const item = record(entry);
    const id = ollama ? (item.name ?? item.model) : item.id;
    if (typeof id !== "string" || !id) continue;
    const size = item.size ?? item.size_bytes;
    const installed =
      typeof size === "number" && size > 0 ? Math.ceil(size / 1e8) / 10 : 0;
    const known = getModel(providerId, id);
    const estimatedMemoryGb =
      Math.max(installed, known?.estimatedMemoryGb ?? 0) || undefined;
    const result: LocalModel = {
      id,
      estimatedMemoryGb,
      vision: false,
      structured: false,
    };
    models.push(result);
    try {
      const info = ollama
        ? { ...item, ...(await query("/api/show", { model: id })) }
        : item;
      let vision = capability(info, "vision", "image");
      if (vision === undefined && Array.isArray(info.capabilities) && ollama)
        vision = false;
      const structured = capability(
        info,
        "structured",
        "structured_output",
        "json",
        "json_schema",
      );
      result.vision = vision === true;
      result.structured = structured === true;
      result.error =
        vision === false
          ? textOnly
          : structured === false
            ? unstructured
            : memoryError(estimatedMemoryGb, options);
      if (result.error) continue;
      // Some /v1/models listings contain only an id. Probe only supported, in-budget models.
      if (!known) {
        result.error = "Select a supported local model from the catalogue.";
        continue;
      }
      if (vision === undefined || structured === undefined) {
        const text =
          'Name the solid colour in English. Return only JSON with a single "colour" field.';
        const probe = await query(ollama ? "/api/chat" : "/chat/completions", {
          model: id,
          stream: false,
          ...(ollama
            ? {
                format: "json",
                options: { num_predict: 16 },
                messages: [{ role: "user", content: text, images: [pixel] }],
              }
            : {
                response_format:
                  providerId === "lmstudio"
                    ? {
                        type: "json_schema",
                        json_schema: {
                          name: "colour_probe",
                          strict: true,
                          schema: {
                            type: "object",
                            properties: { colour: { type: "string" } },
                            required: ["colour"],
                            additionalProperties: false,
                          },
                        },
                      }
                    : { type: "json_object" },
                max_tokens: 16,
                messages: [
                  {
                    role: "user",
                    content: [
                      { type: "text", text },
                      {
                        type: "image_url",
                        image_url: { url: "data:image/png;base64," + pixel },
                      },
                    ],
                  },
                ],
              }),
        });
        const answer = ollama
          ? probe
          : record(Array.isArray(probe.choices) && probe.choices[0]);
        const content = record(answer.message).content;
        const colour =
          typeof content === "string"
            ? record(JSON.parse(content)).colour
            : undefined;
        result.structured = typeof colour === "string";
        result.vision =
          typeof colour === "string" && colour.trim().toLowerCase() === "red";
        if (!result.structured) result.error = unstructured;
        else if (!result.vision)
          result.error =
            "Image probe failed. Check the vision model and image support.";
      }
    } catch {
      signal.throwIfAborted();
      result.error =
        "Could not verify image and JSON support. Check the local runtime and model.";
    }
  }
  return { providerId, baseUrl, models };
}

export async function discoverLocalProviders(
  options: LocalOptions = {},
): Promise<LocalDiscovery[]> {
  const targets = listProvidersByTier("local").map(({ id, baseUrl }) => ({
    id,
    baseUrl: assertLoopbackUrl(options.baseUrls?.[id] ?? baseUrl!),
  }));
  return Promise.all(
    targets.map(async ({ id, baseUrl }) => {
      try {
        return await withDeadline(
          options.timeoutMs ?? 5000,
          options.signal,
          (signal) => discover(id, baseUrl, options, signal),
        );
      } catch {
        return {
          providerId: id,
          baseUrl,
          models: [],
          error: options.signal?.aborted
            ? "Discovery cancelled."
            : "Local discovery failed or timed out. Check the runtime and port.",
        };
      }
    }),
  );
}
