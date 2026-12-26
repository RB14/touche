/* Adapt ScummVM's stock page to this game. Loaded in <head>, before the engine. */
(function () {
  'use strict';
  /* Where a point of the screen lies on the page while the page is turned to `turn`. The other way
     round, `landscape` puts the top of the page at the right edge of an upright phone. */
  function toPage(x, y, turn, width, height) {
    if (turn === 'landscape') return {x: y, y: width - x};
    if (turn === 'portrait') return {x: height - y, y: x};
    return {x, y};
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {toPage};
    return;
  }

  // Start the game straight away instead of showing ScummVM's launcher.
  if (!location.hash) history.replaceState(null, '', '#touche');
  // The stock page would ask every visitor for access to their MIDI devices.
  delete Navigator.prototype.requestMIDIAccess;

  const style = document.createElement('style');
  style.textContent = `
    html, body { height: 100%; overflow: hidden; overscroll-behavior: none; background: #000; }
    canvas.emscripten { position: fixed; background-color: #000 !important; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
    /* The phone's notch and home bar, in the directions of the page. */
    :root { --top: env(safe-area-inset-top); --right: env(safe-area-inset-right); --bottom: env(safe-area-inset-bottom); --left: env(safe-area-inset-left); }
    :root[data-turn=landscape] { --top: env(safe-area-inset-right); --right: env(safe-area-inset-bottom); --bottom: env(safe-area-inset-left); --left: env(safe-area-inset-top); }
    :root[data-turn=portrait] { --top: env(safe-area-inset-left); --right: env(safe-area-inset-top); --bottom: env(safe-area-inset-right); --left: env(safe-area-inset-bottom); }
    :root[data-turn] body { position: fixed; top: 0; left: 0; margin: 0; transform-origin: 0 0; }
    #corner { position: fixed; z-index: 5; top: calc(8px + var(--top)); right: calc(8px + var(--right)); display: flex; gap: 8px; transition: opacity .4s; }
    #corner button { width: 44px; height: 44px; padding: 10px; border: 0; border-radius: 10px; color: #f6e08a; background: rgba(0, 0, 0, .55); cursor: pointer; }
    #corner.idle { opacity: 0; pointer-events: none; }
    #corner.idle.beside { opacity: .55; pointer-events: auto; }
    #corner:focus-within { opacity: 1; }
    #corner button:focus-visible { outline: 2px solid #f6e08a; }
    #corner svg { display: block; width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    #turn { display: none; }
    body.touch #turn { display: block; }
    #install { position: fixed; z-index: 7; inset: 0; margin: auto; width: min(21rem, calc(100% - 2rem)); height: fit-content; padding: 1.1rem 1.25rem; border: 1px solid #7c6641; border-radius: 12px;
      color: #f3ead2; background: #1d2a2e; font: 1rem/1.45 Georgia, serif; }
    #install[hidden] { display: none; }
    #install p { margin: 0 0 .9rem; }
    #install button { display: block; margin-left: auto; min-height: 44px; padding: 0 1.2rem; border: 0; border-radius: 8px; font: inherit; color: #1d2a2e; background: #f6e08a; }`;
  document.head.append(style);

  const root = document.documentElement;
  const enter = root.requestFullscreen || root.webkitRequestFullscreen;
  const current = () => document.fullscreenElement || document.webkitFullscreenElement;
  const isApp = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const icon = paths => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths}"/></svg>`;

  /* Phones are slow to notice that they were turned, and may be told not to. The page can turn
     itself instead: at once, and also on iPhones, where a page cannot turn the screen. */
  let wanted = '', typing = false;
  const phone = () => innerWidth > innerHeight ? 'landscape' : 'portrait';
  const turned = () => root.dataset.turn || '';
  function arrange() {
    const turn = wanted && wanted !== phone() && !typing ? wanted : '';
    if (turn) root.dataset.turn = turn;
    else delete root.dataset.turn;
    Object.assign(document.body.style, !turn ? {width: '', height: '', transform: ''} : {
      width: `${innerHeight}px`, height: `${innerWidth}px`,
      transform: turn === 'landscape' ? `translateX(${innerWidth}px) rotate(90deg)` : `translateY(${innerHeight}px) rotate(-90deg)`,
    });
  }
  const refresh = () => dispatchEvent(new Event('resize'));  // SDL and the buttons measure the page again.
  addEventListener('resize', () => { if (document.body) arrange(); });

  async function turn() {
    const next = (turned() || phone()) === 'landscape' ? 'portrait' : 'landscape';
    wanted = next === phone() ? '' : next;  // Back in line with the phone: follow it again.
    try {
      // Android can turn the screen itself, but only for a page that fills it.
      if (wanted && current()) return await screen.orientation.lock(wanted);
      if (!wanted && screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    } catch (error) { /* Not on this phone. */ }
    refresh();
  }

  window.touchePage = {
    point: (x, y) => toPage(x, y, turned(), innerWidth, innerHeight),
    size: () => turned() ? {width: innerHeight, height: innerWidth} : {width: innerWidth, height: innerHeight},
    // The phone's keyboard does not turn with the page.
    typing(on) { if (typing !== on) { typing = on; if (wanted) refresh(); } },
    follow() { if (wanted) { wanted = ''; refresh(); } },
  };

  function addCorner() {
    const corner = document.createElement('div');
    corner.id = 'corner';
    const add = (id, run) => {
      const button = document.createElement('button');
      button.id = id;
      button.addEventListener('click', () => { button.blur(); run(); });  // The game needs the keyboard back.
      corner.append(button);
      return button;
    };
    const name = (button, label, paths) => {
      button.innerHTML = icon(paths);
      button.title = label;
      button.setAttribute('aria-label', label);
    };
    name(add('turn', turn), 'Turn the picture', 'M3 9a9 9 0 0 1 15-3l3 3M21 4v5h-5M21 15a9 9 0 0 1-15 3l-3-3M3 20v-5h5');
    const button = isApp ? null : add('fullscreen', async () => {
      // Safari on iPhone may offer full screen to home screen apps only.
      if (!enter) return askToInstall();
      if (current()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      try {
        await enter.call(root, {navigationUI: 'hide'});
        // Escape skips scenes in the game. Holding it still leaves full screen.
        if (navigator.keyboard && navigator.keyboard.lock) await navigator.keyboard.lock(['Escape']);
      } catch (error) { /* The browser refused; the game continues in the page. */ }
    });
    const show = () => {
      if (button) name(button, current() ? 'Leave full screen' : 'Full screen', current() ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5');
    };
    let timer = 0;
    const wake = () => {
      const {width, height} = window.touchePage.size();
      corner.classList.remove('idle');
      // In the black margin next to the picture the buttons can stay. Over the picture they fade away.
      corner.classList.toggle('beside', width - height * 1.6 >= 220 || height - width / 1.6 >= 120);
      clearTimeout(timer);
      timer = setTimeout(() => corner.classList.add('idle'), 4000);
    };
    // SDL stops following the size of the page once it hears about full screen, so it must not.
    for (const kind of ['fullscreenchange', 'webkitfullscreenchange'])
      addEventListener(kind, event => { event.stopImmediatePropagation(); show(); wake(); }, true);
    for (const kind of ['pointermove', 'pointerdown']) addEventListener(kind, wake, {capture: true, passive: true});
    addEventListener('resize', wake);
    show();
    wake();
    document.body.append(corner);
  }

  function askToInstall() {
    let box = document.getElementById('install');
    if (!box) {
      box = document.createElement('div');
      box.id = 'install';
      box.setAttribute('role', 'dialog');
      box.innerHTML = '<p>To play without the address bar, tap <b>Share</b>, then <b>Add to Home Screen</b>. Open the game from there and it fills the whole screen.</p><button>Got it</button>';
      box.querySelector('button').addEventListener('click', () => { box.hidden = true; });
      document.body.append(box);
    }
    box.hidden = false;
  }

  addEventListener('DOMContentLoaded', () => {
    addCorner();

    // SDL sizes the canvas for the game, not for the page, whenever it opens a window. It corrects
    // that on a resize event only, so send one whenever the two shapes disagree.
    const canvas = document.getElementById('canvas');
    // SDL measures the canvas to size the picture and to place the pointer. It knows nothing of turned pages.
    canvas.getBoundingClientRect = () => turned() ? new DOMRect(0, 0, canvas.offsetWidth, canvas.offsetHeight) : Element.prototype.getBoundingClientRect.call(canvas);
    let timer = 0;
    const check = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = devicePixelRatio || 1;
      if (Math.abs(canvas.width - box.width * ratio) > 1 || Math.abs(canvas.height - box.height * ratio) > 1)
        dispatchEvent(new Event('resize'));
    };
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(check, 50);
    }).observe(canvas, {attributes: true, attributeFilter: ['width', 'height']});
  });
})();
