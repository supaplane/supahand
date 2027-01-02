import type { ProviderId } from "./catalog";
import {
  InvalidOutput,
  Lines,
  parseObject,
  type GuideStreamParser,
} from "./stream";
import { record } from "./transport";

export type Image = { mimeType: "image/png" | "image/jpeg"; data: string };
export type GuideInput = {
  model: string;
  system: string;
  text: string;
  image?: Image;
};
export type TokenCounts = {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
};

export function payload(
  id: ProviderId,
  input: GuideInput,
  token?: string,
  project?: string,
) {
  const { model, system, text, image } = input;
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (token) headers.authorization = "Bearer " + token;
  const user = { role: "user", content: text };
  const common = { model, stream: true };
  const url = image && `data:${image.mimeType};base64,${image.data}`;
  switch (id) {
    case "ollama":
      return {
        headers,
        path: "/api/chat",
        body: {
          ...common,
          messages: [
            { role: "system", content: system },
            { ...user, images: image && [image.data] },
          ],
        },
      };
    case "gemini-api":
    case "antigravity-plan": {
      const request = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [
          {
            role: "user",
            parts: [{ text }, ...(image ? [{ inlineData: image }] : [])],
          },
        ],
      };
      if (id === "antigravity-plan")
        return {
          headers,
          path: "/v1internal:streamGenerateContent?alt=sse",
          body: { model, project, request },
        };
      delete headers.authorization;
      headers["x-goog-api-key"] = token!;
      return {
        headers,
        path: `/models/${model}:streamGenerateContent?alt=sse`,
        body: request,
      };
    }
    case "claude-plan":
    case "anthropic-api": {
      headers["anthropic-version"] = "2023-06-01";
      if (id === "anthropic-api") {
        delete headers.authorization;
        headers["x-api-key"] = token!;
      }
      const content = [
        { type: "text", text },
        ...(image
          ? [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: image.mimeType,
                  data: image.data,
                },
              },
            ]
          : []),
      ];
      return {
        headers,
        path: "/messages",
        body: {
          ...common,
          system,
          max_tokens: 2048,
          messages: [{ role: "user", content }],
        },
      };
    }
    case "chatgpt-plan":
      return {
        headers,
        path: "/responses",
        body: {
          ...common,
          store: false,
          instructions: system,
          input: [
            {
              role: "user",
              content: [
                { type: "input_text", text },
                ...(url ? [{ type: "input_image", image_url: url }] : []),
              ],
            },
          ],
        },
      };
    default:
      return {
        headers,
        path: "/chat/completions",
        body: {
          ...common,
          stream_options: { include_usage: true },
          messages: [
            { role: "system", content: system },
            url
              ? {
                  role: "user",
                  content: [
                    { type: "text", text },
                    { type: "image_url", image_url: { url } },
                  ],
                }
              : user,
          ],
        },
      };
  }
}

function count(usage: TokenCounts, key: keyof TokenCounts, value: unknown) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
    usage[key] = value;
}

function decode(
  id: ProviderId,
  event: Record<string, unknown>,
  usage: TokenCounts,
  parser: GuideStreamParser,
) {
  if (
    event.error ||
    record(event.item).type === "function_call" ||
    record(event.content_block).type === "tool_use" ||
    record(event.message).tool_calls ||
    ["error", "response.failed", "response.incomplete"].includes(
      String(event.type),
    )
  )
    throw new InvalidOutput();
  const message = record(event.message);
  const response = record(event.response);
  const data = id === "antigravity-plan" ? response : event;
  const tokens = record(
    event.usage ?? response.usage ?? message.usage ?? data.usageMetadata,
  );
  count(
    usage,
    "inputTokens",
    tokens.prompt_tokens ??
      tokens.input_tokens ??
      tokens.promptTokenCount ??
      event.prompt_eval_count,
  );
  count(
    usage,
    "outputTokens",
    tokens.completion_tokens ??
      tokens.output_tokens ??
      tokens.candidatesTokenCount ??
      event.eval_count,
  );
  count(
    usage,
    "cacheReadTokens",
    record(tokens.prompt_tokens_details ?? tokens.input_tokens_details)
      .cached_tokens ??
      tokens.cache_read_input_tokens ??
      tokens.cachedContentTokenCount ??
      tokens.prompt_cache_hit_tokens,
  );

  const delta = record(event.delta);
  let text: unknown;
  switch (id) {
    case "chatgpt-plan":
      if (event.type === "response.output_text.delta") text = event.delta;
      break;
    case "claude-plan":
    case "anthropic-api":
      if (event.type === "content_block_delta" && delta.type === "text_delta")
        text = delta.text;
      break;
    case "gemini-api":
    case "antigravity-plan": {
      const candidate = record(
        Array.isArray(data.candidates) && data.candidates[0],
      );
      const parts = record(candidate.content).parts;
      if (Array.isArray(parts)) {
        for (const value of parts) {
          const part = record(value);
          if (part.thought) continue;
          if (typeof part.text !== "string") throw new InvalidOutput();
          parser.push(part.text);
        }
      }
      break;
    }
    case "ollama":
      text = message.content;
      break;
    default: {
      const choice = record(Array.isArray(event.choices) && event.choices[0]);
      const content = record(choice.delta);
      if (content.tool_calls || content.function_call)
        throw new InvalidOutput();
      text = content.content;
    }
  }
  if (text != null) {
    if (typeof text !== "string") throw new InvalidOutput();
    parser.push(text);
  }
}

export async function readStream(
  id: ProviderId,
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
  usage: TokenCounts,
  parser: GuideStreamParser,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const lines = new Lines((line) =>
    decode(id, parseObject(line), usage, parser),
  );
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) break;
      lines.push(decoder.decode(chunk.value, { stream: true }));
      if (lines.done) {
        cancel();
        return;
      }
    }
    lines.push(decoder.decode());
    lines.finish();
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}
