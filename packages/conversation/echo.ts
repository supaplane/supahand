/**
 * Echo control for spoken replies. Unless the host has verified echo
 * cancellation for the reply's playback path, microphone audio is suppressed
 * while a reply plays and for a short room tail afterwards. Explicit barge-in
 * and local stop never pass through this gate.
 */
export type EchoCancellation = "unknown" | "active" | "unavailable";

export class EchoGate {
  cancellation: EchoCancellation = "unknown";
  #now: () => number;
  #tailMs: number;
  #playing = false;
  #until = 0;

  constructor({
    now = () => performance.now(),
    tailMs = 300,
  }: { now?: () => number; tailMs?: number } = {}) {
    this.#now = now;
    this.#tailMs = tailMs;
  }

  get playing(): boolean {
    return this.#playing;
  }

  get suppressing(): boolean {
    if (this.cancellation === "active") return false;
    return this.#playing || this.#now() < this.#until;
  }

  playbackStarted() {
    this.#playing = true;
  }

  playbackEnded() {
    if (!this.#playing) return;
    this.#playing = false;
    this.#until = this.#now() + this.#tailMs;
  }

  /** The person explicitly started talking: do not hold their audio for the tail. */
  override() {
    this.#playing = false;
    this.#until = 0;
  }
}
