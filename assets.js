/* Fetch game files for the engine, unpacking the compressed copies listed in data/packed.json. */
(function (root) {
  'use strict';
  const RECORD = 14 + 24;  // THA1 record header followed by a THF1 frame header.
  const FOLDER = 'data/packed/';
  let manifest = null;

  // The engine asks for /data/...; keep that relative so the site also works in a subfolder.
  const relative = url => url.replace(/^\/+/, '');

  async function request(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response;
  }

  function packedFiles() {
    if (!manifest) {
      manifest = request('data/packed.json').then(response => response.json());
      manifest.catch(() => { manifest = null; });
    }
    return manifest;
  }

  async function gunzip(blob) {
    const stream = new Response(blob).body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  const filesOf = entry => entry.type === 'animation' ? entry.frames : entry.parts || [entry.file];

  /* The browser keeps the compressed files, so a second visit needs hardly any downloads. A file is
     named after its content: it never becomes outdated, only unused. Requires HTTPS or localhost. */
  let shelf = null;
  const here = new Set();  // Files that need no download any more.
  function openShelf() {
    if (!shelf) shelf = (async () => {
      try {
        const cache = await caches.open('touche-files');
        const known = new Set(Object.values(await packedFiles()).flatMap(filesOf));
        const base = new URL(FOLDER, document.baseURI).href;
        for (const {url} of await cache.keys()) {
          if (!url.startsWith(base)) continue;
          const name = url.slice(base.length);
          if (known.has(name)) here.add(name);
          else cache.delete(url);
        }
        return cache;
      } catch (error) { return null; }
    })();
    return shelf;
  }

  const watched = new Map();  // Files whose arrival is shown on the loading screen.
  async function receive(name, response) {
    const report = watched.get(name);
    if (!report) return response.blob();
    const reader = response.body.getReader(), chunks = [];
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return new Blob(chunks);
      chunks.push(value);
      report(value.length);
    }
  }

  async function download(name, quiet) {
    const cache = await openShelf();
    const found = cache && await cache.match(FOLDER + name).catch(() => null);
    if (found) return found.blob();
    const get = () => request(FOLDER + name, quiet ? {priority: 'low'} : undefined).then(response => receive(name, response));
    const blob = await get().catch(error => {
      if (quiet) throw error;
      return new Promise(resolve => setTimeout(resolve, 500)).then(get);  // A phone may be between two cells.
    });
    if (cache) cache.put(FOLDER + name, new Response(blob)).catch(() => {});  // The device may be full.
    return blob;
  }

  /* A compressed file, from memory, the shelf or the network. Character pictures stay in memory,
     because they are small and reused constantly; so does everything on browsers without a shelf. */
  const held = new Map();
  function stored(name, quiet = false) {
    if (!held.has(name)) {
      const job = download(name, quiet);
      held.set(name, job);
      job.then(async () => {
        here.add(name);
        if (!pictures.has(name) && await openShelf()) held.delete(name);
      }, () => held.delete(name));  // Allow a retry after a network error.
    }
    return held.get(name);
  }

  /* The game stands still while it waits for a file, so fetch what it is likely to need next. */
  const pictures = new Set();
  const START = /^(TOUCHE\.DAT|OBJ|fonts\.dat|.*\.zip)$/;  // Read before the first picture, one after the other.
  let area = '', queue = [], position = 0, runners = 0;  // No area yet: anything else would delay the start.
  const LEADS_TO = {90: '91'}, FIRST_ROOM = 'hd-room-025.rgb';  // The intro ends in the square, often at once.

  function order(entries, current) {
    const next = LEADS_TO[current], near = [current, next];
    const thrifty = typeof navigator !== 'undefined' && navigator.connection && navigator.connection.saveData;
    const rank = path => {
      const name = path.split('/').pop(), {type} = entries[path];
      if (START.test(name)) return 0;
      if (!current) return Infinity;
      if (next && name === FIRST_ROOM) return 0;
      const owner = (name.match(/^(?:V|hd-\w+-p)(\d+)/) || [])[1];
      if (owner && near.includes(owner)) return (type === 'parts' ? 3 : 1) + near.indexOf(owner);
      // The voices of other places are too large to guess, and the engine's other files are never used.
      if (type === 'parts' || thrifty || name.endsWith('.dat')) return Infinity;
      return type === 'room' ? 5 : 6;
    };
    const ranked = Object.keys(entries).map(path => [rank(path), path]).filter(([value]) => value < Infinity);
    return [...new Set(ranked.sort((a, b) => a[0] - b[0]).flatMap(([, path]) => filesOf(entries[path])))];
  }

  /* Refill the queue for a new place. Downloads that already run are finished first. */
  async function prepare(next) {
    area = next;
    const entries = await packedFiles();
    if (!pictures.size) for (const entry of Object.values(entries)) if (entry.type === 'animation') entry.frames.forEach(name => pictures.add(name));
    await openShelf();
    queue = order(entries, area);
    position = 0;
    while (runners < 4 && position < queue.length) run();
  }

  async function run() {
    ++runners;
    while (position < queue.length) {
      const name = queue[position++];
      if (!here.has(name)) await stored(name, true).catch(() => {});
    }
    --runners;
  }

  /* Load what the engine reads first, side by side. `report(done, total, first)` counts bytes, and
     tells whether this browser has none of the files yet. */
  async function start(report) {
    const entries = await packedFiles();
    await openShelf();
    const files = new Map(Object.values(entries).filter(entry => entry.bytes).map(entry => [entry.file, entry.bytes]));
    const names = order(entries, ''), size = name => files.get(name) || 0;
    const total = names.reduce((sum, name) => sum + size(name), 0), first = !names.some(name => here.has(name));
    const arrived = new Map(names.map(name => [name, here.has(name) ? size(name) : 0]));
    const tell = () => report([...arrived.values()].reduce((sum, bytes) => sum + bytes, 0), total, first);
    tell();
    await Promise.all(names.map(async name => {
      watched.set(name, bytes => { arrived.set(name, Math.min(size(name), arrived.get(name) + bytes)); tell(); });
      // The engine itself should arrive first: it can then get ready while the rest is loading.
      await stored(name, true).catch(() => stored(name));
      watched.delete(name);
      arrived.set(name, size(name));
      tell();
    }));
  }

  /* Whatever the engine opens shows where the player is. */
  function follow(path) {
    const [, room, number] = path.match(/\/(?:V|hd-char-p|(hd-room-))(\d+)/) || [];
    const next = room ? area || '90' : number;
    if (next && next !== area) prepare(next).catch(() => {});
  }

  /* Picture decoding. A worker runs a copy of this function, so it must not use anything outside. */
  function decoder(createCanvas) {
    /* Copy RGBA rows into the engine's HD room layout: width, height (uint32 LE), then RGB. */
    function copyRows(rgba, target, offset) {
      for (let from = 0; from < rgba.length; from += 4) {
        target[offset++] = rgba[from];
        target[offset++] = rgba[from + 1];
        target[offset++] = rgba[from + 2];
      }
      return offset;
    }

    async function room(blob) {
      const bitmap = await createImageBitmap(blob, {colorSpaceConversion: 'none'});
      const {width, height} = bitmap;
      const rows = 128;  // Read in strips so a phone never holds a second full-size copy.
      const context = createCanvas(width, rows).getContext('2d', {willReadFrequently: true});
      const packet = new Uint8Array(8 + width * height * 3);
      const header = new DataView(packet.buffer);
      header.setUint32(0, width, true);
      header.setUint32(4, height, true);
      let offset = 8;
      for (let y = 0; y < height; y += rows) {
        const count = Math.min(rows, height - y);
        context.drawImage(bitmap, 0, y, width, count, 0, 0, width, count);
        offset = copyRows(context.getImageData(0, 0, width, count).data, packet, offset);
      }
      bitmap.close();
      return packet;
    }

    async function frame(blob) {
      const bitmap = await createImageBitmap(blob, {colorSpaceConversion: 'none'});
      const {width, height} = bitmap;
      const context = createCanvas(width, height).getContext('2d', {willReadFrequently: true});
      context.drawImage(bitmap, 0, 0);
      bitmap.close();
      return new Uint8Array(context.getImageData(0, 0, width, height).data.buffer);
    }

    return {copyRows, room, frame};
  }

  const onPage = decoder((width, height) => Object.assign(document.createElement('canvas'), {width, height}));

  /* Decoding a room takes long enough to interrupt sound and movement, so leave it to a worker. */
  let worker = null, workerFailed = false, lastJob = 0;
  const jobs = new Map();

  function startWorker() {
    const source = `const decode = (${decoder})((width, height) => new OffscreenCanvas(width, height));
      onmessage = async ({data: {id, kind, blob}}) => {
        try {
          const bytes = await decode[kind](blob);
          postMessage({id, bytes}, [bytes.buffer]);
        } catch (error) { postMessage({id, error: String(error)}); }
      };`;
    worker = new Worker(URL.createObjectURL(new Blob([source], {type: 'text/javascript'})));
    worker.onmessage = ({data: {id, bytes, error}}) => {
      const job = jobs.get(id);
      jobs.delete(id);
      if (error) job.reject(new Error(error));
      else job.resolve(bytes);
    };
    worker.onerror = () => {
      workerFailed = true;
      for (const job of jobs.values()) job.reject(new Error('Picture worker failed'));
      jobs.clear();
    };
  }

  async function decode(kind, blob) {
    if (!workerFailed && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
      try {
        if (!worker) startWorker();
        const id = ++lastJob;
        return await new Promise((resolve, reject) => {
          jobs.set(id, {resolve, reject});
          worker.postMessage({id, kind, blob});
        });
      } catch (error) { workerFailed = true; }  // Older browsers decode on the page instead.
    }
    return onPage[kind](blob);
  }

  /* Rebuild a THA1 animation set by putting each frame's pixels back behind its record. */
  function joinAnimation(records, frames) {
    const size = frames.reduce((sum, frame) => sum + frame.length, records.length);
    const set = new Uint8Array(size);
    set.set(records.subarray(0, 6));
    let from = 6, to = 6;
    for (const frame of frames) {
      set.set(records.subarray(from, from + RECORD), to);
      set.set(frame, to + RECORD);
      from += RECORD;
      to += RECORD + frame.length;
    }
    return set;
  }

  async function decodeAnimation(entry) {
    const records = Uint8Array.from(atob(entry.records), character => character.charCodeAt(0));
    const unique = [...new Set(entry.frames)];
    const decoded = await Promise.all(unique.map(async name => decode('frame', await stored(name))));
    return joinAnimation(records, entry.frames.map(name => decoded[unique.indexOf(name)]));
  }

  const unpacked = new Map();  // The parts used last; a line often continues in the next one.
  function part(name) {
    const data = unpacked.get(name) || stored(name).then(gunzip);
    unpacked.delete(name);
    unpacked.set(name, data);
    data.catch(() => unpacked.delete(name));
    if (unpacked.size > 6) unpacked.delete(unpacked.keys().next().value);
    return data;
  }

  /* Read from a file that is stored in parts, without waiting for the others. */
  async function read(url, offset, size) {
    const path = relative(url), entries = await packedFiles(), entry = entries[path];
    follow(path);
    const bytes = new Uint8Array(size), jobs = [];
    for (let index = Math.floor(offset / entry.size); index * entry.size < offset + size; ++index) {
      jobs.push(part(entry.parts[index]).then(data => {
        const from = Math.max(0, offset - index * entry.size);
        bytes.set(data.subarray(from, offset + size - index * entry.size), index * entry.size + from - offset);
      }));
    }
    await Promise.all(jobs);
    return bytes;
  }

  /* What the page may want to know: that the game stands still for a file, that the engine opened
     one, and that the first room is there. The game goes on when `first` is done. */
  const status = {waiting: () => {}, opened: () => {}, first: async () => {}};
  let waits = 0, timer = 0, begun = false;
  const patient = job => async (...values) => {
    if (!waits++) timer = setTimeout(() => status.waiting(true), 400);
    try {
      status.opened();
      const result = await job(...values);
      if (!begun && values[0].includes('hd-room-')) {
        begun = true;
        await status.first();
      }
      return result;
    } finally {
      if (!--waits) {
        clearTimeout(timer);
        status.waiting(false);
      }
    }
  };

  async function load(url) {
    const path = relative(url), entries = await packedFiles(), entry = entries[path];
    if (!entry) return new Uint8Array(await (await request(path)).arrayBuffer());
    follow(path);
    if (entry.type === 'animation') return decodeAnimation(entry);
    const blob = await stored(entry.file);
    return entry.type === 'room' ? decode('room', blob) : gunzip(blob);
  }

  const api = {load: patient(load), read: patient(read), start, prepare, status, order, relative, copyRows: onPage.copyRows, joinAnimation};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.toucheAssets = api;
})(globalThis);
