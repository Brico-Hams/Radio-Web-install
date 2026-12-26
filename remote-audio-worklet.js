"use strict";
// Jitter buffer kept as a plain function so it can be unit-tested without an AudioWorklet.
function createJitterBuffer(options = {}) {
  const rate = options.sampleRate || 48000;
  const targetSamples = Math.round(((options.targetMs ?? 160) / 1000) * rate);
  const maxSamples = Math.round(((options.maxMs ?? 300) / 1000) * rate);
  const rampSamples = Math.max(0, Math.round(((options.rampMs ?? 0) / 1000) * rate));
  const chunks = [];
  let queued = 0;
  let offset = 0;
  let primed = false;
  let dropped = 0;
  let gaps = 0;
  let blendFrom = 0;
  let blendLeft = rampSamples;
  let lastSample = 0;

  function trimOldest() {
    if (queued > maxSamples) {
      blendFrom = lastSample;
      blendLeft = rampSamples;
    }
    while (queued > maxSamples && chunks.length) {
      const excess = queued - maxSamples;
      const available = chunks[0].length - offset;
      if (available <= excess) {
        chunks.shift();
        offset = 0;
        queued -= available;
        dropped += available;
      } else {
        offset += excess;
        queued -= excess;
        dropped += excess;
      }
    }
  }

  return {
    push(samples) {
      if (!samples || !samples.length) return;
      chunks.push(samples);
      queued += samples.length;
      trimOldest();
      if (!primed && queued >= targetSamples) primed = true;
    },
    // Fills `out` completely; silence while priming or after an underrun. Returns true if real audio was played.
    pull(out) {
      out.fill(0);
      if (!primed) return false;
      let written = 0;
      while (written < out.length && chunks.length) {
        const chunk = chunks[0];
        const count = Math.min(out.length - written, chunk.length - offset);
        out.set(chunk.subarray(offset, offset + count), written);
        written += count;
        offset += count;
        queued -= count;
        if (offset >= chunk.length) { chunks.shift(); offset = 0; }
      }
      for (let index = 0; index < written && blendLeft; index++, blendLeft--) {
        const weight = 1 - blendLeft / rampSamples;
        out[index] = blendFrom * (1 - weight) + out[index] * weight;
      }
      if (written) lastSample = out[written - 1];
      if (written < out.length) {
        const taper = Math.min(written, rampSamples);
        for (let index = 0; index < taper; index++) out[written - taper + index] *= (taper - index - 1) / taper;
        if (!written) {
          const tail = Math.min(out.length, rampSamples);
          for (let index = 0; index < tail - 1; index++) out[index] = lastSample * (tail - index - 1) / tail;
        }
        primed = false;
        gaps += 1;
        blendFrom = lastSample = 0;
        blendLeft = rampSamples;
      }
      return written > 0;
    },
    depthMs: () => (queued / rate) * 1000,
    droppedSamples: () => dropped,
    // Times that playback ran out of audio; waiting for the first audio is not counted.
    gaps: () => gaps,
    reset() {
      chunks.length = 0; queued = 0; offset = 0; primed = false;
      blendFrom = lastSample = 0; blendLeft = rampSamples;
    }
  };
}

if (typeof registerProcessor === "function") {
  class RadioRxProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super();
      const config = options.processorOptions || {};
      this.buffer = createJitterBuffer({ sampleRate: sampleRate, targetMs: config.targetMs, maxMs: config.maxMs, rampMs: 2 });
      this.sinceReport = 0;
      this.port.onmessage = event => {
        const data = event.data;
        if (data && data.pcm) this.buffer.push(data.pcm);
        else if (data && data.reset) this.buffer.reset();
      };
    }

    process(inputs, outputs) {
      const channel = outputs[0][0];
      this.buffer.pull(channel);
      for (let index = 1; index < outputs[0].length; index++) outputs[0][index].set(channel);
      this.sinceReport += channel.length;
      if (this.sinceReport >= sampleRate / 5) {
        this.sinceReport = 0;
        this.port.postMessage({
          depthMs: Math.round(this.buffer.depthMs()), gaps: this.buffer.gaps(),
          droppedMs: Math.round((this.buffer.droppedSamples() / sampleRate) * 1000)
        });
      }
      return true;
    }
  }
  registerProcessor("radio-rx", RadioRxProcessor);

  // Mono capture: forwards 128-frame blocks of the first input channel while enabled.
  class RadioMicProcessor extends AudioWorkletProcessor {
    constructor() {
      super();
      this.enabled = false;
      this.port.onmessage = event => { if (event.data && "on" in event.data) this.enabled = Boolean(event.data.on); };
    }

    process(inputs) {
      const channel = inputs[0] && inputs[0][0];
      if (this.enabled && channel) this.port.postMessage(channel.slice());
      return true;
    }
  }
  registerProcessor("radio-mic", RadioMicProcessor);
}

if (typeof module !== "undefined" && module.exports) module.exports = { createJitterBuffer };
