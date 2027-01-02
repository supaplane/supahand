/** Optional spoken replies. Output adapters own playback; the queue owns order and cancellation. */

export type SpeechChunk = { id: string; epoch: number; text: string };

export interface SpeechOutput {
  /** Start playback and resolve when it ends. Must not play once `signal` aborts. */
  speak(chunk: SpeechChunk, signal: AbortSignal): Promise<void>;
  /** Silence playback before returning. Safe to call when nothing plays. */
  stop(): void;
}

export type SpeechQueueHooks = {
  /** False once the chunk's turn has been cancelled. */
  current(epoch: number): boolean;
  started(): void;
  idle(): void;
  failed(): void;
};

type Playback = { abort: AbortController };

export class SpeechQueue {
  #output: SpeechOutput;
  #hooks: SpeechQueueHooks;
  #waiting: SpeechChunk[] = [];
  #playing?: Playback;

  constructor(output: SpeechOutput, hooks: SpeechQueueHooks) {
    this.#output = output;
    this.#hooks = hooks;
  }

  get speaking(): boolean {
    return this.#playing !== undefined;
  }

  /** Chunks playing or waiting to play. */
  get pending(): number {
    return this.#waiting.length + (this.#playing ? 1 : 0);
  }

  enqueue(chunk: SpeechChunk) {
    this.#waiting.push(chunk);
    this.#next();
  }

  /** Synchronously drop waiting chunks and silence the one in flight. */
  flush() {
    this.#waiting = [];
    const playing = this.#playing;
    this.#playing = undefined;
    playing?.abort.abort();
    try {
      this.#output.stop();
    } finally {
      if (playing) this.#hooks.idle();
    }
  }

  #next() {
    if (this.#playing) return;
    let chunk = this.#waiting.shift();
    while (chunk && !this.#hooks.current(chunk.epoch))
      chunk = this.#waiting.shift();
    if (!chunk) return this.#hooks.idle();

    const playing: Playback = { abort: new AbortController() };
    this.#playing = playing;
    // Completions from flushed playback are ignored.
    const done = (failed: boolean) => {
      if (this.#playing !== playing) return;
      this.#playing = undefined;
      if (!failed) return this.#next();
      this.#waiting = [];
      this.#hooks.idle();
      this.#hooks.failed();
    };
    this.#hooks.started();
    if (this.#playing !== playing) return; // a listener interrupted
    try {
      this.#output.speak(chunk, playing.abort.signal).then(
        () => done(false),
        () => done(true),
      );
    } catch {
      done(true);
    }
  }
}
