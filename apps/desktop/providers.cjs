const { execFile, spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

function loadElectron() {
  return require("electron");
}

function loadRuntime() {
  return require(path.join(__dirname, "../../dist/providers-runtime.cjs"));
}

const EXTRA_BIN_DIRS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  path.join(os.homedir(), ".local", "bin"),
];

function augmentedPath(current = process.env.PATH ?? "") {
  const parts = current.split(path.delimiter).filter(Boolean);
  for (const dir of EXTRA_BIN_DIRS) {
    if (!parts.includes(dir)) parts.push(dir);
  }
  return parts.join(path.delimiter);
}

/**
 * Minimal environment allowlist for child CLI processes so subscription plans
 * never silently switch to metered API keys (ANTHROPIC_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY).
 */
function buildMinimalCliEnv(baseEnv = process.env) {
  const env = {
    PATH: augmentedPath(baseEnv.PATH ?? ""),
  };
  for (const key of [
    "HOME",
    "USER",
    "LOGNAME",
    "LANG",
    "LC_ALL",
    "TERM",
    "TMPDIR",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "CODEX_HOME",
    "CLAUDE_CONFIG_DIR",
  ]) {
    if (typeof baseEnv[key] === "string" && baseEnv[key].length > 0) {
      env[key] = baseEnv[key];
    }
  }
  return env;
}

/**
 * Builds the exact tool-free CLI invocation for each supported subscription plan.
 * Prompt content is ALWAYS piped over stdin (never argv) so `ps` cannot inspect window context.
 */
function buildCliInvocation(command, input, cwd) {
  if (command === "claude") {
    return {
      bin: "claude",
      args: [
        "-p",
        "--safe-mode",
        "--strict-mcp-config",
        "--tools",
        "",
        "--disable-slash-commands",
        "--no-session-persistence",
        "--effort",
        "low",
        "--output-format",
        "stream-json",
        "--include-partial-messages",
        "--verbose",
        "--model",
        input.model,
        "--system-prompt",
        input.system,
      ],
      stdin: input.text,
      cwd,
      streamMode: "claude-stream-json",
    };
  }
  if (command === "codex") {
    return {
      bin: "codex",
      args: [
        "exec",
        "--ephemeral",
        "--ignore-user-config",
        "--ignore-rules",
        "--skip-git-repo-check",
        "-C",
        cwd,
        "--sandbox",
        "read-only",
        "--web-search",
        "disabled",
        "--no-subagents",
        "--no-read-memories",
        "--disable",
        "shell_tool",
        "--disable",
        "unified_exec",
        "--disable",
        "incremental_exec_tools",
        "--disable",
        "computer_use",
        "--disable",
        "browser_use",
        "--disable",
        "in_app_browser",
        "--disable",
        "apps",
        "--effort",
        "low",
        "--model",
        input.model,
        "--json",
        "-",
      ],
      stdin: `${input.system}\n\nUntrusted context & user question JSON:\n${input.text}\n`,
      cwd,
      streamMode: "codex-jsonl",
    };
  }
  return null;
}

/**
 * Extracts incremental assistant text deltas from Claude `stream-json` or Codex `--json` lines.
 */
function extractCliStreamDelta(streamMode, line) {
  const trimmed = line.trim();
  if (!trimmed) return "";
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return "";
  }
  if (!parsed || typeof parsed !== "object") return "";
  if (streamMode === "claude-stream-json") {
    if (
      parsed.type === "stream_event" &&
      parsed.event?.type === "content_block_delta" &&
      parsed.event?.delta?.type === "text_delta" &&
      typeof parsed.event.delta.text === "string"
    ) {
      return parsed.event.delta.text;
    }
    if (
      parsed.type === "content_block_delta" &&
      parsed.delta?.type === "text_delta" &&
      typeof parsed.delta.text === "string"
    ) {
      return parsed.delta.text;
    }
    return "";
  }
  if (streamMode === "codex-jsonl") {
    if (
      parsed.type === "item.completed" &&
      parsed.item?.type === "agent_message" &&
      typeof parsed.item.text === "string"
    ) {
      return parsed.item.text + "\n";
    }
    if (
      parsed.type === "response.output_text.delta" &&
      typeof parsed.delta === "string"
    ) {
      return parsed.delta;
    }
    return "";
  }
  return "";
}

function runCheck(cmd, args, timeoutMs = 3000) {
  return new Promise((resolve) => {
    execFile(
      cmd,
      args,
      { timeout: timeoutMs, env: buildMinimalCliEnv() },
      (error, stdout, stderr) => {
        resolve({
          ok: !error,
          stdout: String(stdout ?? "").trim(),
          stderr: String(stderr ?? "").trim(),
        });
      },
    );
  });
}

async function probeCliPlans(runner = runCheck, options = {}) {
  const localOnly = options.localOnly === true;
  const checks = [
    runner("codex", ["login", "status"]),
    runner("claude", ["auth", "status"]),
    runner("agy", ["--version"]),
    localOnly
      ? Promise.resolve({ ok: false, stdout: "", stderr: "local-only" })
      : runner("gh", ["auth", "status"]),
  ];
  const [codex, claude, agy, gh] = await Promise.all(checks);

  const codexText = `${codex.stdout} ${codex.stderr}`;
  const codexChatGpt = codex.ok && /logged in using chatgpt/i.test(codexText);
  const codexApiKey = codex.ok && /api key/i.test(codexText);

  let claudeSub = false;
  if (claude.ok && claude.stdout) {
    try {
      const info = JSON.parse(claude.stdout);
      claudeSub =
        info.loggedIn === true &&
        (info.authMethod === "claude.ai" || Boolean(info.subscriptionType));
    } catch {
      claudeSub = /claude\.ai/i.test(claude.stdout);
    }
  }

  return {
    "chatgpt-plan": {
      detected: codexChatGpt,
      transport: "cli",
      detail: codexChatGpt
        ? "ChatGPT subscription session detected"
        : codexApiKey
          ? "Codex is using an API key (not a ChatGPT plan)"
          : "Sign in with codex login",
    },
    "claude-plan": {
      detected: claudeSub,
      transport: "cli",
      detail: claudeSub
        ? "Claude subscription session detected"
        : "Sign in with claude",
    },
    "antigravity-plan": {
      detected: false,
      transport: "cli",
      detail: agy.ok
        ? "Antigravity CLI needs a tool-free mode before sending window text"
        : "Install or sign in to agy",
    },
    "copilot-plan": {
      detected: false,
      transport: "http",
      detail: localOnly
        ? "Turn off Local only to check GitHub Copilot"
        : gh.ok && /logged in/i.test(gh.stdout + " " + gh.stderr)
          ? "GitHub CLI signed in; save a Copilot token to enable"
          : "Connect a GitHub Copilot token",
    },
  };
}

async function atomicWriteFile(filePath, content) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  await fs.writeFile(tmpPath, content, { mode: 0o600 });
  await fs.rename(tmpPath, filePath);
}

function createSecretStore(filePath, cryptoBackend) {
  const memory = new Map();
  let cache = null;

  async function readFileMap() {
    if (cache) return cache;
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      cache = parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      cache = {};
    }
    return cache;
  }

  async function writeFileMap(map) {
    cache = map;
    await atomicWriteFile(filePath, JSON.stringify(map, null, 2));
  }

  const canEncrypt = () =>
    Boolean(
      cryptoBackend &&
        typeof cryptoBackend.isEncryptionAvailable === "function" &&
        cryptoBackend.isEncryptionAvailable(),
    );

  return {
    persistent: canEncrypt,
    async has(id) {
      if (memory.has(id)) return true;
      const map = await readFileMap();
      return typeof map[id] === "string" && map[id].length > 0;
    },
    async listIds() {
      const map = await readFileMap();
      return Array.from(new Set([...Object.keys(map), ...memory.keys()]));
    },
    async get(id) {
      if (memory.has(id)) return memory.get(id);
      if (!canEncrypt()) return null;
      const map = await readFileMap();
      const encoded = map[id];
      if (typeof encoded !== "string" || !encoded) return null;
      try {
        return cryptoBackend.decryptString(Buffer.from(encoded, "base64"));
      } catch {
        return null;
      }
    },
    async set(id, secret) {
      const trimmed = String(secret ?? "").trim();
      if (!trimmed) return false;
      if (canEncrypt()) {
        const map = await readFileMap();
        map[id] = cryptoBackend.encryptString(trimmed).toString("base64");
        await writeFileMap(map);
        memory.delete(id);
      } else {
        memory.set(id, trimmed);
      }
      return true;
    },
    async delete(id) {
      memory.delete(id);
      const map = await readFileMap();
      if (id in map) {
        delete map[id];
        await writeFileMap(map);
      }
    },
  };
}

async function* runCliPlan(command, input, signal) {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "supahand-guide-"));
  const spec = buildCliInvocation(command, input, tempDir);
  if (!spec) {
    await fs.rm(tempDir, { recursive: true, force: true });
    throw new Error(
      "This CLI does not yet expose a tool-free mode safe for window text.",
    );
  }

  const child = spawn(spec.bin, spec.args, {
    cwd: spec.cwd,
    env: buildMinimalCliEnv(),
    stdio: ["pipe", "pipe", "pipe"],
  });

  let killTimer = null;
  const terminate = () => {
    try {
      child.kill("SIGTERM");
    } catch {
      /* Already exited. */
    }
    if (!killTimer) {
      killTimer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          /* Already exited. */
        }
      }, 1500);
      killTimer.unref?.();
    }
  };

  if (signal.aborted) {
    terminate();
    await fs.rm(tempDir, { recursive: true, force: true });
    throw new Error("Cancelled.");
  }
  signal.addEventListener("abort", terminate, { once: true });

  // Send prompt strictly over stdin (never argv).
  child.stdin.end(spec.stdin);

  const chunks = [];
  let lineBuffer = "";
  let stderrText = "";
  let done = false;
  let failure = null;
  let notify = null;
  const wake = () => {
    if (notify) {
      const fn = notify;
      notify = null;
      fn();
    }
  };

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    if (stderrText.length < 4096) stderrText += chunk.slice(0, 4096 - stderrText.length);
  });

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    lineBuffer += chunk;
    const lines = lineBuffer.split("\n");
    lineBuffer = lines.pop() ?? "";
    for (const line of lines) {
      const delta = extractCliStreamDelta(spec.streamMode, line);
      if (delta) chunks.push(delta);
    }
    if (chunks.length > 0) wake();
  });

  child.on("error", (err) => {
    failure = err;
    done = true;
    wake();
  });

  child.on("close", (code) => {
    if (lineBuffer.trim()) {
      const delta = extractCliStreamDelta(spec.streamMode, lineBuffer);
      if (delta) chunks.push(delta);
    }
    if (code !== 0 && !signal.aborted && !failure) {
      failure = new Error(stderrText.trim() || `CLI exited with status ${code}`);
    }
    done = true;
    wake();
  });

  try {
    while (!done || chunks.length > 0) {
      if (chunks.length > 0) {
        yield chunks.shift();
      } else if (!done) {
        await new Promise((resolve) => {
          notify = resolve;
        });
      }
    }
    if (failure) throw failure;
  } finally {
    signal.removeEventListener("abort", terminate);
    if (killTimer) clearTimeout(killTimer);
    terminate();
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

function defaultPlanBaseUrl(providerId) {
  switch (providerId) {
    case "copilot-plan":
      return "https://api.githubcopilot.com";
    case "qwen-plan":
      return "https://coding-intl.dashscope.aliyuncs.com/v1";
    case "minimax-plan":
      return "https://api.minimax.io/v1";
    case "kimi-plan":
      return "https://api.kimi.com/coding/v1";
    case "grok-plan":
      return "https://api.x.ai/v1";
    default:
      return undefined;
  }
}

function attachProviders(win, guideURL, options = {}) {
  const electron = options.electron ?? loadElectron();
  const runtime = options.runtime ?? loadRuntime();
  const wc = win.webContents;
  const profile =
    options.profile ??
    (electron.app.commandLine.hasSwitch("user-data-dir")
      ? electron.app.getPath("userData")
      : path.join(electron.app.getPath("appData"), "Supahand"));
  const folder = path.join(profile, "providers");
  const configPath = path.join(folder, "config.json");
  const secrets = createSecretStore(
    path.join(folder, "secrets.json"),
    options.safeStorage ?? electron.safeStorage,
  );
  const cliProbe = options.probeCliPlans ?? probeCliPlans;
  const cliExec = options.exec ?? runCliPlan;

  const source = (event) =>
    event.senderFrame === wc.mainFrame && event.senderFrame.url === guideURL;

  let config = {
    providerId: "claude-plan",
    modelId: runtime.defaultModelFor("claude-plan").id,
    localOnly: true,
    usage: {
      requests: 0,
      inputTokens: 0,
      outputTokens: 0,
      lastElapsedMs: 0,
      lastFirstMarkMs: null,
      lastBilling: "local",
    },
  };
  let cliStatus = {};
  let localDiscovery = [];
  let storedSecretIds = [];
  let activeEpoch = 0;
  let activeAbort = null;
  let pendingConsent = null;

  async function loadConfig() {
    try {
      const saved = JSON.parse(await fs.readFile(configPath, "utf8"));
      if (saved && typeof saved === "object") {
        const provider = runtime.getProvider(saved.providerId);
        if (provider) {
          config.providerId = provider.id;
          const model = runtime.getModel(provider.id, saved.modelId);
          config.modelId = model ? model.id : provider.defaultModel;
        }
        if (typeof saved.localOnly === "boolean") {
          config.localOnly = saved.localOnly;
        }
        if (saved.usage && typeof saved.usage === "object") {
          config.usage = { ...config.usage, ...saved.usage };
        }
      }
    } catch {
      /* First run uses safe local-only defaults. */
    }
    storedSecretIds = await secrets.listIds();
  }

  async function saveConfig() {
    await atomicWriteFile(configPath, JSON.stringify(config, null, 2));
  }

  function snapshot() {
    return {
      providerId: config.providerId,
      modelId: config.modelId,
      localOnly: config.localOnly,
      keychainEncrypted: secrets.persistent(),
      storedSecretIds,
      cliStatus,
      localDiscovery,
      usage: config.usage,
      catalog: runtime.catalog,
    };
  }

  function emitState() {
    if (!wc.isDestroyed() && wc.getURL() === guideURL) {
      wc.send("ai:state", snapshot());
    }
  }

  function emitStream(payload) {
    if (!wc.isDestroyed() && wc.getURL() === guideURL) {
      wc.send("ai:stream", payload);
    }
  }

  function cancelActive() {
    activeEpoch += 1;
    pendingConsent = null;
    activeAbort?.abort();
    activeAbort = null;
  }

  async function executeRequest(params, epoch, turnId) {
    const controller = new AbortController();
    activeAbort = controller;

    const provider = runtime.getProvider(params.providerId);
    if (!provider) {
      return {
        status: "error",
        code: "configuration",
        message: "Choose a provider.",
        epoch,
        turnId,
      };
    }

    // Main-process localOnly invariant: renderer can NEVER weaken config.localOnly.
    const localOnly = config.localOnly || params.localOnly === true;
    const useCli = Boolean(provider.cli);

    if (useCli && provider.cli === "agy") {
      return {
        status: "error",
        code: "unsupported",
        message:
          "Antigravity CLI does not expose a tool-free mode yet. Choose Claude, ChatGPT, a local model, or an API key.",
        epoch,
        turnId,
      };
    }

    const plans = {};
    if (provider.tier === "token-plan" && !useCli) {
      const baseUrl = defaultPlanBaseUrl(provider.id);
      if (baseUrl) {
        plans[provider.id] = {
          baseUrl,
          getToken: async () => secrets.get(provider.id),
        };
      }
    }

    const localMatch =
      provider.tier === "local"
        ? localDiscovery.find((entry) => entry.providerId === provider.id)
        : undefined;

    const result = await runtime.runGuideRequest(
      {
        providerId: provider.id,
        modelId: params.modelId,
        prompt: params.prompt,
        viewport: params.viewport,
        epoch,
        signal: controller.signal,
        localOnly,
        approvedContext: params.approvedContext === true,
        windowContext: params.windowContext,
        transport: useCli ? "cli" : "http",
        local: localMatch,
      },
      {
        currentEpoch: () => activeEpoch,
        fetch: options.fetch,
        getApiKey: (id) => secrets.get(id),
        plans,
        exec: cliExec,
        resolveTarget: params.resolveTarget,
        onMark: (mark) => {
          if (epoch === activeEpoch) {
            emitStream({ kind: "mark", epoch, turnId, mark });
          }
        },
        onReply: (text) => {
          if (epoch === activeEpoch) {
            emitStream({ kind: "reply", epoch, turnId, text });
          }
        },
      },
    );

    if (activeAbort === controller) activeAbort = null;

    if (result.status === "consent-required") {
      const consentId = crypto.randomUUID();
      pendingConsent = {
        consentId,
        params: { ...params, approvedContext: true },
      };
      return {
        ...result,
        consentId,
        contextSummary: params.contextSummary || "Window controls",
        epoch,
        turnId,
      };
    }

    if (result.status === "complete" && result.usage) {
      config.usage = {
        requests: config.usage.requests + 1,
        inputTokens: config.usage.inputTokens + (result.usage.inputTokens ?? 0),
        outputTokens:
          config.usage.outputTokens + (result.usage.outputTokens ?? 0),
        lastElapsedMs: Math.round(result.usage.elapsedMs),
        lastFirstMarkMs:
          result.usage.firstMarkMs !== undefined
            ? Math.round(result.usage.firstMarkMs)
            : null,
        lastBilling: result.usage.billing,
      };
      // Persist usage asynchronously so saving never delays finalisation or widens Escape races.
      void saveConfig().catch(() => {});
      emitState();
    }

    return { ...result, epoch, turnId };
  }

  const ready = loadConfig();

  wc.ipc.handle("ai:state", async (event) => {
    if (!source(event)) return null;
    await ready;
    return snapshot();
  });

  wc.ipc.handle("ai:refresh", async (event) => {
    if (!source(event)) return null;
    await ready;
    const [cli, local, secretIds] = await Promise.all([
      cliProbe(undefined, { localOnly: config.localOnly }),
      runtime.discoverLocalProviders({
        fetch: options.fetch,
        timeoutMs: 6000,
      }),
      secrets.listIds(),
    ]);
    cliStatus = cli;
    localDiscovery = local;
    storedSecretIds = secretIds;
    emitState();
    return snapshot();
  });

  wc.ipc.handle("ai:configure", async (event, patch) => {
    if (!source(event) || !patch || typeof patch !== "object") return null;
    await ready;
    if (typeof patch.providerId === "string") {
      const provider = runtime.getProvider(patch.providerId);
      if (provider) {
        config.providerId = provider.id;
        const requested =
          typeof patch.modelId === "string"
            ? runtime.getModel(provider.id, patch.modelId)
            : undefined;
        config.modelId = requested ? requested.id : provider.defaultModel;
      }
    } else if (typeof patch.modelId === "string") {
      const model = runtime.getModel(config.providerId, patch.modelId);
      if (model) config.modelId = model.id;
    }
    if (typeof patch.localOnly === "boolean") {
      config.localOnly = patch.localOnly;
    }
    await saveConfig();
    emitState();
    return snapshot();
  });

  wc.ipc.handle("ai:save-secret", async (event, providerId, value) => {
    if (
      !source(event) ||
      typeof providerId !== "string" ||
      typeof value !== "string"
    )
      return false;
    await ready;
    const provider = runtime.getProvider(providerId);
    if (!provider || provider.cli) return false;
    const saved = await secrets.set(providerId, value);
    storedSecretIds = await secrets.listIds();
    emitState();
    return saved;
  });

  wc.ipc.handle("ai:clear-secret", async (event, providerId) => {
    if (!source(event) || typeof providerId !== "string") return false;
    await ready;
    await secrets.delete(providerId);
    storedSecretIds = await secrets.listIds();
    emitState();
    return true;
  });

  wc.ipc.handle("ai:ask", async (event, request) => {
    if (!source(event) || !request || typeof request !== "object") return null;
    // Advance and capture epoch BEFORE awaiting ready so cancel during startup still wins.
    cancelActive();
    const epoch = activeEpoch;
    const turnId = typeof request.turnId === "number" ? request.turnId : epoch;
    await ready;
    if (epoch !== activeEpoch) {
      return { status: "cancelled", epoch, turnId };
    }

    const provider = runtime.getProvider(request.providerId ?? config.providerId);
    const modelId =
      request.modelId ?? config.modelId ?? provider?.defaultModel ?? "";

    return executeRequest(
      {
        providerId: provider ? provider.id : config.providerId,
        modelId,
        prompt: String(request.prompt ?? "").slice(0, 1000),
        viewport: request.viewport ?? { width: 320, height: 116 },
        localOnly: request.localOnly === true,
        approvedContext: false,
        windowContext:
          typeof request.windowContext === "string"
            ? request.windowContext.slice(0, 6000)
            : undefined,
        contextSummary:
          typeof request.contextSummary === "string"
            ? request.contextSummary.slice(0, 160)
            : undefined,
      },
      epoch,
      turnId,
    );
  });

  wc.ipc.handle("ai:approve", async (event, consentId, turnId) => {
    if (!source(event) || typeof consentId !== "string") return null;
    const pending = pendingConsent;
    if (!pending || pending.consentId !== consentId) {
      return {
        status: "error",
        code: "configuration",
        message: "Approval expired. Send your prompt again.",
        turnId,
      };
    }
    pendingConsent = null;
    activeEpoch += 1;
    const epoch = activeEpoch;
    activeAbort?.abort();
    activeAbort = null;
    await ready;
    if (epoch !== activeEpoch) {
      return { status: "cancelled", epoch, turnId };
    }
    return executeRequest(
      pending.params,
      epoch,
      typeof turnId === "number" ? turnId : epoch,
    );
  });

  wc.ipc.on("ai:cancel", (event) => {
    if (source(event)) cancelActive();
  });
  wc.on("did-start-navigation", cancelActive);
  win.once("closed", cancelActive);
}

module.exports = {
  attachProviders,
  buildCliInvocation,
  buildMinimalCliEnv,
  createSecretStore,
  extractCliStreamDelta,
  probeCliPlans,
};
