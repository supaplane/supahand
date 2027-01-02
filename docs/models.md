# Freeform Guide, Token Plans and Model Routing

Supahand Guide accepts natural, freeform questions and instructions alongside zero-inference local phrases. Typing or speaking *"Where is the save button?"*, *"Connect Search to Save"*, or *"Explain what these controls do"* works directly from the Guide bar—never forcing rigid command syntax.

## Routing and low-latency observation ladder

Supahand avoids naive screenshot-per-turn computer-use loops. Each turn enters the lowest-latency tier that can answer accurately:

1. **Tier 0 — Instant local deterministic (< 5 ms, 0 inference, 0 screenshots)**: Built-in app commands (theme, minimise, mute, voice setup, models/plans, clear, undo, stop, practice) and unambiguous matches against visible non-secure controls resolve locally. Duplicate controls draw numbered step badges (`1`, `2`, …) and ask which one. Secure and password fields (`secure`, `password`, `AXSecureTextField`, `PIN`) are excluded.
2. **Tier 1 — Compact control-list text-only routing (no screenshot)**: Semantic or explanatory freeform prompts over known controls send escaped JSON control rows scaled to the active model's coordinate space (~15 tokens per control, password fields stripped) rather than pixels. In the offline Guide shell, this currently covers the practice controls until native OS observation workers (#5–#9) connect.
3. **Tier 2 — Selective crop (pixels only when capture is connected)**: Visual-appearance questions or opaque canvases escalate to a bounded window-clamped crop behind explicit consent once native capture is connected; until capture is available, Guide reports honestly that it cannot see the window yet rather than silently sending a blind text prompt.
4. **Local-first model dispatch, opt-in token plans and APIs**: Loopback runtimes (Ollama, LM Studio, MLX on Apple Silicon) are checked first with no silent hosted fallback. Subscription token plans run strictly tool-free (stdin prompt, temp cwd, minimal env without API keys) or via explicit HTTPS plan tokens; CLIs without a verified tool-free mode (currently `agy`) are refused rather than risking agent tool execution.

## Researched effective models by tier

| Tier | Provider / Plan | Fast Guide default | Capable / grounding option | Notes |
| --- | --- | --- | --- | --- |
| **Token plan** | ChatGPT (OpenAI / Codex OAuth & CLI) | `gpt-5-mini` | `gpt-4.1-mini`, `gpt-5` | Strong structured output and instruction following on subscription plans |
| **Token plan** | Claude (Anthropic Pro/Max OAuth & CLI) | `claude-haiku-4-5` | `claude-sonnet-4-6`, `claude-sonnet-5-6` | Fast explanations on Haiku; multi-step guidance on Sonnet |
| **Token plan** | Antigravity (Google AI Pro/Ultra & `agy`) | `gemini-2.5-flash` | `gemini-4-carbon`, `gemini-4-neon` | Low time-to-first-token and native `0..1000` spatial grounding |
| **Token plan** | GitHub Copilot (OAuth) | `gpt-4.1` | `claude-sonnet-4-6`, `gemini-2.5-flash` | Reuses existing Copilot seat |
| **Token plan** | Qwen / Alibaba Token Plan | `qwen3-vl-flash` | `qwen3-vl-plus` | High-accuracy `0..1000` UI grounding and dense OCR |
| **Token plan** | MiniMax Token Plan | `MiniMax-M4` | — | Coding/token plan routing |
| **Token plan** | Kimi / Moonshot Plan | `k3.2-flash` | `k3.1-pro` | Fast flash tier for quick guidance |
| **Token plan** | xAI / Grok Plan | `grok-4.7` | — | Fast reasoning and vision |
| **Local** | Ollama (`127.0.0.1:11434`) | `qwen3-vl:2b` | `qwen3-vl:4b`, `qwen3-vl:8b`, `bytedance/ui-tars-1.5-7b` | Native `0..1000` bounding boxes; checked against RAM headroom |
| **Local** | LM Studio (`127.0.0.1:1234/v1`) | `qwen/qwen3-vl-4b` | `bytedance/ui-tars-1.5-7b` | Loopback OpenAI-compatible server |
| **Local** | MLX (`127.0.0.1:8080/v1`, Apple Silicon) | `mlx-community/Qwen3-VL-4B-4bit` | `mlx-community/UI-TARS-1.5-7B-4bit` | Quantised 4-bit unified-memory grounding |
| **API key** | Google Gemini API | `gemini-2.5-flash` | `gemini-2.5-flash-lite` | Fastest hosted multimodal grounding |
| **API key** | DeepSeek API | `deepseek-chat` | — | Low-cost fast text and structured guidance |
| **API key** | OpenAI API | `gpt-5-mini` | `gpt-4.1-mini` | Strict schema compliance |
| **API key** | Anthropic API | `claude-haiku-4-5` | `claude-sonnet-4-6` | Clean streaming explanations |
| **API key** | OpenRouter | `google/gemini-2.5-flash` | `qwen/qwen3-vl-flash` | Unified multi-model fallback |

## Safety, consent and billing transparency

- **Local-only switch**: Blocks all non-loopback network requests before capture or upload.
- **Explicit context consent**: Before any screen crop or control list leaves the device, Guide shows the exact destination provider, model and context summary for approval.
- **Guide-only marks**: Every streamed mark is validated through `isMark()` and the active `GuideSession` epoch. Any non-Guide action (such as click or key injection) is rejected.
- **Honest usage reporting**: Elapsed time, time-to-first-mark, request count and token counts are tracked locally; subscription plans report `Plan`, local models report `Local`, and unknown API pricing is reported explicitly as `Unknown`.
