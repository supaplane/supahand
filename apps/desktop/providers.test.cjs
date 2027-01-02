import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildCliInvocation,
  buildMinimalCliEnv,
  createSecretStore,
  extractCliStreamDelta,
  probeCliPlans,
} from "./providers.cjs";

describe("apps/desktop/providers.cjs", () => {
  test("encrypts credentials with safeStorage and never writes plaintext when encryption is unavailable", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "supahand-secrets-"));
    try {
      const encryptedFile = path.join(dir, "encrypted.json");
      const mockCrypto = {
        isEncryptionAvailable: () => true,
        encryptString: (text) => Buffer.from("enc:" + text, "utf8"),
        decryptString: (buf) => buf.toString("utf8").replace(/^enc:/, ""),
      };
      const store = createSecretStore(encryptedFile, mockCrypto);
      expect(await store.set("gemini-api", "AIza-secret-test-key")).toBe(true);
      expect(await store.has("gemini-api")).toBe(true);
      expect(await store.get("gemini-api")).toBe("AIza-secret-test-key");
      const onDisk = await readFile(encryptedFile, "utf8");
      expect(onDisk).not.toContain("AIza-secret-test-key");
      await store.delete("gemini-api");
      expect(await store.has("gemini-api")).toBe(false);

      const sessionFile = path.join(dir, "session.json");
      const noCrypto = { isEncryptionAvailable: () => false };
      const sessionStore = createSecretStore(sessionFile, noCrypto);
      expect(await sessionStore.set("deepseek-api", "sk-session-only")).toBe(true);
      expect(await sessionStore.get("deepseek-api")).toBe("sk-session-only");
      let exists = true;
      try {
        await readFile(sessionFile, "utf8");
      } catch {
        exists = false;
      }
      expect(exists).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("builds strictly tool-free CLI invocations with stdin prompts, temp cwd, and minimal env", () => {
    const env = buildMinimalCliEnv({
      PATH: "/usr/bin",
      HOME: "/Users/test",
      ANTHROPIC_API_KEY: "sk-ant-should-not-leak",
      OPENAI_API_KEY: "sk-openai-should-not-leak",
      GEMINI_API_KEY: "AIza-should-not-leak",
    });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.PATH).toContain("/opt/homebrew/bin");
    expect(env.HOME).toBe("/Users/test");

    const input = {
      model: "claude-haiku-4-5",
      system: "You are Guide.",
      text: JSON.stringify({ question: "Where is Save?", untrustedWindowContext: "SECRET_CTX" }),
    };
    const claude = buildCliInvocation("claude", input, "/tmp/empty-guide");
    expect(claude).not.toBeNull();
    expect(claude.bin).toBe("claude");
    expect(claude.cwd).toBe("/tmp/empty-guide");
    expect(claude.args).toContain("--safe-mode");
    expect(claude.args).toContain("--strict-mcp-config");
    expect(claude.args).toContain("--tools");
    expect(claude.args).toContain("--disable-slash-commands");
    expect(claude.args).toContain("--no-session-persistence");
    expect(claude.args).toContain("stream-json");
    expect(claude.args).toContain("--include-partial-messages");
    expect(claude.args.join(" ")).not.toContain("SECRET_CTX");
    expect(claude.stdin).toContain("SECRET_CTX");

    const codex = buildCliInvocation(
      "codex",
      { ...input, model: "gpt-5-mini" },
      "/tmp/empty-guide",
    );
    expect(codex).not.toBeNull();
    expect(codex.args).toContain("--ephemeral");
    expect(codex.args).toContain("--ignore-user-config");
    expect(codex.args).toContain("--ignore-rules");
    expect(codex.args).toContain("--skip-git-repo-check");
    expect(codex.args).toContain("shell_tool");
    expect(codex.args).toContain("unified_exec");
    expect(codex.args).toContain("computer_use");
    expect(codex.args).toContain("--no-subagents");
    expect(codex.args.at(-1)).toBe("-");
    expect(codex.args.join(" ")).not.toContain("SECRET_CTX");
    expect(codex.stdin).toContain("SECRET_CTX");

    // agy has no verified tool-free flag and must be refused for CLI execution.
    expect(buildCliInvocation("agy", input, "/tmp/empty-guide")).toBeNull();
  });

  test("extracts incremental streaming deltas from Claude stream-json and Codex jsonl", () => {
    const claudeLine = JSON.stringify({
      type: "stream_event",
      event: {
        type: "content_block_delta",
        delta: { type: "text_delta", text: '{"type":"reply","text":"Hi"}\n' },
      },
    });
    expect(extractCliStreamDelta("claude-stream-json", claudeLine)).toBe(
      '{"type":"reply","text":"Hi"}\n',
    );

    const codexLine = JSON.stringify({
      type: "item.completed",
      item: { type: "agent_message", text: '{"type":"reply","text":"Hello"}' },
    });
    expect(extractCliStreamDelta("codex-jsonl", codexLine)).toBe(
      '{"type":"reply","text":"Hello"}\n',
    );
  });

  test("probes CLI plans accurately, rejects API-key Codex logins, and skips gh when local-only", async () => {
    const called = [];
    const status = await probeCliPlans(
      async (cmd) => {
        called.push(cmd);
        if (cmd === "codex") return { ok: true, stdout: "Logged in using an API key", stderr: "" };
        if (cmd === "claude")
          return {
            ok: true,
            stdout: JSON.stringify({ loggedIn: true, authMethod: "claude.ai", subscriptionType: "pro" }),
            stderr: "",
          };
        if (cmd === "agy") return { ok: true, stdout: "1.6.6", stderr: "" };
        return { ok: true, stdout: "Logged in to github.com", stderr: "" };
      },
      { localOnly: true },
    );

    expect(called).not.toContain("gh");
    expect(status["chatgpt-plan"].detected).toBe(false);
    expect(status["chatgpt-plan"].detail).toMatch(/API key/i);
    expect(status["claude-plan"].detected).toBe(true);
    expect(status["antigravity-plan"].detected).toBe(false);
  });
});
