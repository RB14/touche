/* Loading screen. Runs at the end of the page, just before the engine is requested. */
(function () {
  'use strict';
  const assets = window.toucheAssets, engine = window.Module;
  // The engine is sent compressed, but the browser counts what comes out.
  const ENGINE = Number(document.currentScript.dataset.engine), SHARE = ENGINE * .28;
  const STEPS = 14;  // Files that the engine opens before the first picture, roughly.

  const style = document.createElement('style');
  style.textContent = `
    #loading { position: fixed; z-index: 4; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 12px; box-sizing: border-box;
      text-align: center; font: 1rem/1.4 system-ui, sans-serif; color: #cfc6ae; background: radial-gradient(circle at 50% 38%, #1f2c4d, #0a0f1c 72%); transition: opacity .6s; -webkit-user-select: none; user-select: none; }
    #loading.done { opacity: 0; pointer-events: none; }
    #loading img { width: min(112px, 26%); border-radius: 22%; }
    #loading h1 { margin: 0; font: 600 2.1rem/1.1 Georgia, serif; letter-spacing: .02em; color: #f6e08a; }
    #loading p { margin: 0; max-width: 25rem; min-height: 1.4em; }
    #loading .note { font-size: .88rem; color: #9b957f; }
    #loading .bar { width: min(19rem, 76%); height: 10px; border: 1px solid #7c6641; border-radius: 6px; overflow: hidden; background: #0a0f1c; }
    #loading .bar i { display: block; width: 0; height: 100%; background: linear-gradient(90deg, #b8862f, #f6e08a); transition: width .2s; }
    #loading .place { display: grid; place-items: center; width: 100%; height: 52px; }
    #loading button { min-width: 11rem; height: 52px; border: 0; border-radius: 12px; font: 600 1.2rem system-ui, sans-serif; color: #14181c; background: #f6e08a; cursor: pointer; }
    #loading button:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
    #waiting { position: fixed; z-index: 3; left: 50%; bottom: 16%; width: 34px; height: 34px; margin-left: -17px; box-sizing: border-box; border: 4px solid rgba(246, 224, 138, .3); border-top-color: #f6e08a; border-radius: 50%; animation: waiting 1s linear infinite; }
    #waiting[hidden] { display: none; }
    @keyframes waiting { to { transform: rotate(1turn); } }`;
  document.head.append(style);

  const screen = Object.assign(document.createElement('div'), {id: 'loading', innerHTML: `<img src="web-icon-192.png" alt=""><h1>Touché</h1><p role="status">Loading the game…</p>
    <div class="place"><div class="bar" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100"><i></i></div></div><p class="note"></p>`});
  const wait = Object.assign(document.createElement('div'), {id: 'waiting', hidden: true});
  document.body.append(screen, wait);
  const text = screen.querySelector('p'), note = screen.querySelector('.note'), bar = screen.querySelector('.bar'), place = screen.querySelector('.place');
  assets.status.waiting = on => { wait.hidden = !on; };

  let files = 0, total = 0, code = 0, steps = 0, percent = 0, over = false;
  function show() {
    if (over || !total) return;  // Without the total, the bar would jump back later.
    percent = Math.max(percent, Math.floor(80 * (files + code * SHARE) / (total + SHARE) + 19 * Math.min(1, steps / STEPS)));
    bar.firstChild.style.width = percent + '%';
    bar.setAttribute('aria-valuenow', percent);
    text.textContent = `Loading the game… ${percent}%`;
  }
  assets.status.opened = () => { ++steps; show(); };

  function button(label, run) {
    over = true;
    const item = Object.assign(document.createElement('button'), {type: 'button', textContent: label});
    item.addEventListener('click', run, {once: true});
    place.replaceChildren(item);
    if (matchMedia('(hover: hover)').matches) item.focus({preventScroll: true});  // Enter works too.
  }
  // Keys that are meant for the button must not skip the intro.
  for (const kind of ['keydown', 'keyup']) screen.addEventListener(kind, event => event.stopPropagation());

  function fail() {
    if (over) return;
    text.textContent = 'The game could not be loaded. Is there an internet connection?';
    note.textContent = '';
    button('Try again', () => location.reload());
  }
  engine.onAbort = fail;
  addEventListener('error', event => { if (event.target.tagName === 'SCRIPT') fail(); }, true);

  // Count the engine as it arrives. The copy leaves the original answer to the browser, which can
  // then keep the compiled engine for the next visit.
  const get = window.fetch;
  window.fetch = async (...request) => {
    const response = await get(...request);
    if (!String(request[0]).endsWith('scummvm.wasm')) return response;
    window.fetch = get;
    (async () => {
      const reader = response.clone().body.getReader();
      for (let seen = 0;;) {
        const {done, value} = await reader.read();
        if (done) return;
        seen += value.length;
        code = Math.min(1, seen / ENGINE);
        show();
      }
    })().catch(() => {});
    return response;
  };

  // The engine gets ready behind this screen and is held at its first picture, so that the game
  // appears at once. It waits for a tap because browsers allow no sound before one.
  assets.status.first = () => over ? null : new Promise(resolve => {
    text.textContent = 'Ready!';
    button('Play', () => {
      const context = engine.SDL3 && engine.SDL3.audioContext;
      if (context) context.resume().catch(() => {});
      screen.classList.add('done');
      setTimeout(() => screen.remove(), 700);
      resolve();
    });
  });

  assets.start((done, all, first) => {
    files = done;
    total = all;
    if (first) note.textContent = 'This is only needed once. The game stays on this device.';
    show();
  }).then(() => assets.prepare('90')).catch(fail);  // Then the intro and what follows it.
})();
