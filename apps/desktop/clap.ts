// A palm tap, two softer finger strikes and a short diffuse tail.
// Render locally on demand so no recording, network or audio file is needed.
function renderClap(samples: Float32Array, rate: number) {
  const fast = 1 - Math.exp(-22500 / rate);
  const slow = 1 - Math.exp(-3800 / rate);
  let low = 0;
  let high = 0;
  const decay = (time: number, seconds: number) =>
    time < 0 ? 0 : Math.exp(-time / seconds);
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const noise = Math.random() * 2 - 1;
    high += (noise - high) * fast;
    low += (noise - low) * slow;
    const envelope =
      0.3 * decay(t, 0.005) +
      0.21 * decay(t - 0.006, 0.004) +
      0.14 * decay(t - 0.013, 0.006) +
      0.085 * decay(t, 0.032);
    samples[i] =
      (high - low) * envelope +
      0.055 * Math.sin(2 * Math.PI * 390 * t) * decay(t, 0.009);
  }
}

export function playClap(delayMs: number) {
  let audio: AudioContext | undefined;
  try {
    const context = new AudioContext({ latencyHint: "interactive" });
    audio = context;
    const buffer = context.createBuffer(
      1,
      Math.ceil(context.sampleRate * 0.16),
      context.sampleRate,
    );
    renderClap(buffer.getChannelData(0), context.sampleRate);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = () => void context.close();
    source.start(
      context.currentTime + Math.max(0, delayMs / 1000 - context.outputLatency),
    );
  } catch {
    // The control still works with no audio device.
    void audio?.close();
  }
}
