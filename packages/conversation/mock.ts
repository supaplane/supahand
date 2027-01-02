/**
 * Synthetic adapters for tests and fixtures. No audio device, network, model or
 * timer: the caller steps playback, planning and connections by hand.
 */
import type { DrawMessage, Mark } from "../protocol/index";
import type { InkSurface, PlanChunk, Planner, PlanRequest } from "./controller";
import type { LiveAudioSource, LiveTransport } from "./live";
import type { SpeechChunk, SpeechOutput } from "./speech";

/**
 * Let pending promise callbacks run. Not a timer: Windows rounds `setTimeout(0)`
 * up to about 16 ms, which is too slow for repeated stepping.
 */
export const settle = () => new Promise<void>((done) => setImmediate(done));

type Deferred = { resolve(): void; reject(error: Error): void };

export class SyntheticSpeech implements SpeechOutput {
  /** Every chunk playback started for. */
  started: string[] = [];
  /** Words actually "played", in order. */
  heard: string[] = [];
  stops = 0;
  #current?: Deferred & { words: string[] };

  get playing(): boolean {
    return this.#current !== undefined;
  }

  speak(chunk: SpeechChunk, signal: AbortSignal): Promise<void> {
    this.started.push(chunk.text);
    return new Promise((resolve, reject) => {
      if (signal.aborted) return resolve();
      this.#current = { words: chunk.text.split(/\s+/), resolve, reject };
    });
  }

  /** Play the next `count` words, completing the chunk after its last word. */
  advance(count = 1) {
    const current = this.#current;
    if (!current) return;
    this.heard.push(...current.words.splice(0, count));
    if (!current.words.length) {
      this.#current = undefined;
      current.resolve();
    }
  }

  finish() {
    this.advance(Number.MAX_SAFE_INTEGER);
  }

  fail() {
    this.#current?.reject(new Error("Synthetic playback failure"));
    this.#current = undefined;
  }

  stop() {
    this.stops += 1;
    this.#current?.resolve();
    this.#current = undefined;
  }
}

export class SyntheticInk implements InkSurface {
  marks: Mark[] = [];
  frames: DrawMessage[] = [];
  draw(message: DrawMessage) {
    this.frames.push(message);
    this.marks = message.marks;
  }
  clear() {
    this.marks = [];
  }
}

type Run = {
  request: PlanRequest;
  signal: AbortSignal;
  /** Yield the next chunk. Ignores cancellation, like a late model reply. */
  push(chunk: PlanChunk): Promise<void>;
  end(): Promise<void>;
  fail(): Promise<void>;
};

export class SyntheticPlanner implements Planner {
  runs: Run[] = [];

  get last(): Run {
    return this.runs[this.runs.length - 1]!;
  }

  plan(request: PlanRequest, signal: AbortSignal): AsyncIterable<PlanChunk> {
    type Item = PlanChunk | "end" | "fail";
    const queued: Item[] = [];
    let wake: ((item: Item) => void) | undefined;
    const give = (item: Item) => {
      if (wake) wake(item);
      else queued.push(item);
      wake = undefined;
      return settle();
    };
    this.runs.push({
      request,
      signal,
      push: give,
      end: () => give("end"),
      fail: () => give("fail"),
    });
    return {
      [Symbol.asyncIterator]: () => ({
        next: async (): Promise<IteratorResult<PlanChunk>> => {
          const item =
            queued.shift() ??
            (await new Promise<Item>((resolve) => (wake = resolve)));
          if (item === "fail") throw new Error("Synthetic planner failure");
          return item === "end"
            ? { done: true, value: undefined }
            : { done: false, value: item };
        },
      }),
    };
  }
}

export class SyntheticSource implements LiveAudioSource {
  opened = 0;
  active = false;
  echoCancellation = false;
  #handlers?: Parameters<LiveAudioSource["open"]>[0];

  async open(
    handlers: Parameters<LiveAudioSource["open"]>[0],
    signal: AbortSignal,
  ) {
    this.opened += 1;
    this.active = !signal.aborted;
    this.#handlers = handlers;
    return { echoCancellation: this.echoCancellation };
  }

  close() {
    this.active = false;
  }

  /** Delivers even after close, to exercise late callbacks. */
  frame(amplitude = 0.1, length = 320) {
    this.#handlers?.frame(new Float32Array(length).fill(amplitude));
  }

  unplug() {
    this.#handlers?.ended();
  }
}

export class SyntheticTransport implements LiveTransport {
  destinations: string[] = [];
  sent: Float32Array[] = [];
  active = false;
  #closed?: () => void;

  async open(
    destination: string,
    handlers: { closed(): void },
    signal: AbortSignal,
  ) {
    this.destinations.push(destination);
    this.active = !signal.aborted;
    this.#closed = handlers.closed;
  }

  send(samples: Float32Array) {
    this.sent.push(samples);
  }

  close() {
    this.active = false;
  }

  drop() {
    this.#closed?.();
  }
}
