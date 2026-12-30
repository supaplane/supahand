import { useEffect, useRef, useState } from "react";

export type PackState = {
  phase:
    | "checking"
    | "missing"
    | "paused"
    | "ready"
    | "downloading"
    | "error"
    | "unavailable";
  percent?: number;
  message?: string;
};
declare global {
  interface Window {
    voice: {
      state(): Promise<PackState>;
      watch(fn: (state: PackState) => void): () => void;
      manage(action: "install" | "pause" | "remove"): Promise<void>;
      arm(): Promise<boolean>;
      decode(samples: Float32Array): Promise<string | null>;
      cancel(): void;
    };
  }
}
type Mode = "idle" | "opening" | "listening" | "processing";

export function useVoice(
  onText: (text: string) => void,
  onError: (message: string) => void,
) {
  const [pack, setPack] = useState<PackState>({ phase: "checking" });
  const [mode, setMode] = useState<Mode>("idle");
  const [device, setDevice] = useState("");
  const current = useRef<AbortController | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  function cancel() {
    current.current?.abort();
    current.current = null;
    recorder.current = null;
    setMode("idle");
    window.voice.cancel();
  }
  useEffect(() => {
    const unwatch = window.voice.watch(setPack);
    void window.voice.state().then(setPack);
    return () => {
      unwatch();
      cancel();
    };
  }, []);
  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
    else cancel();
  }
  async function start() {
    if (current.current || pack.phase !== "ready") return;
    const session = new AbortController();
    current.current = session;
    const { signal } = session;
    setMode("opening");
    const fail = (message: string) => {
      if (signal.aborted) return;
      cancel();
      onError(message);
    };
    let stream: MediaStream | undefined;
    const release = () => stream?.getTracks().forEach((track) => track.stop());
    signal.addEventListener("abort", release, { once: true });
    try {
      if (!(await window.voice.arm()))
        return fail("Voice is unavailable. Try typing.");
      if (signal.aborted) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
        video: false,
      });
      if (signal.aborted) return release();
      const track = stream.getAudioTracks()[0];
      setDevice(track.label || "Default microphone");
      track.onended = () => fail("Microphone disconnected. Try again.");
      const audio = new MediaRecorder(stream, {
        mimeType: "audio/webm;codecs=opus",
      });
      recorder.current = audio;
      const chunks: Blob[] = [];
      audio.ondataavailable = (e) => {
        if (!signal.aborted) chunks.push(e.data);
      };
      audio.onerror = () => fail("Could not record. Try again.");
      audio.onstop = async () => {
        release();
        if (signal.aborted) return;
        setMode("processing");
        try {
          const data = await new Blob(chunks).arrayBuffer();
          const context = new OfflineAudioContext(1, 1, 16000);
          const samples = (await context.decodeAudioData(data)).getChannelData(
            0,
          );
          if (signal.aborted) return;
          const text = await window.voice.decode(samples);
          if (signal.aborted) return;
          if (text === null) return fail("Transcription failed. Try typing.");
          if (!text.trim()) return fail("No speech heard. Try again.");
          cancel();
          onText(text.trim());
        } catch {
          fail("Could not hear a command. Try again.");
        }
      };
      audio.start();
      setMode("listening");
      const timer = setTimeout(() => {
        if (audio.state === "recording") audio.stop();
      }, 15000);
      signal.addEventListener("abort", () => clearTimeout(timer), {
        once: true,
      });
    } catch (error) {
      release();
      fail(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Allow microphone access in system settings."
          : "Microphone unavailable. Try typing.",
      );
    }
  }
  return { pack, mode, device, start, stop, cancel };
}
