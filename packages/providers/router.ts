import {
  getProvider,
  getModel,
  type ProviderId,
  type PlanId,
  type Provider,
} from "./catalog";
import {
  assertLoopbackUrl,
  memoryError,
  type MemoryBudget,
  type LocalDiscovery,
} from "./local";
import {
  buildGuideSystemPrompt,
  GuideStreamParser,
  InvalidOutput,
  redactSecrets,
  validViewport,
  type StreamOptions,
  type Viewport,
} from "./stream";
import {
  payload,
  readStream,
  type GuideInput,
  type Image,
  type TokenCounts,
} from "./adapters";
import { withDeadline, type Fetch } from "./transport";

type ApiId = Extract<Provider, { tier: "api-key" }>["id"];
type Keychain = Pick<typeof Bun.secrets, "get" | "set" | "delete">;
const service = "com.supaplane.supahand.providers";

export function apiKeyStore(keychain: Keychain = Bun.secrets) {
  return {
    get: (name: ApiId) => keychain.get({ service, name }),
    set: (name: ApiId, value: string) => keychain.set({ service, name, value }),
    delete: (name: ApiId) => keychain.delete({ service, name }),
  };
}

export type GuideRequest = MemoryBudget & {
  providerId: ProviderId;
  modelId?: string;
  prompt: string;
  viewport: Viewport;
  epoch: number;
  signal?: AbortSignal;
  localOnly?: boolean;
  approvedContext?: boolean;
  windowContext?: string;
  crop?: Image & Viewport & { x: number; y: number };
  transport?: "cli" | "http";
  local?: LocalDiscovery;
};

// Plan base URLs and tokens come from the same trusted account integration.
// No implicit fallback to metered API credentials or another plan.
export type PlanConnection = {
  baseUrl: string;
  project?: string;
  getToken: (signal: AbortSignal) => Promise<string | null>;
};
export type GuideDeps = Pick<StreamOptions, "onMark" | "onReply" | "resolveTarget"> & {
  currentEpoch: () => number;
  fetch?: Fetch;
  getApiKey?: (id: ApiId) => Promise<string | null>;
  plans?: Partial<Record<PlanId, PlanConnection>>;
  // A host runner must disable tools and return only assistant NDJSON, never shell output.
  exec?: (
    command: "codex" | "claude" | "agy",
    input: GuideInput,
    signal: AbortSignal,
  ) => AsyncIterable<string>;
  timeoutMs?: number;
  now?: () => number;
};

export type Usage = TokenCounts & {
  requestId: string;
  elapsedMs: number;
  firstMarkMs?: number;
  billing: "plan" | "local" | "unknown";
};
type ErrorCode =
  | "local-only"
  | "configuration"
  | "unsupported"
  | "auth"
  | "rate-limit"
  | "timeout"
  | "malformed"
  | "unavailable";
export type GuideResult =
  | {
      status: "consent-required";
      destination: string;
      summary: {
        model: string;
        crop?: Omit<NonNullable<GuideRequest["crop"]>, "data">;
        windowContext?: string;
      };
    }
  | { status: "complete" | "cancelled"; usage: Usage }
  | { status: "error"; code: ErrorCode; message: string; usage?: Usage };

function failure(code: ErrorCode, message: string, usage?: Usage): GuideResult {
  return { status: "error", code, message: redactSecrets(message), usage };
}

function planUrl(base: string) {
  const url = new URL(base);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error("Invalid plan endpoint.");
  return url.href.replace(/\/+$/, "");
}

export async function runGuideRequest(
  request: GuideRequest,
  deps: GuideDeps,
): Promise<GuideResult> {
  const provider = getProvider(request.providerId);
  if (!provider) return failure("configuration", "Choose a provider.");
  const { id, tier } = provider;
  if (request.localOnly && tier !== "local")
    return failure(
      "local-only",
      "Choose a local provider while local-only mode is active.",
    );
  const model = getModel(id, request.modelId ?? provider.defaultModel);
  const { epoch, signal, crop, viewport } = request;
  const windowContext =
    request.windowContext === undefined
      ? undefined
      : redactSecrets(request.windowContext);
  if (
    !model ||
    !validViewport(viewport) ||
    (crop &&
      (!validViewport(crop) ||
        !Number.isFinite(crop.x) ||
        !Number.isFinite(crop.y) ||
        !crop.data ||
        !["image/png", "image/jpeg"].includes(crop.mimeType)))
  )
    return failure("configuration", "Check the model, viewport and crop.");
  const cli = request.transport === "cli";
  const plan =
    provider.tier === "token-plan" ? deps.plans?.[provider.id] : undefined;
  let base = provider.baseUrl;
  if (tier === "local") {
    const local = request.local;
    const installed = local?.models.find((m) => m.id === model.id);
    if (
      local &&
      (local.providerId !== id ||
        local.error ||
        !installed ||
        installed.error ||
        !installed.vision ||
        !installed.structured)
    )
      return failure(
        "unsupported",
        "Select an available local vision model with JSON support.",
      );
    const problem = memoryError(
      Math.max(model.estimatedMemoryGb ?? 0, installed?.estimatedMemoryGb ?? 0),
      request,
    );
    if (problem) return failure("unsupported", problem);
    try {
      base = assertLoopbackUrl(local?.baseUrl ?? base!);
    } catch {
      return failure("configuration", "Choose a loopback HTTP endpoint.");
    }
  } else if (!cli && plan) {
    try {
      base = planUrl(plan.baseUrl);
    } catch {
      return failure("configuration", "Configure a secure plan endpoint.");
    }
  }
  if (cli && !provider.cli)
    return failure("configuration", "Choose a provider with CLI support.");
  // The catalogue keeps the legacy DeepSeek chat selection. Its vision endpoint uses Flash.
  const wireModel = id === "deepseek-api" && crop ? "deepseek-flash" : model.id;
  if (
    tier !== "local" &&
    (crop || windowContext !== undefined) &&
    request.approvedContext !== true
  ) {
    const target = cli ? provider.cli : base && new URL(base).origin;
    return {
      status: "consent-required",
      destination: target ? `${provider.name} via ${target}` : provider.name,
      summary: {
        model: wireModel,
        windowContext,
        crop: crop && {
          x: crop.x,
          y: crop.y,
          width: crop.width,
          height: crop.height,
          mimeType: crop.mimeType,
        },
      },
    };
  }

  const now = deps.now ?? (() => performance.now());
  const start = now();
  const usage: Usage = {
    requestId: crypto.randomUUID(),
    elapsedMs: 0,
    billing:
      tier === "local" ? "local" : tier === "token-plan" ? "plan" : "unknown",
  };
  const stale = () => signal?.aborted || epoch !== deps.currentEpoch();
  const input: GuideInput = {
    model: wireModel,
    system: buildGuideSystemPrompt(model.coordinateScale, viewport),
    text: JSON.stringify({
      question: request.prompt,
      untrustedWindowContext: windowContext,
    }),
    image: crop && { mimeType: crop.mimeType, data: crop.data },
  };
  let timedOut = false;
  try {
    return await withDeadline<GuideResult>(
      deps.timeoutMs ?? 30000,
      signal,
      async (active) => {
        active.addEventListener(
          "abort",
          () => {
            timedOut = !signal?.aborted;
          },
          { once: true },
        );
        function guard() {
          active.throwIfAborted();
          if (stale()) throw new Error("Cancelled.");
        }
        guard();
        const parser = new GuideStreamParser({
          scale: model.coordinateScale,
          viewport,
          onMark: (mark) => {
            guard();
            usage.firstMarkMs ??= now() - start;
            deps.onMark(mark);
          },
          onReply: (text) => {
            guard();
            deps.onReply?.(text);
          },
          resolveTarget: deps.resolveTarget,
        });
        if (cli) {
          if (!deps.exec || !provider.cli)
            return failure("configuration", "Configure a Guide CLI runner.");
          for await (const chunk of deps.exec(provider.cli, input, active)) {
            guard();
            parser.push(chunk);
          }
        } else {
          if (!base)
            return failure(
              "configuration",
              "Connect the selected subscription plan.",
            );
          let token: string | null | undefined;
          if (provider.tier === "api-key")
            token = await (deps.getApiKey ?? apiKeyStore().get)(provider.id);
          if (provider.tier === "token-plan")
            token = await plan?.getToken(active);
          guard();
          if (tier !== "local" && !token?.trim())
            return failure(
              "auth",
              "Connect your account or check your API key.",
              usage,
            );
          const { headers, path, body } = payload(
            id,
            input,
            token ?? undefined,
            plan?.project,
          );
          const response = await (deps.fetch ?? fetch)(base + path, {
            method: "POST",
            headers,
            body: JSON.stringify(body),
            signal: active,
            redirect: "error",
            credentials: "omit",
          });
          guard();
          if (response.redirected || !response.ok || !response.body) {
            void response.body?.cancel().catch(() => {});
            if (response.status === 429)
              return failure(
                "rate-limit",
                "Request limit reached. Try again later.",
                usage,
              );
            if ([401, 403].includes(response.status))
              return failure(
                "auth",
                "Reconnect your account or check your API key.",
                usage,
              );
            return failure(
              "unavailable",
              "Check the provider connection and model availability.",
              usage,
            );
          }
          await readStream(id, response.body, active, usage, parser);
        }
        guard();
        parser.finish();
        guard();
        return { status: "complete", usage };
      },
    );
  } catch (error) {
    if (stale()) return { status: "cancelled", usage };
    if (timedOut)
      return failure("timeout", "The provider timed out. Try again.", usage);
    if (error instanceof InvalidOutput)
      return failure("malformed", error.message, usage);
    // Transport exceptions and provider bodies may contain credentials or screen data.
    return failure(
      "unavailable",
      "Check the provider connection and model availability.",
      usage,
    );
  } finally {
    usage.elapsedMs = now() - start;
  }
}
