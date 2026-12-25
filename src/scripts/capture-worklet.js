// Hands each block of microphone samples to the page (src/scripts/quick-record.ts). Nothing is sent anywhere.
registerProcessor('opus-capture', class extends AudioWorkletProcessor {
  process(inputs) {
    const x = inputs[0] && inputs[0][0];
    if (x) this.port.postMessage(x.slice(0));
    return true;
  }
});
