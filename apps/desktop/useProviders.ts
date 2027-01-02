import { useEffect, useState } from "react";
import type { Mark } from "../../packages/protocol";
import { catalog, type Provider, type ProviderId, type Tier } from "../../packages/providers/catalog";

export type CliStatus = {
  detected: boolean;
  transport: "cli" | "http";
  detail: string;
};

export type LocalDiscoverySummary = {
  providerId: string;
  baseUrl: string;
  models: { id: string; vision: boolean; structured: boolean; error?: string }[];
  error?: string;
};

export type ProviderUsage = {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  lastElapsedMs: number;
  lastFirstMarkMs: number | null;
  lastBilling: "plan" | "local" | "unknown";
};

export type ProvidersState = {
  providerId: ProviderId;
  modelId: string;
  localOnly: boolean;
  keychainEncrypted: boolean;
  storedSecretIds: string[];
  cliStatus: Record<string, CliStatus>;
  localDiscovery: LocalDiscoverySummary[];
  usage: ProviderUsage;
  catalog: readonly Provider[];
};

export type AIStreamEvent =
  | { kind: "mark"; epoch: number; turnId: number; mark: Mark }
  | { kind: "reply"; epoch: number; turnId: number; text: string };

export type AIAskRequest = {
  turnId: number;
  prompt: string;
  providerId?: ProviderId;
  modelId?: string;
  localOnly?: boolean;
  windowContext?: string;
  contextSummary?: string;
  viewport?: { width: number; height: number };
};

export type AIAskResult =
  | {
      status: "consent-required";
      epoch: number;
      turnId: number;
      consentId: string;
      destination: string;
      contextSummary: string;
      summary: { model: string; windowContext?: string };
    }
  | {
      status: "complete" | "cancelled";
      epoch: number;
      turnId: number;
      usage?: {
        requestId: string;
        elapsedMs: number;
        firstMarkMs?: number;
        billing: "plan" | "local" | "unknown";
        inputTokens?: number;
        outputTokens?: number;
      };
    }
  | {
      status: "error";
      epoch?: number;
      turnId?: number;
      code: string;
      message: string;
    };

declare global {
  interface Window {
    guideAI?: {
      state(): Promise<ProvidersState>;
      watch(fn: (state: ProvidersState) => void): () => void;
      onStream(fn: (event: AIStreamEvent) => void): () => void;
      refresh(): Promise<ProvidersState>;
      configure(patch: {
        providerId?: ProviderId;
        modelId?: string;
        localOnly?: boolean;
      }): Promise<ProvidersState>;
      saveSecret(providerId: ProviderId, value: string): Promise<boolean>;
      clearSecret(providerId: ProviderId): Promise<boolean>;
      ask(request: AIAskRequest): Promise<AIAskResult>;
      approve(consentId: string, turnId: number): Promise<AIAskResult>;
      cancel(): void;
    };
  }
}

const fallbackState: ProvidersState = {
  providerId: "chatgpt-plan",
  modelId: catalog[0].defaultModel,
  localOnly: true,
  keychainEncrypted: false,
  storedSecretIds: [],
  cliStatus: {},
  localDiscovery: [],
  usage: {
    requests: 0,
    inputTokens: 0,
    outputTokens: 0,
    lastElapsedMs: 0,
    lastFirstMarkMs: null,
    lastBilling: "local",
  },
  catalog,
};

export function useProviders(onStream?: (event: AIStreamEvent) => void) {
  const [state, setState] = useState<ProvidersState>(fallbackState);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    const api = window.guideAI;
    if (!api) return;
    const unwatch = api.watch(setState);
    void api.state().then((next) => {
      if (next) setState(next);
    });
    return () => {
      unwatch();
    };
  }, []);

  useEffect(() => {
    const api = window.guideAI;
    if (!api || !onStream) return;
    return api.onStream(onStream);
  }, [onStream]);

  async function refresh() {
    if (!window.guideAI) return;
    setScanning(true);
    try {
      const next = await window.guideAI.refresh();
      if (next) setState(next);
    } finally {
      setScanning(false);
    }
  }

  async function configure(patch: {
    providerId?: ProviderId;
    modelId?: string;
    localOnly?: boolean;
  }) {
    if (!window.guideAI) {
      setState((prev) => ({ ...prev, ...patch }));
      return;
    }
    const next = await window.guideAI.configure(patch);
    if (next) setState(next);
  }

  async function saveSecret(providerId: ProviderId, value: string) {
    if (!window.guideAI) return false;
    return window.guideAI.saveSecret(providerId, value);
  }

  async function clearSecret(providerId: ProviderId) {
    if (!window.guideAI) return false;
    return window.guideAI.clearSecret(providerId);
  }

  function cancel() {
    window.guideAI?.cancel();
  }

  async function ask(request: AIAskRequest): Promise<AIAskResult> {
    if (!window.guideAI) {
      return {
        status: "error",
        turnId: request.turnId,
        code: "unavailable",
        message: "Connect a token plan or local model to answer freeform prompts.",
      };
    }
    return window.guideAI.ask(request);
  }

  async function approve(consentId: string, turnId: number): Promise<AIAskResult> {
    if (!window.guideAI) {
      return {
        status: "error",
        turnId,
        code: "unavailable",
        message: "Connect a token plan or local model to answer freeform prompts.",
      };
    }
    return window.guideAI.approve(consentId, turnId);
  }

  const activeProvider =
    state.catalog.find((p) => p.id === state.providerId) ?? state.catalog[0];

  function providersForTier(tier: Tier) {
    return state.catalog.filter((p) => p.tier === tier);
  }

  return {
    state,
    activeProvider,
    scanning,
    refresh,
    configure,
    saveSecret,
    clearSecret,
    ask,
    approve,
    cancel,
    providersForTier,
  };
}
