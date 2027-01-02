import type { Mark } from "../protocol/index";
import { ConversationController } from "./controller";
import { EchoGate } from "./echo";
import { LiveAudioSession } from "./live";
import {
  SyntheticInk,
  SyntheticPlanner,
  SyntheticSource,
  SyntheticSpeech,
  SyntheticTransport,
} from "./mock";

export const ring = {
  id: "save",
  kind: "ring",
  x: 10,
  y: 10,
  width: 80,
  height: 40,
} satisfies Mark;

export function fixture({ spokenReplies = true } = {}) {
  const clock = { time: 0 };
  const echo = new EchoGate({ now: () => clock.time, tailMs: 300 });
  const speech = new SyntheticSpeech();
  const ink = new SyntheticInk();
  const planner = new SyntheticPlanner();
  const source = new SyntheticSource();
  const transport = new SyntheticTransport();
  const live = new LiveAudioSession({ source, transport, echo });
  const controller = new ConversationController({
    planner,
    ink,
    speech,
    live,
    spokenReplies,
  });
  return {
    clock,
    echo,
    speech,
    ink,
    planner,
    source,
    transport,
    live,
    controller,
  };
}

export async function goLive(f: ReturnType<typeof fixture>) {
  f.live.request("Synthetic service");
  return f.live.accept();
}
