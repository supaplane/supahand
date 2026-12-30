// This file runs in an Electron utility process, never on the window event loop.
const { join } = require("node:path");
const { OfflineRecognizer } = require("sherpa-onnx-node");

function createRecognizer(folder) {
  const model = new OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      transducer: {
        encoder: join(folder, "encoder.int8.onnx"),
        decoder: join(folder, "decoder.int8.onnx"),
        joiner: join(folder, "joiner.int8.onnx"),
      },
      tokens: join(folder, "tokens.txt"),
      numThreads: 3,
      provider: "cpu",
      debug: false,
    },
    decodingMethod: "greedy_search",
  });
  return (samples) => {
    const stream = model.createStream();
    stream.acceptWaveform({ samples, sampleRate: 16000 });
    model.decode(stream);
    return model.getResult(stream).text.trim();
  };
}
if (process.parentPort) {
  const decode = createRecognizer(process.argv[2]);
  process.parentPort.on("message", ({ data }) => {
    process.parentPort.postMessage(decode(data));
  });
}
module.exports = { createRecognizer };
