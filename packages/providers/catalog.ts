export type Tier = "token-plan" | "local" | "api-key";
export type CoordinateScale = "0..1000" | "0..1" | "pixels";
export type Model = {
  id: string;
  role: "fast-grounding" | "balanced" | "deep-reasoning";
  coordinateScale: CoordinateScale;
  estimatedMemoryGb?: number;
};

const pricing = {
  "token-plan": "included-in-plan",
  local: "local-free",
  "api-key": "unknown",
} as const;

function model(
  id: string,
  role: Model["role"] = "fast-grounding",
  coordinateScale: CoordinateScale = "pixels",
  estimatedMemoryGb?: number,
): Model {
  return { id, role, coordinateScale, estimatedMemoryGb };
}
const grid = (id: string, gb?: number) =>
  model(id, "fast-grounding", "0..1000", gb);
const flash = grid("gemini-2.5-flash");
const mini = model("gpt-5-mini");
const mini41 = model("gpt-4.1-mini");
const haiku = model("claude-haiku-4-5");
const sonnet = model("claude-sonnet-4-6", "balanced");
const tars = grid("bytedance/ui-tars-1.5-7b", 6);

// The first entry is the preferred model. Availability depends on the account or installation.
function provider<const I extends string, const T extends Tier>(
  id: I,
  name: string,
  tier: T,
  models: readonly [Model, ...Model[]],
  baseUrl?: string,
  cli?: "codex" | "claude" | "agy",
) {
  return {
    id,
    name,
    tier,
    models,
    baseUrl,
    cli,
    pricingStatus: pricing[tier],
    defaultModel: models[0].id,
  } as const;
}

export const catalog = [
  provider(
    "chatgpt-plan",
    "ChatGPT Plus / Pro (Codex)",
    "token-plan",
    [mini, mini41, model("gpt-5", "deep-reasoning")],
    undefined,
    "codex",
  ),
  provider(
    "claude-plan",
    "Claude Pro / Max (Claude Code)",
    "token-plan",
    [haiku, sonnet, model("claude-sonnet-5-6", "deep-reasoning")],
    undefined,
    "claude",
  ),
  provider(
    "antigravity-plan",
    "Google Antigravity (Google AI Pro / Ultra)",
    "token-plan",
    [
      flash,
      model("gemini-4-carbon", "balanced"),
      model("gemini-4-neon", "deep-reasoning"),
    ],
    undefined,
    "agy",
  ),
  provider("copilot-plan", "GitHub Copilot", "token-plan", [
    model("gpt-4.1"),
    sonnet,
    flash,
  ]),
  provider("qwen-plan", "Alibaba Qwen Token / Coding Plan", "token-plan", [
    grid("qwen3-vl-flash"),
    model("qwen3-vl-plus", "balanced", "0..1000"),
  ]),
  provider("minimax-plan", "MiniMax Token Plan", "token-plan", [
    model("MiniMax-M4"),
  ]),
  provider("kimi-plan", "Kimi Coding / Moonshot Plan", "token-plan", [
    model("k3.2-flash"),
    model("k3.1-pro", "deep-reasoning"),
  ]),
  provider("grok-plan", "xAI Grok Plan", "token-plan", [model("grok-4.7")]),
  provider(
    "ollama",
    "Ollama",
    "local",
    [
      grid("qwen3-vl:2b", 2.5),
      grid("qwen3-vl:4b", 4),
      grid("qwen3-vl:8b", 7),
      tars,
    ],
    "http://127.0.0.1:11434",
  ),
  provider(
    "lmstudio",
    "LM Studio",
    "local",
    [grid("qwen/qwen3-vl-4b", 4), tars],
    "http://127.0.0.1:1234/v1",
  ),
  provider(
    "mlx",
    "MLX (Apple Silicon)",
    "local",
    [
      grid("mlx-community/Qwen3-VL-4B-4bit", 4),
      grid("mlx-community/UI-TARS-1.5-7B-4bit", 6),
    ],
    "http://127.0.0.1:8080/v1",
  ),
  provider(
    "gemini-api",
    "Google Gemini API",
    "api-key",
    [flash, grid("gemini-2.5-flash-lite")],
    "https://generativelanguage.googleapis.com/v1beta",
  ),
  provider(
    "deepseek-api",
    "DeepSeek API",
    "api-key",
    [model("deepseek-chat")],
    "https://api.deepseek.com",
  ),
  provider(
    "openai-api",
    "OpenAI API",
    "api-key",
    [mini, mini41],
    "https://api.openai.com/v1",
  ),
  provider(
    "anthropic-api",
    "Anthropic API",
    "api-key",
    [haiku, sonnet],
    "https://api.anthropic.com/v1",
  ),
  provider(
    "openrouter-api",
    "OpenRouter",
    "api-key",
    [grid("google/gemini-2.5-flash"), grid("qwen/qwen3-vl-flash")],
    "https://openrouter.ai/api/v1",
  ),
] as const;

export type Provider = (typeof catalog)[number];
export type ProviderId = Provider["id"];
export type LocalId = Extract<Provider, { tier: "local" }>["id"];
export type PlanId = Extract<Provider, { tier: "token-plan" }>["id"];

export const getProvider = (id: string) => catalog.find((p) => p.id === id);
export const getModel = (providerId: string, modelId: string) =>
  getProvider(providerId)?.models.find((m) => m.id === modelId);
export const defaultModelFor = (providerId: string) =>
  getProvider(providerId)?.models[0];
export const listProvidersByTier = <T extends Tier>(tier: T) =>
  catalog.filter((p): p is Extract<Provider, { tier: T }> => p.tier === tier);
