/* Touch controls. Fingers and buttons are turned into the mouse and keys of the desktop version,
   so the game itself behaves the same. */
(function () {
  'use strict';
  // What the game is doing; the bits come from tools/apply_web_touch_patch.py.
  const RUNNING = 1, PLAYING = 2, TALKING = 4, LOCKED = 8, CHOOSING = 16, ACTIONS = 32, OPTIONS = 64, NAMING = 128, QUITTING = 256,
    ENGINE = 512, FAST_WALK = 1024, FAST = 2048, TRAVEL = 4096;
  const DIALOG = OPTIONS | QUITTING | ENGINE;

  const HOLD = 450;  // Milliseconds until a resting finger counts as a right click.
  const SLOP = 12;   // Page pixels that a finger may move and still tap.
  const PAIR = 400, NEAR = 32;  // Two taps this close together are a double click on one spot.

  /* Translate one or two fingers. `click(point, button)`, `move(point)`, `drag(type, point)` and
     `skip()` act on the game, `state()` returns the bits above. */
  function gestures({click, move, drag, skip, state, held = () => {}}) {
    const far = (a, b, limit) => Math.hypot(a.x - b.x, a.y - b.y) > limit;
    let finger = null, last = null;

    function tap(point) {
      const now = state(), time = Date.now();
      if (now & TALKING && !(now & CHOOSING) && (now & LOCKED || !(now & PLAYING))) {
        last = null;
        return skip();
      }
      // The game wants both clicks of a pair on nearly the same spot, which a finger rarely hits.
      if (last && time - last.time <= PAIR && !far(point, last.point, NEAR)) point = last.point;
      last = {point, time};
      click(point, 0);
    }

    return {
      down(point) {
        // Outside the game, the engine's own menus have sliders and lists to drag.
        const now = state(), raw = !(now & RUNNING) || Boolean(now & ENGINE);
        finger = {start: point, raw, time: Date.now(), moved: false, right: false};
        move(point);
        if (raw) return drag('mousedown', point);
        finger.timer = setTimeout(() => {
          finger.right = true;
          held();
          click(finger.start, 2);
        }, HOLD);
      },
      second() {
        if (!finger || finger.raw || finger.right) return;
        clearTimeout(finger.timer);
        click(finger.start, 2);
        finger = null;  // Lifting the fingers again does nothing.
      },
      move(point) {
        if (!finger) return;
        if (!finger.moved && !finger.raw && !far(point, finger.start, SLOP)) return;
        if (!finger.moved) clearTimeout(finger.timer);
        finger.moved = true;
        move(point);
      },
      up(point) {
        const ended = finger;
        finger = null;
        if (!ended) return;
        clearTimeout(ended.timer);
        if (ended.raw) return drag('mouseup', point);
        if (!ended.moved) return ended.right ? undefined : tap(ended.start);
        // Slide along a list and let go of the wanted line.
        if (state() & (ended.right ? ACTIONS : ACTIONS | CHOOSING)) click(point, 0);
      },
      cancel() {
        if (finger) clearTimeout(finger.timer);
        finger = null;
      },
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {gestures, HOLD, bits: {RUNNING, PLAYING, TALKING, LOCKED, CHOOSING, ACTIONS, ENGINE}};
    return;
  }

  const wait = time => new Promise(resolve => setTimeout(resolve, time));
  const call = (name, ...values) => {
    const engine = window.Module;
    if (!engine || !engine['_' + name]) return 0;
    try { return engine.ccall(name, name === 'toucheSlot' ? 'string' : 'number', values.map(value => typeof value), values); }
    catch (error) { return 0; }  // The game has ended.
  };
  const state = () => call('toucheState') >>> 0;

  const KEYS = {Space: ' ', KeyY: 'y', KeyN: 'n', KeyT: 't', KeyF: 'f', ShiftLeft: 'Shift', ControlLeft: 'Control'};
  const key = (type, code, more) => document.body.dispatchEvent(new KeyboardEvent(type, {code, key: KEYS[code] || code, bubbles: true, cancelable: true, ...more}));
  let presses = Promise.resolve();
  /* Press a key as on a keyboard, one after the other. The engine reads Shift and Ctrl a little later than the key itself. */
  function press(code, modifier) {
    presses = presses.then(async () => {
      const more = {shiftKey: modifier === 'ShiftLeft', ctrlKey: modifier === 'ControlLeft'};
      if (modifier) key('keydown', modifier, more);
      key('keydown', code, more);
      await wait(modifier ? 180 : 60);
      key('keyup', code, more);
      if (modifier) key('keyup', modifier);
      await wait(30);
    });
  }

  const style = document.createElement('style');
  style.textContent = `
    #touch, #touch-name, #touch-hint { display: none; position: fixed; z-index: 3; font: 600 .8rem/1.1 system-ui, sans-serif; -webkit-user-select: none; user-select: none; }
    body.touch #touch { display: flex; gap: 10px; pointer-events: none; }
    #touch button { pointer-events: auto; flex: none; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-width: 54px; min-height: 50px; padding: 5px 8px;
      border: 1px solid rgba(246, 224, 138, .35); border-radius: 12px; font: inherit; color: #f6e08a; background: rgba(20, 24, 28, .78); touch-action: none; -webkit-touch-callout: none; }
    #touch button[hidden] { display: none; }
    #touch button:active, #touch button[aria-pressed=true] { color: #14181c; background: #f6e08a; }
    #touch svg, #touch-menu svg { display: block; width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    #touch[data-place=side], #touch[data-place=over] { flex-direction: column; top: calc(62px + var(--top)); bottom: calc(10px + var(--bottom)); align-items: center; }
    #touch[data-place=side] { right: 0; width: var(--room); }
    #touch[data-place=over] { right: calc(8px + var(--right)); bottom: 15%; }
    #touch[data-place=side] > :first-child, #touch[data-place=over] > :first-child { margin-bottom: auto; }
    #touch[data-place=below] { left: 0; right: 0; top: calc(100% - var(--room) + 14px); padding: 0 12px; flex-wrap: wrap; justify-content: center; }
    body.touch #touch-name.on { display: flex; gap: 8px; z-index: 5; top: calc(8px + var(--top)); left: calc(8px + var(--left)); width: min(24rem, calc(100% - 9rem)); }
    #touch-name input { flex: 1; min-width: 0; height: 44px; padding: 0 12px; border: 1px solid #7c6641; border-radius: 10px; font: 16px system-ui, sans-serif; color: #f3ead2; background: #1d2a2e; -webkit-user-select: text; user-select: text; }
    body.touch #touch-hint.on { display: block; bottom: 20%; left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100% - 3rem); padding: .7rem 1rem; border-radius: 10px; font-weight: 400; font-size: .95rem; line-height: 1.35;
      text-align: center; color: #f3ead2; background: rgba(20, 24, 28, .88); pointer-events: none; }
    body.touch #touch[data-place=below] ~ #touch-hint.on { bottom: calc(100% - var(--room) + 14px); }
    #touch-menu { position: fixed; z-index: 6; inset: 0; margin: auto; width: min(34rem, calc(100% - 1.5rem)); height: fit-content; max-height: calc(100% - 1.5rem); overflow-y: auto; overscroll-behavior: contain; padding: .6rem 1rem 1rem;
      box-sizing: border-box; border: 1px solid #7c6641; border-radius: 14px; font: 1rem/1.35 system-ui, sans-serif; color: #f3ead2; background: #1d2a2e; -webkit-user-select: none; user-select: none; }
    #touch-menu[hidden] { display: none; }
    #touch-menu header { display: flex; align-items: center; justify-content: space-between; font-weight: 600; }
    #touch-menu .rows { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 0 1.2rem; }
    #touch-menu .row { display: flex; align-items: center; justify-content: space-between; gap: .6rem; min-height: 50px; line-height: 1.2; border-top: 1px solid #37474b; }
    #touch-menu button { min-width: 44px; min-height: 40px; padding: 0 .8rem; border: 0; border-radius: 8px; font: inherit; color: #f6e08a; background: #2b3c41; touch-action: manipulation; }
    #touch-menu button:disabled { opacity: .4; }
    #touch-menu header button { display: grid; place-items: center; }
    #touch-menu .row div { flex: none; display: flex; gap: .4rem; }
    #touch-menu small { display: block; font-size: .85rem; color: #cfc6ae; }
    #touch-menu p { margin: .7rem 0 0; font-size: .9rem; color: #cfc6ae; }
    #touch-menu b { color: #f6e08a; font-weight: 600; }`;
  document.head.append(style);

  const element = (tag, id, html = '') => Object.assign(document.createElement(tag), {id, innerHTML: html});
  const icon = path => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const close = 'M6 6l12 12M18 6L6 18';

  // Buttons that appear only while they do something.
  const BUTTONS = [
    {text: 'Menu', icon: 'M4 7h16M4 12h16M4 17h16', when: now => !(now & (DIALOG | ACTIONS)), run: () => showMenu()},
    {text: 'Yes', icon: 'M5 13l4 4L19 7', when: now => now & QUITTING, run: () => press('KeyY')},
    {text: 'No', icon: close, when: now => now & QUITTING, run: () => press('KeyN')},
    {text: 'Close', icon: close, when: now => now & ENGINE, run: () => press('Escape')},
    {text: 'Cancel', icon: close, when: now => now & ACTIONS, run: () => press('Escape')},
    {text: 'Up', icon: 'M6 15l6-6 6 6', when: now => now & (ACTIONS | CHOOSING), run: () => press('ArrowUp'), repeat: 250},
    {text: 'Down', icon: 'M6 9l6 6 6-6', when: now => now & (ACTIONS | CHOOSING), run: () => press('ArrowDown'), repeat: 250},
    {text: 'Choose', icon: 'M5 13l4 4L19 7', when: now => now & (ACTIONS | CHOOSING), run: () => press('Enter')},
    {text: 'Faster', icon: 'M4 6l7 6-7 6zM13 6l7 6-7 6z', when: now => now & FAST || (now & PLAYING && now & LOCKED), on: now => now & FAST, run: () => press('KeyF', 'ControlLeft')},
    {text: 'Skip', icon: 'M5 5l10 7-10 7zM19 5v14', when: now => !(now & (ACTIONS | CHOOSING)) && (!(now & PLAYING) || now & TALKING),
      run: () => press(state() & PLAYING ? 'Space' : 'Escape'), repeat: 300},
  ];

  function addButton(bar, item) {
    const button = element('button', '', icon(item.icon) + item.text);
    button.type = 'button';
    let timer = 0;
    const stop = () => clearInterval(timer);
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      stop();
      item.run();
      // Skipping the intro is one press. Afterwards a held button would skip the first scene too.
      if (item.repeat && state() & PLAYING) timer = setInterval(item.run, item.repeat);
    });
    for (const name of ['pointerup', 'pointercancel', 'pointerleave', 'contextmenu']) button.addEventListener(name, stop);
    button.addEventListener('contextmenu', event => event.preventDefault());
    button.hidden = true;
    bar.append(button);
    let since = 0, shown = false;
    return now => {
      const wanted = Boolean(now & RUNNING && (now & DIALOG ? item.when(now) && (now & QUITTING ? /Yes|No/ : /Close/).test(item.text) : item.when(now)));
      // Short pauses between two lines or two scenes should not make buttons flicker.
      if (wanted === shown) since = 0;
      else if (!since) since = Date.now();
      if (since && Date.now() - since >= (wanted ? 150 : 350) || now & (DIALOG | ACTIONS)) {
        shown = wanted;
        since = 0;
        if (button.hidden === shown) button.hidden = !shown;
        if (!shown) stop();
      }
      if (item.on) button.setAttribute('aria-pressed', String(Boolean(item.on(now))));
    };
  }

  // Everything that has a key on a keyboard but no place in the picture.
  const free = now => now & PLAYING && !(now & (LOCKED | CHOOSING));
  const ROWS = [
    {text: 'Save, load and sound', buttons: [['Open', 'F5']], when: free, close: true},
    {text: 'Speech', value: now => ['Text only', 'Voice only', 'Voice and text'][now >> 13 & 3], buttons: [['Change', 'KeyT']], when: free},
    {text: 'Graphics', value: now => ['Full HD', 'HD backgrounds', 'Original'][now >> 15 & 3], buttons: [['Change', 'F8']]},
    {text: 'Background light', value: now => `${now >> 17 & 127}%`, buttons: [['−', 'F6', '', 'Darker'], ['+', 'F6', 'ShiftLeft', 'Brighter']]},
    {text: 'Walking', value: now => now & FAST_WALK ? 'Fast' : 'Normal', buttons: [['Change', now => now & FAST_WALK ? 'F10' : 'F9']]},
    {text: 'Double-tap to travel', value: now => now & TRAVEL ? 'On' : 'Off', buttons: [['Change', 'F9', 'ShiftLeft']]},
    {text: 'Fast-forward', value: now => now & FAST ? 'On' : 'Off', buttons: [['Change', 'KeyF', 'ControlLeft']]},
    {text: 'Engine menu', buttons: [['Open', 'F5', 'ControlLeft']], close: true},
  ];
  let menu = null;

  function showMenu() {
    if (!menu) {
      menu = element('div', 'touch-menu', `<header>Controls<button type="button" aria-label="Close">${icon(close)}</button></header><div class="rows"></div>
        <p><b>Tap</b> to walk, pick up or use. <b>Hold</b> a finger on something to see what you can do with it, then slide to your choice and let go. <b>Double-tap</b> a place or an exit to get there at once. <b>Tap</b> while someone is speaking to skip the line.</p>`);
      menu.setAttribute('role', 'dialog');
      menu.setAttribute('aria-label', 'Controls');
      menu.querySelector('header button').addEventListener('click', () => { menu.hidden = true; });
      for (const row of ROWS) {
        const line = element('div', '', `<span>${row.text}<small></small></span><div></div>`);
        line.className = 'row';
        for (const [text, code, modifier, label] of row.buttons) {
          const button = element('button', '', text);
          button.type = 'button';
          button.setAttribute('aria-label', label || `${text}: ${row.text}`);
          button.addEventListener('click', () => {
            button.blur();
            if (row.close) menu.hidden = true;
            press(typeof code === 'function' ? code(state()) : code, modifier);
          });
          line.lastChild.append(button);
        }
        row.update = now => {
          if (row.value) line.querySelector('small').textContent = row.value(now);
          for (const button of line.querySelectorAll('button')) button.disabled = Boolean(row.when && !row.when(now));
        };
        menu.querySelector('.rows').append(line);
      }
      document.body.append(menu);
    }
    menu.hidden = false;
    refresh();
  }

  let updates = [], refresh = () => {};
  addEventListener('DOMContentLoaded', () => {
    const canvas = document.getElementById('canvas'), body = document.body;
    const bar = element('div', 'touch'), hint = element('div', 'touch-hint');
    const field = element('div', 'touch-name', '<input maxlength="31" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done" placeholder="Name (optional)" aria-label="Name of the saved game">');
    const input = field.firstChild;
    body.append(bar, field, hint);
    updates = BUTTONS.map(item => addButton(bar, item));

    // The game listens to the whole page, so typing must end here.
    for (const name of ['keydown', 'keypress', 'keyup']) input.addEventListener(name, event => {
      event.stopPropagation();
      if (name === 'keydown' && event.key === 'Enter') input.blur();
    });
    input.addEventListener('focus', () => window.touchePage.typing(true));
    input.addEventListener('blur', () => window.touchePage.typing(false));
    input.addEventListener('input', () => call('toucheSaveName', input.value));

    let slot = '';
    function name(now) {
      const naming = Boolean(now & NAMING);
      if (naming !== field.classList.contains('on')) {
        field.classList.toggle('on', naming);
        slot = '';
        if (naming) call('toucheDefaultName', new Date().toLocaleString('en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}));
        else input.blur();
      }
      if (!naming) return;
      const [number, text] = call('toucheSlot').split('\t');
      if (number === slot) return;
      slot = number;
      input.value = text;
    }

    let hinted = false;
    try { hinted = localStorage.getItem('touche-hint') === '1'; } catch (error) { /* Private browsing. */ }
    function explain(now) {
      if (hinted || !free(now) || now & (TALKING | ACTIONS | DIALOG)) return;
      hinted = true;
      try { localStorage.setItem('touche-hint', '1'); } catch (error) { /* Private browsing. */ }
      hint.textContent = 'Tap to walk. Hold a finger on something to see what you can do with it.';
      hint.classList.add('on');
      setTimeout(() => hint.classList.remove('on'), 7000);
    }

    refresh = () => {
      if (!body.classList.contains('touch')) return;
      const now = state();
      for (const update of updates) update(now);
      if (menu && !menu.hidden) for (const row of ROWS) row.update(now);
      name(now);
      explain(now);
    };
    setInterval(refresh, 100);

    function layout() {
      const page = window.touchePage.size(), width = Math.min(page.width, page.height * 1.6);
      const side = (page.width - width) / 2, below = (page.height - width / 1.6) / 2;
      bar.dataset.place = side >= 64 ? 'side' : below >= 76 ? 'below' : 'over';
      body.style.setProperty('--room', `${side >= 64 ? side : below}px`);
    }
    addEventListener('resize', layout);
    layout();

    function use(touch) {
      if (body.classList.contains('touch') === touch) return;
      body.classList.toggle('touch', touch);
      if (touch) return;
      if (menu) menu.hidden = true;
      window.touchePage.follow();  // A mouse would move sideways on a turned page.
    }
    use(matchMedia('(pointer: coarse)').matches);
    // Laptops with a touchscreen switch with whatever was used last.
    for (const kind of ['pointerdown', 'pointermove']) addEventListener(kind, event => {
      if (event.pointerType === 'touch') use(true);
      // Browsers also report a mouse that has not moved when something appears beneath it.
      else if (event.pointerType === 'mouse' && (kind === 'pointerdown' || event.movementX || event.movementY)) use(false);
      call('toucheUseTouch', Number(body.classList.contains('touch')));
    }, {capture: true, passive: true});

    const send = (type, button, {x, y}) => canvas.dispatchEvent(new MouseEvent(type,
      {clientX: x, clientY: y, button, buttons: type === 'mousedown' ? (button ? 2 : 1) : 0, bubbles: true, cancelable: true}));
    const hand = gestures({
      state,
      move: point => send('mousemove', 0, point),
      drag: (type, point) => send(type, 0, point),
      click(point, button) {
        send('mousemove', 0, point);
        send('mousedown', button, point);
        setTimeout(() => send('mouseup', button, point), 50);
      },
      skip: () => press('Space'),
      held: () => navigator.vibrate && navigator.vibrate(12),
    });

    // These run before the engine's own touch handling and replace it.
    let id = null;
    const at = touch => window.touchePage.point(touch.clientX, touch.clientY);
    const mine = event => [...event.changedTouches].find(touch => touch.identifier === id);
    const handle = {
      touchstart(event) {
        if (id !== null && [...event.touches].some(touch => touch.identifier === id)) return hand.second();
        id = event.changedTouches[0].identifier;
        hand.down(at(event.changedTouches[0]));
      },
      touchmove(event) { if (mine(event)) hand.move(at(mine(event))); },
      touchend(event) { if (mine(event)) { hand.up(at(mine(event))); id = null; } },
      touchcancel() { hand.cancel(); id = null; },
    };
    for (const kind of Object.keys(handle)) addEventListener(kind, event => {
      if (event.target !== canvas) return;
      if (event.cancelable) event.preventDefault();
      event.stopImmediatePropagation();
      if (document.activeElement === input) input.blur();
      handle[kind](event);
    }, {capture: true, passive: false});
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    // After a touch, browsers also imitate a mouse. Over a button, that would pull the game's pointer there.
    for (const kind of ['mousemove', 'mouseenter', 'mouseleave', 'mousedown', 'mouseup']) addEventListener(kind, event => {
      if (event.isTrusted && body.classList.contains('touch')) event.stopImmediatePropagation();
    }, true);
  });
})();
