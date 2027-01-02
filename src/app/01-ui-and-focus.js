  function networkPolicy() {
    return N.policy(config, navigator.connection || navigator.mozConnection || navigator.webkitConnection);
  }
  var requests = N.create({
    scope: viewerScope,
    policy: networkPolicy,
    playing: function () {
      return !!state.player;
    },
    transport: rawJSON
  });
  var imageLoader = N.images({
    environment: window,
    policy: networkPolicy,
    allowed: function (node) {
      var layer = state.layers[state.layers.length - 1];
      return !state.player && (!layer || layer.node.contains(node));
    }
  });
  function restoreGuest() {
    bookmarks = C.uniqueMetas(store.read(dataKey('bookmarks'), [])).slice(0, 150);
    history = store.read(dataKey('history'), {});
    if (!history || typeof history !== 'object' || Array.isArray(history)) history = {};
  }
  function currentViewSignature() {
    return JSON.stringify([bookmarks, history, config.profile]);
  }
  function latestProgress(meta) {
    var entries = Object.keys(history)
      .map(function (k) {
        return history[k];
      })
      .filter(function (h) {
        return h && h.meta && C.key(h.meta) === C.key(meta);
      });
    entries.sort(function (a, b) {
      return b.at - a.at;
    });
    var h = entries[0];
    return h && h.time > 0 && !(h.duration > 0 && h.time >= h.duration * 0.9) ? h : null;
  } // the newest decides: finished or in the credits is not resumed

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }
  function append(parent) {
    for (var i = 1; i < arguments.length; i++) {
      if (arguments[i]) parent.appendChild(arguments[i]);
    }
    return parent;
  }
  function button(label, action, cls, id) {
    var b = el('button', cls || '', label);
    b.type = 'button';
    if (id) b.dataset.focus = id;
    if (action) b.addEventListener('click', action);
    return b;
  }
  // Icons are drawn, not typed: TV fonts lack glyphs such as the search and erase signs and show nothing.
  var ICONS = {
    explore:
      'M12 10.9c-.61 0-1.1.49-1.1 1.1s.49 1.1 1.1 1.1c.61 0 1.1-.49 1.1-1.1s-.49-1.1-1.1-1.1zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm2.19 12.19L6 18l3.81-8.19L18 6l-3.81 8.19z',
    face: 'M9 11.75c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zm6 0c-.69 0-1.25.56-1.25 1.25s.56 1.25 1.25 1.25 1.25-.56 1.25-1.25-.56-1.25-1.25-1.25zM12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8 0-.29.02-.58.05-.86 2.36-1.05 4.23-2.98 5.21-5.37C11.07 8.33 14.05 10 17.42 10c.78 0 1.53-.09 2.25-.26.21.71.33 1.47.33 2.26 0 4.41-3.59 8-8 8z',
    sparkle:
      'M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z',
    gear: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.488.488 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.484.484 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
    home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
    film: 'M18 4l2 4h-3l-2-4h-2l2 4h-3l-2-4H8l2 4H7L5 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V4h-4z',
    tv: 'M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 1.99-.9 1.99-2L23 5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z',
    bookmark: 'M17 3H7c-1.1 0-1.99.9-1.99 2L5 21l7-3 7 3V5c0-1.1-.9-2-2-2zm0 15l-5-2.18L7 18V5h10v13z',
    search:
      'M10.5 3a7.5 7.5 0 1 0 4.55 13.46l4.24 4.25 1.42-1.42-4.25-4.24A7.5 7.5 0 0 0 10.5 3zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z',
    backspace:
      'M9 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-1.5-.7L2 12l5.5-6.3A2 2 0 0 1 9 5zm0 2-4.4 5L9 17h11V7H9zm3.4 2 2.1 2.1L16.6 9 18 10.4l-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1-2.1-2.1L12.4 9z',
    play: 'M7 4.5v15l12.5-7.5z',
    trailer: 'M7 4.5v15l12.5-7.5L7 4.5zm2 3.53L15.6 12 9 15.97V8.03z',
    info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-1 6h2v7h-2v-7zm0-3h2v2h-2V7z',
    check: 'M9.2 16.6l-4.3-4.3-1.4 1.4 5.7 5.7L20.5 8.1l-1.4-1.4z',
    star: 'M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z',
    pause: 'M7 4.5h3.6v15H7zM13.4 4.5H17v15h-3.6z',
    rewind: 'M11.5 12 20 6v12zM3 12l8.5-6v12z',
    forward: 'M12.5 12 4 6v12zM21 12l-8.5-6v12z',
    chevron: 'M14.7 5.3 8 12l6.7 6.7 1.4-1.4L10.8 12l5.3-5.3z',
    captions:
      'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm0 2v10h16V7H4zm2 3h5v2H6v-2zm7 0h5v2h-5v-2zm-7 3.5h8v2H6v-2zm10 0h2v2h-2v-2z',
    sound:
      'M4 9h4l5-4v14l-5-4H4V9zm12.4-.4a5 5 0 0 1 0 6.8L15 14a3 3 0 0 0 0-4l1.4-1.4zm2.9-2.800a9 9 0 0 1 0 12.4l-1.4-1.4a7 7 0 0 0 0-9.600l1.400-1.4z',
    source: 'M12 3 2 8l10 5 10-5-10-5zm-7.7 9L2 13.2 12 18l10-4.8L19.7 12 12 15.800 4.3 12z',
    plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
    more: 'M5 10.25a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5zm7 0a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5zm7 0a1.75 1.75 0 1 0 0 3.5 1.75 1.75 0 0 0 0-3.5z',
    expand: 'M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z',
    speed:
      'M12 4a10 10 0 0 0-8.66 15h17.32A10 10 0 0 0 12 4zm0 2a8 8 0 0 1 7.42 11H4.58A8 8 0 0 1 12 6zm4.6 2.4-5.2 3.1a2 2 0 1 0 2.9 2.7l3.3-4.8z',
    people:
      'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm7.5 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 13c-3.3 0-7 1.6-7 4.5V20h14v-2.5C16 14.6 12.3 13 9 13zm7.5 0c-.5 0-1 .04-1.5.12 1.6 1 2.5 2.5 2.5 4.38V20H22v-2.5c0-2.6-3-4.5-5.5-4.5z',
    thumb:
      'M2.5 10.5h3.5V21H2.5V10.5zM8 10.3 12.1 3.3c.3-.5.8-.8 1.4-.8 1.3 0 2.3 1.100 2.3 2.4V9h4c1.4 0 2.4 1.3 2.1 2.6l-1.7 7.3C19.9 20.1 18.8 21 17.5 21H8V10.3z',
    keypad:
      'M6 3.5h3v3H6v-3zm4.5 0h3v3h-3v-3zm4.5 0h3v3h-3v-3zM6 8h3v3H6V8zm4.5 0h3v3h-3V8zM15 8h3v3h-3V8zm-9 4.5h3v3H6v-3zm4.5 0h3v3h-3v-3zm4.5 0h3v3h-3v-3zM10.5 17h3v3h-3v-3z',
    restart: 'M6 5h2.5v14H6V5zm3.5 7L19 5.5v13L9.500 12z',
    next: 'M15.5 5H18v14h-2.5V5zM5 5.5 14.500 12 5 18.5v-13z'
  };
  function icon(name, cls) {
    var ns = 'http://www.w3.org/2000/svg',
      svg = document.createElementNS(ns, 'svg'),
      path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
  }
  // The logo files are the owner's finished artwork: they are shown as they are, never redrawn or recoloured.
  function logo(file, cls, alt) {
    var img = el('img', cls);
    img.src = 'assets/' + file + '.svg';
    img.alt = alt || '';
    return img;
  }
  function duck() {
    return logo('logo-mark', 'duck');
  }
  function brandMark() {
    return append(el('div', 'brand'), duck(), logo('logo-word', 'brand-word', 'ChillDuck'));
  }
  function setSaved(b, saved) {
    var label = saved ? 'Na mojoj listi' : 'Moja lista';
    b.textContent = '';
    append(b, icon(saved ? 'check' : 'plus'));
    if (b.classList.contains('rate')) {
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(saved));
    } else append(b, el('span', '', label));
  } // a round button names itself on focus
  function action(label, symbol, fn, cls, id) {
    var b = button('', fn, cls, id);
    append(b, icon(symbol, 'symbol'), el('span', '', label));
    return b;
  }
  function textBlock(title, text, cls) {
    var n = el('div', cls || 'message');
    if (title) append(n, el('strong', '', title), el('br'));
    if (text) append(n, el('span', '', text));
    return n;
  }
  function toast(text) {
    clearTimeout(toastTimer);
    var t = document.getElementById('toast');
    t.textContent = text;
    t.className = 'visible';
    M.enter(t, { y: 10, duration: 0.22 });
    toastTimer = setTimeout(function () {
      M.leave(t, function () {
        t.className = '';
      });
    }, 4500);
  }
  function saveSettings() {
    var changed = keepPrefs();
    store.write('settings', config);
    if (requests) requests.refresh();
    warnStorage();
    if (changed) touchProfile();
  }
  function warnStorage() {
    if (!store.available()) toast('TV ne dopušta trajno spremanje. Promjene vrijede samo do zatvaranja aplikacije.');
  }
  function rawJSON(url, options) {
    var x = new XMLHttpRequest(),
      promise = new Promise(function (resolve, reject) {
        x.open('GET', url, true);
        x.timeout = options.timeout;
        x.onload = function () {
          if (x.status < 200 || x.status >= 300) {
            reject(new Error('Poslužitelj je vratio HTTP ' + x.status + '.'));
            return;
          }
          if (x.responseText.length > 8 * 1024 * 1024) {
            reject(new Error('Odgovor dodatka je prevelik'));
            return;
          }
          try {
            resolve(JSON.parse(x.responseText));
          } catch (_) {
            reject(new Error('Poslužitelj nije vratio čitljiv JSON'));
          }
        };
        x.onerror = function () {
          reject(new Error('Veza nije dostupna. Provjeri adresu, HTTPS certifikat i CORS pristup.'));
        };
        x.onabort = function () {
          var error = new Error('Zahtjev je otkazan');
          error.code = 'CANCELED';
          reject(error);
        };
        x.ontimeout = function () {
          reject(new Error('Dodatak nije odgovorio na vrijeme'));
        };
        x.send();
      });
    return {
      promise: promise,
      abort: function () {
        x.abort();
      }
    };
  }
  function drain() {
    requests.refresh();
  }
  function json(url, options) {
    return requests.get(url, options);
  }
  // Croatian descriptions come from the catalogue in Croatian. The English text is the fallback, held back briefly so the language does not flash.
  var HR_META = C.DEFAULT_ADDON + '?lang=hr-HR',
    hrText = Object.create(null);
  function describe(node, meta, fallback) {
    var key = meta && meta.type + ':' + meta.id;
    node.dataset.title = key || '';
    node.textContent = fallback;
    if (
      !meta ||
      meta._sample ||
      !/^tt\d+$/.test(meta.id) ||
      ['movie', 'series'].indexOf(meta.type) < 0 ||
      hrText[key] === ''
    )
      return;
    if (hrText[key]) {
      node.textContent = hrText[key];
      return;
    }
    function settle() {
      clearTimeout(timer);
      if (node.dataset.title !== key) return;
      node.textContent = hrText[key] || fallback;
      node.style.visibility = '';
    }
    node.style.visibility = 'hidden';
    var timer = setTimeout(settle, 700);
    json(C.resourceURL(HR_META, 'meta', meta.type, meta.id), { priority: 2 })
      .then(
        function (data) {
          var text = data && data.meta && String(data.meta.description || '').trim();
          if (Object.keys(hrText).length > 400) hrText = Object.create(null);
          hrText[key] = text && text.length > 20 ? text.slice(0, 4000) : '';
        },
        function () {}
      )
      .then(settle);
  }
  function hostName(url) {
    try {
      return C.httpURL(url).host;
    } catch (_) {
      return 'Nevaljana adresa';
    }
  }
  function currentScope() {
    if (state.player && state.player.nextPanel && !state.player.nextPanel.hidden) return state.player.nextPanel;
    if (state.player && state.player.menu()) return state.player.menu();
    return state.layers.length ? state.layers[state.layers.length - 1].node : app;
  }
  function focusable(scope) {
    return Array.prototype.slice
      .call(
        (scope || currentScope()).querySelectorAll(
          'button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex="0"]'
        )
      )
      .filter(function (n) {
        return n.getClientRects().length > 0 && !n.closest('[hidden],[aria-hidden="true"]');
      });
  }

  // A focused title brings its row to one fixed place: the row's heading just under the top bar (a later line of an opened row: that
  // line). "Nearest edge" scrolling left headings cut off under the bar and rows half shown, worst on TVs.
  function rowScroll(n) {
    var main = document.getElementById('main');
    if (!main || state.layers.length || state.player || !main.contains(n)) return false;
    var rail = n.closest('.rail.grid'),
      row = n.closest('.shelf'),
      strip = n.closest('.search-results') ? null : n.closest('.rail.wide');
    if (strip && row) {
      var unit = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
        top = Math.max(
          0,
          Math.round(
            row.getBoundingClientRect().top -
              main.getBoundingClientRect().top +
              main.scrollTop -
              barBottom() -
              unit * 1.2
          )
        );
      if (Math.abs(top - main.scrollTop) > 2) main.scrollTop = top;
      var item = n.closest('.card-slot') || n;
      strip.scrollLeft = item.offsetLeft - (parseFloat(getComputedStyle(strip).paddingLeft) || 0);
      return true;
    }
    if (!rail || !row) return false;
    var box = function (b) {
        return (b.closest('.card-slot') || b).getBoundingClientRect();
      },
      me = box(n),
      first = rail.querySelector('button'),
      firstTop = first ? box(first).top : me.top,
      rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    var lead =
        row.previousElementSibling && row.previousElementSibling.classList.contains('cats')
          ? row.previousElementSibling
          : row,
      leadTop = lead.getBoundingClientRect().top,
      anchor =
        Math.abs(me.top - firstTop) < me.height / 2 ||
        (lead !== row && me.bottom - leadTop < main.clientHeight - rem * 2)
          ? leadTop
          : me.top - rem * 0.8,
      target = Math.max(
        0,
        Math.round(anchor - main.getBoundingClientRect().top + main.scrollTop - barBottom() - rem * 0.4)
      );
    if (Math.abs(target - main.scrollTop) > 2) main.scrollTop = target;
    return true;
  }
  function focus(n) {
    if (!n) return;
    try {
      n.focus({ preventScroll: true });
    } catch (_) {
      n.focus();
    }
    if (byMouse) return; // a mouse or trackpad scrolls the page itself, as on a phone: focus never moves it
    if (rowScroll(n)) return;
    if (M.scrollFocus(n)) return;
    try {
      n.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
    } catch (_) {
      n.scrollIntoView(false);
    }
  }
  function initialFocus(scope) {
    if (touchScreen() && (!scope || scope === app)) return;
    var main = (!scope || scope === app) && document.getElementById('main');
    focus((main && focusable(main)[0]) || (main && navHere()) || focusable(scope)[0]);
  } /* never the first rail entry: focusing it opens Početna */
  // TV and desktop: the bar is a rail down the left edge, so Up and Down move along it, Right goes back to where the page was left, and
  // Left from the page's first column comes back to it. The phone keeps its top bar, and the rules for it.
  var lastMain = null;
  app.addEventListener('focusin', function (e) {
    var main = document.getElementById('main');
    if (main && main.contains(e.target)) lastMain = e.target;
  });
  // The rail opens only for the remote and keyboard: a mouse click or a tap on it must not leave it open over the page.
  var byMouse = false;
  document.addEventListener(
    'keydown',
    function () {
      byMouse = false;
      app.classList.add('by-keys');
    },
    true
  );
  ['mousedown', 'wheel'].forEach(function (type) {
    document.addEventListener(
      type,
      function () {
        byMouse = true;
      },
      { capture: true, passive: true }
    );
  });
  ['mousedown', 'touchstart'].forEach(function (type) {
    document.addEventListener(
      type,
      function () {
        app.classList.remove('by-keys');
      },
      { capture: true, passive: true }
    );
  });
  function navHere() {
    return app.querySelector('[data-focus="nav-' + state.page + '"]');
  }
  function navigate(direction) {
    var active = document.activeElement,
      scope = currentScope(),
      rail = active && active.closest('.rail'),
      horizontal = direction === 'left' || direction === 'right',
      hero = !state.layers.length && document.getElementById('hero'),
      railNav = !phoneRails();
    if (
      !railNav &&
      direction === 'down' &&
      hero &&
      hero.getClientRects().length &&
      active &&
      active.closest('.topbar')
    ) {
      focus(hero);
      return;
    }
    if (active === hero && direction === 'down') {
      var firstShelf = app.querySelector('.shelf');
      if (firstShelf && firstShelf._lumaMount) firstShelf._lumaMount();
      focus(app.querySelector('.card'));
      return;
    }
    if (active === hero && direction === 'right') {
      if (hero._lumaPlayback) stopHeroTrailer();
      focus(hero.querySelector('[data-focus="hero-play"]'));
      return;
    }
    if (active === hero && direction === 'up') {
      if (!railNav) focus(navHere());
      return;
    }
    // Settings: Right from a category enters its panel at the top; Left from the panel's first column returns to the category.
    var openPanel = !state.layers.length && active && app.querySelector('.settings-section:not([hidden])');
    if (!railNav && openPanel && direction === 'down' && active.closest('.topbar')) {
      focus(app.querySelector('.settings-tab[aria-selected="true"]'));
      return;
    }
    // Inside a panel the rows form one column: never drift sideways into the category list.
    if (openPanel && !horizontal && openPanel.contains(active)) {
      var here = active.getBoundingClientRect(),
        mid = here.top + here.height / 2,
        sign = direction === 'down' ? 1 : -1,
        row = focusable(openPanel)
          .map(function (n) {
            var r = n.getBoundingClientRect();
            return { n: n, dy: (r.top + r.height / 2 - mid) * sign, dx: Math.abs(r.left - here.left) };
          })
          .filter(function (x) {
            return x.dy > 5;
          })
          .sort(function (a, b) {
            return a.dy - b.dy || a.dx - b.dx;
          })[0];
      if (row) focus(row.n);
      else if (direction === 'up' && !railNav) focus(app.querySelector('[data-focus="nav-settings"]'));
      return;
    }
    if (openPanel && direction === 'right' && active.closest('.settings-tabs')) {
      var firstControl = focusable(openPanel)[0];
      if (firstControl) {
        focus(firstControl);
        return;
      }
    }
    if (openPanel && direction === 'left' && openPanel.contains(active)) {
      var box = active.getBoundingClientRect();
      if (
        !focusable(openPanel).some(function (n) {
          var r = n.getBoundingClientRect();
          return n !== active && r.right <= box.left + 3 && r.bottom > box.top + 3 && r.top < box.bottom - 3;
        })
      ) {
        focus(app.querySelector('.settings-tab[aria-selected="true"]'));
        return;
      }
    }
    // The top bar, the hero and the rows are moved through by rule, not by which thing is nearest on screen: once the page has scrolled,
    // "nearest" sent Right in the bar to the hero and Up in a row to the bar.
    if (!state.layers.length && active) {
      var inBar = active.closest('.topbar'),
        step = direction === 'right' || direction === 'down' ? 1 : -1;
      if (inBar && railNav && direction === 'right') {
        var back =
          lastMain && lastMain.isConnected && lastMain.getClientRects().length
            ? lastMain
            : hero && hero.getClientRects().length
              ? hero
              : focusable(document.getElementById('main'))[0];
        if (back) focus(back);
        return;
      }
      if (inBar && (railNav ? !horizontal : horizontal)) {
        var barItems = Array.prototype.slice
            .call(inBar.querySelectorAll('button:not([disabled])'))
            .filter(function (b) {
              return b.getClientRects().length;
            }),
          barNext = barItems[barItems.indexOf(active) + step];
        if (barNext) focus(barNext);
        return;
      }
      if (inBar && direction === (railNav ? 'left' : 'up')) {
        return;
      }
      if (hero && active !== hero && hero.contains(active)) {
        if (horizontal) {
          var heroItems = Array.prototype.slice.call(hero.querySelectorAll('button:not([disabled])')),
            heroNext = heroItems[heroItems.indexOf(active) + step];
          if (heroNext) focus(heroNext);
          else if (railNav && direction === 'left') focus(navHere());
          return;
        }
        if (direction === 'up') {
          if (!railNav) focus(navHere());
          return;
        }
        var topShelf = app.querySelector('.shelf:not([hidden])');
        if (topShelf) {
          if (topShelf._lumaMount) topShelf._lumaMount();
          var topCard = topShelf.querySelector('.rail button:not([disabled])');
          if (topCard) {
            focus(topCard);
            return;
          }
        }
      }
      if (rail && !horizontal && (rail.classList.contains('grid') || rail.classList.contains('wide'))) {
        var spot = function (b) {
            return (b.closest('.card-slot') || b).getBoundingClientRect();
          },
          mine = spot(active),
          middle = mine.left + mine.width / 2;
        var closest = function (list) {
          return list.sort(function (a, b) {
            var ra = spot(a),
              rb = spot(b);
            return Math.abs(ra.left + ra.width / 2 - middle) - Math.abs(rb.left + rb.width / 2 - middle);
          })[0];
        };
        var line = function (list, far) {
          var tops = list.map(function (b) {
              return spot(b).top;
            }),
            edge = far ? Math.max.apply(null, tops) : Math.min.apply(null, tops);
          return list.filter(function (b) {
            return Math.abs(spot(b).top - edge) < mine.height / 2;
          });
        };
        // another line of the same (opened) row first
        var own = Array.prototype.slice.call(rail.querySelectorAll('button:not([disabled])')).filter(function (b) {
          var r = spot(b);
          return step > 0 ? r.top > mine.top + mine.height / 2 : r.top < mine.top - mine.height / 2;
        });
        if (own.length) {
          focus(closest(line(own, step < 0)));
          return;
        }
        // then the next row that has titles, entering it on its nearest line
        var allShelves = Array.prototype.slice.call(app.querySelectorAll('.shelf')),
          goal = null;
        for (
          var si = allShelves.indexOf(active.closest('.shelf')) + step;
          si >= 0 && si < allShelves.length && !goal;
          si += step
        ) {
          var candidate = allShelves[si];
          if (candidate._lumaMount) candidate._lumaMount();
          if (candidate.hidden) continue;
          var titles = Array.prototype.slice.call(candidate.querySelectorAll('.rail button:not([disabled])'));
          if (titles.length) goal = closest(line(titles, step < 0));
        }
        if (goal) {
          focus(goal);
          return;
        }
        if (direction === 'up') {
          focus(hero && hero.getClientRects().length ? hero : navHere());
          return;
        }
        if (!app.querySelector('.search-screen')) {
          return;
        }
      }
    } // below the last row there is nothing to go to
    // Horizontal rails have deterministic neighbours: avoid measuring every catalog card on every key.
    // In a grid Left and Right move along the row only; at the row's end the focus stays, except Left from the first column, which returns to the keyboard while it is shown.
    if (rail && horizontal && rail.classList.contains('grid')) {
      var me = active.getBoundingClientRect(),
        inRow = Array.prototype.slice
          .call(rail.querySelectorAll('button:not([disabled])'))
          .filter(function (n) {
            var r = n.getBoundingClientRect();
            return (
              n !== active &&
              Math.abs(r.top - me.top) < me.height / 2 &&
              (direction === 'right' ? r.left > me.left + 5 : r.left < me.left - 5)
            );
          })
          .sort(function (a, b) {
            return (
              Math.abs(a.getBoundingClientRect().left - me.left) - Math.abs(b.getBoundingClientRect().left - me.left)
            );
          })[0];
      if (inRow) focus(inRow);
      else if (direction === 'left') {
        var keys = app.querySelector('.search-screen.is-editing .search-editor');
        if (keys) focus(keys.querySelector('.keyboard button') || keys.querySelector('input'));
        else if (railNav) focus(navHere());
      }
      return;
    }
    if (rail && horizontal && !rail.classList.contains('grid')) {
      var railItem = active.closest('.card-slot') || active,
        sibling = direction === 'left' ? railItem.previousElementSibling : railItem.nextElementSibling;
      while (sibling && sibling.disabled)
        sibling = direction === 'left' ? sibling.previousElementSibling : sibling.nextElementSibling;
      if (!sibling && direction === 'left' && railNav) {
        focus(navHere());
        return;
      }
      focus(sibling && (sibling.querySelector('.card') || sibling));
      return;
    }
    if (!horizontal) {
      if (!state.layers.length) {
        var shelves = Array.prototype.slice.call(app.querySelectorAll('.shelf')),
          current = active && active.closest('.shelf'),
          at = shelves.indexOf(current),
          near = shelves[at + (direction === 'down' ? 1 : -1)];
        if (near && near._lumaMount) near._lumaMount();
      }
      M.settleLayout();
    }
    var nodes = Array.prototype.slice.call(
      scope.querySelectorAll('button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex="0"]')
    );
    if (nodes.indexOf(active) < 0) {
      initialFocus(scope);
      return;
    }
    var a = active.getBoundingClientRect(),
      ax = a.left + a.width / 2,
      ay = a.top + a.height / 2,
      best = null,
      score = Infinity;
    // Up from a row goes to the row above it. The top bar is fixed on screen, so once the page has scrolled it can be nearer than that row and used to win.
    var rowAbove =
      direction === 'up' &&
      !state.layers.length &&
      near &&
      !near.hidden &&
      !!near.querySelector('.rail button:not([disabled])');
    nodes.forEach(function (n) {
      if (n === active || n.closest('[hidden],[aria-hidden="true"]') || (rowAbove && n.closest('.topbar,.hero')))
        return;
      // In vertical navigation, only columns visible in each horizontal rail can be candidates.
      var r = n.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (!horizontal && n.closest('.rail') && (r.right < 0 || r.left > window.innerWidth)) return;
      var dx = r.left + r.width / 2 - ax,
        dy = r.top + r.height / 2 - ay,
        primary = direction === 'left' ? -dx : direction === 'right' ? dx : direction === 'up' ? -dy : dy,
        secondary = horizontal ? Math.abs(dy) : Math.abs(dx);
      if (primary < 5) return;
      var beam = horizontal
        ? r.bottom > a.top + 3 && r.top < a.bottom - 3
        : r.right > a.left + 3 && r.left < a.right - 3;
      var scoreHere = primary + secondary * 2 + (beam ? 0 : 1200);
      if (scoreHere < score) {
        score = scoreHere;
        best = n;
      }
    });
    if (
      best &&
      (direction === 'up' || (railNav && direction === 'left')) &&
      !state.layers.length &&
      best.closest('.topbar') &&
      !active.closest('.topbar')
    )
      best = navHere() || best;
    focus(best);
  }
