import { isGuideMessage, type Mark } from "../protocol/index";
export * from "./resolver";
export * from "./planner";

/**
 * Guide-only session. Guide has no input/injection capability: only `draw`
 * and `ack` messages are accepted, and every other type or mark kind fails.
 * Failed deliveries never mutate state.
 */
export class GuideSession {
  epoch = 0;
  revision = 0;
  #pending = new Set<string>();

  /** Advance the epoch synchronously, invalidating all pending marks. */
  cancel(): number {
    this.epoch += 1;
    this.revision = 0;
    this.#pending.clear();
    return this.epoch;
  }

  deliver(message: unknown): boolean {
    if (!isGuideMessage(message)) return false;
    if (message.epoch !== this.epoch) return false; // stale epoch

    if (message.type === "draw") {
      if (message.revision <= this.revision) return false; // duplicate or stale
      this.revision = message.revision;
      this.#pending = new Set(message.marks.map((m: Mark) => m.id));
      return true;
    }

    // ack: must name the current revision and only marks still pending.
    if (message.revision !== this.revision) return false;
    if (!message.ids.every((markId) => this.#pending.has(markId))) return false;
    for (const markId of message.ids) this.#pending.delete(markId);
    return true;
  }
}
