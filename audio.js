/* Keep sound steady while the game is busy. Loaded before the engine. */
(function () {
  'use strict';
  // SDL plays through a ScriptProcessorNode, which stutters whenever the page is busy drawing or
  // loading. This stand-in fills a reserve on the page and plays it from the browser's audio thread.
  const Context = window.AudioContext || window.webkitAudioContext;
  const state = window.toucheAudio = {thread: false, reserve: 5, gaps: 0};
  // Audio worklets need a secure page, so plain http on a local network keeps SDL's own way.
  if (!Context || !window.AudioWorkletNode || !window.isSecureContext) return;
  const original = Context.prototype.createScriptProcessor;
  const LARGEST_RESERVE = 8;

  const player = `registerProcessor('touche-player', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.queue = [];
      this.at = 0;
      this.playing = false;
      this.port.onmessage = event => this.queue.push(event.data);
    }
    process(inputs, [output]) {
      const frames = output[0].length;
      let filled = 0;
      while (filled < frames && this.queue.length) {
        const part = this.queue[0], count = Math.min(frames - filled, part[0].length - this.at);
        output.forEach((channel, i) => channel.set((part[i] || part[0]).subarray(this.at, this.at + count), filled));
        filled += count;
        this.at += count;
        this.playing = true;
        if (this.at === part[0].length) {
          this.queue.shift();
          this.at = 0;
          this.port.postMessage('played');
        }
      }
      if (filled < frames && this.playing) {
        this.playing = false;
        this.port.postMessage('empty');
      }
      return true;
    }
  });`;

  Context.prototype.createScriptProcessor = function (size, inputs, outputs) {
    const context = this;
    if (inputs || !outputs || !context.audioWorklet) return original.apply(context, arguments);
    let node = null, target = null, waiting = 0;
    const fill = () => {
      // SDL counts the first request as proof that sound can be heard, so ask only once it can.
      while (node && facade.onaudioprocess && context.state === 'running' && waiting < state.reserve) {
        const channels = Array.from({length: outputs}, () => new Float32Array(size));
        facade.onaudioprocess({outputBuffer: {
          numberOfChannels: outputs, length: size, sampleRate: context.sampleRate, duration: size / context.sampleRate,
          getChannelData: index => channels[index],
        }});
        node.port.postMessage(channels, channels.map(channel => channel.buffer));
        ++waiting;
      }
    };
    const facade = {
      onaudioprocess: null,
      connect(destination) { target = destination; if (node) node.connect(destination); },
      disconnect() { target = null; if (node) node.disconnect(); node = null; context.removeEventListener('statechange', fill); },
    };
    const url = URL.createObjectURL(new Blob([player], {type: 'text/javascript'}));
    context.audioWorklet.addModule(url).then(() => {
      if (!target) return;
      node = new AudioWorkletNode(context, 'touche-player', {numberOfInputs: 0, outputChannelCount: [outputs]});
      node.port.onmessage = event => {
        if (event.data === 'played') --waiting;
        else if (context.state === 'running') {
          // This device pauses longer than expected: keep more in reserve from now on.
          ++state.gaps;
          state.reserve = Math.min(state.reserve + 1, LARGEST_RESERVE);
        }
        fill();
      };
      node.connect(target);
      state.thread = true;
      fill();
    }).catch(() => {
      if (!target) return;
      const real = original.call(context, size, inputs, outputs);
      real.onaudioprocess = event => facade.onaudioprocess && facade.onaudioprocess(event);
      real.connect(target);
    }).finally(() => URL.revokeObjectURL(url));
    context.addEventListener('statechange', fill);
    // Phones suspend sound after a call or an app switch. The next tap brings it back.
    addEventListener('pointerup', () => { if (context.state !== 'running' && context.state !== 'closed') context.resume(); }, true);
    return facade;
  };
})();
