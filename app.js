(function () {
  'use strict';
  var C = window.LumaCore,
    P = window.LumaPlayback,
    N = window.LumaNetwork,
    Q = window.LumaSearch,
    T = window.LumaTrailers,
    M = window.LumaMotion,
    R = window.LumaRecommendations,
    E = window.LumaExperience,
    app = document.getElementById('app'),
    overlay = document.getElementById('overlay');
  var local;
  try {
    local = window.localStorage;
  } catch (_) {
    local = null;
  }
  // The version people see: the deploy writes its run number here (.github/workflows/deploy.yml); a local copy says "lokalno".
  var VERSION = 'dev';
  function versionLabel() {
    return 'ChillDuck ' + (VERSION === 'dev' ? 'lokalno' : VERSION);
  }
  var build = (/[?&]v=([^&]+)/.exec((document.querySelector('script[src^="app.js"]') || {}).src || '') || [])[1];
  var store = C.storageAdapter(local),
    metrics = window.LumaMetrics.create(window),
    startupCache = window.LumaCatalogCache.create({ storage: local, origin: location.origin }),
    startupWriteTimer;
  var config = store.read('settings', { addons: [C.DEFAULT_ADDON], server: '', torrents: false });
  if (!config || typeof config !== 'object' || Array.isArray(config))
    config = { addons: [C.DEFAULT_ADDON], server: '', torrents: false };
  config.autoTrailers = config.autoTrailers !== false;
  // Profiles keep apart what each person watched. "main" is the original viewer of this device.
  // Every other profile keeps its own list, progress, watched films, ratings and viewing preferences. Addons are shared.
  var D = window.LumaDucks,
    AVATARS = D.ready.length,
    MAX_PROFILES = 6; // ready-made ducks (ducks.js) to pick from, or one's own; up to six profiles on a device
  var seenIds = {};
  config.profiles = (Array.isArray(config.profiles) ? config.profiles : [])
    .filter(function (p) {
      if (!p || !(p.id === 'main' || /^p\d+$/.test(p.id)) || seenIds[p.id]) return false;
      seenIds[p.id] = true;
      return true;
    })
    .slice(0, MAX_PROFILES);
  if (!config.profiles.length) config.profiles = [{ id: 'main', avatar: null }];
  if (
    !config.profiles.some(function (p) {
      return p.id === config.profile;
    })
  )
    config.profile = config.profiles[0].id;
  function profile() {
    return (
      config.profiles.filter(function (p) {
        return p.id === config.profile;
      })[0] || config.profiles[0]
    );
  }
  function dataKey(name) {
    return config.profile === 'main' ? name : name + ':' + config.profile;
  }
  // A profile is known by its face; in words it is "Glavni" (the original viewer) or numbered in the order the profiles were made.
  function avatarIndex(p) {
    return typeof p.avatar === 'number' && p.avatar >= 0 && p.avatar < AVATARS && p.avatar % 1 === 0 ? p.avatar : 0;
  }
  function profileName(p) {
    return (
      p.name ||
      (p.id === 'main'
        ? 'Glavni'
        : 'Profil ' +
          (config.profiles
            .filter(function (x) {
              return x.id !== 'main';
            })
            .indexOf(p) +
            1))
    );
  }
  // A children's profile sees only Djeca, its own list and a search limited to family titles; leaving it or opening Postavke asks for the PIN.
  function kidsOnly() {
    return !!profile().kids;
  }
  function kidSafe(meta) {
    if (!meta) return false;
    var keys = (meta.genres || []).map(R.genreKey);
    if (
      keys.some(function (k) {
        return /^(horror|thriller|crime|war|warpolitics)$/.test(k);
      })
    )
      return false;
    return !!meta._dub || keys.indexOf('family') >= 0 || keys.indexOf('kids') >= 0;
  }
  // A profile wears a ready-made duck (avatar) or, with `own` on, the one its viewer put together (duck); that one is kept when another is picked.
  function look(p) {
    return (p.own && D.clean(p.duck)) || D.ready[avatarIndex(p)];
  }
  function wear(node, duckLook) {
    node.style.backgroundImage = 'url("' + D.uri(duckLook) + '")';
    return node;
  }
  function face(duckLook, cls) {
    return wear(el('span', 'avatar' + (cls ? ' ' + cls : '')), duckLook);
  }
  function avatarNode(p, cls) {
    return face(look(p), cls);
  }
  config.connectionMode =
    ['auto', 'slow', 'normal'].indexOf(config.connectionMode) >= 0 ? config.connectionMode : 'auto';
  config.subtitleLanguage = config.subtitleLanguage === 'off' ? 'off' : 'hr';
  var CAPTION_SIZES = [
      ['s', 'Mali', 0.8],
      ['m', 'Srednji', 1],
      ['l', 'Veliki', 1.3],
      ['xl', 'Vrlo veliki', 1.65]
    ],
    CAPTION_COLORS = [
      ['white', 'Bijela', '#fff'],
      ['yellow', 'Žuta', '#ffe45c']
    ],
    CAPTION_BACKS = [
      ['shadow', 'Samo sjena', 'transparent'],
      ['box', 'Poluprozirna', 'rgba(0,0,0,.62)'],
      ['solid', 'Crna', '#000']
    ],
    CAPTION_SPOTS = [
      ['low', 'Nisko', '3%'],
      ['normal', 'Srednje', '6%'],
      ['high', 'Visoko', '13%']
    ];
  function pick(options, value, fallback) {
    return (
      options.filter(function (x) {
        return x[0] === value;
      })[0] || options[fallback || 0]
    );
  }
  // One set of CSS variables styles the player captions and the settings preview alike.
  function applyCaptionStyle() {
    var root = document.documentElement.style,
      size = pick(CAPTION_SIZES, config.subtitleSize, 1),
      color = pick(CAPTION_COLORS, config.subtitleColor),
      back = pick(CAPTION_BACKS, config.subtitleBackground),
      spot = pick(CAPTION_SPOTS, config.subtitlePosition, 1);
    config.subtitleSize = size[0];
    config.subtitleColor = color[0];
    config.subtitleBackground = back[0];
    config.subtitlePosition = spot[0];
    config.subtitleSync = config.subtitleSync !== false;
    root.setProperty('--caption-scale', String(size[2]));
    root.setProperty('--caption-color', color[2]);
    root.setProperty('--caption-back', back[2]);
    root.setProperty('--caption-bottom', spot[2]);
  }
  applyCaptionStyle();
  config.oneClick = config.oneClick !== false;
  config.autoNext = config.autoNext !== false;
  config.nextDelay = [5, 10, 15].indexOf(Number(config.nextDelay)) >= 0 ? Number(config.nextDelay) : 15;
  config.maxQuality = [720, 1080, 2160].indexOf(Number(config.maxQuality)) >= 0 ? Number(config.maxQuality) : 2160;
  config.introDB = config.introDB !== false;
  config.server = '';
  config.torrents = false; // server/torrent settings were removed in 0.7.7; never leave them on with no way to turn them off

  if (config.playbackPolicy !== 1) {
    config.audioLanguage = 'original';
    config.compatibleSources = true;
    config.seekStep = 10;
    config.playbackPolicy = 1;
    store.write('settings', config);
  }
  config.audioLanguage = config.audioLanguage === 'en' ? 'en' : 'original';
  config.kidsDub = config.kidsDub === true;
  // Croatian dubbing is wanted only where it exists and matters: children's and animated titles, and only if the viewer switched it on.
  // Croatian first; a Bosnian or Serbian dub is the next best thing for a child who cannot read subtitles yet.
  var DUB_ORDER = ['hr', 'bs', 'sr'],
    DUB_TAG = { hr: 'HRV', bs: 'BiH', sr: 'SRB' };
  function dubTags(langs) {
    return DUB_ORDER.filter(function (l) {
      return (langs || []).indexOf(l) >= 0;
    })
      .map(function (l) {
        return DUB_TAG[l];
      })
      .join(', ');
  }
  function dubFor(meta) {
    return config.kidsDub &&
      meta &&
      (meta.genres || []).some(function (g) {
        return ['animation', 'family', 'kids', 'children'].indexOf(R.genreKey(g)) >= 0;
      })
      ? DUB_ORDER
      : '';
  }
  config.compatibleSources = config.compatibleSources !== false;
  config.seekStep = 10;
  // Viewing preferences belong to the profile and travel with it. What describes the device stays with the device: quality limit,
  // compatible sources and connection mode (a profile from a 4K set must not bring 4K to a TV that cannot decode it), and the addon list.
  var PREFS = [
    'autoTrailers',
    'subtitleLanguage',
    'subtitleSize',
    'subtitleColor',
    'subtitleBackground',
    'subtitlePosition',
    'subtitleSync',
    'oneClick',
    'autoNext',
    'nextDelay',
    'introDB',
    'audioLanguage',
    'kidsDub',
    'homeHide',
    'homeOrder'
  ];
  var HOME_GROUPS = [
    ['continue', 'Nastavi gledati'],
    ['newepisodes', 'Nove epizode'],
    ['soon', 'Uskoro'],
    ['season', 'Sezonski red'],
    ['recommended', 'Preporučeno za tebe'],
    ['because', 'Jer si gledao…'],
    ['new', 'Novo'],
    ['popular', 'Popularno'],
    ['genres', 'Žanrovi'],
    ['catalogs', 'Katalozi dodataka']
  ];
  function homeGroup(id) {
    return /^trend:/.test(id)
      ? 'popular'
      : /^catalog:/.test(id)
        ? 'catalogs'
        : id === 'christmas' || id === 'seasonal'
          ? 'season'
          : HOME_GROUPS.some(function (g) {
                return g[0] === id;
              })
            ? id
            : 'genres';
  }
  function homeOrder() {
    var order = config.homeOrder ? config.homeOrder.split(',') : [];
    return HOME_GROUPS.map(function (g, i) {
      return { id: g[0], label: g[1], at: order.indexOf(g[0]) < 0 ? 50 + i : order.indexOf(g[0]) };
    }).sort(function (a, b) {
      return a.at - b.at;
    });
  }
  function applyZoom() {
    var z = [1.1, 1.2].indexOf(config.zoom) >= 0 ? config.zoom : 1;
    var root = document.documentElement;
    root.style.fontSize = '';
    if (z !== 1) root.style.fontSize = parseFloat(getComputedStyle(root).fontSize) * z + 'px';
  } // the size the stylesheet gives this screen, times the zoom
  function normalizePrefs() {
    config.homeHide = typeof config.homeHide === 'string' ? config.homeHide : '';
    config.homeOrder = typeof config.homeOrder === 'string' ? config.homeOrder : '';
    config.autoTrailers = config.autoTrailers !== false;
    config.subtitleLanguage = config.subtitleLanguage === 'off' ? 'off' : 'hr';
    config.oneClick = config.oneClick !== false;
    config.autoNext = config.autoNext !== false;
    config.nextDelay = [5, 10, 15].indexOf(Number(config.nextDelay)) >= 0 ? Number(config.nextDelay) : 15;
    config.introDB = config.introDB !== false;
    config.audioLanguage = config.audioLanguage === 'en' ? 'en' : 'original';
    config.kidsDub = config.kidsDub === true;
    applyCaptionStyle();
  }
  // config always holds the active profile's preferences; keepPrefs files them under that profile, usePrefs brings a profile's own back.
  function keepPrefs() {
    var p = profile(),
      prefs = {},
      changed = !p.prefs;
    PREFS.forEach(function (k) {
      prefs[k] = config[k];
      if (p.prefs && p.prefs[k] !== config[k]) changed = true;
    });
    p.prefs = prefs;
    return changed;
  }
  function usePrefs(p) {
    if (!p || !p.prefs || typeof p.prefs !== 'object') return;
    PREFS.forEach(function (k) {
      if (k in p.prefs) config[k] = p.prefs[k];
    });
    normalizePrefs();
  }
  var TORBOX_ADDON = /^https:\/\/torrentio\.strem\.fun\/([^\/]*\|)?torbox=/;
  // The catalogue is built in; of an older addon list only the TorBox source is kept.
  config.addons = [C.DEFAULT_ADDON].concat(
    (Array.isArray(config.addons) ? config.addons : [])
      .filter(function (u) {
        return typeof u === 'string' && TORBOX_ADDON.test(u);
      })
      .slice(-1)
  );
  delete config.library;
  if (local)
    try {
      local.removeItem('luma-tv:v1:stremio-session');
    } catch (_) {} // the sign-in key left by older versions; their saved library (stremio-cache) stays in case it is ever brought over
  var bookmarks = C.uniqueMetas(store.read(dataKey('bookmarks'), []))
    .slice(0, 150)
    .map(slimMeta);
  var shared = C.uniqueMetas(store.read('shared', [])).slice(0, 150).map(slimMeta); // The shared list: one list for the household, the same in every profile on this device
  var history = store.read(dataKey('history'), {});
  if (!history || typeof history !== 'object' || Array.isArray(history)) history = {};
  var state = {
      page: 'home',
      addons: [],
      rows: [],
      errors: [],
      hero: null,
      ready: false,
      generation: 0,
      searchGeneration: 0,
      query: '',
      layers: [],
      player: null
    },
    sourceFailures = Object.create(null);
  // A source that kills the TV's browser leaves no error to catch. A marker written before playback and cleared once the video runs
  // tells the next start which source did it; that source is then never picked automatically again (it stays under "Ostali izvori").
  var crashedStart = store.read('starting', null);
  (function () {
    var list = store.read('crashed', []);
    if (!Array.isArray(list)) list = [];
    if (crashedStart && crashedStart.key) {
      store.write('starting', null);
      if (M.lite) {
        var crash = crashedStart; // on a computer an unfinished start is usually a closed tab, not a crash
        if (crash.src)
          setTimeout(function () {
            reportHealth('source', crash.title, crash.src, false);
          }, 5000);
        list = list.filter(function (k) {
          return k !== crashedStart.key;
        });
        if (!crashedStart.dub) list = list.concat(String(crashedStart.key)).slice(-30);
        store.write('crashed', list);
        // One crashed source per restart would take many restarts to get past a 4K the TV cannot decode, so a crash above 1080p lowers the limit for this device.
        var lowered = Number(crashedStart.quality) > 1080 && config.maxQuality > 1080;
        if (lowered) config.maxQuality = 1080;
        config.safeVideo = true;
        store.write('settings', config);
        setTimeout(function () {
          toast(
            lowered
              ? '4K izvor je srušio aplikaciju. Kvaliteta je spuštena na 1080p, a možeš je vratiti u Postavkama'
              : crashedStart.dub
                ? 'Sinkronizirani izvor je zadnji put srušio aplikaciju. ChillDuck ga i dalje pušta'
                : 'Zadnji izvor je srušio aplikaciju. ChillDuck odsad bira jednostavnije izvore'
          );
        }, 2500);
      }
    }
    if (list.length && config.safeVideo == null) {
      config.safeVideo = true;
      store.write('settings', config);
    } // crashes remembered before safeVideo existed count too
    list.forEach(function (k) {
      sourceFailures[String(k)] = true;
    });
  })();
  function startSettled(key) {
    var pending = store.read('starting', null);
    if (pending && pending.key === key) store.write('starting', null);
  }
  var searchView = null,
    submittedQuery = '',
    searchDebounce = Q.debounce({
      delay: 5000,
      submit: function (query) {
        if (state.page !== 'search' || !searchView || !searchView.isConnected) return;
        submittedQuery = query;
        runSearch(query, searchView);
      }
    });
  var cardTrailer = null,
    cardTrailerKey = '',
    cardTrailerBlocked = false,
    focusedCard = null,
    focusedCardMeta = null;
  var heroTrailer = null,
    heroTrailerKey = '',
    heroTrailerBlocked = false;
  var recommendations = R.create({ store: store }),
    homeHeroes = Object.create(null),
    heroEntries = { home: true, movie: true, series: true },
    discoveryRows = [],
    genreMore = Object.create(null),
    discoverySignature = '',
    discoveryRun = 0,
    discoveryNamespace = '',
    discoveryPending = false,
    genreCache = Object.create(null);
  var trailerResolver = T.createResolver({
    json: json,
    channel: function (id) {
      return json(
        'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id),
        { priority: 0 }
      ).then(function (d) {
        return d && d.author_name;
      });
    },
    providers: function (meta) {
      return state.addons
        .filter(function (a) {
          return C.supports(a.manifest, 'meta', meta.type, meta.id);
        })
        .sort(function (a, b) {
          return Number(b.url === meta._source) - Number(a.url === meta._source);
        })
        .map(function (a) {
          return C.resourceURL(a.url, 'meta', meta.type, meta.id);
        });
    }
  });
  var trailerScheduler = T.createScheduler({
    delay: 2000,
    resolve: trailerResolver.resolve,
    allowed: trailerAllowed,
    start: startCardTrailer,
    empty: function () {}
  });
  var heroTrailerScheduler = T.createScheduler({
    delay: 2000,
    resolve: trailerResolver.resolve,
    allowed: heroTrailerAllowed,
    start: startHeroTrailer,
    empty: function () {},
    skipped: function (meta) {
      if (heroTrailerKey === C.key(meta)) heroTrailerKey = '';
    }
  });
  var sample = C.cleanMeta(
    {
      id: 'luma:sample',
      type: 'movie',
      name: 'Provjera slike i zvuka',
      description:
        'Kratki test boja, pokreta i tihog zvučnog signala. Provjeri radi li player na tvom televizoru. Ovaj video dolazi uz aplikaciju.',
      runtime: '20 sekundi',
      genres: ['Test playera'],
      background: new URL('assets/calibration.png', location.href).href,
      _sample: true
    },
    'builtin'
  );
  var sampleStream = {
    name: 'ChillDuck · probni video',
    description: 'MP4 · H.264 Baseline / AAC · 640 × 360 · 20 sekundi',
    url: new URL('assets/luma-test.mp4', location.href).href
  };
  var shelfObserver = null,
    shelfObserverRoot = null,
    toastTimer,
    heroTimer;
  var activeAddonSignature = '',
    activeViewSignature = '';
  var experience = E.create({ store: store, scope: viewerScope }),
    segments = window.LumaSegments.create({
      store: store,
      json: function (url) {
        return json(url, { priority: 0 });
      }
    });
  activeViewSignature = currentViewSignature();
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
  function pushLayer(kind, title) {
    stopPreviews();
    var previous = state.layers[state.layers.length - 1];
    if (previous) previous.node.hidden = true;
    var node = el('section', 'layer ' + kind);
    node.setAttribute('role', 'dialog');
    node.setAttribute('aria-modal', 'true');
    node.setAttribute('aria-label', title);
    var top = el('div', 'layer-top');
    var backControl = button('', popLayer, 'quiet', kind + '-back');
    append(backControl, icon('chevron'), el('span', '', 'Natrag'));
    append(top, backControl, el('h2', '', title));
    node.appendChild(top);
    var body = el('div', 'layer-body');
    node.appendChild(body);
    overlay.appendChild(node);
    var layer = { kind: kind, node: node, body: body, returnFocus: document.activeElement, cleanup: null };
    state.layers.push(layer);
    app.setAttribute('aria-hidden', 'true');
    M.enter(node, { y: 16, duration: 0.3 });
    initialFocus(node);
    return layer;
  }
  // A Croatian translation made on LUMA's server (profiles function, Claude) for a title no addon has Croatian subtitles for.
  // The first viewer of a title waits a minute or two; it is kept, so later plays get it at once. Asks every 5 s while the player is open.
  function translateSubtitle(meta, videoId) {
    return function (sources, alive) {
      var title = meta.name + (yearOf(meta) ? ' (' + yearOf(meta) + ')' : ''),
        tries = 0;
      return new Promise(function (resolve, reject) {
        function ask() {
          if (!alive()) return reject();
          cloud({ action: 'subtitle', video: videoId, sources: sources, title: title }).then(function (r) {
            if (r && r.status === 'ready' && typeof r.url === 'string') resolve(r.url);
            else {
              if (!tries) toast('Prevodim titlove na hrvatski…');
              if (++tries < 120) setTimeout(ask, 5000);
              else reject();
            }
          }, reject);
        }
        ask();
      });
    };
  }
  function popLayer() {
    var layer = state.layers.pop();
    if (!layer) return;
    if (layer.cleanup) layer.cleanup();
    layer.node.setAttribute('aria-hidden', 'true');
    layer.node.style.pointerEvents = 'none';
    M.leave(layer.node, function () {
      layer.node.remove();
    });
    var previous = state.layers[state.layers.length - 1];
    if (previous) {
      previous.node.hidden = false;
      if (previous.refresh) previous.refresh();
    } else app.removeAttribute('aria-hidden');
    imageLoader.refresh();
    drain();
    if (
      !state.layers.length &&
      (layer.kind === 'detail' || staleView || (state.ready && app.querySelector('.status-strip .loading')))
    )
      render(layer.returnFocus && layer.returnFocus.dataset.focus); // catalogues that arrived under a layer (first-run setup) were never drawn
    if (layer.returnFocus && layer.returnFocus.isConnected) focus(layer.returnFocus);
    else {
      var key = layer.returnFocus && layer.returnFocus.dataset.focus,
        restored =
          key &&
          focusable().find(function (n) {
            return n.dataset.focus === key;
          });
      if (restored) focus(restored);
      else if (previous && previous.home && previous.home()) focus(previous.home());
      else initialFocus();
    }
    // focus must land in the layer now on top (a film started straight from a card leaves its card behind the details)
    if (previous && !previous.node.contains(document.activeElement)) {
      if (previous.home && previous.home()) focus(previous.home());
      else initialFocus();
    }
  }
  function closeToDetail() {
    while (state.layers.length && state.layers[state.layers.length - 1].kind !== 'detail') popLayer();
  }
  function isSaved(meta) {
    return bookmarks.some(function (m) {
      return C.key(m) === C.key(meta);
    });
  }
  // A film whose cinema date is still ahead: no sources yet. Series are judged by their episodes.
  function notOutYet(m) {
    return !!m && m.type !== 'series' && Date.parse(m.released || '') > Date.now();
  }
  // Once a start: a title on Moja lista whose cinema date passed since the last start gets one line.
  function releaseNotice() {
    var now = Date.now(),
      since = store.read(dataKey('releaseSeen'), 0) || config.releaseSeen || 0;
    store.write(dataKey('releaseSeen'), now);
    if (!since) return;
    var out = bookmarks.filter(function (m) {
      var t = Date.parse(m.released || '');
      return t > since && t <= now;
    });
    if (out.length)
      toast(
        out.length === 1
          ? out[0].name + ' je izašao u kinima. Čeka te u Mojoj listi'
          : out.length + ' naslova s tvoje liste izašlo je u kinima'
      );
  }
  function bookmark(meta, b) {
    if (isSaved(meta)) {
      bookmarks = bookmarks.filter(function (m) {
        return C.key(m) !== C.key(meta);
      });
      toast('Uklonjeno iz Moje liste');
    } else {
      bookmarks.unshift(slimMeta(C.cleanMeta(meta)));
      bookmarks = bookmarks.slice(0, 150);
      toast(signedIn() ? 'Spremljeno u Moju listu' : 'Spremljeno u Moju listu na ovom uređaju');
    }
    store.write(dataKey('bookmarks'), bookmarks);
    touchProfile();
    warnStorage();
    if (b) setSaved(b, isSaved(meta));
  }
  function metaLine(meta) {
    var n = el('div', 'meta-line');
    if (meta.imdbRating) append(n, append(el('span', 'rating'), icon('star'), el('span', '', meta.imdbRating)));
    if (meta.releaseInfo) append(n, el('span', '', meta.releaseInfo));
    if (meta.runtime) append(n, el('span', '', meta.runtime));
    append(n, el('span', 'tag', meta.type === 'series' ? 'Serija' : 'Film'));
    if (meta.genres.length) append(n, el('span', '', meta.genres.slice(0, 2).map(R.genreLabel).join(' / ')));
    return n;
  }
  function image(url, cls, alt) {
    var img = el('img', cls);
    img.alt = alt || '';
    img.referrerPolicy = 'no-referrer';
    img.loading = 'lazy';
    img.decoding = 'async';
    if (cls === 'poster-fit' || cls === 'detail-backdrop') {
      img.classList.add('motion-image');
      img.addEventListener('load', function () {
        img.classList.add('is-loaded');
      });
    }
    img.fetchPriority = 'low';
    imageLoader.observe(img, url, cls === 'detail-backdrop' ? 'hero' : 'card');
    return img;
  }
  function isShared(meta) {
    return shared.some(function (m) {
      return C.key(m) === C.key(meta);
    });
  }
  function shareTitle(meta, b) {
    var on = !isShared(meta);
    shared = on
      ? [slimMeta(C.cleanMeta(meta))].concat(shared).slice(0, 150)
      : shared.filter(function (m) {
          return C.key(m) !== C.key(meta);
        });
    store.write('shared', shared);
    warnStorage();
    toast(on ? 'Dodano na zajedničku listu' : 'Uklonjeno sa zajedničke liste');
    if (b) b.setAttribute('aria-pressed', String(on));
  }
  function card(meta, id, progress, wide) {
    var slot = el('div', 'card-slot'),
      b = button(
        '',
        function () {
          if (cardTrailerBlocked && cardTrailer && focusedCard === b) {
            cardTrailer.play();
            return;
          }
          openDetails(meta, !!progress, progress && progress.videoId);
        },
        'card',
        id
      ),
      art = el('div', 'card-art'),
      status = el('span', 'card-preview-status');
    b.setAttribute('aria-label', meta.name + (meta._sample ? ' — probni video' : ''));
    status.setAttribute('role', 'status');
    status.hidden = true;
    append(art, el('span', 'card-fallback', meta.name));
    var picture = wide ? meta.background || meta.poster : meta.poster || meta.background;
    if (picture) append(art, image(picture, 'poster-fit'));
    if (wide && !meta.background) slot.classList.add('no-still');
    if (meta._sample) append(art, el('span', 'sample-badge', 'Probni video'));
    var seen = progress || seenLine(meta);
    if (seen && seen.duration) {
      var p = el('div', 'progress'),
        bar = el('i');
      bar.style.width = Math.min(100, (seen.time / seen.duration) * 100) + '%';
      append(p, bar);
      append(art, p);
    }
    if (meta._dub) append(art, el('span', 'dub-badge', meta._dub));
    append(
      b,
      art,
      el('span', 'card-title', meta.name),
      el('span', 'card-sub', meta._note || meta.releaseInfo || (meta.type === 'series' ? 'Serija' : 'Film')),
      status
    );
    append(slot, b);
    var pointerFocus = false;
    b.addEventListener('mousedown', function () {
      pointerFocus = true;
    });
    b.addEventListener(
      'touchstart',
      function () {
        pointerFocus = true;
      },
      { passive: true }
    );
    b.addEventListener('blur', function () {
      pointerFocus = false;
    });
    b.addEventListener('focus', function () {
      var fromPointer = pointerFocus;
      pointerFocus = false;
      stopHeroTrailer();
      stopCardTrailer();
      focusedCard = b;
      focusedCardMeta = meta;
      M.layout(document.getElementById('main'), function () {
        slot.classList.add('is-focused');
      });
      paintHero(document.getElementById('hero'));
      imageLoader.refresh();
      if (!fromPointer && !byMouse && !rowScroll(b)) M.scrollFocus(b, false);
      clearTimeout(heroTimer);
    }); // a tap or click never scrolls the page under the pointer
    slot.addEventListener('focusout', function (e) {
      if (e.relatedTarget && slot.contains(e.relatedTarget)) return;
      if (focusedCard === b) {
        stopCardTrailer();
        focusedCard = null;
        focusedCardMeta = null;
        clearTimeout(heroTimer);
      }
      M.layout(document.getElementById('main'), function () {
        slot.classList.remove('is-focused');
        status.hidden = true;
        status.textContent = '';
      });
    });
    return slot;
  }
  // The red line under a poster: how far the viewer got, wherever that title is listed.
  var lineCache = null;
  function seenLine(meta) {
    if (!lineCache) {
      lineCache = Object.create(null);
      Object.keys(history).forEach(function (k) {
        var h = history[k];
        if (!h || !h.meta || !(h.time > 0) || !(h.duration > 0) || h.time >= h.duration * 0.9) return;
        var key = C.key(h.meta);
        if (!lineCache[key] || h.at > lineCache[key].at) lineCache[key] = h;
      });
    }
    return lineCache[C.key(meta)];
  }
  function catalogVisible(catalog) {
    return (
      !!catalog &&
      !['id', 'name'].some(function (field) {
        return (
          String(catalog[field] || '')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '') === 'publicdomainmovies'
        );
      })
    );
  }
  function rowTitle(row) {
    if (row.sample) return 'Upoznaj svoj player';
    var c = row.catalog,
      name = c.name || c.id,
      type = c.type === 'movie' ? 'Filmovi' : c.type === 'series' ? 'Serije' : c.type;
    if (row.addon.url === C.DEFAULT_ADDON) {
      if (c.id === 'week') return c.type === 'movie' ? 'Trending filmovi ovaj tjedan' : 'Trending serije ovaj tjedan';
      if (c.id === 'upcoming') return 'Uskoro u kinima';
      name = { top: 'Popularno', year: 'Novo', imdbRating: 'Visoko ocijenjeno' }[c.id] || name;
    }
    return type + ' · ' + name + (row.extra.genre ? ' · ' + row.extra.genre : '');
  }
  function barBottom() {
    var nav = app.querySelector('.topbar');
    if (!nav) return 0;
    var r = nav.getBoundingClientRect();
    return r.height > window.innerHeight * 0.6 ? 0 : Math.max(0, r.bottom);
  }
  // Arrows at both ends of a row of frames for a mouse, whose wheel only scrolls down. Not buttons, so the remote never lands on them.
  function railArrows(section, rail) {
    [-1, 1].forEach(function (dir) {
      var arrow = el('div', 'rail-arrow ' + (dir < 0 ? 'is-prev' : 'is-next'));
      arrow.setAttribute('aria-hidden', 'true');
      arrow.addEventListener('click', function () {
        rail.scrollBy({ left: dir * rail.clientWidth * 0.9, behavior: 'smooth' });
      });
      append(section, arrow);
    });
    // an arrow shows only where there is more to see: none back at the start, none at the end or when the row fits
    function ends() {
      var max = rail.scrollWidth - rail.clientWidth;
      section.classList.toggle('at-start', rail.scrollLeft <= 4);
      section.classList.toggle('at-end', rail.scrollLeft >= max - 4);
    }
    rail.addEventListener('scroll', ends, { passive: true });
    section.addEventListener('mouseenter', ends);
  }
  function phoneRails() {
    return !!(window.matchMedia && window.matchMedia('(max-width:600px)').matches);
  }
  function shelf(row, id, wide) {
    var section = el('section', 'shelf is-lazy'),
      loadStarted = false,
      head = el('div', 'shelf-head'),
      cols = row.cols || (phoneRails() ? 10 : 7),
      step = wide ? 20 : cols * 2,
      rail = el('div', wide ? 'rail wide' : 'rail grid'),
      shown = row.all ? 48 : (wide ? 20 : cols) - 1 - (row.onRemove ? 1 : 0),
      mounted = false,
      savedLeft = 0,
      removing = false;
    append(head, el('h2', '', row.title || rowTitle(row)));
    append(section, head, rail);
    rail.dataset.rail = id;
    if (wide) railArrows(section, rail);
    if (row.kid) section.dataset.kid = row.kid;
    function fill() {
      var previous = rail.scrollLeft,
        keepDone = row.keepDone || state.page === 'kids' || state.page === 'saved' || state.page === 'search',
        items = (row.items || []).filter(function (meta) {
          return (
            (!row._filterOpinions || experience.rating(meta) !== -1) &&
            (keepDone || !isDone(meta)) &&
            (row.keepDone || !toonFree() || !isToon(meta)) &&
            (!kidsOnly() || kidSafe(meta)) &&
            (!row._owner || row._owner[C.key(meta)] == null || row._owner[C.key(meta)] === row._rank)
          );
        });
      rail.textContent = '';
      items.slice(0, shown).forEach(function (meta, i) {
        var slot = card(meta, id + '-' + i, row.progress && row.progress[C.key(meta)], wide);
        // Edit mode ("Uredi"): pressing a title removes it from the row instead of opening it.
        if (removing)
          slot.addEventListener(
            'click',
            function (event) {
              event.stopPropagation();
              event.preventDefault();
              row.onRemove(meta);
              row.items = row.items.filter(function (m) {
                return C.key(m) !== C.key(meta);
              });
              if (!row.items.length) {
                render();
                return;
              }
              fill();
              imageLoader.refresh();
              focus(
                rail.querySelector(
                  '[data-focus="' + id + '-' + Math.min(i, Math.min(shown, row.items.length) - 1) + '"]'
                ) || rail.querySelector('button')
              );
            },
            true
          );
        append(rail, slot);
      });
      if (!items.length && row._load && !row.loaded) {
        if (wide && !row.error) {
          for (var g = 0; g < 6; g++) append(rail, el('div', 'card-slot is-ghost'));
        } else {
          var retry = button(
            row.error ? 'Ponovi' : 'Učitavam…',
            function () {
              loadStarted = false;
              load();
            },
            'more-card',
            id + '-load'
          );
          retry.disabled = !row.error;
          append(rail, retry);
        }
      } // a row still loading shows grey frames of its own size, so nothing jumps when the pictures come
      if (shown < items.length)
        append(
          rail,
          button(
            'Još',
            function () {
              var first = shown;
              shown += step;
              fill();
              focus(rail.querySelector('[data-focus="' + id + '-' + first + '"]'));
            },
            'more-card',
            id + '-more'
          )
        );
      else if (row.canMore) {
        var more = button(
          'Učitaj još',
          function () {
            (row._more || loadMore)(
              row,
              function () {
                shown = Math.min(row.items.length, shown + step);
                fill();
              },
              more
            );
          },
          'more-card',
          id + '-more'
        );
        append(rail, more);
      }
      if (row.onRemove && items.length) {
        var edit = button(
          removing ? 'Gotovo' : 'Uredi',
          function () {
            removing = !removing;
            rail.classList.toggle('is-removing', removing);
            fill();
            imageLoader.refresh();
            focus(rail.querySelector('[data-focus="' + id + '-edit"]'));
            if (removing) toast('Odaberi naslov koji želiš maknuti');
          },
          'more-card',
          id + '-edit'
        );
        append(rail, edit);
      }
      rail.dataset.shown = String(shown);
      rail.scrollLeft = previous;
      section.hidden = !items.length && (row.loaded || !row._load);
    }
    function load() {
      if (loadStarted || !row._load) return;
      loadStarted = true;
      row.error = '';
      row._load().then(
        function () {
          if (mounted && section.isConnected) {
            var loadingFocus = document.activeElement === rail.querySelector('[data-focus="' + id + '-load"]');
            if (!loadingFocus && section.contains(document.activeElement) && row.items && row.items.length) {
              discoveryPending = true;
              return;
            } // Ponovi has focus: the titles it asked for are drawn at once
            fill();
            imageLoader.refresh();
            if (loadingFocus) focus(rail.querySelector('button'));
          }
        },
        function (error) {
          if (N.isCanceled(error)) {
            loadStarted = false;
            return;
          }
          row.error = error.message;
          if (mounted && section.isConnected) fill();
        }
      );
    }
    section._lumaMount = function () {
      if (mounted) return;
      mounted = true;
      shown = Math.max(shown, Number(rail.dataset.restoreCount) || 0);
      section.classList.remove('is-lazy');
      rail.style.minHeight = '';
      fill();
      rail.scrollLeft = Number(rail.dataset.restoreLeft) || savedLeft;
      load();
      if (row._enrich) row._enrich();
    };
    section._lumaUnmount = function () {
      if (!mounted || section.contains(document.activeElement) || section.querySelector('.card-preview')) return;
      savedLeft = rail.scrollLeft;
      rail.dataset.restoreLeft = String(savedLeft);
      rail.style.minHeight = rail.offsetHeight + 'px';
      rail.textContent = '';
      mounted = false;
      section.classList.add('is-lazy');
    };
    return section;
  }
  function mountShelves(root, reset) {
    var main = document.getElementById('main');
    if (!main || !root) return;
    if (reset || shelfObserverRoot !== main) {
      if (shelfObserver) shelfObserver.disconnect();
      shelfObserver = null;
      shelfObserverRoot = main;
    }
    if (!window.IntersectionObserver) {
      root.querySelectorAll('.shelf').forEach(function (n) {
        var r = n.getBoundingClientRect();
        if (r.bottom > 0 && r.top < window.innerHeight + 80) n._lumaMount();
        else n._lumaUnmount();
      });
      return;
    }
    if (!shelfObserver)
      shelfObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.target.isConnected) return;
            if (entry.isIntersecting) entry.target._lumaMount();
            else entry.target._lumaUnmount();
          });
        },
        { root: main, rootMargin: '80px 0px', threshold: 0 }
      );
    root.querySelectorAll('.shelf').forEach(function (n) {
      if (!n._lumaObserved) {
        n._lumaObserved = true;
        shelfObserver.observe(n);
      }
    });
  }
  // The catalogue reads two TMDB pages (40 titles) per request and drops those without a poster or IMDb id, so fewer may come back:
  // the next request starts after both pages, never on the same page again (that returned nothing new and ended the row early).
  function nextSkip(skip, got, extra) {
    return extra && extra.search ? skip + got : Math.max(skip + got, (Math.floor(skip / 20) + 2) * 20);
  }
  function loadMore(row, fill, buttonEl) {
    if (row.loading) return;
    row.loading = true;
    buttonEl.textContent = 'Učitavam…';
    buttonEl.disabled = true;
    var extra = Object.assign({}, row.extra, { skip: row.skip });
    json(C.resourceURL(row.addon.url, 'catalog', row.catalog.type, row.catalog.id, extra))
      .then(function (data) {
        var raw = Array.isArray(data.metas) ? data.metas : [];
        var next = catalogMetas(raw, row.addon.url);
        row.skip = nextSkip(row.skip, raw.length, row.extra);
        var seen = Object.create(null);
        row.items.forEach(function (m) {
          seen[C.key(m)] = true;
        });
        next = next.filter(function (m) {
          return !seen[C.key(m)];
        });
        row.items = row.items.concat(next).slice(0, 300);
        row.canMore = raw.length > 0 && next.length > 0 && row.items.length < 300;
        row.loading = false;
        var id = buttonEl.dataset.focus,
          stayed =
            !state.layers.length && (document.activeElement === buttonEl || document.activeElement === document.body),
          rail = buttonEl.parentNode,
          here = document.activeElement,
          hereKey = rail && rail.contains(here) && here !== buttonEl ? here.dataset.focus : '';
        fill();
        if (hereKey && !here.isConnected) {
          var back = app.querySelector('[data-focus="' + hereKey + '"]');
          if (back) focus(back);
        }
        var fresh = app.querySelector('[data-focus="' + id + '"]');
        if (stayed)
          focus(
            /* only if the viewer is still waiting on the button */ fresh ||
              document.querySelector('[data-focus="' + id.replace('-more', '-' + (row.items.length - 1)) + '"]')
          );
        if (!next.length) toast('Nema više naslova u ovom redu');
      })
      .catch(function (e) {
        row.loading = false;
        buttonEl.disabled = false;
        buttonEl.textContent = 'Pokušaj opet';
        toast(e.message);
      });
  }
  function createHero() {
    var h = el('section', 'hero'),
      preview = el('div', 'hero-preview');
    h.id = 'hero';
    h.dataset.focus = 'hero-banner';
    h.tabIndex = 0;
    h.setAttribute('role', 'region');
    preview.hidden = true;
    append(h, el('div', 'hero-art'), preview, el('div', 'hero-shade'), el('div', 'hero-copy'));
    h.addEventListener('focusout', function () {
      setTimeout(function () {
        if (document.getElementById('hero') === h && !h.contains(document.activeElement)) stopHeroTrailer();
      }, 0);
    });
    h.addEventListener('mouseenter', function () {
      if (!state.layers.length && !state.player && state.ready && !h.contains(document.activeElement)) focus(h);
    });
    h.addEventListener('mouseleave', function () {
      if (document.activeElement === h) h.blur();
    });
    return h;
  }
  function paintHero(hero) {
    if (!hero || hero.closest('.is-editing')) return;
    var value = hero._lumaArtwork;
    M.background(hero, value ? 'url(' + JSON.stringify(N.imageURL(value, 'hero', networkPolicy().slow)) + ')' : '');
  }
  // A title is shown as the film's own logo artwork when the catalogue has one, the way it appears on its poster; the plain name stays
  // as the fallback and as the image's text. Weak TVs and slow connections keep the text (the artwork can weigh up to 1 MB).
  function titleNode(meta) {
    var h = el('h1', '', meta.name);
    if (M.lite || networkPolicy().slow || !meta.logo) return h;
    var img = new Image();
    img.className = 'title-logo';
    img.alt = meta.name;
    img.decoding = 'async';
    img.onload = function () {
      if (img.naturalWidth < 80 || !h.isConnected) return;
      h.textContent = '';
      h.classList.add('has-logo');
      h.appendChild(img);
    };
    img.src = meta.logo;
    return h;
  }
  function updateHero(meta) {
    stopHeroTrailer();
    var hero = document.getElementById('hero');
    if (!hero) return;
    state.hero = meta;
    hero.setAttribute('aria-label', meta.name);
    var focused = hero.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
    hero._lumaArtwork = meta.background || meta.poster;
    paintHero(hero);
    var copy = hero.querySelector('.hero-copy');
    copy.textContent = '';
    var heroText = el('p', 'hero-description');
    describe(heroText, meta, meta.description || '');
    append(copy, titleNode(meta), metaLine(meta), heroText);
    function activate(fn) {
      return function () {
        if (heroTrailerBlocked && heroTrailer) {
          heroTrailer.play();
          return;
        }
        fn();
      };
    }
    var acts = el('div', 'actions hero-actions');
    append(
      acts,
      action(
        config.oneClick
          ? latestProgress(meta)
            ? 'Nastavi'
            : 'Reproduciraj'
          : meta.type === 'series'
            ? 'Odaberi epizodu'
            : 'Prikaži izvore',
        'play',
        activate(function () {
          openDetails(meta, true);
        }),
        'primary',
        'hero-play'
      ),
      action(
        'Više informacija',
        'info',
        activate(function () {
          openDetails(meta);
        }),
        'quiet',
        'hero-detail'
      )
    );
    append(copy, acts);
    var status = el('p', 'hero-preview-status');
    status.hidden = true;
    status.setAttribute('role', 'status');
    append(copy, status);
    M.enter(copy, { y: 8, duration: 0.28 });
    if (focused) focus(hero.querySelector('[data-focus="' + focused + '"]'));
  }
  function cardTrailerStatus(text) {
    var status = focusedCard && focusedCard.querySelector('.card-preview-status');
    if (status) {
      status.textContent = text || '';
      status.hidden = !text;
    }
  }
  function stopCardTrailer() {
    trailerScheduler.stop();
    cardTrailer = null;
    cardTrailerKey = '';
    cardTrailerBlocked = false;
    cardTrailerStatus('');
  }
  function cardPreviewVisible() {
    var art = focusedCard && focusedCard.querySelector('.card-art');
    if (!art || !focusedCard.isConnected) return false;
    var rect = art.getBoundingClientRect(),
      top = barBottom();
    return T.visibleEnough(
      {
        left: rect.left,
        right: rect.right,
        top: rect.top - top,
        bottom: rect.bottom - top,
        width: rect.width,
        height: rect.height
      },
      window.innerWidth,
      window.innerHeight - top
    );
  }
  // A phone or tablet has no focus to rest on: the first title would start a full-screen trailer with sound. The Android TV app is never one.
  function touchScreen() {
    return (
      !/LumaAndroidTV/.test(navigator.userAgent) &&
      !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    );
  }
  function trailerAllowed(meta) {
    if (
      !config.autoTrailers ||
      touchScreen() ||
      document.hidden ||
      state.layers.length ||
      state.player ||
      !state.ready ||
      meta._sample ||
      !focusedCardMeta ||
      C.key(meta) !== C.key(focusedCardMeta) ||
      !cardPreviewVisible()
    )
      return false;
    return focusedCard.parentElement.contains(document.activeElement);
  }
  function startCardTrailer(meta, items) {
    if (!trailerAllowed(meta)) return { destroy: function () {} };
    var card = focusedCard,
      slot = card.parentElement,
      panel = el('div', 'card-preview'),
      mount = el('div', 'trailer-media'),
      handle = null,
      finished = false;
    append(panel, mount);
    append(slot, panel);
    slot.classList.add('has-card-trailer');
    M.enter(panel, { y: 0, duration: 0.24 });
    function restorePoster() {
      var shown = panel.isConnected;
      panel.remove();
      slot.classList.remove('has-card-trailer', 'is-trailer-playing');
      Array.prototype.forEach.call(card.querySelectorAll('.card-title,.card-sub'), function (n) {
        n.removeAttribute('aria-hidden');
      });
      if (shown) M.enter(card.querySelector('.card-art'), { y: 0, duration: 0.2 });
    }
    handle = T.createPlayer({
      mount: mount,
      items: items,
      title: meta.name,
      slow: networkPolicy().slow,
      muted: false,
      preview: true,
      onState: function (view) {
        if (focusedCard !== card || !card.isConnected) return;
        cardTrailerBlocked = view.state === 'blocked';
        cardTrailerStatus(cardTrailerBlocked ? 'OK za trailer sa zvukom' : '');
        if (view.state === 'playing') {
          slot.classList.add('is-trailer-playing');
          Array.prototype.forEach.call(card.querySelectorAll('.card-title,.card-sub'), function (n) {
            n.setAttribute('aria-hidden', 'true');
          });
        }
        if (view.state === 'unavailable' || view.state === 'ended') {
          finished = true;
          restorePoster();
          if (handle) {
            handle.destroy();
            cardTrailer = null;
          }
          cardTrailerBlocked = false;
        }
      }
    });
    if (finished) {
      handle.destroy();
      restorePoster();
    } else cardTrailer = handle;
    return {
      destroy: function () {
        handle.destroy();
        restorePoster();
      }
    };
  }
  function stopHeroTrailer() {
    heroTrailerScheduler.stop();
    heroTrailer = null;
    heroTrailerKey = '';
    heroTrailerBlocked = false;
    var hero = document.getElementById('hero');
    if (!hero) return;
    M.heroPlayback(hero, false);
    var panel = hero.querySelector('.hero-preview'),
      status = hero.querySelector('.hero-preview-status');
    if (panel) {
      panel.hidden = true;
      panel.textContent = '';
    }
    if (status) {
      status.hidden = true;
      status.textContent = '';
    }
  }
  function heroTrailerFull() {
    var hero = document.getElementById('hero');
    return !!hero && hero.classList.contains('hero-trailer-full');
  }
  function stopPreviews() {
    stopCardTrailer();
    stopHeroTrailer();
  }
  function heroVisible() {
    var hero = document.getElementById('hero');
    if (!hero) return false;
    var panel = hero.querySelector('.hero-preview'),
      media = panel && !panel.hidden && panel.querySelector('.trailer-media'),
      rect = (media || hero).getBoundingClientRect(),
      top = barBottom();
    return T.visibleEnough(
      {
        left: rect.left,
        right: rect.right,
        top: rect.top - top,
        bottom: rect.bottom - top,
        width: rect.width,
        height: rect.height
      },
      window.innerWidth,
      window.innerHeight - top
    );
  }
  function heroFocused(meta) {
    var hero = document.getElementById('hero');
    return !!(
      config.autoTrailers &&
      !touchScreen() &&
      state.ready &&
      !document.hidden &&
      !state.layers.length &&
      !state.player &&
      hero &&
      state.hero &&
      !meta._sample &&
      C.key(meta) === C.key(state.hero) &&
      hero.contains(document.activeElement)
    );
  }
  function heroTrailerAllowed(meta) {
    return heroFocused(meta) && heroVisible();
  }
  function queueHeroTrailer() {
    if (!state.hero || !heroFocused(state.hero) || heroTrailerKey === C.key(state.hero)) return;
    stopCardTrailer();
    heroTrailerKey = C.key(state.hero);
    heroTrailerScheduler.select(state.hero);
  }
  function startHeroTrailer(meta, items) {
    if (!heroTrailerAllowed(meta)) return { destroy: function () {} };
    var hero = document.getElementById('hero'),
      panel = hero.querySelector('.hero-preview'),
      status = hero.querySelector('.hero-preview-status'),
      mount = el('div', 'trailer-media'),
      handle = null,
      finished = false;
    panel.hidden = false;
    panel.textContent = '';
    append(panel, mount);
    function restore() {
      panel.hidden = true;
      panel.textContent = '';
      M.heroPlayback(hero, false);
    }
    handle = T.createPlayer({
      mount: mount,
      items: items,
      title: meta.name,
      slow: networkPolicy().slow,
      muted: false,
      preview: true,
      allowed: function () {
        return heroTrailerAllowed(meta);
      },
      onState: function (view) {
        if (!hero.isConnected) return;
        heroTrailerBlocked = view.state === 'blocked';
        status.textContent = heroTrailerBlocked ? 'OK za trailer sa zvukom' : '';
        status.hidden = !heroTrailerBlocked;
        if (view.state === 'playing') M.heroPlayback(hero, true);
        if (view.state === 'unavailable' || view.state === 'ended') {
          finished = true;
          restore();
          heroTrailerBlocked = false;
          if (handle) {
            handle.destroy();
            heroTrailer = null;
          }
        }
      }
    });
    if (finished) {
      handle.destroy();
      restore();
    } else heroTrailer = handle;
    return {
      destroy: function () {
        handle.destroy();
        restore();
      }
    };
  }
  function openTrailer(meta) {
    var layer = pushLayer('trailer-layer', 'Trailer · ' + meta.name),
      mount = el('div', 'trailer-media'),
      controls = el('div', 'actions'),
      status = el('p', 'trailer-status', 'Tražim trailer…'),
      handle = null,
      closed = false;
    var wrap = el('div', 'trailer-view'),
      play = button(
        'Pokreni trailer',
        function () {
          if (handle) handle.toggle();
        },
        'primary',
        'trailer-play'
      ),
      sound = button(
        'Isključi zvuk',
        function () {
          if (handle) handle.sound();
        },
        'quiet',
        'trailer-sound'
      );
    play.disabled = true;
    sound.disabled = true;
    append(controls, play, sound);
    append(wrap, mount, controls, status);
    append(layer.body, wrap);
    layer.cleanup = function () {
      closed = true;
      if (handle) handle.destroy();
    };
    layer.trailer = function () {
      return handle;
    };
    trailerResolver
      .resolve(meta)
      .then(function (items) {
        if (closed) return;
        if (!items.length) {
          status.textContent = 'Povezani dodaci nemaju trailer za ovaj naslov';
          return;
        }
        play.disabled = false;
        sound.disabled = false;
        handle = T.createPlayer({
          mount: mount,
          items: items,
          title: meta.name,
          slow: networkPolicy().slow,
          muted: false,
          onState: function (view) {
            status.textContent = ['playing', 'paused', 'ended'].indexOf(view.state) >= 0 ? '' : view.message;
            play.textContent = view.state === 'playing' ? 'Pauza' : 'Pokreni trailer';
            sound.textContent = view.muted ? 'Uključi zvuk' : 'Isključi zvuk';
            if (view.state === 'unavailable') {
              play.disabled = true;
              sound.disabled = true;
              focus(layer.node.querySelector('button'));
            }
          }
        });
        focus(play);
      })
      .catch(function () {
        if (!closed) status.textContent = 'Trailer trenutačno nije dostupan. Vrati se i pokušaj ponovno.';
      });
  }
  // "Kino najave": trailers of this year's films one after another, like before a film in a cinema. OK opens the film on screen,
  // right and left step through them, and a trailer that ends or cannot play moves on by itself.
  function openPreviews() {
    var layer = pushLayer('previews', 'Kino najave'),
      mount = el('div', 'trailer-media'),
      info = el('div', 'previews-info'),
      count = el('p', 'previews-count', 'Tražim najave…'),
      name = el('h1', ''),
      sub = el('p', 'note', ''),
      open = button(
        'Otvori film',
        function () {
          if (!list[at]) return;
          if (handle) handle.pause();
          openDetails(list[at]);
        },
        'primary',
        'previews-open'
      ),
      handle = null,
      closed = false,
      list = [],
      at = -1,
      turn = 0,
      misses = 0,
      year = new Date().getFullYear();
    open.disabled = true;
    append(
      info,
      count,
      name,
      sub,
      append(el('div', 'actions'), open, el('span', 'previews-hint', 'Desno je sljedeća najava, lijevo prethodna'))
    );
    append(layer.body, append(el('div', 'previews-view'), mount, info));
    layer.cleanup = function () {
      closed = true;
      if (handle) handle.destroy();
    };
    layer.trailer = function () {
      return handle;
    };
    layer.refresh = function () {
      if (handle) handle.play();
    };
    layer.key = function (code) {
      if (code !== 37 && code !== 39) return false;
      if (list.length > 1) show(at + (code === 39 ? 1 : -1), code === 39 ? 1 : -1);
      return true;
    };
    // dir: which way to keep going when this film has no playable trailer
    function show(next, dir) {
      var mine = ++turn,
        film;
      at = (next + list.length) % list.length;
      film = list[at];
      if (handle) {
        handle.destroy();
        handle = null;
      }
      mount.textContent = '';
      count.textContent = 'Najava ' + (at + 1) + ' od ' + list.length;
      name.textContent = film.name;
      sub.textContent = [film.releaseInfo, film.runtime, (film.genres || []).slice(0, 2).map(R.genreLabel).join(' / ')]
        .filter(Boolean)
        .join(' · ');
      function skip() {
        if (closed || mine !== turn) return;
        if (++misses >= list.length) {
          count.textContent = 'Najave trenutačno nisu dostupne';
          return;
        }
        show(at + dir, dir);
      }
      trailerResolver.resolve(film).then(function (items) {
        if (closed || mine !== turn) return;
        if (!items.length) {
          skip();
          return;
        }
        handle = T.createPlayer({
          mount: mount,
          items: items,
          title: film.name,
          slow: networkPolicy().slow,
          muted: false,
          onState: function (view) {
            if (closed || mine !== turn) return;
            if (view.state === 'playing') misses = 0;
            if (view.state === 'blocked') count.textContent = 'Pritisni tipku za reprodukciju na daljinskom';
            if (view.state === 'ended') {
              show(at + 1, 1);
            } else if (view.state === 'unavailable') skip();
          }
        });
      }, skip);
    }
    Promise.all(
      [year, year - 1].map(function (y) {
        return json(C.resourceURL(C.DEFAULT_ADDON, 'catalog', 'movie', 'year', { genre: String(y) }), { priority: 1 })
          .then(function (data) {
            return catalogMetas(data.metas, C.DEFAULT_ADDON);
          })
          .catch(function () {
            return [];
          });
      })
    ).then(function (lists) {
      if (closed) return;
      var seen = Object.create(null);
      list = lists[0]
        .concat(lists[1])
        .filter(function (m) {
          var key = C.key(m);
          if (seen[key] || !m.poster || isToon(m) || isDone(m) || experience.rating(m) === -1) return false;
          seen[key] = true;
          return true;
        })
        .slice(0, 30);
      if (!list.length) {
        count.textContent = 'Nema novih filmova za najave';
        return;
      }
      open.disabled = false;
      focus(open);
      show(0, 1);
    });
  }
  // Moving along the navigation opens each page without a press. A short rest keeps pages the focus only passes over from being built.
  var navTimer;
  // OK on a menu item goes into its page, so the remote is already where the titles are.
  function enterPage(page) {
    if (state.page !== page) setPage(page);
    if (!touchScreen()) initialFocus(document.getElementById('main'));
  }
  function openOnFocus(page) {
    clearTimeout(navTimer);
    if (state.page === page || touchScreen()) return;
    navTimer = setTimeout(function () {
      var at = document.activeElement;
      if (at && at.dataset.focus === 'nav-' + page && state.page !== page && !state.layers.length) setPage(page);
    }, 280);
  }
  var NAV_ICONS = {
    'nav-home': 'home',
    'nav-movie': 'film',
    'nav-series': 'tv',
    'nav-documentary': 'explore',
    'nav-kids': 'face',
    'nav-saved': 'bookmark',
    'nav-surprise': 'sparkle',
    'nav-search': 'search',
    'account-open': 'plus'
  };
  function renderNav() {
    var header = el('header', 'topbar'),
      nav = el('nav', 'nav');
    nav.setAttribute('aria-label', 'Glavni izbornik');
    append(header, brandMark());
    var kid = kidsOnly();
    [
      ['home', 'Početna'],
      ['movie', 'Filmovi'],
      ['series', 'Serije'],
      ['documentary', 'Dokumentarci'],
      ['kids', 'Djeca'],
      ['saved', 'Moja lista']
    ]
      .filter(function (pair) {
        return !kid || pair[0] === 'kids' || pair[0] === 'saved';
      })
      .forEach(function (pair) {
        var b = button(
          pair[1],
          function () {
            enterPage(pair[0]);
          },
          '',
          'nav-' + pair[0]
        );
        b.addEventListener('focus', function () {
          openOnFocus(pair[0]);
        });
        if (state.page === pair[0]) b.setAttribute('aria-current', 'page');
        if (pair[0] === 'kids') {
          b.textContent = '';
          b.setAttribute('aria-label', pair[1]);
          b.classList.add('kids-nav');
          pair[1].split('').forEach(function (letter) {
            append(b, el('span', '', letter));
          });
        }
        append(nav, b);
      });
    append(
      nav,
      el('span', 'spacer'),
      button(kid ? 'Iznenadi me' : 'Predloži mi', kid ? surprise : openMood, '', 'nav-surprise')
    );
    [
      ['search', 'Traži'],
      ['settings', 'Postavke']
    ].forEach(function (pair) {
      var locked = kid && pair[0] === 'settings',
        b = button(
          pair[1],
          function () {
            if (locked)
              askPin(function () {
                state.unlocked = true;
                setPage('settings');
              });
            else enterPage(pair[0]);
          },
          '',
          'nav-' + pair[0]
        );
      if (!locked)
        b.addEventListener('focus', function () {
          openOnFocus(pair[0]);
        });
      if (pair[0] === 'search') b.insertBefore(icon('search'), b.firstChild);
      if (pair[0] === 'settings') {
        b.textContent = '';
        b.setAttribute('aria-label', pair[1]);
        append(b, icon('gear', 'nav-gear'), el('span', 'nav-label', pair[1]));
      }
      if (state.page === pair[0]) b.setAttribute('aria-current', 'page');
      append(nav, b);
    });
    if (!hasSources() && !kid) append(nav, button('Poveži TorBox', openSetup, 'account-nav', 'account-open'));
    var who = button(
      '',
      function () {
        if (kidsOnly()) askPin(openProfiles);
        else openProfiles();
      },
      'account-nav avatar',
      'profile-open'
    );
    wear(who, look(profile()));
    who.setAttribute('aria-label', 'Profil: ' + profileName(profile()));
    append(nav, who);
    // On TV and desktop the bar is a rail down the left edge: every item is an icon, with its name shown while the rail has focus.
    nav.querySelectorAll('button[data-focus]').forEach(function (b) {
      var name = NAV_ICONS[b.dataset.focus];
      if (!name || b.querySelector('.nav-label')) return;
      var label = el('span', 'nav-label');
      Array.prototype.slice.call(b.childNodes).forEach(function (c) {
        if (c.nodeName.toLowerCase() === 'svg') b.removeChild(c);
        else append(label, c);
      });
      append(b, icon(name, 'nav-icon'), label);
    });
    append(header, nav);
    // Phones get an app-style tab bar (styles.css shows it under 600px only, so the TV never sees or focuses it).
    if (!kid) {
      var tabs = el('nav', 'tabbar');
      tabs.setAttribute('aria-label', 'Kartice');
      header.classList.add('has-tabs');
      [
        ['home', 'Početna', 'home'],
        ['movie', 'Filmovi', 'film'],
        ['series', 'Serije', 'tv'],
        ['search', 'Traži', 'search'],
        ['saved', 'Moja lista', 'bookmark']
      ].forEach(function (t) {
        var b = button(
          '',
          function () {
            setPage(t[0]);
          },
          'tab'
        );
        append(b, icon(t[2]), el('span', '', t[1]));
        if (state.page === t[0]) b.setAttribute('aria-current', 'page');
        append(tabs, b);
      });
      append(header, tabs);
      // ...and the smaller sections as chips under the bar, so the bar itself holds only the logo, Postavke and the profile.
      var chips = el('div', 'phone-chips');
      [
        ['documentary', 'Dokumentarci'],
        ['kids', 'Djeca']
      ].forEach(function (c) {
        var b = button(
          c[1],
          function () {
            setPage(c[0]);
          },
          'chip'
        );
        if (state.page === c[0]) b.setAttribute('aria-current', 'page');
        append(chips, b);
      });
      append(chips, button('Predloži mi', openMood, 'chip'));
      append(header, chips);
    }
    return header;
  }
  // Secondary profiles are saved to LUMA's own database, so a profile can be continued on another device by entering its six-digit
  // code. Each saved profile carries a secret of its own, kept in this device's settings, that is needed to change it.
  // The main profile is not saved there: it stays on this device.
  // The last device to save wins; a device with unsaved changes saves before it reads.
  var pushTimer = null,
    pushing = false;
  function signedIn() {
    return !!(config.account && config.account.id && config.account.session);
  }
  function syncable(p) {
    return !!p && signedIn();
  }
  function keyFor(p, name) {
    return p.id === 'main' ? name : name + ':' + p.id;
  }
  // A main profile nobody has used yet: not saved, so a new device can take the account's first profile into it.
  function untouched(p) {
    return (
      p.id === 'main' &&
      !p.cloud &&
      !p.name &&
      p.avatar == null &&
      !Object.keys(store.read('history', {}) || {}).length &&
      !store.read('bookmarks', []).length
    );
  }
  // Saved and uploaded titles keep no episode list: details and play always fetch the full title, and a series' list is tens of KB.
  function slimMeta(m) {
    return m && m.videos && m.videos.length ? Object.assign({}, m, { videos: [] }) : m;
  }
  function slimHistory(h) {
    var out = {};
    Object.keys(h || {}).forEach(function (k) {
      var e = h[k];
      out[k] = e && e.meta ? Object.assign({}, e, { meta: slimMeta(e.meta) }) : e;
    });
    return out;
  }
  // Another device saved this profile since this one last read it: its history, list and seen marks are merged in before pushing again.
  function mergeRemote(p, row) {
    var d = row.data || {},
      active = profile() === p,
      hk = keyFor(p, 'history'),
      bk = keyFor(p, 'bookmarks'),
      sk = keyFor(p, 'seen');
    var local = active ? history : store.read(hk, {}) || {},
      remote = d.history && typeof d.history === 'object' && !Array.isArray(d.history) ? d.history : {};
    Object.keys(remote).forEach(function (k) {
      var r = remote[k],
        l = local[k];
      if (r && (!l || (Number(r.at) || 0) > (Number(l.at) || 0))) local[k] = r;
    });
    store.write(hk, local);
    var list = active ? bookmarks : store.read(bk, []) || [];
    (Array.isArray(d.bookmarks) ? d.bookmarks : []).forEach(function (m) {
      if (
        m &&
        !list.some(function (x) {
          return C.key(x) === C.key(m);
        })
      )
        list.push(m);
    });
    store.write(bk, list.slice(0, 150));
    if (d.seen && typeof d.seen === 'object' && !Array.isArray(d.seen))
      store.write(sk, Object.assign({}, d.seen, store.read(sk, {}) || {}));
  }
  var staleTries = 0;
  function pushProfile(other, done) {
    var active = !other || typeof other !== 'object' || other === profile(),
      p = active ? profile() : other;
    done = typeof done === 'function' ? done : function () {};
    if (active) {
      clearTimeout(pushTimer);
      pushTimer = null;
    } // a timer may hand it a number
    if (pushing && !active) {
      setTimeout(function () {
        pushProfile(p, done);
      }, 2000);
      return;
    }
    if (!syncable(p) || pushing || untouched(p)) {
      done();
      return;
    }
    pushing = true;
    delete p.dirty;
    if (active) keepPrefs();
    if (!config.device) {
      config.device = Math.random().toString(36).slice(2, 12);
      store.write('settings', config);
    } // this device's tag, so a retried create finds its own row
    var body = {
      action: p.cloud ? 'push' : 'create',
      avatar: avatarIndex(p),
      data: {
        client: config.device + ':' + p.id,
        name: p.name || '',
        duck: D.clean(p.duck),
        own: !!p.own,
        kids: !!p.kids,
        pin: (p.kids && config.pin) || undefined,
        seen: store.read('seen' + (p.id === 'main' ? '' : ':' + p.id), {}),
        prefs: p.prefs,
        bookmarks: (active ? bookmarks : store.read(keyFor(p, 'bookmarks'), []) || []).slice(0, 150).map(slimMeta),
        history: slimHistory(active ? history : store.read(keyFor(p, 'history'), {}) || {}),
        experience: store.read('experience:' + scopeOf(p.id), {})
      }
    };
    if (p.cloud) {
      body.id = p.cloud.id;
      body.at = p.cloud.at;
    } // the server refuses (409) a push over a newer save
    var again = false,
      stale = false,
      acct = config.account.id;
    cloud(body, p)
      .then(
        function (row) {
          staleTries = 0;
          p.cloud = { id: row.id, at: row.updated_at, account: acct };
        },
        function (error) {
          p.dirty = true;
          if (error && error.code === 409 && p.cloud && staleTries < 3) {
            staleTries++;
            stale = true;
            return;
          }
          if (error && error.code === 404 && p.cloud) {
            if (removedElsewhere(p)) return;
            delete p.cloud;
            again = true;
          }
        }
      ) // 404: the saved profile no longer exists, so it is made again; any other failure waits for the next change or start
      .then(fin, fin);
    function fin() {
      pushing = false;
      store.write('settings', config);
      if (stale) {
        cloud({ action: 'pull', id: p.cloud.id }, p).then(
          function (row) {
            mergeRemote(p, row);
            p.cloud.at = row.updated_at;
            p.dirty = true;
            store.write('settings', config);
            pushProfile(p, done);
          },
          function () {
            done();
          }
        );
        return;
      }
      if (again && profile() === p) touchProfile();
      done();
    }
  }
  // Every profile here that the account lacks, or that changed here, goes up one at a time: one made on the TV shows on the phone without being opened on the TV first.
  function pushAll() {
    var list = config.profiles.filter(function (p) {
      return syncable(p) && !untouched(p) && (!p.cloud || p.dirty);
    });
    (function next() {
      var p = list.shift();
      if (p) pushProfile(p, next);
    })();
  }
  function touchProfile() {
    var p = profile();
    p.dirty = true;
    store.write('settings', config);
    if (syncable(p) && !pushTimer) pushTimer = setTimeout(pushProfile, state.player ? 60000 : 6000);
  }
  function applyProfile(p, row) {
    var d = row.data || {};
    store.write(keyFor(p, 'bookmarks'), C.uniqueMetas(Array.isArray(d.bookmarks) ? d.bookmarks : []).slice(0, 150));
    store.write(
      keyFor(p, 'history'),
      d.history && typeof d.history === 'object' && !Array.isArray(d.history) ? d.history : {}
    );
    if (d.experience && typeof d.experience === 'object' && !Array.isArray(d.experience)) {
      store.write('experience:' + scopeOf(p.id), d.experience);
      experience.reload();
    }
    if (d.prefs && typeof d.prefs === 'object' && !Array.isArray(d.prefs)) {
      p.prefs = {};
      PREFS.forEach(function (k) {
        if (k in d.prefs) p.prefs[k] = d.prefs[k];
      });
      if (profile() === p) usePrefs(p);
    }
    if (d.seen && typeof d.seen === 'object' && !Array.isArray(d.seen)) store.write(keyFor(p, 'seen'), d.seen);
    if (typeof d.name === 'string' && d.name) p.name = d.name.slice(0, 14);
    else delete p.name;
    if (d.kids === true) {
      p.kids = true;
      if (typeof d.pin === 'string' && /^\d{4}$/.test(d.pin)) config.pin = d.pin;
    } else delete p.kids;
    if (D.clean(d.duck)) {
      p.duck = d.duck;
      p.own = d.own === true;
    } else {
      delete p.duck;
      delete p.own;
    }
    p.cloud = { id: row.id, at: row.updated_at, account: config.account && config.account.id };
    delete p.dirty;
    store.write('settings', config);
  }
  // The account's profiles meet this device's: one deleted elsewhere goes here too, one made elsewhere is added (an untouched
  // main profile takes the first), one never saved to an account is saved into this one, and one of another account leaves
  // this device (it stays in that account) so nothing of one account is copied into another.
  function accountSync(rows) {
    var acct = config.account.id,
      ids = {},
      next = Date.now(),
      before = profilesSig() + '#' + config.profile;
    rows.forEach(function (r) {
      ids[r.id] = r;
    });
    config.profiles.slice().forEach(function (p) {
      if (!p.cloud) return;
      if (!p.cloud.account) {
        delete p.cloud;
        p.dirty = true;
      } else if (p.cloud.account !== acct || !ids[p.cloud.id]) forgetProfile(p);
    });
    rows.forEach(function (r) {
      if (
        config.profiles.some(function (p) {
          return p.cloud && p.cloud.id === r.id;
        })
      )
        return;
      var mine =
        config.device &&
        r.data &&
        config.profiles.filter(function (p) {
          return !p.cloud && r.data.client === config.device + ':' + p.id;
        })[0];
      if (mine) {
        mine.cloud = { id: r.id, at: r.updated_at, account: acct };
        mine.dirty = true;
        return;
      }
      var main = config.profiles.filter(untouched)[0];
      var target = main || (config.profiles.length < MAX_PROFILES ? { id: 'p' + next++, avatar: r.avatar } : null);
      if (!target) return;
      if (!main) config.profiles.push(target);
      applyProfile(target, r);
    });
    if (!config.profiles.length) config.profiles = [{ id: 'main', avatar: null }];
    if (
      !config.profiles.some(function (p) {
        return p.id === config.profile;
      })
    )
      config.profile = config.profiles[0].id;
    if (rows.length) config.welcomed = true;
    usePrefs(profile());
    saveSettings();
    restoreGuest();
    doneCache = lineCache = null;
    var view = currentViewSignature();
    if (view !== activeViewSignature || profilesSig() + '#' + config.profile !== before) {
      activeViewSignature = view;
      renderSoon();
    }
    refreshPicker();
    pullProfile();
    pushAll();
  }
  // Signed in with TorBox: the key becomes this device's source, and the account's profiles come along.
  function signIn(row) {
    config.account = { id: row.account, session: row.session };
    var addon = 'https://torrentio.strem.fun/torbox=' + row.key + '/manifest.json';
    if (config.addons.indexOf(addon) < 0)
      config.addons = config.addons
        .filter(function (u) {
          return !TORBOX_ADDON.test(u);
        })
        .concat([addon]);
    accountSync(Array.isArray(row.profiles) ? row.profiles : []);
  }
  // This device's session was signed out, here or from another device: the account's profiles and the TorBox key leave it.
  var signOutLater = null;
  function signedOutHere(message) {
    if (!config.account) return;
    if (state.player) {
      if (!signOutLater)
        signOutLater = setTimeout(function () {
          signOutLater = null;
          signedOutHere(message);
        }, 30000);
      return;
    }
    /* not under a playing film */ var acct = config.account.id;
    delete config.account;
    config.addons = config.addons.filter(function (u) {
      return !TORBOX_ADDON.test(u);
    });
    config.profiles
      .filter(function (p) {
        return p.cloud && p.cloud.account === acct;
      })
      .forEach(forgetProfile);
    saveSettings();
    toast(message || 'Ovaj uređaj je odjavljen. Prijavi se ponovo s TorBoxom');
    renderSoon();
  }
  // How the list of signed-in devices names this one.
  function deviceName() {
    var ua = navigator.userAgent,
      b = /Edg\//.test(ua)
        ? 'Edge'
        : /OPR\//.test(ua)
          ? 'Opera'
          : /Firefox\//.test(ua)
            ? 'Firefox'
            : /Chrome\//.test(ua)
              ? 'Chrome'
              : /Safari\//.test(ua)
                ? 'Safari'
                : '';
    return M.lite
      ? 'TV'
      : (window.matchMedia && matchMedia('(pointer:coarse)').matches ? 'Mobitel' : 'Računalo') + (b ? ' · ' + b : '');
  }
  function torboxKey() {
    var u = config.addons.filter(function (x) {
        return TORBOX_ADDON.test(x);
      })[0],
      m = u && /torbox=([^\/|]+)/.exec(u);
    return m ? m[1] : '';
  }
  // At start: a device that has TorBox but no account yet (from before the sign-in) is signed in with its key, quietly.
  function syncAccount() {
    if (signedIn()) {
      cloud({ action: 'list' }).then(
        function (r) {
          accountSync(r.profiles || []);
        },
        function (error) {
          if (error && error.code === 401 && config.account && !/^s1\./.test(config.account.session)) {
            delete config.account;
            saveSettings();
            syncAccount();
          }
        }
      );
      return;
    } // a session from before per-device sign-out: signed in again with the key, quietly
    if (torboxKey())
      typeCall({ action: 'torbox-login', key: torboxKey(), label: deviceName() }).then(signIn, function () {});
  }
  function pullProfile() {
    var p = profile();
    if (!syncable(p)) return;
    if (!p.cloud || p.dirty) {
      pushProfile();
      return;
    }
    cloud({ action: 'pull', id: p.cloud.id }, p).then(
      function (row) {
        if (profile() !== p || p.dirty || state.player || row.updated_at === p.cloud.at) return;
        applyProfile(p, row);
        restoreGuest();
        doneCache = lineCache = null;
        activeViewSignature = currentViewSignature();
        renderSoon();
      },
      function (error) {
        if (error && error.code === 404 && profile() === p && !removedElsewhere(p)) {
          delete p.cloud;
          touchProfile();
        }
      }
    );
  }
  // Saved in this account and gone from it: another device removed it, so it leaves this one too (made again only for an older, account-less save).
  function removedElsewhere(p) {
    if (!p.cloud || !p.cloud.account || !config.account || p.cloud.account !== config.account.id) return false;
    forgetProfile(p);
    toast('Profil je uklonjen na drugom uređaju');
    return true;
  }
  function reloadViewer() {
    restoreGuest();
    doneCache = lineCache = null;
    activeViewSignature = currentViewSignature();
    state.page = 'home';
    heroEntries.home = true;
    loadCatalogs();
  }
  function switchProfile(id) {
    if (state.player || id === config.profile) return;
    if (
      !config.profiles.some(function (p) {
        return p.id === id;
      })
    ) {
      toast('Taj profil više ne postoji');
      openProfiles();
      return;
    } // a tile left over from before a sync: that profile is gone
    if (pushTimer) pushProfile();
    if (
      config.profiles.some(function (p) {
        return p.id === config.profile;
      })
    )
      keepPrefs();
    config.profile = id;
    usePrefs(profile());
    saveSettings();
    if (config.kidsDub) loadDubList();
    reloadViewer();
    pullProfile();
    setTimeout(releaseNotice, 1500);
  }
  // With the library out of sight nobody may stay on the main profile: move to this device's profile, or have one made.
  function freeAvatars(except) {
    var taken = config.profiles
      .filter(function (p) {
        return p !== except && !(p.own && D.clean(p.duck));
      })
      .map(avatarIndex);
    return Array.apply(null, Array(AVATARS))
      .map(function (_, i) {
        return i;
      })
      .filter(function (i) {
        return taken.indexOf(i) < 0;
      });
  }
  // The ducks to start a profile with: one's own first, then the ready-made ones. picked(index, own duck or undefined)
  function faceTiles(grid, list, id, picked) {
    var make = button(
      '',
      function () {
        openMaker(D.random(), function (own) {
          picked(list[0], own);
        });
      },
      'profile-tile profile-face profile-make',
      id + 'own'
    );
    append(make, append(el('span', 'avatar profile-plus'), icon('plus')), el('span', '', 'Složi svoju'));
    append(grid, make);
    list.forEach(function (n) {
      var b = button(
        '',
        function () {
          picked(n);
        },
        'profile-tile profile-face',
        id + n
      );
      b.setAttribute('aria-label', 'Patkica ' + (n + 1));
      append(b, face(D.ready[n]));
      append(grid, b);
    });
  }
  // Puts a duck together: the duck itself stands large on its background, and beside it one kind of part at a time, each choice drawn close up.
  // A choice is drawn without the parts that would cover it (off). The big duck takes its glasses off only while its eyes are being picked (bare).
  var MAKER = [
    { part: 0, view: '20 18 56 56', off: [2, 3], across: 4 },
    { part: 1, view: '22 18 52 52', off: [2, 3], bare: [2], across: 3 },
    { part: 2, view: '19 18 58 58', off: [3], across: 4 },
    { part: 3, view: '9 1 78 78', off: [2], across: 5, tint: 4, plain: [0, 1, 10] },
    { part: 5, view: '6 14 84 84', off: [2, 3], across: 4, tint: 6, plain: [0] },
    { part: 7, ground: true, across: 4 }
  ];
  function openMaker(start, done) {
    var now = start.slice(),
      past = [],
      at = 0,
      layer = pushLayer('dress', 'Složi svoju patkicu'),
      wrap = el('div', 'maker'),
      side = el('div', 'maker-side'),
      stage = el('div', 'maker-stage'),
      big = el('span', 'maker-duck'),
      main = el('div', 'maker-main'),
      bar = el('div', 'maker-tabs'),
      tiles = el('div', 'maker-tiles'),
      colours = el('div', 'maker-colours'),
      drawn = [],
      icons = [];
    function worn(off, part, value) {
      var v = now.slice();
      (off || []).forEach(function (p) {
        v[p] = 0;
      });
      if (part != null) v[part] = value;
      return v;
    }
    function show(node, v, view) {
      node.style.backgroundImage = 'url("' + D.uri(v, view) + '")';
    }
    function change(next) {
      past.push(now);
      now = next;
      paint();
      if (!M.lite && big.animate && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches))
        big.animate([{ transform: 'scale(1.03,.95)' }, { transform: 'scale(.985,1.02)' }, { transform: 'none' }], {
          duration: 260,
          easing: 'cubic-bezier(.23,1,.32,1)'
        });
    }
    function paint() {
      var tab = MAKER[at];
      stage.style.backgroundColor = D.grounds[now[7]];
      show(big, worn(tab.bare), '6 4 84 94');
      drawn.forEach(function (d) {
        if (d.view) show(d.pic, worn(tab.off, d.part, d.value), d.view);
        d.node.setAttribute('aria-pressed', String(now[d.part] === d.value));
      });
      icons.forEach(function (pic, i) {
        var t = MAKER[i];
        if (t.ground) pic.style.backgroundColor = D.grounds[now[7]];
        else show(pic, worn(t.off), t.view);
      });
      colours.hidden = !tab.tint || tab.plain.indexOf(now[tab.part]) >= 0;
      undo.setAttribute('aria-disabled', String(!past.length));
    }
    function choice(host, part, value, name, view, colour) {
      var b = button(
          '',
          function () {
            if (now[part] === value) return;
            var v = now.slice();
            v[part] = value;
            change(v);
          },
          colour ? 'maker-colour' : 'maker-tile',
          'maker-' + part + '-' + value
        ),
        pic = el('span');
      b.setAttribute('aria-label', name);
      if (colour) pic.style.backgroundColor = colour;
      append(b, pic);
      append(host, b);
      drawn.push({ part: part, value: value, node: b, pic: pic, view: view });
    }
    function open(i) {
      var tab = MAKER[(at = i)];
      drawn = [];
      tiles.textContent = '';
      colours.textContent = '';
      tiles.className = 'maker-tiles' + (tab.ground ? ' is-ground' : '');
      var count = D.names(tab.part).length;
      tiles.style.setProperty('--across', tab.across);
      tiles.style.setProperty('--rows', Math.ceil(count / tab.across));
      Array.prototype.forEach.call(bar.children, function (b, n) {
        b.setAttribute('aria-selected', String(n === i));
      });
      D.names(tab.part).forEach(function (name, value) {
        choice(tiles, tab.part, value, name, tab.view, tab.ground && D.grounds[value]);
      });
      if (tab.tint)
        D.names(tab.tint).forEach(function (name, value) {
          choice(colours, tab.tint, value, name, null, D.colours[value]);
        });
      paint();
    }
    bar.setAttribute('role', 'tablist');
    MAKER.forEach(function (t, i) {
      var b = button(
          '',
          function () {
            open(i);
          },
          'maker-tab',
          'maker-tab-' + i
        ),
        pic = el('i');
      b.setAttribute('role', 'tab');
      append(b, pic, el('span', '', D.parts[t.part]));
      icons.push(pic);
      append(bar, b);
    });
    var undo = button(
      'Vrati',
      function () {
        if (past.length) {
          now = past.pop();
          paint();
        }
      },
      'quiet',
      'maker-undo'
    );
    append(stage, big);
    append(
      side,
      stage,
      button(
        'Spremi',
        function () {
          popLayer();
          done(now);
        },
        'primary maker-save',
        'maker-save'
      ),
      button(
        'Iznenadi me',
        function () {
          change(D.random());
        },
        'quiet',
        'maker-random'
      ),
      undo
    );
    append(main, bar, tiles, colours);
    append(wrap, side, main);
    append(layer.body, wrap);
    open(0);
    focus(bar.firstChild);
  }
  function openProfiles() {
    var layer = pushLayer('profiles', 'Tko gleda?');
    layer.picker = profilesSig();
    function list() {
      layer.body.textContent = '';
      var grid = el('div', 'profile-grid');
      config.profiles.forEach(function (p, i) {
        var b = button(
          '',
          function () {
            popLayer();
            switchProfile(p.id);
          },
          'profile-tile',
          'profile-' + i
        );
        append(b, avatarNode(p), el('span', '', profileName(p)));
        if (p.id === config.profile) b.setAttribute('aria-current', 'true');
        append(grid, b);
      });
      if (config.profiles.length < MAX_PROFILES) {
        var add = button('', choose, 'profile-tile profile-add', 'profile-add');
        append(add, append(el('span', 'avatar profile-plus'), icon('plus')), el('span', '', 'Novi profil'));
        append(grid, add);
      }
      append(layer.body, grid);
      focus(layer.body.querySelector('[aria-current]') || layer.body.querySelector('button'));
    }
    function choose() {
      layer.body.textContent = '';
      append(
        layer.body,
        el(
          'p',
          'profile-hint',
          config.profiles.length ? 'Odaberi patkicu za novi profil' : 'Napravi svoj profil: odaberi patkicu'
        )
      );
      var grid = el('div', 'profile-grid');
      faceTiles(grid, freeAvatars(null), 'profile-new-', function (n, own) {
        var created = { id: 'p' + Date.now(), avatar: n };
        if (own) {
          created.duck = own;
          created.own = true;
        }
        config.profiles.push(created);
        var first = !config.welcomed;
        config.welcomed = true;
        saveSettings();
        popLayer();
        switchProfile(created.id);
        toast('Profil je napravljen');
        if (first) openWelcome();
      });
      append(layer.body, grid);
      focus(grid.children[1]);
    }
    if (config.profiles.length) list();
    else choose();
  }
  function digitPad(body, length, hint, submit, mask) {
    var typed = '',
      busy = false,
      note = el('p', 'profile-hint', hint),
      boxes = el('div', 'code-entry'),
      pad = el('div', 'code-pad');
    note.setAttribute('role', 'status');
    function paint() {
      boxes.textContent = '';
      for (var i = 0; i < length; i++)
        append(boxes, el('span', '', typed.charAt(i) ? (mask ? '•' : typed.charAt(i)) : ''));
    }
    var api = {
      note: note,
      busy: function (v) {
        busy = v;
      },
      fail: function (text) {
        busy = false;
        typed = '';
        paint();
        note.textContent = text;
      }
    };
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Obriši', '0'].forEach(function (key) {
      append(
        pad,
        button(
          key,
          function () {
            if (busy) return;
            if (key === 'Obriši') typed = typed.slice(0, -1);
            else if (typed.length < length) typed += key;
            paint();
            if (typed.length === length) submit(typed, api);
          },
          key === 'Obriši' ? 'code-wide' : '',
          'code-' + key
        )
      );
    });
    paint();
    append(body, note, boxes, pad);
    focus(pad.querySelector('button'));
    return api;
  }
  // shortcut: the PIN is kept on this device only and five wrong tries just close the pad, upgrade if it ever has to resist a patient child
  function askPin(then) {
    if (!config.pin) {
      setPin(then);
      return;
    }
    var layer = pushLayer('profiles', 'Upiši PIN'),
      tries = 0;
    digitPad(
      layer.body,
      4,
      'Ovo je dječji profil. Za dalje upiši PIN',
      function (typed, pad) {
        if (typed === config.pin) {
          popLayer();
          then();
        } else if (++tries >= 5) {
          popLayer();
          toast('Pogrešan PIN');
        } else pad.fail('Pogrešan PIN. Pokušaj ponovno');
      },
      true
    );
    var own = config.addons.some(function (u) {
      return TORBOX_ADDON.test(u);
    });
    if (own)
      append(
        layer.body,
        button(
          'Zaboravljen PIN',
          function () {
            openTorbox(function () {
              popLayer();
              setPin(then);
            }, true);
          },
          'quiet pin-forgot',
          'pin-forgot'
        )
      );
  }
  function setPin(then) {
    var layer = pushLayer('profiles', 'PIN za dječji profil'),
      first = '';
    digitPad(
      layer.body,
      4,
      'Odaberi PIN od četiri znamenke',
      function (typed, pad) {
        if (!first) {
          first = typed;
          pad.fail('Upiši isti PIN još jednom');
        } else if (typed === first) {
          config.pin = typed;
          saveSettings();
          popLayer();
          toast('PIN je spremljen');
          if (then) then();
        } else {
          first = '';
          pad.fail('PIN-ovi se ne podudaraju. Odaberi PIN');
        }
      },
      true
    );
  }
  function renameProfile(p) {
    var layer = pushLayer('rename', 'Ime profila'),
      typed = (p.name || '').toUpperCase(),
      box = el('p', 'name-entry');
    function nice() {
      return typed.toLowerCase().replace(/(^|\s)\S/g, function (c) {
        return c.toUpperCase();
      });
    }
    function paint() {
      box.textContent = typed ? nice() : 'Upiši ime';
      box.classList.toggle('is-empty', !typed);
    }
    function save() {
      var name = nice().trim();
      if (name) p.name = name;
      else delete p.name;
      saveSettings();
      touchProfile();
      popLayer();
      render();
      focus(app.querySelector('[data-focus="profile-rename"]'));
    }
    // A phone types with its own keyboard; the letter grid is for the remote.
    if (touchScreen()) {
      var field = el('input', 'search-box');
      field.value = p.name || '';
      field.maxLength = 14;
      field.placeholder = 'Ime profila';
      field.setAttribute('aria-label', 'Ime profila');
      field.setAttribute('enterkeyhint', 'done');
      field.addEventListener('input', function () {
        typed = field.value.toUpperCase();
      });
      field.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        }
      });
      append(layer.body, field, button('Spremi', save, 'primary', 'rename-save'));
      field.focus();
      return;
    }
    paint();
    append(
      layer.body,
      box,
      keyboard(
        'ABCDEFGHIJKLMNOPQRSTUVWXYZČĆĐŠŽ',
        function (k) {
          typed =
            k === 'erase'
              ? typed.slice(0, -1)
              : k === 'Obriši sve'
                ? ''
                : (typed + (k === 'Razmak' ? ' ' : k)).slice(0, 14);
          paint();
        },
        save,
        'Spremi'
      )
    );
    focus(layer.body.querySelector('.keyboard button'));
  }
  function removeProfile(p) {
    var l = pushLayer('confirm', 'Ukloni profil');
    append(
      l.body,
      el('p', '', 'Ukloniti ' + (p.id === 'main' ? 'glavni profil' : profileName(p).toLowerCase()) + '?'),
      el(
        'p',
        'note',
        p.cloud && signedIn()
          ? 'Njegova lista i povijest gledanja brišu se na svim uređajima'
          : 'Njegova lista i povijest gledanja brišu se s ovog uređaja'
      )
    );
    append(
      l.body,
      button('Zadrži profil', popLayer, 'primary'),
      button(
        'Ukloni profil',
        function () {
          if (!(p.cloud && signedIn())) {
            popLayer();
            forgetProfile(p);
            return;
          }
          var b = this;
          b.disabled = true;
          cloud({ action: 'delete', id: p.cloud.id }).then(
            function () {
              popLayer();
              forgetProfile(p);
            },
            function (error) {
              if (error && error.code === 404) {
                popLayer();
                forgetProfile(p);
                return;
              }
              b.disabled = false;
              toast('Profil se trenutačno ne može ukloniti. Pokušaj ponovno');
            }
          );
        },
        'quiet',
        'confirm-remove-profile'
      )
    );
    initialFocus(l.node);
  }
  // The "Tko gleda?" picker is drawn once: when a sync adds or removes a profile under it, it is drawn again.
  function profilesSig() {
    return config.profiles
      .map(function (p) {
        return [p.id, p.name || '', p.avatar, p.own ? 1 : 0, p.kids ? 1 : 0].join(':');
      })
      .join('|');
  }
  function refreshPicker() {
    var top = state.layers[state.layers.length - 1];
    if (top && top.picker && top.picker !== profilesSig()) {
      popLayer();
      openProfiles();
    }
  }
  function forgetProfile(p) {
    var id = p.id;
    if (config.profile === id) {
      if (state.player) {
        setTimeout(function () {
          if (config.profiles.indexOf(p) >= 0) forgetProfile(p);
        }, 30000);
        return;
      }
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    ['bookmarks', 'history', 'searches', 'seen'].forEach(function (name) {
      store.write(keyFor(p, name), null);
    });
    config.profiles = config.profiles.filter(function (x) {
      return x.id !== id;
    });
    if (config.profile === id) {
      var next = config.profiles[0];
      config.profile = '';
      if (next) switchProfile(next.id);
      else {
        config.profiles = [{ id: 'main', avatar: null }];
        config.profile = 'main';
        usePrefs(profile());
        saveSettings();
        reloadViewer();
      }
    } else {
      saveSettings();
      renderSoon();
    }
    refreshPicker();
  }
  function setPage(page) {
    if (page === 'settings') state.settingsOpen = false;
    if (page === 'home') heroEntries.home = true;
    clearTimeout(heroTimer);
    if (page !== 'search') searchDebounce.cancel();
    state.searchGeneration++;
    state.page = page;
    requests.refresh();
    var main = document.getElementById('main');
    if (main) main.scrollTop = 0;
    render();
    focus(app.querySelector('[data-focus="nav-' + page + '"]'));
  }
  // Christmas season, every year from 1 December to 1 January.
  function festive() {
    var d = new Date();
    return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() === 1);
  }
  // christmas.json (built by tools/build-christmas-list.mjs) feeds the seasonal row; it is only fetched in season.
  // Other times of the year get one row of their own genre and a mark on the logo (Christmas has its own, richer dressing).
  function seasonNow() {
    var d = new Date(),
      m = d.getMonth() + 1,
      day = d.getDate();
    return (m === 10 && day >= 24) || (m === 11 && day === 1)
      ? { id: 'halloween', title: 'Za Noć vještica', genre: 'horror' }
      : m === 2 && day >= 7 && day <= 14
        ? { id: 'valentine', title: 'Za Valentinovo', genre: 'romance' }
        : m === 7 || m === 8
          ? { id: 'summer', title: 'Ljetne avanture', genre: 'adventure' }
          : null;
  }
  var seasonRow = { id: '', items: [], loading: false };
  function loadSeason() {
    var now = seasonNow();
    if (!now || seasonRow.id === now.id || seasonRow.loading || !state.ready) return;
    var job = recommendations
      .genreJobs(state.addons, { preferredGenres: [] }, { genre: now.genre, limit: 2 })
      .filter(function (j) {
        return j.catalog.type === 'movie';
      })[0];
    if (!job) return;
    seasonRow.loading = true;
    json(job.url, { priority: 2 }).then(
      function (data) {
        seasonRow = {
          id: now.id,
          items: catalogMetas(data.metas, job.addon.url)
            .filter(function (m) {
              return !isToon(m);
            })
            .slice(0, 40),
          loading: false
        };
        if (seasonRow.items.length) refreshDiscovery();
      },
      function () {
        seasonRow.loading = false;
      }
    );
  }
  var xmasList = null,
    xmasLoading = false;
  function loadXmas() {
    if (xmasList || xmasLoading) return;
    xmasLoading = true;
    json('christmas.json?v=' + encodeURIComponent(build || ''), { priority: 1 })
      .then(
        function (data) {
          xmasList = C.uniqueMetas(
            (data && Array.isArray(data.items) ? data.items : [])
              .filter(function (m) {
                return m && /^tt\d+$/.test(m.id);
              })
              .slice(0, 120),
            'luma:xmas'
          );
        },
        function () {
          xmasList = [];
          setTimeout(function () {
            xmasList = null;
          }, 60000);
        }
      )
      .then(function () {
        xmasLoading = false;
        if (
          xmasList &&
          xmasList.length &&
          !state.layers.length &&
          !state.player &&
          (state.page === 'home' || state.page === 'movie' || state.page === 'kids')
        )
          render();
      });
  }
  // Easter egg: 2, 5, 1, 2 on the remote, anywhere, or 2512 typed into search, sends Santa across the screen with his tune
  // (assets/sounds/christmas-egg.mp3, at under half volume; without that file he flies in silence). Works all year; never over a playing video.
  var eggKeys = '',
    eggBusy = false,
    eggTune = null;
  function santa() {
    if (eggBusy || state.player) return;
    eggBusy = true;
    var host = el('div', 'santa-flight'),
      sleigh = el('div', 'santa-sleigh'),
      near = el('div', 'santa-near'),
      tail = el('span', 'santa-tail'),
      img = new Image();
    img.alt = '';
    img.src = 'assets/santa.svg';
    host.setAttribute('aria-hidden', 'true');
    append(near, img, tail);
    append(sleigh, near);
    append(host, sleigh);
    // The sleigh follows one gentle arc and leans into it: in from the lower left, steadily up and out at the upper right.
    // (Browsers without motion paths get the plainer four-point flight from the stylesheet.)
    var W = window.innerWidth,
      H = window.innerHeight;
    function at(x, y) {
      return Math.round(x * W) + ' ' + Math.round(y * H);
    }
    if (window.CSS && CSS.supports && CSS.supports('offset-path', 'path("M0 0L1 1")')) {
      sleigh.style.offsetPath =
        "path('M " + at(-0.28, 0.66) + ' C ' + at(0.2, 0.5) + ', ' + at(0.62, 0.26) + ', ' + at(1.36, 0.16) + "')";
      sleigh.classList.add('on-path');
    }
    document.body.appendChild(host);
    try {
      eggTune = new Audio('assets/sounds/christmas-egg.mp3');
      eggTune.volume = 0.42;
      var playing = eggTune.play();
      if (playing && playing.catch) playing.catch(function () {});
    } catch (_) {
      eggTune = null;
    }
    // Stardust streams from the back of the sleigh: mostly fine gold dust, now and then a bright star.
    var count = 0,
      trail = setInterval(function () {
        var r = tail.getBoundingClientRect();
        if (r.left < -80 || r.left > W + 80) return;
        count++;
        var star = el('i', 'santa-star' + (count % 5 === 0 ? ' big' : count % 2 ? ' dust' : ''));
        star.style.left = r.left + (Math.random() - 0.5) * 26 + 'px';
        star.style.top = r.top + (Math.random() - 0.5) * 30 + 'px';
        host.appendChild(star);
        setTimeout(function () {
          star.remove();
        }, 1900);
      }, 38);
    setTimeout(function () {
      clearInterval(trail);
    }, 9300);
    setTimeout(function () {
      host.remove();
      eggBusy = false;
    }, 11300);
  }
  function eggDigit(digit) {
    eggKeys = (eggKeys + digit).slice(-4);
    if (eggKeys === '2512') {
      eggKeys = '';
      santa();
    }
  }
  // Winter snow, on every page. The flakes live outside the page so redrawing it does not restart them; each one has its own size, speed, start
  // and sway, which is what keeps it from looking like a moving wallpaper. Every third flake is a crystal that turns as it falls.
  function snowfall(on) {
    var node = document.getElementById('snowfall');
    if (!on) {
      if (node) node.hidden = true;
      return;
    }
    if (!node) {
      node = el('div', 'snowfall');
      node.id = 'snowfall';
      node.setAttribute('aria-hidden', 'true');
      for (var i = 0, count = M.lite || phoneRails() ? 16 : 54; i < count; i++) {
        var crystal = i % 3 === 0,
          flake = el('span', 'flake' + (crystal ? ' crystal' : '')),
          body = el('i'),
          near = Math.random(),
          size = crystal ? 0.9 + near * 1.1 : 0.22 + near * 0.5;
        flake.style.left = Math.random() * 104 - 2 + '%';
        flake.style.animationDuration = 22 - near * 12 + Math.random() * 4 + 's';
        flake.style.animationDelay = -Math.random() * 24 + 's';
        body.style.width = body.style.height = size.toFixed(2) + 'rem';
        body.style.opacity = (0.4 + near * 0.55).toFixed(2);
        body.style.animationDuration = (3.5 + Math.random() * 4.5).toFixed(1) + 's';
        body.style.animationDelay = (-Math.random() * 6).toFixed(1) + 's';
        append(flake, body);
        append(node, flake);
      }
      app.parentNode.insertBefore(node, app.nextSibling);
    }
    node.hidden = false;
  }
  // What changed under an open layer (a sync, a pulled profile) is drawn when the last layer closes.
  var staleView = false;
  function renderSoon() {
    if (state.layers.length) staleView = true;
    else render();
  }
  function render(focusKey) {
    // focusKey: the title to come back to, when what has focus now is about to go
    staleView = false;
    stopPreviews();
    clearTimeout(heroTimer);
    doneCache = lineCache = null;
    if (
      kidsOnly() &&
      ['kids', 'saved', 'search'].indexOf(state.page) < 0 &&
      !(state.page === 'settings' && state.unlocked)
    )
      state.page = 'kids';
    if (state.page !== 'settings') state.unlocked = false;
    var old = focusKey || (document.activeElement && document.activeElement.dataset.focus),
      oldScreen = document.getElementById('main'),
      scrollTop = oldScreen ? oldScreen.scrollTop : 0,
      rails = {};
    app.querySelectorAll('[data-rail]').forEach(function (r) {
      rails[r.dataset.rail] = {
        left: Number(r.dataset.restoreLeft) || r.scrollLeft,
        shown: Number(r.dataset.shown) || 0
      };
    });
    app.classList.toggle('kids-mode', state.page === 'kids');
    app.dataset.page = state.page;
    app.textContent = '';
    append(app, renderNav());
    var screen = el('main', 'screen');
    screen.id = 'main';
    app.classList.remove('scrolled');
    screen.addEventListener(
      'scroll',
      function () {
        app.classList.toggle('scrolled', screen.scrollTop > 24);
      },
      { passive: true }
    );
    var snowing = festive(),
      timeOfYear = seasonNow();
    app.classList.toggle('xmas', snowing);
    ['halloween', 'valentine', 'summer'].forEach(function (id) {
      app.classList.toggle('season-' + id, !!timeOfYear && timeOfYear.id === id);
    });
    if (snowing && state.page === 'kids') screen.classList.add('snow');
    snowfall(snowing);
    if (snowing) loadXmas();
    /* Christmas season: snow on every page, a hat on the logo, lights along the top, a row of Christmas films; Djeca also gets snow caps */ append(
      app,
      screen
    );
    if (state.page === 'settings') renderSettings(screen);
    else if (state.page === 'search') renderSearch(screen);
    else if (state.page === 'saved') renderSaved(screen);
    else if (genrePages[state.page]) renderGenrePage(screen);
    else renderHome(screen);
    syncWatchNext();
    screen.scrollTop = scrollTop;
    app.querySelectorAll('[data-rail]').forEach(function (r) {
      var saved = rails[r.dataset.rail];
      if (saved) {
        r.dataset.restoreLeft = String(saved.left);
        r.dataset.restoreCount = String(saved.shown);
      }
      if (old && old.indexOf(r.dataset.rail + '-') === 0) {
        var section = r.closest('.shelf'),
          index = Number(old.slice(r.dataset.rail.length + 1));
        if (isFinite(index)) r.dataset.restoreCount = String(Math.max(Number(r.dataset.restoreCount) || 0, index + 1));
        if (section && section._lumaMount) section._lumaMount();
      }
    });
    if (!state.layers.length) {
      var restore = old && app.querySelector('[data-focus="' + old + '"]');
      if (restore) focus(restore);
      else initialFocus(app);
    }
    mountShelves(screen, true);
    imageLoader.refresh();
    M.page(screen);
    if (
      state.ready &&
      !networkPolicy().slow &&
      state.rows.some(function (row) {
        return row.loaded;
      })
    )
      M.prepare();
  }
  function renderHome(screen) {
    screen.classList.add('browse-screen');
    var rows = state.rows.filter(function (r) {
      return state.page === 'home' || (r.catalog && r.catalog.type === state.page);
    });
    var model = discoveryModel(),
      first = selectHomeHero(model);
    if (first) {
      append(screen, createHero());
      updateHero(first);
    } else append(screen, el('section', 'hero hero-loading'));
    var rowsEl = el('div', 'rows browse-catalogs');
    append(screen, rowsEl);
    if (!state.ready) {
      var wait = el('div', 'status-strip');
      append(wait, el('span', 'loading', 'Povezujem tvoje kataloge…'));
      append(rowsEl, wait);
    }
    var discovery = el('div');
    discovery.id = 'discovery-rows';
    append(rowsEl, discovery);
    fillDiscovery(discovery, model);
    if (state.ready && state.page !== 'movie') loadNewEpisodes();
    loadSeason();

    if (!rows.length && state.ready) {
      var empty = el('div', 'status-strip');
      append(empty, el('span', '', 'Katalog trenutačno nije dostupan. Pokušaj ponovno za koju minutu'));
      append(rowsEl, empty);
    }
  }
  function startupContext() {
    return { scope: viewerScope(), urls: config.addons, persist: true };
  }
  function scheduleStartupWrite(generation) {
    if (
      !state.rows.some(function (row) {
        return row._initial && row.loaded && !row._cached;
      })
    )
      return;
    clearTimeout(startupWriteTimer);
    var context = startupContext();
    startupWriteTimer = setTimeout(function () {
      if (generation === state.generation && context.scope === viewerScope() && !state.player)
        startupCache.write(context, state.rows, state.addons);
    }, 300);
  }
  function scopeOf(id) {
    return 'guest' + (id === 'main' ? '' : '#' + id);
  }
  function viewerScope() {
    return scopeOf(config.profile);
  }
  function watchedEntries() {
    return Object.keys(history)
      .map(function (k) {
        return history[k];
      })
      .filter(function (h) {
        return h && h.meta && !h.meta._sample && h.meta.id !== 'custom-direct' && (h.time > 0 || h.duration > 0);
      })
      .map(function (h) {
        return { meta: h.meta, at: h.at };
      });
  }
  function discoveryModel() {
    var scope = viewerScope();
    if (scope !== discoveryNamespace) {
      discoveryNamespace = scope;
      homeHeroes = Object.create(null);
      heroEntries = { home: true, movie: true, series: true };
      discoveryRows = [];
      genreMore = Object.create(null);
      discoverySignature = '';
      genreCache = Object.create(null);
    }
    return recommendations.build(
      state.rows.concat(discoveryRows),
      watchedEntries(),
      state.page === 'movie' || state.page === 'series' ? state.page : null,
      experience.opinions(),
      isToon,
      genreMore
    );
  }
  // Učitaj još at the end of a genre row: the next page of that genre's catalogues goes into the model, so the row grows with no fixed end
  // and a title still sits in one row only.
  function genreJobsFor(genre) {
    return discoveryRows.filter(function (job) {
      return job._discoveryGenre === genre && !job._end;
    });
  }
  function moreGenre(row, fill, buttonEl) {
    var jobs = genreJobsFor(row.genre);
    if (row.loading || !jobs.length) return;
    row.loading = true;
    buttonEl.textContent = 'Učitavam…';
    buttonEl.disabled = true;
    var before = row.items.length;
    Promise.all(
      jobs.map(function (job) {
        var skip = job._skip || 40;
        return json(
          C.resourceURL(
            job.addon.url,
            'catalog',
            job.catalog.type,
            job.catalog.id,
            Object.assign({}, job.extra, { skip: skip })
          ),
          { priority: 1 }
        ).then(
          function (data) {
            var raw = data && Array.isArray(data.metas) ? data.metas : [];
            job._skip = nextSkip(skip, raw.length, job.extra);
            job.items = C.uniqueMetas(
              job.items.concat(
                catalogMetas(raw, job.addon.url).map(function (m) {
                  if (!m.genres.length) m.genres = [String(job.extra.genre)];
                  return m;
                })
              )
            ).slice(0, 1000);
            if (!raw.length || job.items.length >= 1000) job._end = true;
          },
          function () {}
        );
      })
    ) // shortcut: one failed page ends nothing, the next press asks again
      .then(function () {
        row.loading = false;
        genreMore[row.genre] = (genreMore[row.genre] || 0) + 100;
        var fresh = discoveryModel().genres.filter(function (r) {
          return r.genre === row.genre;
        })[0];
        if (fresh) row.items = fresh.items;
        row.canMore = genreJobsFor(row.genre).length > 0;
        var id = buttonEl.dataset.focus,
          stayed =
            !state.layers.length && (document.activeElement === buttonEl || document.activeElement === document.body),
          rail = buttonEl.parentNode,
          here = document.activeElement,
          hereKey = rail && rail.contains(here) && here !== buttonEl ? here.dataset.focus : '';
        fill();
        if (hereKey && !here.isConnected) {
          var back = app.querySelector('[data-focus="' + hereKey + '"]');
          if (back) focus(back);
        }
        if (stayed)
          focus(
            app.querySelector('[data-focus="' + id + '"]') ||
              document.querySelector('[data-focus="' + id.replace('-more', '-' + (row.items.length - 1)) + '"]')
          );
        if (row.items.length <= before) toast('Nema više naslova u ovom redu');
      });
  }
  function selectHomeHero(model) {
    var page = state.page,
      pool = model.recommended.concat(model.popular, model.pool).filter(function (m) {
        return !isDone(m);
      }),
      old = homeHeroes[page];
    if (!state.ready && !pool.length) return null;
    if (!heroEntries[page] && old && experience.rating(old) !== -1 && !isDone(old)) return old;
    var chosen = recommendations.pickHero(pool, discoveryNamespace + ':' + page);
    if (chosen) {
      homeHeroes[page] = chosen;
      heroEntries[page] = false;
      var scope = discoveryNamespace;
      if (!networkPolicy().slow)
        getMeta(chosen, {
          priority: 2,
          valid: function () {
            return scope === discoveryNamespace && state.page === page && !state.layers.length;
          }
        })
          .then(function (full) {
            if (scope !== discoveryNamespace || !homeHeroes[page] || C.key(homeHeroes[page]) !== C.key(chosen)) return;
            homeHeroes[page] = full;
            if (
              state.page === page &&
              !heroTrailerKey &&
              state.hero &&
              C.key(state.hero) === C.key(chosen) &&
              !state.layers.length
            )
              updateHero(full);
          })
          .catch(function () {});
    }
    return chosen;
  }
  // A film watched to the end leaves the browse rows and waits under "Pogledajte ponovno" on Moja lista. Series are never hidden.
  var doneCache = (lineCache = null);
  function doneFilms() {
    if (doneCache) return doneCache;
    var keys = Object.create(null),
      list = Object.keys(history)
        .map(function (k) {
          return history[k];
        })
        .filter(function (h) {
          return h && h.meta && h.done;
        })
        .map(function (h) {
          return { meta: C.cleanMeta(h.meta), at: h.at };
        })
        .filter(function (e) {
          if (!e.meta) return false;
          var key = C.key(e.meta);
          if (e.meta.type !== 'movie' || e.meta._sample || keys[key]) return false;
          keys[key] = true;
          return true;
        })
        .sort(function (a, b) {
          return b.at - a.at;
        });
    doneCache = {
      keys: keys,
      metas: list.map(function (e) {
        return e.meta;
      })
    };
    return doneCache;
  }
  function isDone(meta) {
    return !!meta && doneFilms().keys[C.key(meta)] === true;
  }
  // The same for any profile on this device, the open one or not: the titles it has finished or turned down.
  function profileSkips(p) {
    var keys = Object.create(null),
      past = store.read(p.id === 'main' ? 'history' : 'history:' + p.id, {}) || {},
      ratings = (store.read('experience:' + scopeOf(p.id), {}) || {}).ratings || {};
    Object.keys(past).forEach(function (k) {
      var h = past[k];
      if (h && h.meta && h.done) keys[C.key(h.meta)] = true;
    });
    Object.keys(ratings).forEach(function (k) {
      if (ratings[k] && ratings[k].value === -1) keys[k] = true;
    });
    return keys;
  }
  function dismissContinue(meta) {
    var key = C.key(meta);
    doneCache = lineCache = null;
    Object.keys(history).forEach(function (k) {
      var h = history[k];
      if (!h || !h.meta || C.key(h.meta) !== key) return;
      if (h.done) h.time = 0;
      else delete history[k];
    });
    store.write(dataKey('history'), history);
    touchProfile();
  }
  // Browse rows leave out titles whose first production country is on this list (the viewer wants no Bollywood, Turkish, Korean or
  // similar regional titles). A title with no country at all is left out too when its catalogue does say the country of others:
  // those are mostly brand-new regional releases with unfinished data, and they sat at the front of "Novo". Japan stays (anime).
  // Search still finds everything; a catalogue that never says where a title was made cannot be filtered.
  var HIDDEN_COUNTRIES = [
    'india',
    'pakistan',
    'bangladesh',
    'sri lanka',
    'nepal',
    'turkey',
    'türkiye',
    'south korea',
    'north korea',
    'korea',
    'china',
    'hong kong',
    'taiwan',
    'thailand',
    'philippines',
    'indonesia',
    'vietnam',
    'malaysia',
    'singapore',
    'iran',
    'egypt',
    'saudi arabia',
    'united arab emirates',
    'lebanon',
    'iraq',
    'syria',
    'jordan',
    'kuwait',
    'qatar',
    'nigeria',
    'kazakhstan'
  ];
  function firstCountry(m) {
    return String((m && m.country) || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
  }
  // The viewer's exceptions: a title with one of these people in its cast or as director is shown wherever it was made.
  var KEPT_PEOPLE = ['jackie chan'];
  function keptPerson(m) {
    var people = [].concat((m && m.cast) || [], (m && m.director) || []).map(function (n) {
      return String(n).toLowerCase();
    });
    return KEPT_PEOPLE.some(function (name) {
      return people.indexOf(name) >= 0;
    });
  }
  function catalogMetas(raw, source) {
    raw = Array.isArray(raw) ? raw : [];
    var known = raw.some(firstCountry);
    return C.uniqueMetas(
      raw.filter(function (m) {
        var country = firstCountry(m);
        return !m || keptPerson(m) || (country ? HIDDEN_COUNTRIES.indexOf(country) < 0 : !known);
      }),
      source
    );
  }
  function continueRow() {
    var progress = {},
      newest = {},
      items = Object.keys(history)
        .sort(function (a, b) {
          return history[b].at - history[a].at;
        })
        .map(function (key) {
          var h = history[key];
          if (!h || !h.meta) return null;
          var t = C.key(h.meta);
          if (newest[t]) return null;
          newest[t] = true;
          if (!(h.cloud ? h.time > 0 && !(h.duration > 0 && h.time >= h.duration * 0.9) : C.resumePoint(h, h.duration)))
            return null;
          var meta = C.cleanMeta(h.meta);
          if (
            !meta ||
            (state.page === 'movie' && meta.type !== 'movie') ||
            (state.page === 'series' && meta.type !== 'series')
          )
            return null;
          if (!progress[C.key(meta)]) progress[C.key(meta)] = h;
          return meta;
        })
        .filter(Boolean);
    return {
      title: 'Nastavi gledati',
      items: C.uniqueMetas(items).slice(0, 20),
      progress: progress,
      keepDone: true,
      onRemove: dismissContinue
    };
  }
  function catalogGroup(title, items, pattern) {
    var targets = state.rows.filter(function (row) {
        return (
          !row.loaded &&
          pattern.test(row.catalog.id) &&
          ((state.page !== 'movie' && state.page !== 'series') || row.catalog.type === state.page)
        );
      }),
      group = { title: title, items: items };
    if (targets.length)
      group._load = function () {
        return Promise.all(
          targets.map(function (row) {
            return row._load().catch(function () {
              return row;
            });
          })
        ).then(function () {
          group.loaded = targets.every(function (row) {
            return row.loaded;
          });
          group.error = targets.some(function (row) {
            return row.error;
          })
            ? 'Katalog nije dostupan'
            : '';
          group.items = C.uniqueMetas(
            group.items.concat.apply(
              group.items,
              targets.map(function (row) {
                return row.items;
              })
            )
          )
            .filter(function (meta) {
              return experience.rating(meta) !== -1;
            })
            .slice(0, 40);
        });
      };
    return group;
  }
  // Safety net for rows the model does not fill itself (addon catalogues, lists that grow as they load): a title is drawn only in the
  // first row, top to bottom, that has it.
  // Cartoons live in Djeca. Everywhere else they are left out of the rows, the hero and the viewer's taste, so watching cartoons
  // recommends cartoons in Djeca and not among the films. "Nastavi gledati" and the Christmas row keep theirs.
  function isToon(meta) {
    return (
      !!meta &&
      (meta.genres || []).some(function (g) {
        return R.genreKey(g) === 'animation';
      })
    );
  }
  function toonFree() {
    return state.page !== 'kids' && state.page !== 'saved' && state.page !== 'search';
  }
  function oneRowEach(rows) {
    var owner = Object.create(null);
    rows.forEach(function (row, i) {
      row._owner = owner;
      row._rank = i;
      (row.items || []).forEach(function (meta) {
        var key = C.key(meta);
        if (owner[key] == null) owner[key] = i;
      });
    });
  }
  function categorySpecs(model, includeEmpty) {
    var specs = [],
      continued = continueRow();
    function add(id, title, rows) {
      if (
        includeEmpty ||
        rows.some(function (row) {
          return (
            row.items.length ||
            (row._load &&
              state.rows.some(function (r) {
                return r.loaded;
              }))
          );
        })
      )
        specs.push({ id: id, title: title, rows: rows });
    }
    add('continue', 'Nastavi gledati', [continued]);
    if (newEps.items.length && newEps.scope === viewerScope() && state.page !== 'movie')
      add('newepisodes', 'Nove epizode', [{ title: 'Nove epizode', items: newEps.items }]);
    if (newEps.soon.length && newEps.scope === viewerScope() && state.page !== 'movie')
      add('soon', 'Uskoro', [{ title: 'Uskoro', items: newEps.soon }]);
    if (festive() && xmasList && xmasList.length && state.page !== 'series')
      add('christmas', 'Božićni filmovi', [{ title: 'Božićni filmovi', items: xmasList, keepDone: true }]);
    var season = seasonNow();
    if (season && seasonRow.id === season.id && seasonRow.items.length && state.page !== 'series')
      add('seasonal', season.title, [{ title: season.title, items: seasonRow.items }]);
    add('recommended', 'Preporučeno za tebe', [{ title: 'Preporučeno za tebe', items: model.recommended }]);
    add('because', 'Jer si gledao…', model.because);
    add('new', 'Novo', [catalogGroup('Novo', model.fresh, /^(year|new|latest)$/i)]);
    add('popular', 'Popularno', [catalogGroup('Popularno', model.popular, /^(top|popular|trending)$/i)]);
    model.genres.forEach(function (row) {
      row._enrich = function () {
        prepareDiscovery(row.genre);
      };
      row._more = moreGenre;
      row.canMore = genreJobsFor(row.genre).length > 0;
      add(row.id, row.title, [row]);
    });
    var have = Object.create(null);
    model.genres.forEach(function (row) {
      have[row.genre] = true;
    });
    genreShelves().forEach(function (row) {
      if (!(have[row._genre] && (state.page !== 'home' || row.catalog.type === 'movie'))) add(row.id, row.title, [row]);
    });
    state.rows
      .filter(function (row) {
        return (
          catalogVisible(row.catalog) &&
          (row.items.length || !row.loaded) &&
          !/^(top|year|popular|trending|new|latest)$/i.test(row.catalog.id) &&
          ((state.page !== 'movie' && state.page !== 'series') || row.catalog.type === state.page)
        );
      })
      .forEach(function (row) {
        var id =
          'catalog:' +
          encodeURIComponent(
            row.addon.manifest.id + ':' + row.catalog.type + ':' + row.catalog.id + ':' + JSON.stringify(row.extra)
          );
        row._filterOpinions = true;
        if (row.addon.url === C.DEFAULT_ADDON && /^(week|upcoming)$/.test(row.catalog.id))
          id = 'trend:' + row.catalog.type + ':' + row.catalog.id;
        add(id, row.title || rowTitle(row), [row]);
      });
    var hide = config.homeHide ? config.homeHide.split(',') : [],
      place = Object.create(null);
    homeOrder().forEach(function (g, i) {
      place[g.id] = i;
    });
    specs = specs
      .filter(function (spec) {
        return hide.indexOf(homeGroup(spec.id)) < 0;
      })
      .map(function (spec, i) {
        return { spec: spec, at: place[homeGroup(spec.id)], i: i };
      })
      .sort(function (a, b) {
        return a.at - b.at || a.i - b.i;
      })
      .map(function (e) {
        return e.spec;
      });
    var shared = [];
    specs.forEach(function (spec) {
      if (
        spec.id !== 'continue' &&
        spec.id !== 'christmas' &&
        spec.id !== 'seasonal' &&
        !/^(genre-|trend:)/.test(spec.id)
      )
        shared = shared.concat(spec.rows);
    });
    oneRowEach(shared);
    return specs; // genre rows keep their whole list: an action thriller belongs in both
  }
  // Every genre the catalogue knows gets a row, also before any of its titles has loaded: it fetches its first page (kept in the shared
  // database cache) only when it scrolls into view. Kept between refreshes, so a row that has loaded never asks again.
  var genreShelfCache = Object.create(null);
  function genreShelves() {
    var types = state.page === 'movie' ? ['movie'] : state.page === 'series' ? ['series'] : ['movie', 'series'],
      out = [];
    (state.addons || []).forEach(function (addon) {
      ((addon.manifest && addon.manifest.catalogs) || []).forEach(function (cat) {
        if (cat.id !== 'top' || types.indexOf(cat.type) < 0) return;
        var g = C.extras(cat).filter(function (e) {
          return e.name === 'genre' && Array.isArray(e.options);
        })[0];
        ((g && g.options) || []).forEach(function (name) {
          var genre = R.genreKey(name),
            key = addon.url + '|' + cat.type + '|' + genre,
            row = genreShelfCache[key];
          if (['animation', 'kids', 'tvmovie', 'news', 'talk', 'soap'].indexOf(genre) >= 0) return; // cartoons live in Djeca; news, talk shows and soaps are not what people browse here
          if (!row) {
            row = genreShelfCache[key] = {
              id: 'genre-all:' + cat.type + ':' + genre,
              _genre: genre,
              title: R.genreLabel(name) + (types.length > 1 && cat.type === 'series' ? ' · serije' : ''),
              addon: addon,
              catalog: cat,
              extra: { genre: name },
              skip: 0,
              items: [],
              _filterOpinions: true
            };
            row._load = function () {
              if (row.loaded) return Promise.resolve();
              return (
                row._pending ||
                (row._pending = json(C.resourceURL(addon.url, 'catalog', cat.type, cat.id, row.extra), {
                  priority: 2
                }).then(
                  function (data) {
                    var raw = Array.isArray(data && data.metas) ? data.metas : [];
                    row.skip = raw.length;
                    row.items = catalogMetas(raw, addon.url);
                    row.loaded = true;
                    row.canMore = raw.length > 0;
                  },
                  function (error) {
                    row._pending = null;
                    throw error;
                  }
                ))
              );
            };
          }
          out.push(row);
        });
      });
    });
    return out;
  }
  function fillDiscovery(host, model) {
    wall(host, categorySpecs(model, false));
  }
  // Every category is its own row of wide frames, one under another. A row fetches its titles only when it scrolls into view.
  function wall(host, specs) {
    host.textContent = '';
    specs.forEach(function (spec) {
      spec.rows.forEach(function (row, i) {
        if (row.items.length || row._load) append(host, shelf(row, spec.id + '-' + i, true));
      });
    });
  }
  function refreshDiscovery() {
    var host = document.getElementById('discovery-rows');
    if (!host) return;
    if (state.layers.length || state.player || host.contains(document.activeElement)) {
      discoveryPending = true;
      return;
    }
    discoveryPending = false;
    // A refresh is not an entrance: every row keeps its height, how far it was moved sideways and how many titles it showed, so the page does not jump.
    var kept = {};
    host.querySelectorAll('[data-rail]').forEach(function (r) {
      kept[r.dataset.rail] = {
        left: Number(r.dataset.restoreLeft) || r.scrollLeft,
        shown: Number(r.dataset.shown) || 0,
        height: r.offsetHeight
      };
    });
    fillDiscovery(host, discoveryModel());
    host.querySelectorAll('[data-rail]').forEach(function (r) {
      var k = kept[r.dataset.rail];
      if (!k) return;
      r.dataset.restoreLeft = String(k.left);
      r.dataset.restoreCount = String(k.shown);
      if (k.height) r.style.minHeight = k.height + 'px';
    });
    mountShelves(host, false);
  }
  function prepareDiscovery(genre) {
    if (!state.ready) return;
    var scope = viewerScope(),
      entries = watchedEntries(),
      signature =
        state.generation +
        '|' +
        scope +
        '|' +
        (genre || '') +
        '|' +
        entries
          .slice(0, 8)
          .map(function (e) {
            return C.key(e.meta) + ':' + Math.floor((Number(e.at) || 0) / 60000);
          })
          .join('|');
    if (genreCache['prepared:' + signature] && Date.now() - genreCache['prepared:' + signature] < 600000) return;
    genreCache['prepared:' + signature] = Date.now();
    discoverySignature = signature;
    var run = discoveryRun,
      generation = state.generation;
    var recent = C.uniqueMetas(
      entries.slice(0, 8).map(function (e) {
        return e.meta;
      })
    ).slice(0, networkPolicy().slow ? 2 : 6);
    function valid() {
      return run === discoveryRun && generation === state.generation && scope === viewerScope() && !state.player;
    }
    Promise.all(
      recent.map(function (meta) {
        return (
          meta.genres && meta.genres.length ? Promise.resolve(meta) : getMeta(meta, { priority: 2, valid: valid })
        )
          .then(function (full) {
            if (full && C.key(full) === C.key(meta)) recommendations.enrich(full);
          })
          .catch(function () {});
      })
    )
      .then(function () {
        if (run !== discoveryRun || generation !== state.generation || scope !== viewerScope()) return null;
        var model = recommendations.build(state.rows, watchedEntries(), null, experience.opinions(), isToon),
          jobs = recommendations.genreJobs(state.addons, model, { genre: genre, limit: networkPolicy().slow ? 2 : 8 });
        return Promise.all(
          jobs.map(function (job) {
            var cached = genreCache[job.url];
            if (cached && Date.now() - cached.at < 600000) return Promise.resolve(cached.row);
            var pages = networkPolicy().slow ? [0] : [0, 40]; // two catalogue pages behind a genre row (the catalogue answers 40 titles from the page holding skip); Učitaj još fetches the rest when asked
            return Promise.all(
              pages.map(function (skip) {
                return json(
                  skip
                    ? C.resourceURL(
                        job.addon.url,
                        'catalog',
                        job.catalog.type,
                        job.catalog.id,
                        Object.assign({}, job.extra, { skip: skip })
                      )
                    : job.url,
                  { priority: 2, valid: valid }
                ).then(
                  function (data) {
                    return data && Array.isArray(data.metas) ? data.metas : [];
                  },
                  function (error) {
                    if (skip && !N.isCanceled(error)) return [];
                    throw error;
                  }
                );
              })
            )
              .then(function (lists) {
                job._skip = nextSkip(pages[pages.length - 1], lists[lists.length - 1].length, job.extra);
                /* Učitaj još goes on right after the last title it got */ job.items = catalogMetas(
                  [].concat.apply([], lists),
                  job.addon.url
                )
                  .slice(0, 250)
                  .map(function (m) {
                    if (!m.genres.length) m.genres = [String(job.extra.genre)];
                    return m;
                  });
                genreCache[job.url] = { row: job, at: Date.now() };
                return job;
              })
              .catch(function () {
                return null;
              });
          })
        );
      })
      .then(function (rows) {
        if (!rows || run !== discoveryRun || generation !== state.generation || scope !== viewerScope()) return;
        discoveryRows = discoveryRows
          .filter(function (row) {
            return row._discoveryGenre !== genre;
          })
          .concat(rows.filter(Boolean))
          .slice(-40);
        refreshDiscovery();
      });
  }
  // "Iznenadi me" in a children's profile: one cartoon picked at random from what Djeca can play.
  function surprise() {
    var ok = dubState().ok,
      pool =
        config.kidsDub && dubList
          ? dubList.filter(function (m) {
              return ok[m.id] && m.type === 'movie';
            })
          : [];
    if (!pool.length)
      pool = ((genrePageCache.kids && genrePageCache.kids.rows) || [])
        .reduce(function (all, row) {
          return all.concat(row.items || []);
        }, [])
        .filter(kidSafe);
    pool = pool.filter(function (m) {
      return m && !m._sample && !isDone(m) && experience.rating(m) !== -1;
    });
    if (!pool.length) {
      toast('Još nemam prijedlog. Pokušaj kad se katalozi učitaju');
      return;
    }
    openDetails(pool[Math.floor(Math.random() * pool.length)]);
  }
  // "Predloži mi": the viewer names a mood and how much time there is; LUMA offers three films from those genres, better rated ones more often.
  var MOODS = [
      ['Smijeh', ['comedy']],
      ['Napetost', ['thriller', 'mystery']],
      ['Akcija', ['action', 'adventure']],
      ['Nešto dirljivo', ['drama', 'romance']],
      ['Uz obitelj', ['family']],
      ['Strah', ['horror']]
    ],
    SPANS = [
      ['Do sat i pol', 0, 100],
      ['Oko dva sata', 100, 135],
      ['Svejedno', 0, 0]
    ];
  function openMood() {
    var layer = pushLayer('mood', 'Predloži mi'),
      mood = null,
      pool = [],
      at = 0,
      heading = '',
      note = '',
      restart = null;
    function step(title, options, pick, prefix) {
      layer.body.textContent = '';
      var grid = el('div', 'mood-grid');
      if (options.length < 3) grid.style.gridTemplateColumns = 'repeat(' + options.length + ',16rem)';
      append(layer.body, el('h1', 'mood-title', title), grid);
      options.forEach(function (o, i) {
        var b = button(
            '',
            function () {
              pick(o);
            },
            'mood-option',
            prefix + '-' + i
          ),
          sub = Array.isArray(o[1])
            ? o[1].map(R.genreLabel).join(' · ')
            : prefix !== 'span'
              ? ''
              : o[2]
                ? o[1]
                  ? o[1] + '–' + o[2] + ' min'
                  : 'do ' + o[2] + ' min'
                : 'bilo koje duljine';
        append(b, el('span', 'mood-name', o[0]));
        if (sub) append(b, el('span', 'mood-sub', sub));
        append(grid, b);
      });
      focus(grid.querySelector('button'));
    }
    function askMood() {
      step(
        'Kakav film ti se gleda?',
        MOODS,
        function (o) {
          mood = o;
          step('Koliko imaš vremena?', SPANS, load, 'span');
        },
        'mood'
      );
      var more = el('div', 'mood-extra');
      var together = button('', askTogether, 'mood-extra-option', 'mood-together'),
        previews = button(
          '',
          function () {
            popLayer();
            openPreviews();
          },
          'mood-extra-option',
          'mood-previews'
        );
      append(together, icon('people'), el('span', '', 'Gledajmo zajedno'));
      append(previews, icon('trailer'), el('span', '', 'Kino najave'));
      append(more, together, previews);
      append(layer.body, more);
    }
    // Films of the given genres that fit the time, minus what this profile has finished or turned down. Two catalogue pages per genre.
    function films(keys, span, then, skip) {
      layer.body.textContent = '';
      append(layer.body, el('p', 'loading', 'Biram prijedloge…'));
      var jobs = [];
      keys.forEach(function (key) {
        var job = recommendations
          .genreJobs(state.addons, { preferredGenres: [] }, { genre: key, limit: 2 })
          .filter(function (j) {
            return j.catalog.type === 'movie';
          })[0];
        if (job) jobs.push(job);
      });
      var urls = [];
      jobs.forEach(function (job) {
        urls.push(
          [job.url, job.addon.url],
          [
            C.resourceURL(
              job.addon.url,
              'catalog',
              'movie',
              job.catalog.id,
              Object.assign({}, job.extra, { skip: 50 })
            ),
            job.addon.url
          ]
        );
      });
      Promise.all(
        urls.map(function (u) {
          return json(u[0], { priority: 1 })
            .then(function (data) {
              return catalogMetas(data.metas, u[1]);
            })
            .catch(function () {
              return [];
            });
        })
      ).then(function (lists) {
        if (!layer.node.isConnected) return;
        var seen = Object.create(null);
        then(
          [].concat.apply([], lists).filter(function (m) {
            var mins = R.runtimeMinutes(m.runtime),
              key = C.key(m);
            if (
              seen[key] ||
              !m.poster ||
              (skip ? skip[key] : isDone(m) || experience.rating(m) === -1) ||
              isToon(m) ||
              (mins && mins < 60) ||
              (span[2] && mins && !(mins > span[1] && mins <= span[2]))
            )
              return false;
            seen[key] = true;
            return true;
          })
        );
      });
    }
    function load(span) {
      films(mood[1], span, function (list) {
        pool = list
          .map(function (m) {
            return { meta: m, score: (parseFloat(m.imdbRating) || 6) + Math.random() * 2.5 };
          })
          .sort(function (a, b) {
            return b.score - a.score;
          })
          .map(function (e) {
            return e.meta;
          });
        at = 0;
        heading = mood[0];
        note = '';
        restart = askMood;
        show();
      });
    }
    function show() {
      layer.body.textContent = '';
      var row = el('div', 'actions'),
        again = button(restart === askMood ? 'Promijeni izbor' : 'Ispočetka', restart, 'quiet', 'mood-again');
      if (!pool.length) {
        append(row, again);
        append(
          layer.body,
          textBlock(
            'Nema prijedloga za ovaj izbor',
            restart === askMood
              ? 'Probaj drugo raspoloženje ili više vremena'
              : 'Probajte s manje zabrana ili više vremena'
          ),
          row
        );
        focus(again);
        return;
      }
      var host = el('section', 'shelf similar picks'),
        rail = el('div', 'rail grid');
      pool.slice(at, at + 3).forEach(function (m, i) {
        append(
          rail,
          card(Object.assign({}, m, { _note: [m.releaseInfo, m.runtime].filter(Boolean).join(' · ') }), 'pick-' + i)
        );
      });
      // When the quiz still leaves three films and no agreement: the focus runs over them, slows down and stops on one.
      if (restart === askTogether && rail.children.length > 1)
        append(
          row,
          button(
            'Neka ChillDuck odluči',
            function () {
              var cards = Array.prototype.map.call(rail.children, function (slot) {
                  return slot.querySelector('button');
                }),
                stop = Math.floor(Math.random() * cards.length),
                steps = cards.length * 4 + stop,
                i = 0,
                still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              function done() {
                keysHeld = false;
                focus(cards[stop]);
                uiSound('ok');
                toast('Večeras gledate: ' + cards[stop].getAttribute('aria-label'));
              }
              if (still) {
                done();
                return;
              }
              keysHeld = true;
              setTimeout(function () {
                keysHeld = false;
              }, 9000); // the remote comes back whatever happens
              (function turn() {
                if (!layer.node.isConnected) {
                  keysHeld = false;
                  return;
                }
                focus(cards[i % cards.length]);
                uiSound('move');
                if (i === steps) {
                  setTimeout(done, 500);
                  return;
                }
                i++;
                setTimeout(turn, 90 + Math.pow(i / steps, 3) * 420);
              })();
            },
            'quiet',
            'mood-spin'
          )
        );
      if (pool.length > 3)
        append(
          row,
          button(
            'Druga tri',
            function () {
              at = at + 3 < pool.length ? at + 3 : 0;
              show();
            },
            'quiet',
            'mood-more'
          )
        );
      append(row, again);
      append(host, rail);
      append(layer.body, el('h1', 'mood-title' + (note ? ' has-note is-result' : ''), heading));
      if (note) append(layer.body, el('p', 'mood-note', note));
      append(layer.body, host, row);
      imageLoader.refresh();
      focus(rail.querySelector('button'));
    }
    // "Gledajmo zajedno": a short quiz for two to four viewers. Each says what they feel like and what they refuse tonight, on the
    // one remote in turn or each on their own phone (quiz.html, where nobody sees the others' answers). The answer is the films that
    // give everyone what they asked for, or the nearest thing when no such film exists. A viewer who names a profile also keeps out
    // what that profile has finished or turned down.
    var quiz = null,
      rosterTimer = null;
    function quizStop() {
      clearInterval(rosterTimer);
      if (quiz) {
        quiz.close();
        quiz = null;
      }
    }
    layer.cleanup = quizStop;
    function askTogether() {
      quizStop();
      var viewers = [],
        count = 2,
        ORDER = ['Prvi', 'Drugi', 'Treći', 'Četvrti'],
        people = config.profiles;
      restart = askTogether;
      function who(i) {
        if (people.length < 2) {
          ask(i, null);
          return;
        }
        step(
          ORDER[i] + ' gledatelj: tko si?',
          people
            .map(function (p) {
              return [profileName(p), p];
            })
            .concat([['Gost', null]]),
          function (o) {
            ask(i, o[1]);
          },
          'who'
        );
      }
      function ask(i, p) {
        var name = p ? profileName(p) : ORDER[i] + ' gledatelj';
        step(
          name + ': kakav film ti se gleda?',
          MOODS,
          function (want) {
            var rest = MOODS.filter(function (o) {
              return o !== want;
            }).concat([['Sve može', []]]);
            step(
              name + ': a što večeras nikako?',
              rest,
              function (veto) {
                viewers[i] = { label: want[0], want: want[1], veto: veto[1], profile: p };
                if (i < count - 1) hand(i + 1);
                else time();
              },
              'veto'
            );
          },
          'mood'
        );
      }
      function hand(i) {
        layer.body.textContent = '';
        var row = el('div', 'actions'),
          go = button(
            'Idemo',
            function () {
              who(i);
            },
            'primary',
            'together-next'
          );
        append(row, go);
        append(
          layer.body,
          el('h1', 'mood-title has-note', 'Daljinski ide dalje'),
          el('p', 'mood-note', ORDER[i] + ' gledatelj odgovara na ista pitanja'),
          row
        );
        focus(go);
      }
      function time() {
        step('Koliko imate vremena?', SPANS, find, 'span');
      }
      function find(span) {
        var keys = [],
          labels = [],
          skip = null,
          all = viewers.length > 2 ? 'sve' : 'oboje';
        viewers.forEach(function (v) {
          v.want.forEach(function (k) {
            if (keys.indexOf(k) < 0) keys.push(k);
          });
          if (labels.indexOf(v.label) < 0) labels.push(v.label);
          if (v.profile) {
            skip = skip || Object.create(null);
            var mine = profileSkips(v.profile);
            Object.keys(mine).forEach(function (k) {
              skip[k] = true;
            });
          }
        });
        films(
          keys,
          span,
          function (list) {
            var picks = R.together(list, viewers),
              full = picks.filter(function (e) {
                return e.fits === viewers.length;
              });
            pool = (full.length >= 3 ? full : picks).map(function (e) {
              return e.meta;
            });
            at = 0;
            heading = labels.join(' + ');
            note =
              full.length >= 3
                ? 'Ovi filmovi pogađaju ' + all
                : full.length
                  ? 'Malo je filmova za ' + all + ', pa su prvi oni, a zatim najbliži'
                  : 'Nema filma koji pogađa ' + all + '. Ovo je najbliže';
            show();
          },
          skip
        );
      }
      // On phones: the TV shows a code and counts the answers as they arrive; whoever holds the remote decides when everyone is in.
      function phones() {
        var id = randomId(),
          answers = {},
          order = [],
          box = el('div', 'quiz-code'),
          seen = el('p', 'quiz-count', 'Još nitko nije odgovorio'),
          row = el('div', 'actions'),
          go = button(
            'Pokaži filmove',
            function () {
              viewers = order.map(function (k) {
                return answers[k];
              });
              quizStop();
              time();
            },
            'primary',
            'quiz-go'
          ),
          names = people.length > 1 ? people.map(profileName) : [];
        go.disabled = true;
        layer.body.textContent = '';
        append(row, go, button('Odustani', askTogether, 'quiet', 'quiz-cancel'));
        append(box, el('p', 'loading', 'Pripremam kôd…'));
        append(
          layer.body,
          el('h1', 'mood-title has-note is-result', 'Svatko odgovara na svom mobitelu'),
          el('p', 'mood-note', 'Skenirajte kôd. Odgovori ostaju skriveni dok ne pritisnete „Pokaži filmove“'),
          box,
          seen,
          row
        );
        focus(row.lastChild);
        quiz = channel('luma-quiz-' + id, function (event, data) {
          if (event === 'hello') {
            quiz.say('roster', { names: names });
            return;
          }
          var want = MOODS[data.want],
            veto = MOODS[data.veto],
            key = String(data.who || '');
          if (event !== 'answer' || !want || !/^[0-9a-f]{8,24}$/.test(key)) return;
          if (!answers[key] && order.length >= 4) {
            quiz.say('full', { who: key });
            return;
          }
          stopSaver();
          idleReset();
          if (!answers[key]) order.push(key);
          answers[key] = {
            label: want[0],
            want: want[1],
            veto: veto && veto !== want ? veto[1] : [],
            profile: (people.length > 1 && people[data.profile]) || null
          };
          quiz.say('got', { who: key });
          seen.textContent = 'Odgovorilo: ' + order.length;
          if (go.disabled && order.length > 1) {
            go.disabled = false;
            focus(go);
          }
        });
        rosterTimer = setInterval(function () {
          if (quiz) quiz.say('roster', { names: names });
        }, 3000);
        typeCall({ action: 'quiz-qr', id: id }).then(
          function (reply) {
            if (box.isConnected) {
              box.textContent = '';
              append(box, codeImage(String(reply.qr || ''), 'QR kôd za kviz na mobitelu'));
            }
          },
          function () {
            if (box.isConnected) {
              box.textContent = '';
              append(box, el('p', 'note', 'Kôd trenutačno nije dostupan. Odgovorite na televizoru'));
            }
          }
        );
      }
      step(
        'Kako odgovarate?',
        [
          ['Na televizoru', 0],
          ['Na mobitelima', 1]
        ],
        function (o) {
          if (o[1]) {
            phones();
            return;
          }
          step(
            'Koliko vas gleda?',
            [
              ['Dvoje', 2],
              ['Troje', 3],
              ['Četvero', 4]
            ],
            function (n) {
              count = n[1];
              who(0);
            },
            'count'
          );
        },
        'how'
      );
    }
    askMood();
  }
  // "Nove epizode": the most recently watched series are asked for their episode lists a few times a day.
  var newEps = { scope: '', at: 0, items: [], soon: [], loading: false };
  function loadNewEpisodes() {
    var scope = viewerScope();
    if (newEps.loading || (newEps.scope === scope && Date.now() - newEps.at < 3 * 3600000)) return;
    var last = Object.create(null);
    Object.keys(history).forEach(function (k) {
      var h = history[k];
      if (!h || !h.meta || h.meta.type !== 'series' || !h.videoId) return;
      var key = C.key(h.meta);
      if (!last[key] || h.at > last[key].at) last[key] = h;
    });
    var recent = Object.keys(last)
      .map(function (k) {
        return last[k];
      })
      .sort(function (a, b) {
        return b.at - a.at;
      })
      .slice(0, networkPolicy().slow ? 4 : 10);
    newEps.loading = true;
    Promise.all(
      recent.map(function (h) {
        var meta = C.cleanMeta(h.meta);
        return !meta
          ? null
          : getMeta(meta, { priority: 1 })
              .then(function (full) {
                if (!full) return null;
                var ep = R.newEpisode(full.videos, h.videoId, Date.now()),
                  due = ep ? null : R.comingEpisode(full.videos, h.videoId, Date.now());
                return ep
                  ? Object.assign({}, full, { _note: 'Nova epizoda · S' + ep.season + ' E' + ep.episode })
                  : due
                    ? Object.assign({}, full, {
                        _soon: true,
                        _note:
                          new Date(Date.parse(due.released)).toLocaleDateString('hr-HR', {
                            day: 'numeric',
                            month: 'numeric'
                          }) +
                          ' · S' +
                          due.season +
                          ' E' +
                          due.episode
                      })
                    : null;
              })
              .catch(function () {
                return null;
              });
      })
    ).then(function (list) {
      var had = newEps.items.length + newEps.soon.length;
      list = list.filter(Boolean);
      newEps = {
        scope: scope,
        at: Date.now(),
        items: list.filter(function (m) {
          return !m._soon;
        }),
        soon: list.filter(function (m) {
          return m._soon;
        }),
        loading: false
      };
      if (viewerScope() === scope && (list.length || had)) refreshDiscovery();
    });
  }
  function plural(n, one, few, many) {
    var d = n % 10,
      t = n % 100;
    return n + ' ' + (d === 1 && t !== 11 ? one : d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many);
  }
  function openYear() {
    var y = new Date().getFullYear(),
      stats = R.yearStats(
        Object.keys(history).map(function (k) {
          return history[k];
        }),
        y
      ),
      layer = pushLayer('year', 'Tvoja ' + y + '. na ChillDucku');
    if (!stats.titles) {
      append(layer.body, textBlock('Još nema što zbrojiti', 'Pregled se puni kako gledaš'));
      return;
    }
    var wrap = el('div', 'year-wrap'),
      copy = el('div', 'year-copy'),
      posters = el('div', 'year-posters'),
      lines = [
        plural(stats.films, 'film', 'filma', 'filmova') + ' i ' + plural(stats.series, 'serija', 'serije', 'serija')
      ];
    if (stats.genre) lines.push('Najviše gledaš: ' + stats.genre);
    if (stats.actor) lines.push('Najčešće lice: ' + stats.actor);
    append(
      copy,
      brandMark(),
      el('p', 'year-label', 'Tvoja ' + y + '.'),
      el(
        'h1',
        '',
        stats.hours >= 1
          ? plural(stats.hours, 'sat', 'sata', 'sati')
          : plural(stats.titles, 'naslov', 'naslova', 'naslova')
      )
    );
    lines.forEach(function (text) {
      append(copy, el('p', 'year-line', text));
    });
    stats.top.forEach(function (m) {
      if (m.poster) append(posters, image(m.poster, 'year-poster', m.name));
    });
    append(wrap, copy, posters);
    append(layer.body, wrap);
    imageLoader.refresh();
  }
  // Typing on a phone: the search screen shows a QR code; whatever is typed on the page it opens lands in the search box here.
  var TYPE_API = 'https://nhhwewykhznnlsorgtax.supabase.co/functions/v1/profiles',
    typeLink = { id: '', qr: '', at: 0, seen: '' },
    typeTimer = null,
    typeLayer = null;
  function typeCall(body) {
    return fetch(TYPE_API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) {
        var e = new Error('type ' + r.status);
        e.code = r.status;
        throw e;
      }
      return r.json();
    });
  }
  function cloud(body) {
    var signed = signedIn() && /^s1\./.test(config.account.session);
    return typeCall(
      signedIn() ? Object.assign({ account: config.account.id, session: config.account.session }, body) : body
    ).catch(function (error) {
      if (signed && error && error.code === 401) signedOutHere();
      throw error;
    });
  } // 401 on a device session: it was signed out
  function typeLive() {
    return !!typeLink.id && Date.now() - typeLink.at < 18 * 60000;
  }
  // Reads what the phone sent, while the code is on screen and after the phone has written once (until the search screen is left).
  function typePoll(apply, alive) {
    clearTimeout(typeTimer);
    if (!typeLive() || (!typeLayer && !typeLink.seen && state.page !== 'search')) return;
    typeTimer = setTimeout(
      function () {
        if (!alive()) return;
        if (
          document.hidden ||
          state.player ||
          (state.layers.length && state.layers[state.layers.length - 1] !== typeLayer)
        ) {
          typePoll(apply, alive);
          return;
        }
        typeCall({ action: 'type-read', id: typeLink.id }).then(
          function (row) {
            if (!alive()) return;
            if (row.sent_at && row.sent_at !== typeLink.seen) {
              typeLink.seen = row.sent_at;
              if (typeLayer && state.layers[state.layers.length - 1] === typeLayer) popLayer();
              stopSaver();
              idleReset();
              apply(String(row.text || ''), row.go === true);
            }
            typePoll(apply, alive);
          },
          function () {
            if (alive()) typePoll(apply, alive);
          }
        );
      },
      typeLink.seen ? 1000 : 2000
    );
  }
  function codeLayer(title, heading, texts) {
    var layer = pushLayer('phone', title),
      wrap = el('div', 'login-layout'),
      copy = el('div', 'login-copy'),
      panel = el('div', 'login-code-panel'),
      steps = el('ol', 'login-steps');
    append(copy, el('h1', '', heading));
    texts.forEach(function (text, i) {
      append(steps, append(el('li'), el('span', 'login-step', i + 1), el('span', '', text)));
    });
    append(copy, steps);
    append(wrap, copy, panel);
    append(layer.body, wrap);
    return { layer: layer, copy: copy, panel: panel };
  }
  function codeImage(svg, alt) {
    var img = el('img', 'login-qr');
    img.alt = alt;
    img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
    return img;
  }
  function openPhone(apply, alive) {
    var view = codeLayer('Tipkaj mobitelom', 'Piši na mobitelu', [
        'Skeniraj kôd kamerom mobitela',
        'Upiši naslov ili glumca',
        'Tekst se pojavi na televizoru'
      ]),
      layer = view.layer,
      panel = view.panel;
    typeLayer = layer;
    layer.cleanup = function () {
      typeLayer = null;
    };
    function show() {
      if (!layer.node.isConnected) return;
      panel.textContent = '';
      append(panel, codeImage(typeLink.qr, 'QR kôd za tipkanje mobitelom'));
      typePoll(apply, alive);
    }
    if (typeLive() && Date.now() - typeLink.at < 10 * 60000) {
      show();
      return;
    }
    append(panel, el('p', 'loading', 'Pripremam kôd…'));
    typeCall({ action: 'type-open' }).then(
      function (row) {
        typeLink = { id: String(row.id), qr: String(row.qr || ''), at: Date.now(), seen: '' };
        show();
      },
      function () {
        if (layer.node.isConnected) {
          panel.textContent = '';
          append(panel, el('p', 'note', 'Kôd trenutačno nije dostupan. Pokušaj ponovno'));
        }
      }
    );
  }
  // Phone as a remote. The TV makes up a channel name once and keeps listening on it; the phone page (remote.html, reached by the QR code)
  // sends key names and search text there. Supabase Realtime carries them; the key below is the project's public one and opens no table.
  var REMOTE_KEY = 'sb_publishable_AKLiHnKIVX1NCnPjgW3xYg_hlvq04Fe',
    REMOTE_KEYS = { up: 38, down: 40, left: 37, right: 39, ok: 13, back: 27, play: 179, rew: 412, fwd: 417 },
    remote = null;
  function remoteId() {
    return /^[0-9a-f]{24}$/.test(config.remote || '') ? config.remote : '';
  }
  function randomId() {
    var bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.prototype.map
      .call(bytes, function (b) {
        return ('0' + b.toString(16)).slice(-2);
      })
      .join('');
  }
  // A Realtime broadcast channel: hands every message to `handle`, reconnects by itself until closed, and can say something back.
  function channel(name, handle) {
    var topic = 'realtime:' + name,
      ref = 0,
      ws = null,
      beat = null,
      retry = null,
      closed = false,
      joined = false;
    function raw(to, event, payload) {
      if (ws && ws.readyState === 1)
        ws.send(JSON.stringify({ topic: to, event: event, payload: payload, ref: String(++ref) }));
    }
    function open() {
      if (closed || !window.WebSocket) return;
      joined = false;
      var mine;
      try {
        mine = ws = new WebSocket(
          'wss://nhhwewykhznnlsorgtax.supabase.co/realtime/v1/websocket?apikey=' + REMOTE_KEY + '&vsn=1.0.0'
        );
      } catch (_) {
        return;
      }
      mine.onopen = function () {
        raw(topic, 'phx_join', { config: { broadcast: { self: false } } });
        clearInterval(beat);
        beat = setInterval(function () {
          raw('phoenix', 'heartbeat', {});
        }, 25000);
      };
      mine.onmessage = function (e) {
        var m;
        try {
          m = JSON.parse(e.data);
        } catch (_) {
          return;
        }
        if (!m || m.topic !== topic) return;
        if (m.event === 'phx_reply' && m.payload && m.payload.status === 'ok') joined = true;
        else if (m.event === 'broadcast' && m.payload) handle(m.payload.event, m.payload.payload || {});
      };
      mine.onclose = function () {
        if (ws !== mine) return;
        clearInterval(beat);
        joined = false;
        if (!closed) retry = setTimeout(open, 5000);
      };
    }
    open();
    return {
      say: function (event, payload) {
        if (joined) raw(topic, 'broadcast', { type: 'broadcast', event: event, payload: payload });
      },
      alive: function () {
        return !!ws && ws.readyState < 2;
      },
      close: function () {
        closed = true;
        clearTimeout(retry);
        clearInterval(beat);
        if (ws) ws.close();
      }
    };
  }
  function pressKey(code) {
    var e;
    try {
      e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true });
    } catch (_) {
      return;
    }
    Object.defineProperty(e, 'keyCode', {
      get: function () {
        return code;
      }
    });
    Object.defineProperty(e, 'which', {
      get: function () {
        return code;
      }
    });
    (document.activeElement || document.body).dispatchEvent(e);
  }
  // A title picked on the phone opens here; a children's profile ignores it, since the phone searches the whole catalogue.
  function remoteDo(event, data) {
    if (document.hidden && event !== 'hello') return;
    if (event === 'open' || event === 'text') {
      stopSaver();
      idleReset();
    }
    if (event === 'key' && REMOTE_KEYS[data.k]) pressKey(REMOTE_KEYS[data.k]);
    else if (event === 'text' && typeof data.text === 'string' && data.text.trim()) window.lumaVoice(data.text);
    else if (event === 'open' && !introOn && !kidsOnly()) window.lumaOpen(String(data.type), String(data.id));
    else if (event === 'seek' && state.player && typeof data.to === 'number' && isFinite(data.to))
      state.player.to(data.to);
    else if (event === 'hello') {
      if (remote) remote.say('here', {});
      if (state.player) state.player.tell();
    }
  }
  function remoteListen() {
    if (remote) {
      remote.close();
      remote = null;
    }
    if (remoteId()) remote = channel('luma-' + remoteId(), remoteDo);
  }
  // The viewer connects their own TorBox account. The key is pasted on the phone
  // (key.html, reached by a QR code), arrives over a one-off Realtime channel, is tried once against Torrentio, and is then kept only
  // in this TV's settings, inside the address of the Torrentio addon it configures. It is never shown, logged or sent anywhere else.
  function hasSources() {
    return config.addons.some(function (u) {
      return TORBOX_ADDON.test(u);
    });
  }
  // Signing in with TorBox: TorBox's own code, approved on tor.box/link, brings the account's key and its profiles. Pasting the
  // API key stays as a way round. With `prove` it only checks that the account is the one this device runs on (a forgotten PIN).
  function openTorbox(done, prove, first) {
    var touch = touchScreen(),
      view = codeLayer(
        prove ? 'Zaboravljen PIN' : 'Prijava s TorBoxom',
        prove ? 'Potvrdi svojim TorBoxom' : first ? 'Prijavi se s TorBoxom i gledaj' : 'Prijavi se s TorBoxom',
        [
          touch ? 'Stisni Otvori TorBox' : 'Skeniraj kôd kamerom mobitela ili otvori tor.box/link',
          'Prijavi se u TorBox i potvrdi kôd s ovog ekrana',
          prove ? 'Nakon toga biraš novi PIN' : 'ChillDuck se sam poveže i vrati tvoje profile'
        ]
      ),
      layer = view.layer,
      panel = view.panel,
      id = randomId(),
      link = null,
      busy = false,
      timer = null,
      alive = true,
      here = el('p', 'note');
    here.setAttribute('role', 'status');
    append(
      view.copy,
      el('p', 'note', 'Profili se spremaju uz tvoj TorBox račun. Nemaš TorBox? Račun otvaraš na torbox.app'),
      here
    );
    layer.cleanup = function () {
      alive = false;
      clearTimeout(timer);
      if (link) {
        link.close();
        link = null;
      }
    };
    if (!M.lite && !touch)
      append(
        view.copy,
        button(
          'Imam API ključ',
          function () {
            window.open('key.html#' + id + '.here', '_blank');
          },
          'quiet',
          'torbox-here'
        )
      );
    if (first) {
      var later = button(
        'Kasnije',
        function () {
          popLayer();
          firstProfile();
        },
        'quiet',
        'setup-later'
      );
      layer.node.classList.add('setup');
      view.copy.insertBefore(brandMark(), view.copy.firstChild);
      append(touch ? layer.body : view.copy, later);
      focus(later);
    }
    function answer(ok, message) {
      if (link) link.say('result', { ok: ok, message: message });
      here.textContent = message || '';
    }
    function fail(message, again) {
      busy = false;
      answer(false, message);
      if (again) retry(message);
    }
    function finish(row, device) {
      if (!alive) return;
      busy = true;
      if (prove) {
        (signedIn()
          ? Promise.resolve(config.account.id)
          : typeCall({ action: 'torbox-login', key: torboxKey(), proof: true }).then(function (r) {
              return r.account;
            })
        ).then(
          function (account) {
            if (!alive) return;
            if (account !== row.account) {
              fail('To nije TorBox račun s ovog uređaja', device);
              return;
            }
            answer(true, M.lite ? 'Potvrđeno. Nastavi na televizoru' : 'Potvrđeno. Vrati se u ChillDuck');
            popLayer();
            done();
          },
          function () {
            fail('Provjera nije uspjela. Pokušaj ponovno', device);
          }
        );
        return;
      }
      // One real question to Torrentio tells a working key from an ended subscription, which comes back as a single "error" entry.
      fetch('https://torrentio.strem.fun/torbox=' + row.key + '/stream/movie/tt0126029.json')
        .then(function (r) {
          if (!r.ok) throw new Error('http ' + r.status);
          return r.json();
        })
        .then(function (reply) {
          var streams = (reply && reply.streams) || [];
          if (!alive) return;
          if (
            streams.length &&
            streams.every(function (x) {
              return /error/i.test(String(x.name || ''));
            })
          ) {
            fail('TorBox ne prihvaća ovaj račun ili pretplata nije aktivna', device);
            return;
          }
          signIn(row);
          answer(true, M.lite ? '' : 'Prijavljen si. Vrati se u ChillDuck');
          toast('Prijavljen si s TorBoxom');
          popLayer();
          loadCatalogs();
          render();
          if (done) done(row);
        })
        .catch(function () {
          fail('Provjera nije uspjela. Pokušaj ponovno za koju minutu', device);
        });
    }
    // TorBox does not publish the key's shape: anything that is safe inside an address and long enough to be a key is tried.
    function take(event, data) {
      if (event === 'hello') {
        link.say('here', {});
        return;
      }
      var key = String(data.key || '').trim();
      if (event !== 'key' || busy) return;
      if (!/^[A-Za-z0-9._~-]{16,120}$/.test(key)) {
        answer(false, 'To ne izgleda kao TorBox API ključ. Kopiraj ga ponovno');
        return;
      }
      busy = true;
      here.textContent = 'Provjeravam ključ…';
      typeCall(
        prove
          ? { action: 'torbox-login', key: key, proof: true }
          : { action: 'torbox-login', key: key, label: deviceName(), old: config.account && config.account.session }
      ).then(
        function (row) {
          finish(row, false);
        },
        function (error) {
          fail(
            error && error.code === 401
              ? 'TorBox ne prihvaća ovaj ključ'
              : 'Provjera ključa nije uspjela. Pokušaj ponovno za koju minutu'
          );
        }
      );
    }
    link = channel('luma-key-' + id, take);
    function retry(message) {
      clearTimeout(timer);
      panel.textContent = '';
      append(panel, el('p', 'note', message), button('Novi kôd', start, 'primary', 'torbox-retry'));
      focus(panel.querySelector('button'));
    }
    function start() {
      clearTimeout(timer);
      panel.textContent = '';
      here.textContent = '';
      append(panel, el('p', 'loading', 'Pripremam kôd…'));
      typeCall({ action: 'torbox-start' }).then(
        function (row) {
          if (!alive) return;
          var until = Date.now() + (row.expires || 600) * 1000;
          panel.textContent = '';
          if (!touch) append(panel, codeImage(String(row.qr || ''), 'QR kôd za prijavu u TorBox'));
          append(panel, el('p', 'torbox-code', String(row.code || '')), el('p', 'note', 'Kôd za tor.box/link'));
          if (!M.lite)
            append(
              panel,
              button(
                'Otvori TorBox',
                function () {
                  window.open(String(row.link), '_blank');
                },
                touch ? 'primary' : 'quiet',
                'torbox-open'
              )
            );
          if (touch) {
            var field = el('input', 'search-box');
            field.type = 'text';
            field.placeholder = 'ili zalijepi TorBox API ključ';
            field.setAttribute('aria-label', 'TorBox API ključ');
            field.setAttribute('autocapitalize', 'none');
            field.setAttribute('autocomplete', 'off');
            field.spellcheck = false;
            field.setAttribute('enterkeyhint', 'go');
            field.addEventListener('keydown', function (e) {
              if (e.key === 'Enter') {
                e.preventDefault();
                take('key', { key: field.value });
              }
            });
            append(panel, field);
          }
          (function poll() {
            timer = setTimeout(
              function () {
                if (!alive) return;
                if (busy) {
                  poll();
                  return;
                }
                if (Date.now() > until) {
                  retry('Kôd je istekao');
                  return;
                }
                typeCall({
                  action: 'torbox-poll',
                  device: row.device,
                  label: deviceName(),
                  proof: !!prove,
                  old: config.account && config.account.session
                }).then(
                  function (r) {
                    if (!alive || busy) return;
                    if (r.status === 'pending') poll();
                    else finish(r, true);
                  },
                  function (error) {
                    if (!alive) return;
                    if (error && error.code === 410) retry('Kôd je istekao');
                    else poll();
                  }
                );
              },
              Math.max(3, row.interval || 5) * 1000
            );
          })();
        },
        function () {
          if (alive) retry('Kôd trenutačno nije dostupan');
        }
      );
    }
    start();
  }
  // The first screen of a new TV: the logo lands here from the opening, beside the one way in, a TorBox account. An account that
  // already has profiles goes straight to them; a new one makes its first.
  function openSetup() {
    openTorbox(
      function (row) {
        if (row && row.profiles && row.profiles.length) {
          if (config.profiles.length > 1 && !kidsOnly()) openProfiles();
        } else firstProfile();
      },
      false,
      true
    );
  }
  // The viewer's own profile on a TV that just got its sources: a face, then a name, then the three welcome screens.
  function firstProfile() {
    if (config.welcomed) return;
    var p = profile(),
      layer = pushLayer('profiles', 'Tvoj profil'),
      grid = el('div', 'profile-grid');
    append(layer.body, el('p', 'profile-hint', 'Napravi svoj profil: odaberi patkicu'));
    faceTiles(
      grid,
      D.ready.map(function (_, n) {
        return n;
      }),
      'first-face-',
      function (n, own) {
        p.avatar = n;
        if (own) {
          p.duck = own;
          p.own = true;
        }
        config.welcomed = true;
        saveSettings();
        popLayer();
        render();
        openWelcome();
        renameProfile(p);
      }
    );
    append(layer.body, grid);
    focus(grid.children[1]);
  }
  function openRemote() {
    var view = codeLayer('Mobitel kao daljinski', 'Mobitel kao daljinski', [
        'Skeniraj kôd kamerom mobitela',
        'Na mobitelu se otvore strelice, OK, natrag i pretraga s plakatima',
        'Dodaj tu stranicu na početni zaslon mobitela pa je imaš uvijek pri ruci'
      ]),
      layer = view.layer,
      panel = view.panel;
    function fresh() {
      config.remote = randomId();
      saveSettings();
      remoteListen();
    }
    function show() {
      panel.textContent = '';
      append(panel, el('p', 'loading', 'Pripremam kôd…'));
      var id = remoteId();
      typeCall({ action: 'remote-qr', id: id }).then(
        function (row) {
          if (!layer.node.isConnected || id !== remoteId()) return;
          panel.textContent = '';
          append(panel, codeImage(String(row.qr || ''), 'QR kôd za daljinski na mobitelu'));
        },
        function () {
          if (layer.node.isConnected) {
            panel.textContent = '';
            append(panel, el('p', 'note', 'Kôd trenutačno nije dostupan. Pokušaj ponovno'));
          }
        }
      );
    }
    var reset = button(
      'Odspoji povezane mobitele',
      function () {
        fresh();
        show();
        toast('Stari kôd više ne vrijedi. Skeniraj novi');
      },
      'quiet',
      'remote-reset'
    );
    append(view.copy, el('p', 'note', 'Tko skenira kôd, upravlja ovim televizorom dok ga ne odspojiš'), reset);
    if (!remoteId()) fresh();
    show();
    focus(reset);
  }
  // Rows under a title's details. A film the viewer has finished carries a check mark.
  function detailRail(host, title, items, prefix, extra) {
    var rail = el('div', 'rail wide');
    items.forEach(function (x, i) {
      var slot = card(x, prefix + '-' + i, null, true);
      if (isDone(x)) append(slot.querySelector('.card-art'), append(el('span', 'episode-seen'), icon('check')));
      append(rail, slot);
    });
    append(host, append(el('div', 'shelf-head'), el('h2', '', title), extra), rail);
    railArrows(host, rail);
    host.hidden = false;
    imageLoader.refresh();
  }
  // The full entry adds what a catalogue row lacks: cast photos and the other films of a series.
  var TMDB_EN = C.DEFAULT_ADDON,
    castPhotos = Object.create(null);
  function tmdbExtras(m) {
    if (m._sample || !/^tt\d+$/.test(m.id)) return Promise.resolve({});
    return json(C.resourceURL(TMDB_EN, 'meta', m.type, m.id), { priority: 1 })
      .then(function (data) {
        var meta = (data && data.meta) || {};
        ((meta.app_extras || {}).cast || []).forEach(function (c) {
          if (c && c.name && /^https:\/\/image\.tmdb\.org\//.test(c.photo || ''))
            castPhotos[String(c.name).toLowerCase()] = c.photo;
        });
        return meta;
      })
      .catch(function () {
        return {};
      });
  }
  function yearOf(meta) {
    var match = String(meta.releaseInfo || '').match(/(?:19|20)\d{2}/);
    return match ? Number(match[0]) : 0;
  }
  function collectionRow(host, m, extras) {
    var links = (extras.links || [])
      .filter(function (l) {
        return l && /^tmdb:\d+$/.test(l.url || '');
      })
      .slice(0, 14);
    if (!links.length || m.type !== 'movie') return Promise.resolve({});
    return Promise.all(
      links.map(function (l) {
        return json(C.resourceURL(TMDB_EN, 'meta', 'movie', l.url), { priority: 1 })
          .then(function (d) {
            var x = d && d.meta;
            return x && /^tt\d+$/.test(x.imdb_id || '')
              ? C.cleanMeta(
                  {
                    id: x.imdb_id,
                    type: 'movie',
                    name: x.name,
                    poster: x.poster,
                    background: x.background,
                    releaseInfo: x.releaseInfo,
                    genres: x.genres,
                    description: x.description
                  },
                  TMDB_EN
                )
              : null;
          })
          .catch(function () {
            return null;
          });
      })
    ).then(function (list) {
      if (!host.isConnected) return {};
      var seen = Object.create(null),
        items = [m]
          .concat(list)
          .filter(function (x) {
            if (!x || seen[x.id] || (kidsOnly() && !kidSafe(x))) return false;
            seen[x.id] = true;
            return true;
          })
          .sort(function (a, b) {
            return (yearOf(a) || 9999) - (yearOf(b) || 9999);
          });
      if (items.length > 1)
        detailRail(
          host,
          'Cijeli serijal',
          items,
          'series',
          button(
            'Gledaj redom',
            function () {
              var start =
                items.filter(function (x) {
                  return !isDone(x);
                })[0] || items[0];
              marathon = { list: items, until: Date.now() + 12 * 3600000 };
              toast('Filmovi serijala puštaju se redom');
              if (start.id === m.id) openStreams(m, m.id, null, true);
              else openDetails(start, true, null, true);
            },
            'quiet',
            'series-marathon'
          )
        );
      return seen;
    });
  }
  // Slično ovome and the picks after a film: TMDB's own recommendations for the title first; the genre match below only when it has too few.
  function similarTo(m, skip, limit, then) {
    if (m._sample || ['movie', 'series'].indexOf(m.type) < 0) return;
    function fits(x) {
      return (
        x &&
        /^tt\d+$/.test(x.id) &&
        x.id !== m.id &&
        !skip[x.id] &&
        !isDone(x) &&
        experience.rating(x) !== -1 &&
        (isToon(m) || !isToon(x)) &&
        (!kidsOnly() || kidSafe(x))
      );
    }
    tmdbExtras(m).then(function (meta) {
      var picks = ((meta.app_extras || {}).recommendations || [])
        .map(function (x) {
          return C.cleanMeta(x, TMDB_EN);
        })
        .filter(fits)
        .slice(0, limit);
      if (picks.length >= 3) then(picks);
      else similarByGenre(m, fits, limit, then);
    });
  }
  function similarByGenre(m, fits, limit, then) {
    var jobs = [];
    (m.genres || []).slice(0, 2).forEach(function (g) {
      var job = recommendations
        .genreJobs(state.addons, { preferredGenres: [] }, { genre: R.genreKey(g), limit: 2 })
        .filter(function (j) {
          return j.catalog.type === m.type;
        })[0];
      if (job) jobs.push(job);
    });
    if (!jobs.length) return;
    Promise.all(
      jobs.map(function (job) {
        return json(job.url, { priority: 2 })
          .then(function (data) {
            return catalogMetas(data.metas, job.addon.url);
          })
          .catch(function () {
            return [];
          });
      })
    ).then(function (lists) {
      var items = R.similar(m, lists[0].concat(lists[1] || []), 40)
        .filter(fits)
        .slice(0, limit);
      if (items.length >= 3) then(items);
    });
  }
  function similarRow(host, m, skip) {
    similarTo(m, skip, 7, function (items) {
      if (host.isConnected) detailRail(host, 'Slično ovome', items, 'similar');
    });
  }
  // When a film ends: three similar ones, each one press away from playing. It opens over the film's details, so Back lands there.
  function openAfter(m) {
    var top = state.layers[state.layers.length - 1];
    similarTo(m, {}, 3, function (items) {
      if (state.layers[state.layers.length - 1] !== top || state.player) return;
      var layer = pushLayer('mood after', 'Kraj filma'),
        host = el('section', 'shelf similar picks'),
        rail = el('div', 'rail grid');
      items.forEach(function (x, i) {
        var slot = card(
          Object.assign({}, x, { _note: [x.releaseInfo, x.runtime].filter(Boolean).join(' · ') }),
          'after-' + i
        );
        slot.addEventListener(
          'click',
          function (e) {
            e.stopPropagation();
            openDetails(x, true);
          },
          true
        );
        append(rail, slot);
      });
      append(host, rail);
      append(layer.body, el('h1', 'mood-title', 'Što sljedeće?'), host);
      imageLoader.refresh();
      focus(rail.querySelector('button'));
    });
  }
  // An actor's page: what the catalogue search finds under the name, newest first.
  function findPerson(name) {
    var layer = pushLayer('person', name),
      head = el('div', 'person-head'),
      photo = castPhotos[name.toLowerCase()],
      wait = el('p', 'loading', 'Tražim naslove…'),
      host = el('section', 'shelf similar');
    if (photo) {
      var img = el('img', 'person-photo');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.src = photo;
      append(head, img);
    }
    append(head, append(el('div'), el('h1', '', name), el('p', 'note', 'Filmovi i serije, od najnovijih')));
    append(layer.body, head, wait, host);
    Promise.all(
      Q.jobs(state.addons, name).map(function (row) {
        return json(C.resourceURL(row.addon.url, 'catalog', row.catalog.type, row.catalog.id, row.extra), {
          priority: 1
        })
          .then(function (data) {
            return catalogMetas(data.metas, row.addon.url);
          })
          .catch(function () {
            return [];
          });
      })
    ).then(function (lists) {
      if (!layer.node.isConnected) return;
      wait.remove();
      var seen = Object.create(null),
        items = [].concat
          .apply([], lists)
          .filter(function (x) {
            var key = C.key(x);
            if (seen[key] || !x.poster || ['movie', 'series'].indexOf(x.type) < 0) return false;
            seen[key] = true;
            return true;
          })
          .sort(function (a, b) {
            return yearOf(b) - yearOf(a);
          })
          .slice(0, 42);
      if (!items.length) {
        append(layer.body, textBlock('Nema naslova za ovo ime', 'Katalog ne nalazi filmove ni serije pod ovim imenom'));
        return;
      }
      var rail = el('div', 'rail grid');
      items.forEach(function (x, i) {
        append(rail, card(x, 'person-' + i));
      });
      append(host, rail);
      imageLoader.refresh();
      if (state.layers[state.layers.length - 1] === layer) focus(rail.querySelector('button'));
    });
  }
  // After a few idle minutes the screen shows slow backdrops instead of a still page; any key or pointer move brings LUMA back.
  var idleTimer = null,
    saver = null;
  function idleReset() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(startSaver, 5 * 60000);
  }
  function startSaver() {
    if (
      saver ||
      state.player ||
      document.hidden ||
      cardTrailer ||
      heroTrailer ||
      state.layers.some(function (l) {
        return l.trailer || l.node.querySelector('.login-code-panel');
      })
    ) {
      idleReset();
      return;
    }
    var seen = Object.create(null),
      pool = bookmarks
        .concat(
          state.rows.reduce(function (all, row) {
            return all.concat((row.items || []).slice(0, 12));
          }, [])
        )
        .filter(function (m) {
          if (
            !m ||
            !m.background ||
            seen[m.id] ||
            (kidsOnly() && !kidSafe(m)) ||
            (state.page === 'kids' && !kidSafe(m))
          )
            return false;
          seen[m.id] = true;
          return true;
        })
        .slice(0, 60);
    if (pool.length < 2) {
      idleReset();
      return;
    }
    stopPreviews();
    var node = el('div', 'saver'),
      a = el('div', 'saver-art'),
      b = el('div', 'saver-art'),
      label = el('div', 'saver-copy'),
      at = Math.floor(Math.random() * pool.length),
      front = a;
    append(node, a, b, brandMark(), label);
    document.body.appendChild(node);
    function show() {
      var m = pool[at++ % pool.length],
        back = front === a ? b : a;
      back.style.backgroundImage = 'url("' + String(m.background).replace(/["\\\n]/g, '') + '")';
      back.classList.add('on');
      front.classList.remove('on');
      front = back;
      label.textContent = '';
      append(label, el('strong', '', m.name), el('span', '', m.releaseInfo || ''));
    }
    show();
    saver = { node: node, timer: setInterval(show, 12000) };
  }
  function stopSaver() {
    if (!saver) return false;
    clearInterval(saver.timer);
    saver.node.remove();
    saver = null;
    idleReset();
    return true;
  }
  // Shown once on a device, right after its first profile is made: what a newcomer needs to know, in three short screens.
  // The first Android build only said "LumaAndroidTV"; later ones add the level of native requests they understand.
  var NATIVE_LATEST = 6,
    nativeMatch = /LumaAndroidTV(?:\/(\d+))?/.exec(navigator.userAgent),
    nativeLevel = nativeMatch ? Number(nativeMatch[1]) || 1 : 0,
    watchNextSent = '';
  // The Android app cannot learn about a newer build by itself; the page knows which one is the latest and says so, at most once a day.
  function openUpdate() {
    var layer = pushLayer('confirm', 'Nova verzija aplikacije');
    append(layer.body, el('p', '', 'Izašla je novija ChillDuck aplikacija za ovaj televizor'));
    var now =
        nativeLevel >= 3
          ? button(
              'Nadogradi sada',
              function () {
                popLayer();
                tellNative({ do: 'update' });
                toast('Preuzimam novu verziju…');
              },
              'primary',
              'update-now'
            )
          : null,
      later = button('Kasnije', popLayer, now ? 'quiet' : 'primary', 'update-later');
    if (now) append(layer.body, now);
    else
      append(
        layer.body,
        el('p', '', 'Na televizoru otvori aplikaciju Downloader ili preglednik i upiši adresu'),
        el('p', 'update-address', 'ivegoie.github.io/luma-tv/luma.apk'),
        el('p', 'note', 'Instalira se preko postojeće aplikacije. Profili i postavke ostaju')
      );
    append(layer.body, later);
    focus(now || later);
  }
  function nagUpdate() {
    if (
      !nativeLevel ||
      nativeLevel >= NATIVE_LATEST ||
      state.layers.length ||
      state.player ||
      Date.now() - (config.updateAsked || 0) < 86400000
    )
      return;
    config.updateAsked = Date.now();
    saveSettings();
    openUpdate();
  }
  window.lumaUpdate = function (status) {
    if (status === 'failed') toast('Nadogradnja nije uspjela. Pokušaj ponovno');
  };
  function tellNative(command) {
    if (nativeLevel >= 2) console.info('luma-native:' + JSON.stringify(command));
  }
  // Google TV's own "continue watching" row: the five most recent unfinished titles, sent only when they change.
  function syncWatchNext() {
    if (nativeLevel < 2 || (state.page !== 'home' && !kidsOnly())) return;
    var row = continueRow(),
      items = (kidsOnly() ? [] : row.items)
        .slice(0, 5)
        .map(function (m) {
          var h = row.progress[C.key(m)] || {};
          return {
            id: m.id,
            type: m.type,
            title: m.name,
            poster: m.poster || '',
            position: Math.round((h.time || 0) * 1000),
            duration: Math.round((h.duration || 0) * 1000),
            at: h.at || Date.now()
          };
        })
        .filter(function (x) {
          return /^tt\d+$/.test(x.id) && (x.type === 'movie' || x.type === 'series');
        }),
      text = JSON.stringify(items);
    if (text === watchNextSent) return;
    watchNextSent = text;
    tellNative({ do: 'watchnext', items: items });
  }
  window.lumaVoice = function (text) {
    if (state.player) {
      toast('Pretraga s mobitela radi kad film nije pokrenut');
      return;
    }
    if (typeof text !== 'string' || !text.trim()) {
      toast('Nisam razumio. Pokušaj ponovno');
      return;
    }
    while (state.layers.length) popLayer();
    state.query = text.trim().slice(0, 80);
    rememberSearch(state.query);
    setPage('search');
    searchDebounce.flush(state.query);
  };
  window.lumaOpen = function (type, id) {
    if (!/^(movie|series)$/.test(type) || !/^tt\d+$/.test(id) || state.player || kidsOnly()) return;
    openDetails(C.cleanMeta({ id: id, type: type, name: '' }));
  };
  // Interface sounds drawn with Web Audio: a short tick for moving, a rising note for OK, a falling one for Back. Silent while a film plays.
  // Each entry: start Hz, end Hz, seconds, loudness. Around 1 kHz and triangle-shaped so that small TV speakers carry them; the first
  // version (a 300 Hz sine at 0.05) could not be heard at all.
  var autoplay = E.autoplayGuard(3),
    SOUNDS = { move: [1000, 760, 0.055, 0.09], ok: [620, 930, 0.13, 0.125], back: [760, 480, 0.12, 0.1] },
    uiAudio = null; // half as loud as first shipped, at the owner's request
  function uiSound(kind) {
    if (config.uiSounds === false || state.player) return;
    try {
      var A = window.AudioContext || window.webkitAudioContext,
        s = SOUNDS[kind];
      if (!A) return;
      uiAudio = uiAudio || new A();
      if (uiAudio.state === 'suspended') uiAudio.resume();
      var t = uiAudio.currentTime + 0.01,
        osc = uiAudio.createOscillator(),
        gain = uiAudio.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(s[0], t);
      osc.frequency.exponentialRampToValueAtTime(s[1], t + s[2]);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(s[3], t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + s[2]);
      osc.connect(gain);
      gain.connect(uiAudio.destination);
      osc.start(t);
      osc.stop(t + s[2] + 0.03);
    } catch (_) {}
  }
  // The start, once per launch, after a second of dark: the duck's scene (intro.js), then the logo.
  // At the end the whole mark flies to the logo in the top bar, or just fades where there is none.
  // Nothing interrupts it (the owner's choice): keys are swallowed while it runs, and it lets go six seconds after it starts whatever happens.
  // Phones and computers keep a page silent until it is touched, so there it waits on the dark for a tap, click or key and starts with its sound.
  var introOn = false,
    keysHeld = false; // keysHeld: a short show (the quiz's wheel) is running and the remote waits for it
  function startIntro() {
    var intro = document.getElementById('intro'),
      again = false,
      started = false,
      landed = false,
      sound = config.introSound !== false;
    if (!intro) return;
    try {
      again = sessionStorage.getItem('luma-intro') === '1';
      sessionStorage.setItem('luma-intro', '1');
    } catch (_) {}
    if (again) {
      intro.remove();
      return;
    }
    document.body.classList.add('intro-on');
    introOn = true;
    if (sound) introTune();
    function end(wait) {
      introOn = false;
      setTimeout(function () {
        intro.remove();
        document.body.classList.remove('intro-on');
      }, wait);
    }
    var still = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    // The duck lands exactly on the duck of the logo in view (the rail's, or the first screen's), so nothing jumps when the real logo takes over.
    function land() {
      if (landed) return;
      landed = true;
      try {
        var brand = document.querySelector('.layer.setup .brand') || document.querySelector('.topbar .brand'),
          goal = brand && brand.querySelector('.duck'),
          word = brand && brand.querySelector('.brand-word'),
          flight = intro.querySelector('span'),
          a = intro.querySelector('.duck').getBoundingClientRect(),
          b = goal && goal.getBoundingClientRect(),
          c = flight.getBoundingClientRect();
        intro.classList.add('out');
        if (b && b.width && a.width && !still) {
          var scale = b.width / a.width,
            x = c.left + c.width / 2,
            y = c.top + c.height / 2;
          if (word && getComputedStyle(word).opacity === '0') intro.classList.add('duck-only');
          flight.style.transform =
            'translate(' +
            (b.left - x - scale * (a.left - x)) +
            'px,' +
            (b.top - y - scale * (a.top - y)) +
            'px) scale(' +
            scale +
            ')';
        } else intro.classList.add('fade');
      } catch (_) {}
      end(740);
    }
    function go() {
      if (started) return;
      started = true;
      setTimeout(function () {
        introOn = false;
      }, 6000);
      intro.classList.add('play');
      var S = window.LumaIntro,
        scene = !still && S ? S.play(intro) : null;
      still = !scene;
      // A slow TV shows the first frame late, so the sounds and the landing follow the scene itself, not the clock. The timer is only a way out.
      if (scene) scene.onfinish = land;
      setTimeout(land, scene ? S.times.end * 1000 + 1500 : 2000);
      if (sound && S) introSound(scene, scene ? 0 : S.times.quack - 0.4);
    }
    // One second of plain dark first: a TV is still switching to the app when the page appears, and the opening was being missed.
    var A = window.AudioContext || window.webkitAudioContext;
    if (sound && !M.lite && A)
      try {
        uiAudio = uiAudio || new A();
      } catch (_) {}
    if (!sound || M.lite || !uiAudio || uiAudio.state === 'running') {
      setTimeout(go, 1000);
      return;
    }
    var types = ['touchend', 'click', 'keydown'],
      hint = el('p', 'intro-tap', touchScreen() ? 'Dodirni za početak' : 'Klikni ili pritisni bilo koju tipku');
    intro.appendChild(hint);
    intro.classList.add('waiting');
    function start() {
      types.forEach(function (type) {
        window.removeEventListener(type, start, true);
      });
      try {
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
      } catch (_) {} // iPhone: sound even with the silent switch on
      uiAudio.resume();
      hint.remove();
      go();
    } // it keeps taking taps until it is gone, so none lands on a button under it
    types.forEach(function (type) {
      window.addEventListener(type, start, true);
    });
  }
  // The opening's sound is one ready-made file (tools/build-intro-sound.mjs), so a TV only has to play it. It loads during the second of dark.
  var introData = null,
    introSource = null;
  function introTune() {
    if (!introData) {
      introData = fetch('assets/sounds/intro.mp3')
        .then(function (r) {
          if (!r.ok) throw Error('sound');
          return r.arrayBuffer();
        })
        .then(function (data) {
          return new Promise(function (done, fail) {
            var A = window.AudioContext || window.webkitAudioContext;
            uiAudio = uiAudio || new A();
            uiAudio.decodeAudioData(data, done, fail);
          });
        });
      introData.catch(function () {
        introData = null;
      });
    }
    return introData;
  }
  function hushIntro() {
    if (introSource)
      try {
        introSource.stop();
      } catch (_) {}
    introSource = null;
  }
  // Joins the scene at the moment it has reached, so it fits the picture even when it starts late. Most browsers keep a page silent until it is
  // touched: a key or tap during the opening wakes the sound, otherwise it stays quiet.
  function introSound(scene, from) {
    var began = performance.now();
    introTune()
      .then(function (tune) {
        var c = uiAudio,
          types = ['pointerdown', 'keydown'];
        function wake() {
          if (c.state === 'suspended') c.resume();
        }
        function calm() {
          types.forEach(function (type) {
            window.removeEventListener(type, wake, true);
          });
        }
        types.forEach(function (type) {
          window.addEventListener(type, wake, true);
        });
        wake();
        (function cue() {
          var gone = from + (scene ? scene.currentTime || 0 : performance.now() - began) / 1000;
          if (c.state !== 'running' || !c.currentTime || !gone) {
            if (performance.now() - began < 5000) setTimeout(cue, 40);
            else calm();
            return;
          }
          calm();
          if (gone >= tune.duration) return;
          hushIntro();
          var source = (introSource = c.createBufferSource()),
            gain = c.createGain();
          source.buffer = tune;
          gain.gain.setValueAtTime(0, c.currentTime);
          gain.gain.linearRampToValueAtTime(1, c.currentTime + 0.05);
          source.connect(gain);
          gain.connect(c.destination);
          source.start(0, gone);
        })();
      })
      .catch(function () {});
  }
  function openWelcome() {
    var steps = [
        [
          'Ovo je tvoj profil',
          'Lista, povijest gledanja i preporuke samo su tvoji. Ime i patkicu mijenjaš u Postavke → Račun'
        ],
        ['Traži naslov ili glumca', 'U pretrazi piši daljinskim ili pritisni „Mobitelom" i tipkaj na mobitelu'],
        [
          'Nastavi gdje si stao',
          'Započeto te čeka u redu „Nastavi gledati", a nove epizode tvojih serija u redu „Nove epizode"'
        ]
      ],
      at = 0,
      layer = pushLayer('welcome', 'Dobrodošlica'),
      box = el('div', 'welcome');
    append(layer.body, box);
    function paint() {
      box.textContent = '';
      var next = button(
        at < steps.length - 1 ? 'Dalje' : 'Počni gledati',
        function () {
          if (++at >= steps.length) popLayer();
          else paint();
        },
        'primary',
        'welcome-next'
      );
      append(
        box,
        el('p', 'welcome-count', at + 1 + ' / ' + steps.length),
        el('h1', '', steps[at][0]),
        el('p', 'welcome-text', steps[at][1]),
        next
      );
      focus(next);
    }
    paint();
  }
  // Moja lista: what this profile saved, the shared list and films to see again, as chips over one wall like Početna. No showcase
  // panel here: the list is the point. An empty list shows the duck and one way out.
  function savedCount(n) {
    var d = n % 10,
      h = n % 100;
    return (
      n +
      (d === 1 && h !== 11
        ? ' spremljen naslov'
        : d >= 2 && d <= 4 && (h < 12 || h > 14)
          ? ' spremljena naslova'
          : ' spremljenih naslova')
    );
  }
  function renderSaved(screen) {
    var again = doneFilms().metas.slice(0, 200),
      ours = kidsOnly() ? [] : shared,
      content = el('div', 'page-content browse-catalogs saved-catalogs'),
      head = el('header', 'page-head'),
      host = el('div'),
      specs = [];
    screen.classList.add('browse-screen');
    append(head, el('h1', '', 'Moja lista'));
    if (bookmarks.length) append(head, el('p', '', savedCount(bookmarks.length)));
    append(content, head);
    if (bookmarks.length)
      specs.push({ id: 'saved', title: 'Spremljeno', rows: [{ title: 'Spremljeno', items: bookmarks }] });
    if (ours.length)
      specs.push({ id: 'shared', title: 'Zajednička lista', rows: [{ title: 'Zajednička lista', items: ours }] });
    if (again.length)
      specs.push({ id: 'again', title: 'Pogledajte ponovno', rows: [{ title: 'Pogledajte ponovno', items: again }] });
    if (specs.length) {
      append(content, host);
      wall(host, specs);
    } else {
      var empty = el('div', 'empty-state');
      append(
        empty,
        duck(),
        el('h2', '', 'Tvoja lista čeka prvu priču'),
        el('p', '', 'Otvori film ili seriju i odaberi „Moja lista”.'),
        button(
          'Traži naslove',
          function () {
            setPage('search');
          },
          'primary',
          'saved-search'
        )
      );
      append(content, empty);
    }
    append(screen, content);
  }
  // Genre pages (Dokumentarci, Djeca): every addon catalog offering the genre is loaded once, then grouped like Filmovi/Serije.
  var genrePages = {
      documentary: { label: 'Dokumentarci', genres: ['documentary'] },
      kids: { label: 'Djeca', genres: ['family', 'kids', 'children'] }
    },
    genrePageCache = {};
  function genrePageRows(id) {
    var page = genrePages[id],
      key = state.generation + '|' + viewerScope() + '|' + state.addons.length;
    if (genrePageCache[id] && genrePageCache[id].key === key) return genrePageCache[id];
    var rows = [];
    state.addons.forEach(function (addon) {
      (addon.manifest.catalogs || []).forEach(function (catalog) {
        if (['movie', 'series'].indexOf(catalog.type) < 0 || !catalogVisible(catalog)) return;
        var field = C.extras(catalog).filter(function (e) {
            return e.name === 'genre' && Array.isArray(e.options);
          })[0],
          genre =
            field &&
            field.options.filter(function (v) {
              return page.genres.indexOf(R.genreKey(v)) >= 0;
            })[0],
          args = C.catalogArgs(catalog);
        if (!genre || args === null) return;
        var row = {
          addon: addon,
          catalog: catalog,
          extra: Object.assign({}, args, { genre: genre }),
          items: [],
          title: rowTitle({ addon: addon, catalog: catalog, extra: {} })
        };
        row._load = function () {
          return (
            row._promise ||
            (row._promise = json(C.resourceURL(addon.url, 'catalog', catalog.type, catalog.id, row.extra)).then(
              function (data) {
                var raw = Array.isArray(data.metas) ? data.metas : [];
                row.items = catalogMetas(raw, addon.url).slice(0, 100);
                row.skip = raw.length;
                row.canMore =
                  raw.length > 0 &&
                  C.extras(catalog).some(function (e) {
                    return e.name === 'skip';
                  });
                row.loaded = true;
              },
              function (error) {
                row._promise = null;
                throw error;
              }
            ))
          );
        };
        rows.push(row);
      });
    });
    return (genrePageCache[id] = { key: key, rows: rows, loading: false });
  }
  // With Croatian dubbing switched on, Djeca lists only titles known to have a dubbed source. The catalog cannot tell which those are,
  // so the list is built ahead of time (tools/build-dub-list.mjs) and shipped as dub-hr.json.
  var dubList = null,
    dubLoading = false,
    dubFailed = 0;
  // The shipped list only says a dubbed file exists somewhere. Whether THIS viewer can play it depends on their own addons, so every
  // listed title is asked of those addons, slowly and in the background. That run happens once, the first time dubbing is on. After it
  // the saved answers are used as they are, whatever changes, and a new run starts only from Settings → "Provjeri ponovno".
  // Djeca shows a title as dubbed only when a run found a dubbed source, and tags it with the languages actually found.
  var dubCheck = null,
    dubTimer = null,
    dubRender = null,
    dubStatusNode = null;
  function dubProviders(type, id) {
    return state.addons.filter(function (a) {
      return C.supports(a.manifest, 'stream', type, id);
    });
  }
  function dubSettled() {
    return !!state.addonDiscovery && !state.addonDiscovery.loading;
  }
  // {ok:{id:[langs]},no:{id:1},seen:{id:1},run,retried}. seen = asked in the current run, so earlier answers stay on screen until replaced.
  function dubState() {
    if (!dubCheck) {
      var saved = store.read('dubcheck2', null);
      dubCheck = saved && saved.ok && saved.no ? saved : { ok: {}, no: {}, seen: {}, run: 1 };
      if (!dubCheck.seen) {
        dubCheck.seen = {};
        Object.keys(dubCheck.ok)
          .concat(Object.keys(dubCheck.no))
          .forEach(function (id) {
            dubCheck.seen[id] = 1;
          });
        dubCheck.run = 1;
      }
    } // saved by an older build: finish that run once
    return dubCheck;
  }
  var dubSkip = Object.create(null); // titles an addon failed to answer for; asked once more at the end of the run, never recorded as "no dub" on the first failure
  function dubPending() {
    var st = dubState();
    return st.run
      ? (dubList || []).filter(function (m) {
          return !st.seen[m.id] && !dubSkip[m.id];
        })
      : [];
  }
  function dubKick() {
    if (!dubTimer && config.kidsDub && dubList && dubState().run) dubTimer = setTimeout(dubNext, 400);
  }
  function dubProgress() {
    if (!dubStatusNode || !dubList) return;
    var st = dubState(),
      left = dubPending().length;
    dubStatusNode.textContent = left
      ? 'Provjeravam koje sinkronizirane crtiće tvoji dodaci mogu pustiti · ' +
        (dubList.length - left) +
        ' od ' +
        dubList.length +
        ' · nađeno ' +
        dubList.filter(function (m) {
          return st.seen[m.id] && st.ok[m.id];
        }).length
      : '';
    dubStatusNode.parentNode.hidden = !left;
  }
  function dubNext() {
    dubTimer = null;
    if (!config.kidsDub || !dubList) return;
    var st = dubState();
    if (!st.run) return;
    // shortcut: with no source addon loaded (signed out, offline) the run waits instead of recording 265 empty answers
    if (
      state.player ||
      document.hidden ||
      !state.ready ||
      !dubSettled() ||
      navigator.onLine === false ||
      !dubProviders('movie', 'tt0000001').length
    ) {
      dubTimer = setTimeout(dubNext, 5000);
      return;
    }
    var next = dubPending()[0];
    if (!next) {
      if (Object.keys(dubSkip).length && !st.retried) {
        st.retried = 1;
        dubSkip = Object.create(null);
        store.write('dubcheck2', st);
        dubTimer = setTimeout(dubNext, 1500);
        return;
      }
      st.run = 0;
      store.write('dubcheck2', st);
      dubProgress();
      if (state.page === 'kids' && !state.layers.length && !state.player) render();
      return;
    }
    var providers = dubProviders(next.type, next.id),
      videoId = next.type === 'series' ? next.id + ':1:1' : next.id;
    Promise.all(
      providers.map(function (a) {
        return json(C.resourceURL(a.url, 'stream', next.type, videoId), { priority: 2 }).then(
          function (d) {
            return Array.isArray(d && d.streams) ? d.streams.slice(0, 600) : [];
          },
          function () {
            return null;
          }
        );
      })
    ).then(function (lists) {
      var answered = lists.filter(Boolean),
        found = DUB_ORDER.filter(function (l) {
          return answered.some(function (list) {
            return list.some(function (stream) {
              return (
                E.dubbedIn(stream, DUB_ORDER).indexOf(l) >= 0 &&
                !C.playbackPlan(stream, config, location.protocol).error
              );
            });
          });
        }),
        wait = providers.length ? 1500 : 0;
      if (!found.length && answered.length < providers.length && (!st.retried || !answered.length)) {
        dubSkip[next.id] = 1;
        if (!answered.length) wait = 15000;
      } // an addon did not answer (rate limit, timeout): not a "no" yet
      else {
        delete st.ok[next.id];
        delete st.no[next.id];
        if (found.length) st.ok[next.id] = found;
        else st.no[next.id] = 1;
        st.seen[next.id] = 1;
        store.write('dubcheck2', st);
        dubProgress();
        if (found.length && state.page === 'kids' && !state.layers.length && !state.player) {
          clearTimeout(dubRender);
          dubRender = setTimeout(function () {
            if (
              state.page === 'kids' &&
              !state.layers.length &&
              !state.player &&
              !app.querySelector('.rail.grid .card:focus')
            )
              render();
          }, 2500);
        }
      }
      dubTimer = setTimeout(dubNext, wait);
    });
  }
  // Settings → "Provjeri ponovno": the only thing that starts a new run. Earlier answers stay until the new run replaces them.
  function dubRecheck() {
    if (!config.kidsDub) {
      toast('Prvo uključi „Sinkronizirano" za dječje i animirane');
      return;
    }
    var st = dubState();
    if (dubList && st.run && dubPending().length) {
      toast('Provjera već traje · ' + (dubList.length - dubPending().length) + ' od ' + dubList.length);
      return;
    }
    st.seen = {};
    st.run = 1;
    st.retried = 0;
    dubSkip = Object.create(null);
    store.write('dubcheck2', st);
    if (dubList) dubKick();
    else loadDubList();
    toast('Provjeravam sinkronizirane crtiće, traje oko sedam minuta');
  }
  function loadDubList() {
    if (dubList || dubLoading || Date.now() - dubFailed < 30000) return;
    dubLoading = true;
    json('dub-hr.json?v=' + encodeURIComponent(build || ''), { priority: 1 })
      .then(
        function (data) {
          var raw = (data && Array.isArray(data.items) ? data.items : [])
            .filter(function (m) {
              return m && /^tt\d+$/.test(m.id);
            })
            .slice(0, 1500);
          dubList = C.uniqueMetas(raw, 'luma:dub');
          dubList.forEach(function (m) {
            if (!m.background) m.background = 'https://images.metahub.space/background/medium/' + m.id + '/img';
          });
        },
        function () {
          dubFailed = Date.now();
          setTimeout(function () {
            if (config.kidsDub && !dubList) {
              loadDubList();
            }
          }, 31000);
        }
      )
      .then(function () {
        dubLoading = false;
        dubKick();
        if (state.page === 'kids' && !state.layers.length && !state.player) render();
      });
  }
  function dubStrip(content) {
    var strip = el('div', 'status-strip');
    dubStatusNode = el('span', 'loading', '');
    append(strip, dubStatusNode);
    append(content, strip);
    dubProgress();
  }
  function renderDubbed(screen) {
    screen.classList.add('kids-screen');
    var content = el('div', 'page-content browse-catalogs');
    if (!dubList) {
      append(content, el('h1', '', 'Djeca'), el('p', 'loading', 'Učitavam popis…'));
      append(screen, content);
      return;
    }
    var checked = dubState(),
      confirmed = dubList.filter(function (m) {
        return checked.ok[m.id];
      });
    confirmed.forEach(function (m) {
      m._dub = dubTags(checked.ok[m.id]);
    });
    dubStrip(content);
    dubKick();
    var movies = confirmed.filter(function (m) {
        return m.type === 'movie' && experience.rating(m) !== -1;
      }),
      series = confirmed.filter(function (m) {
        return m.type === 'series' && experience.rating(m) !== -1;
      }),
      rows = [];
    // Nothing unconfirmed is ever listed here: an empty page is honest, a cartoon that then plays in English is not.
    if (!movies.length && !series.length) {
      append(
        content,
        el('h1', '', 'Djeca'),
        dubPending().length
          ? textBlock(
              'Tražim sinkronizirane crtiće',
              'Ovdje će se pojaviti samo crtići za koje tvoji dodaci stvarno imaju sinkronizirani izvor koji se može pustiti'
            )
          : textBlock(
              'Tvoji dodaci ne mogu pustiti nijedan sinkronizirani crtić',
              'Za sve crtiće na izvornom jeziku isključi „Sinkronizirano" u Postavke → Reprodukcija'
            )
      );
      append(screen, content);
      return;
    }
    function year(m) {
      return Number((/\d{4}/.exec(String(m.releaseInfo || '')) || [0])[0]);
    }
    // Every title appears in exactly one row: the most popular first, then what is left by kind and age.
    var used = Object.create(null);
    function take(title, kid, keep, limit) {
      var items = movies
        .filter(function (m) {
          return !used[m.id] && keep(m);
        })
        .slice(0, limit || 1000);
      items.forEach(function (m) {
        used[m.id] = true;
      });
      if (items.length) rows.push({ title: title, kid: kid, items: items });
    }
    function animated(m) {
      return (m.genres || []).some(function (g) {
        return R.genreKey(g) === 'animation';
      });
    }
    if (festive() && xmasList) {
      var xmasIds = Object.create(null);
      xmasList.forEach(function (m) {
        xmasIds[m.id] = true;
      });
      take('Božićni crtići', 'gift', function (m) {
        return xmasIds[m.id] === true;
      });
    }
    var taste = recommendations.build(
      [{ catalog: { id: 'top', type: 'movie' }, items: movies }],
      watchedEntries(),
      'movie',
      experience.opinions()
    );
    if (taste.preferredGenres.length) {
      var liked = Object.create(null);
      taste.recommended.forEach(function (m) {
        liked[m.id] = true;
      });
      take(
        'Preporučeno za tebe',
        'heart',
        function (m) {
          return liked[m.id] === true;
        },
        12
      );
    }
    take(
      'Najpopularnije',
      'star',
      function () {
        return true;
      },
      20
    );
    take('Novo', 'spark', function (m) {
      return year(m) >= 2024;
    });
    take('Igrani filmovi', 'clap', function (m) {
      return !animated(m);
    });
    take('Od 2015. do 2023.', 'rocket', function (m) {
      return year(m) >= 2015;
    });
    take('Od 2000. do 2014.', 'heart', function (m) {
      return year(m) >= 2000;
    });
    take('Klasici', 'crown', function () {
      return true;
    });
    if (series.length) rows.push({ title: 'Sinkronizirane serije', kid: 'tv', items: series });
    var first = movies[0] || series[0];
    screen.classList.add('browse-screen');
    append(screen, createHero());
    updateHero(first);
    rows.forEach(function (row, i) {
      if (row.items.length) append(content, shelf(row, 'dubbed-' + i));
    });
    append(screen, content);
  }
  function renderGenrePage(screen) {
    if (state.page === 'kids' && config.kidsDub) {
      loadDubList();
      renderDubbed(screen);
      return;
    }
    if (state.page === 'kids') screen.classList.add('kids-screen');
    var id = state.page,
      page = genrePages[id],
      cache = genrePageRows(id),
      rows = cache.rows,
      pending = rows.filter(function (row) {
        return !row.loaded && !row.error;
      }),
      content = el('div', 'page-content browse-catalogs');
    if (pending.length || (!rows.length && !state.ready)) {
      if (pending.length && !cache.loading) {
        cache.loading = true;
        Promise.all(
          pending.map(function (row) {
            return row._load().catch(function (error) {
              if (!N.isCanceled(error)) row.error = error.message;
            });
          })
        ).then(function () {
          cache.loading = false;
          if (cache === genrePageCache[id] && state.page === id && !state.layers.length && !state.player) render();
        });
      }
      var wait = el('div', 'status-strip');
      append(wait, el('span', 'loading', 'Učitavam naslove…'));
      append(content, wait);
      append(screen, el('section', 'hero hero-loading'), content);
      screen.classList.add('browse-screen');
      return;
    }
    if (id === 'kids')
      rows.forEach(function (row) {
        row.items = row.items.filter(function (m) {
          return (m.genres || []).some(function (g) {
            return R.genreKey(g) === 'animation';
          });
        });
      });
    var model = recommendations.build(
        rows,
        watchedEntries(),
        null,
        experience.opinions(),
        id === 'kids' ? null : isToon
      ),
      first = model.popular.concat(model.recommended, model.pool).filter(function (m) {
        return id === 'kids' || !isDone(m);
      })[0];
    if (first) {
      screen.classList.add('browse-screen');
      append(screen, createHero());
      updateHero(first);
    }
    function top(row) {
      return /^(top|popular|trending)$/i.test(row.catalog.id);
    }
    var listed = [];
    function add(row, key) {
      if (row._load || row.items.length) listed.push([row, key]);
    }
    if (model.preferredGenres.length) add({ title: 'Preporučeno za tebe', items: model.recommended }, 'recommended');
    rows.filter(top).forEach(function (row, i) {
      add(row, 'top-' + i);
    });
    add({ title: 'Novo', items: model.fresh }, 'new');
    model.genres
      .filter(function (row) {
        return page.genres.indexOf(row.genre) < 0;
      })
      .forEach(function (row) {
        add(row, row.id);
      });
    rows
      .filter(function (row) {
        return !top(row);
      })
      .forEach(function (row, i) {
        add(row, 'more-' + i);
      });
    oneRowEach(
      listed.map(function (pair) {
        return pair[0];
      })
    );
    if (id === 'kids')
      listed.forEach(function (pair) {
        append(content, shelf(pair[0], id + '-' + pair[1]));
      });
    else
      wall(
        content,
        listed.map(function (pair) {
          return { id: id + '-' + pair[1], title: pair[0].title || rowTitle(pair[0]), rows: [pair[0]] };
        })
      );
    if (!rows.length)
      append(
        content,
        textBlock('Nema naslova', 'Nijedan tvoj dodatak ne nudi katalog za odjeljak ' + page.label + '.')
      );
    append(screen, content);
  }
  function loadCatalogs() {
    var context = startupContext(),
      urls = context.urls,
      restored = startupCache.read(context),
      generation = ++state.generation,
      initial = restored ? restored.rows.length : 0,
      remaining = urls.length,
      updateTimer,
      booting = true,
      firstShown = !!restored,
      discovery = { loading: true, listeners: [] };
    clearTimeout(startupWriteTimer);
    state.addonDiscovery = discovery;
    discoveryRun++;
    discoveryRows = [];
    discoverySignature = '';
    state.ready = !!restored;
    state.errors = [];
    state.rows = restored ? restored.rows : [];
    state.addons = restored ? restored.addons : [];
    requests.refresh();
    activeAddonSignature = context.scope + '|' + urls.join('\n');
    function valid() {
      return generation === state.generation && context.scope === viewerScope();
    }
    function settled() {
      if (
        !state.ready &&
        (state.rows.some(function (row) {
          return row.items.length;
        }) ||
          (!remaining &&
            !state.rows.some(function (row) {
              return row._initial && row.loading;
            })))
      )
        state.ready = true;
    }
    function update() {
      if (!valid() || booting) return;
      clearTimeout(updateTimer);
      updateTimer = setTimeout(
        function () {
          if (!valid() || state.layers.length || state.page === 'settings') return;
          if (!firstShown || !document.getElementById('hero')) {
            render();
            firstShown = state.rows.some(function (row) {
              return row.items.length;
            });
          } else refreshDiscovery();
        },
        firstShown ? 80 : 0
      );
    }
    function rowKey(catalog, extra) {
      return catalog.type + '|' + catalog.id + '|' + JSON.stringify(extra);
    }
    function register(url, manifest, provisional) {
      if (!valid()) return;
      var m = C.validateManifest(manifest),
        addon = state.addons.find(function (a) {
          return a.url === url;
        });
      if (addon) addon.manifest = m;
      else {
        addon = { url: url, manifest: m };
        state.addons.push(addon);
      }
      discovery.listeners.slice().forEach(function (listener) {
        listener(addon);
      });
      trailerResolver.clear();
      var definitions = [];
      (m.catalogs || []).forEach(function (c) {
        var args = C.catalogArgs(c);
        if (catalogVisible(c) && args !== null && C.supports(m, 'catalog', c.type, c.id))
          definitions.push({ catalog: c, extra: args });
      });
      if (!provisional) {
        state.rows = state.rows.filter(function (row) {
          return (
            row.addon.url !== url ||
            definitions.some(function (d) {
              return rowKey(d.catalog, d.extra) === rowKey(row.catalog, row.extra);
            })
          );
        });
        initial = state.rows.filter(function (row) {
          return row._initial;
        }).length;
      }
      definitions.sort(function (a, b) {
        return (
          Number(!/^(top|popular|trending)$/.test(a.catalog.id)) -
            Number(!/^(top|popular|trending)$/.test(b.catalog.id)) ||
          String(a.catalog.type).localeCompare(String(b.catalog.type))
        );
      });
      definitions.forEach(function (definition) {
        var row = state.rows.find(function (r) {
          return r.addon.url === url && rowKey(r.catalog, r.extra) === rowKey(definition.catalog, definition.extra);
        });
        if (!row) {
          if (state.rows.length >= 24) return;
          row = { addon: addon, catalog: definition.catalog, extra: definition.extra, items: [], loaded: false };
          state.rows.push(row);
        } else {
          row.addon = addon;
          row.catalog = definition.catalog;
        }
        row._load = function () {
          if (row.loaded && !row._cached) return Promise.resolve(row);
          if (row.loading) return row.loading;
          row.loading = json(C.resourceURL(url, 'catalog', row.catalog.type, row.catalog.id, row.extra), {
            priority: row._initial ? 0 : 2,
            valid: function () {
              return valid() && state.rows.indexOf(row) >= 0;
            }
          }).then(
            function (data) {
              if (!valid()) return row;
              var raw = Array.isArray(data.metas) ? data.metas : [];
              row.items = catalogMetas(raw, url).slice(0, 100);
              row.skip = raw.length;
              row.canMore =
                raw.length > 0 &&
                C.extras(row.catalog).some(function (e) {
                  return e.name === 'skip';
                });
              row.loaded = true;
              row._cached = false;
              row._fetchedAt = Date.now();
              row.loading = null;
              settled();
              if (row.items.length) {
                metrics.markOnce('catalog');
                metrics.markOnce('freshCatalog');
              }
              scheduleStartupWrite(generation);
              update();
              return row;
            },
            function (error) {
              row.loading = null;
              if (!N.isCanceled(error) && valid()) {
                row.error = error.message;
                state.errors.push({ url: url, error: error.message });
                settled();
                update();
              }
              throw error;
            }
          );
          return row.loading;
        };
        if (!row._initial && initial < networkPolicy().initialCatalogs) {
          initial++;
          row._initial = true;
        }
        if (row._initial) row._load().catch(function () {});
      });
      requests.refresh();
      if (firstShown) update();
    }
    if (restored) {
      restored.addons.forEach(function (addon) {
        register(addon.url, addon.manifest, true);
      });
      metrics.markOnce('catalog');
    }
    function priority(url) {
      if (
        restored &&
        restored.rows.some(function (row) {
          return row.addon.url === url;
        })
      )
        return 0;
      return url === C.DEFAULT_ADDON ? 1 : 2;
    }
    function done() {
      if (!valid()) return;
      remaining--;
      if (!remaining) {
        discovery.loading = false;
        discovery.listeners.slice().forEach(function (listener) {
          listener(null);
        });
        discovery.listeners = [];
        scheduleStartupWrite(generation);
      }
      settled();
      if (state.ready) update();
    }
    urls
      .slice()
      .sort(function (a, b) {
        return priority(a) - priority(b);
      })
      .forEach(function (url) {
        json(url, { priority: 1, valid: valid })
          .then(function (manifest) {
            register(url, manifest, false);
          })
          .catch(function (error) {
            if (valid() && !N.isCanceled(error)) state.errors.push({ url: url, error: error.message });
          })
          .then(done);
      });
    if (!remaining) {
      discovery.loading = false;
      settled();
    }
    if (state.page !== 'settings') render();
    booting = false;
  }
  function getMeta(meta, options) {
    if (meta._sample) return Promise.resolve(meta);
    var addons = state.addons.filter(function (a) {
      return C.supports(a.manifest, 'meta', meta.type, meta.id);
    });
    addons.sort(function (a, b) {
      return (a.url === meta._source ? -1 : 0) - (b.url === meta._source ? -1 : 0);
    });
    function next(i) {
      if (i >= addons.length) return Promise.resolve(meta);
      var a = addons[i];
      return json(C.resourceURL(a.url, 'meta', meta.type, meta.id), options)
        .then(function (data) {
          var full = C.cleanMeta(data.meta, a.url);
          if (full && C.key(full) === C.key(meta)) {
            recommendations.enrich(full);
            return full;
          }
          return next(i + 1);
        })
        .catch(function (error) {
          if (N.isCanceled(error)) return meta;
          return next(i + 1);
        });
    }
    return next(0);
  }
  // Marking a film watched without playing it (seen elsewhere): it leaves the browse rows and feeds the recommendations.
  function markSeen(m, on) {
    doneCache = lineCache = null;
    discoverySignature = '';
    Object.keys(history).forEach(function (k) {
      var h = history[k];
      if (h && h.meta && C.key(h.meta) === C.key(m) && (on || h.done)) delete history[k];
    });
    if (on)
      history[m.type + ':' + m.id] = {
        time: 0,
        duration: 0,
        at: Date.now(),
        meta: C.cleanMeta(m),
        videoId: m.id,
        done: true,
        manual: true
      };
    store.write(dataKey('history'), history);
    touchProfile();
  }
  // "Gledaj redom": the films of a series play one after another for the rest of the evening.
  var marathon = { list: [], until: 0 };
  function marathonNext(meta) {
    if (Date.now() > marathon.until) return null;
    for (var i = 0; i < marathon.list.length - 1; i++) if (marathon.list[i].id === meta.id) return marathon.list[i + 1];
    return null;
  }
  function openDetails(meta, play, resumeId, auto) {
    if (state.page === 'search' && !state.layers.length) rememberSearch(state.query);
    clearTimeout(heroTimer);
    var layer = pushLayer('detail', 'Detalji');
    var current = meta,
      full = false;
    layer.refresh = function () {
      fill(current);
    };
    function home() {
      return (
        layer.node.querySelector('[data-focus="detail-resume"]') ||
        layer.node.querySelector('[data-focus="detail-play"]') ||
        layer.node.querySelector('.episode') ||
        layer.node.querySelector('[data-focus="detail-save"]')
      );
    }
    layer.home = home;
    function fill(m) {
      var kept =
        full && layer.meta && layer.meta.id === m.id
          ? Array.prototype.slice.call(layer.body.querySelectorAll('.shelf.similar'))
          : [];
      current = m;
      layer.meta = m;
      layer.body.textContent = '';
      var old = layer.node.querySelector('.detail-backdrop');
      if (old) old.remove();
      old = layer.node.querySelector('.detail-shade');
      if (old) old.remove();
      if (m.background) {
        var bg = image(m.background, 'detail-backdrop');
        layer.node.insertBefore(bg, layer.node.firstChild);
        layer.node.insertBefore(el('div', 'detail-shade'), layer.node.children[1]);
      }
      var content = el('div', 'detail-content');
      append(content, titleNode(m), metaLine(m));
      var desc = el('p', 'description-full');
      describe(desc, m, m.description || 'Opis nije dostupan iz povezanih dodataka');
      var more = button(
        'Više',
        function () {
          var open = desc.classList.toggle('is-open');
          more.textContent = open ? 'Manje' : 'Više';
        },
        'credit',
        'detail-more'
      );
      more.hidden = true;
      append(content, desc, more);
      function fits() {
        if (!desc.classList.contains('is-open')) more.hidden = desc.scrollHeight <= desc.clientHeight + 2;
      }
      setTimeout(fits, 0);
      new MutationObserver(fits).observe(desc, { childList: true, characterData: true, subtree: true });
      if (m.cast && m.cast.length) {
        var credits = el('p', 'detail-credits');
        append(credits, el('span', '', 'Glume'));
        m.cast.slice(0, 4).forEach(function (name, i) {
          append(
            credits,
            kidsOnly()
              ? el('span', 'credit-name', name)
              : button(
                  name,
                  function () {
                    findPerson(name);
                  },
                  'credit',
                  'detail-cast-' + i
                )
          );
        });
        append(content, credits);
      }
      var actions = el('div', 'actions'),
        resume = latestProgress(m),
        ep =
          resume &&
          m.videos.find(function (v) {
            return v.id === resume.videoId;
          });
      if (resume && (m.type !== 'series' || ep))
        append(
          actions,
          action(
            'Nastavi' +
              (ep ? ' · S' + ep.season + ' E' + ep.episode : '') +
              (resume.time >= 10 ? ' · ' + C.formatTime(resume.time) : ''),
            'play',
            function () {
              openStreams(m, resume.videoId, ep, config.oneClick);
            },
            'primary',
            'detail-resume'
          )
        );
      var soonOut = notOutYet(m);
      if (soonOut) {
        var remind = button(
            '',
            function () {
              bookmark(m, null);
              remindLabel();
            },
            'primary',
            'detail-play'
          ),
          remindLabel = function () {
            remind.textContent = '';
            append(
              remind,
              icon(isSaved(m) ? 'check' : 'plus'),
              el('span', '', isSaved(m) ? 'Podsjetit ću te' : 'Podsjeti me')
            );
          };
        remindLabel();
        append(actions, remind);
      } else if (m.type !== 'series') {
        var startOver = function () {
          openStreams(m, m.id, null, config.oneClick, !!resume);
        };
        if (resume) {
          var again = button('', startOver, 'quiet rate', 'detail-play');
          append(again, icon('restart'));
          again.setAttribute('aria-label', 'Od početka');
          append(actions, again);
        } else append(actions, action('Reproduciraj', 'play', startOver, 'primary', 'detail-play'));
      } else if (!resume) {
        var firstEpisode = episodeForPlay(m);
        if (firstEpisode)
          append(
            actions,
            action(
              'Reproduciraj',
              'play',
              function () {
                openStreams(m, firstEpisode.id, firstEpisode, config.oneClick);
              },
              'primary',
              'detail-play'
            )
          );
      }
      var saved = button(
        '',
        function () {
          bookmark(m, saved);
        },
        'quiet rate',
        'detail-save'
      );
      setSaved(saved, isSaved(m));
      if (!m._sample)
        append(
          actions,
          action(
            'Trailer',
            'trailer',
            function () {
              openTrailer(m);
            },
            'quiet',
            'detail-trailer'
          )
        );
      if (resume && m.type !== 'series') {
        var again2 = actions.querySelector('[data-focus="detail-play"]');
        if (again2) append(actions, again2);
      }
      if (!soonOut) append(actions, saved);
      append(content, actions);
      if (soonOut)
        append(
          content,
          el(
            'p',
            'note detail-soon',
            'U kinima od ' +
              new Date(Date.parse(m.released))
                .toLocaleDateString('hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric' })
                .replace(/\.?$/, '.') +
              ' Podsjeti me ga sprema u Moju listu i javlja ti kad izađe'
          )
        );
      append(layer.body, content);
      var like = button(
          '',
          function () {
            experience.rate(m, 1);
            touchProfile();
            updateFeedback();
          },
          'quiet rate',
          'detail-like'
        ),
        dislike = button(
          '',
          function () {
            experience.rate(m, -1);
            touchProfile();
            updateFeedback();
          },
          'quiet rate rate-down',
          'detail-dislike'
        );
      append(like, icon('thumb'));
      append(dislike, icon('thumb'));
      like.setAttribute('aria-label', 'Sviđa mi se');
      dislike.setAttribute('aria-label', 'Ne zanima me');
      function updateFeedback() {
        recommendations.enrich(m);
        like.setAttribute('aria-pressed', String(experience.rating(m) === 1));
        dislike.setAttribute('aria-pressed', String(experience.rating(m) === -1));
        discoverySignature = '';
      }
      append(actions, like, dislike);
      updateFeedback();
      if (m.type === 'movie' && !m._sample) {
        var seenButton = button(
          '',
          function () {
            var on = !isDone(m);
            markSeen(m, on);
            seenButton.setAttribute('aria-pressed', String(on));
            toast(on ? 'Označeno kao pogledano' : 'Oznaka je maknuta');
          },
          'quiet rate',
          'detail-seen'
        );
        append(seenButton, icon('check'));
        seenButton.setAttribute('aria-label', 'Već sam gledao');
        seenButton.setAttribute('aria-pressed', String(isDone(m)));
        append(actions, seenButton);
      }
      if (!m._sample && !kidsOnly() && config.profiles.length > 1) {
        var together = button(
          '',
          function () {
            shareTitle(m, together);
          },
          'quiet rate',
          'detail-shared'
        );
        append(together, icon('people'));
        together.setAttribute('aria-label', 'Zajednička lista');
        together.setAttribute('aria-pressed', String(isShared(m)));
        append(actions, together);
      }
      if (m.type === 'series' && (full || m.videos.length)) renderEpisodes(layer, m);
      if (full && kept.length === 2) append(layer.body, kept[0], kept[1]);
      else if (full) {
        var serial = el('section', 'shelf similar'),
          alike = el('section', 'shelf similar');
        serial.hidden = alike.hidden = true;
        append(layer.body, serial, alike);
        tmdbExtras(m)
          .then(function (extras) {
            return serial.isConnected ? collectionRow(serial, m, extras) : {};
          })
          .then(function (skip) {
            if (alike.isConnected) similarRow(alike, m, skip || {});
          });
      }
      if (m._sample)
        append(
          layer.body,
          el('p', 'note', 'Probni MP4 niske rezolucije. Uspjeh ovog testa ne potvrđuje 4K, HEVC ili druge izvore.')
        );
    }
    fill(meta);
    var landed = home();
    focus(landed);
    append(layer.body, el('p', 'loading', 'Učitavam detalje…'));
    getMeta(meta).then(function (m) {
      if (!layer.node.isConnected) return;
      var was = document.activeElement,
        key = was && layer.node.contains(was) && was.dataset.focus !== 'detail-back' ? was.dataset.focus : '';
      full = true;
      fill(m);
      if (state.layers[state.layers.length - 1] === layer) {
        var ep = m.type === 'series' ? episodeForPlay(m, resumeId) : null;
        if (play && ep) openStreams(m, ep.id, ep, config.oneClick);
        else if (play && m.type !== 'series' && !notOutYet(m))
          openStreams(m, resumeId || m.id, null, config.oneClick || !!auto);
        else
          focus(
            (key &&
              !(landed && landed.dataset.focus === key) &&
              layer.node.querySelector('[data-focus="' + key + '"]')) ||
              home()
          );
      }
    });
  }
  function renderEpisodes(layer, meta) {
    var area = el('section', 'episode-area');
    append(area, el('h2', '', 'Epizode'));
    var episodes = meta.videos.slice().sort(function (a, b) {
      return (Number(a.season) || 0) - (Number(b.season) || 0) || (Number(a.episode) || 0) - (Number(b.episode) || 0);
    });
    if (!episodes.length) {
      append(
        area,
        textBlock('Nema popisa epizoda', 'Povezani dodatak nije vratio epizode. Provjeri dodatak za metapodatke.')
      );
      append(layer.body, area);
      return;
    }
    var seasons = [];
    episodes.forEach(function (e) {
      var s = e.season == null ? 'Ostalo' : String(e.season);
      if (seasons.indexOf(s) < 0) seasons.push(s);
    });
    var tabs = el('div', 'season-tabs'),
      list = el('div', 'episode-list');
    var selected = seasons.indexOf('1') >= 0 ? '1' : seasons[0],
      resume = latestProgress(meta),
      resumeEpisode =
        resume &&
        episodes.find(function (e) {
          return e.id === resume.videoId;
        });
    if (resumeEpisode && resumeEpisode.season != null) selected = String(resumeEpisode.season);
    if (layer.season && seasons.indexOf(layer.season) >= 0) selected = layer.season;
    var seenStore = store.read(dataKey('seen'), {}),
      mine = (seenStore && seenStore[meta.id]) || {},
      mark = button(
        '',
        function () {
          var eps = inSeason(selected),
            all = eps.every(function (e) {
              return mine[e.id];
            });
          eps.forEach(function (e) {
            if (all) delete mine[e.id];
            else mine[e.id] = 1;
          });
          var next = store.read(dataKey('seen'), {});
          if (!next || typeof next !== 'object' || Array.isArray(next)) next = {};
          if (Object.keys(mine).length) next[meta.id] = mine;
          else delete next[meta.id];
          store.write(dataKey('seen'), next);
          touchProfile();
          selectSeason(selected);
          focus(mark);
          toast(
            mark.getAttribute('aria-pressed') === 'true' ? 'Sezona je označena kao pogledana' : 'Oznaka je maknuta'
          );
        },
        'quiet season-mark',
        'season-mark'
      );
    if (mark) append(mark, icon('check'), el('span', '', 'Pogledano'));
    function inSeason(s) {
      return episodes.filter(function (e) {
        return (e.season == null ? 'Ostalo' : String(e.season)) === s;
      });
    }
    function selectSeason(s) {
      selected = s;
      layer.season = s;
      list.textContent = '';
      Array.prototype.forEach.call(tabs.children, function (b) {
        if (b.dataset.season) b.setAttribute('aria-pressed', String(b.dataset.season === s));
      });
      if (mark) {
        var whole = inSeason(s).every(function (e) {
          return mine[e.id];
        });
        mark.setAttribute('aria-pressed', String(whole));
        mark.setAttribute('aria-label', whole ? 'Makni oznaku sa sezone' : 'Označi sezonu pogledanom');
      }
      episodes
        .filter(function (e) {
          return (e.season == null ? 'Ostalo' : String(e.season)) === s;
        })
        .forEach(function (e, i) {
          var b = button(
              '',
              function () {
                openStreams(meta, e.id, e, config.oneClick);
              },
              'episode',
              'episode-' + s + '-' + i
            ),
            art = el('div', 'episode-art'),
            here = !!resume && resume.videoId === e.id,
            local = history[meta.type + ':' + e.id],
            seen = !here && !!((local && local.done) || mine[e.id]),
            out = e.released ? Date.parse(e.released) : NaN,
            day = isNaN(out)
              ? ''
              : new Date(out).toLocaleDateString('hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric' }),
            still = /^https:\/\//.test(e.thumbnail || '') ? e.thumbnail : meta.background;
          // A still, the episode number on it, then the name, when it aired (or where the viewer stopped) and what it is about.
          if (still) append(art, image(still, 'episode-still'));
          if (e.episode != null) append(art, el('span', 'episode-number', e.episode));
          if (seen) {
            b.classList.add('is-seen');
            append(art, append(el('span', 'episode-seen'), icon('check')));
          }
          if (here && resume.duration) {
            var line = el('div', 'progress'),
              bar = el('i');
            bar.style.width = Math.min(100, (resume.time / resume.duration) * 100) + '%';
            append(line, bar);
            append(art, line);
          }
          append(
            b,
            art,
            el('strong', '', e.title || e.name || 'Epizoda ' + (e.episode || i + 1)),
            el(
              'span',
              'episode-when',
              here
                ? 'Nastavi' + (resume.time >= 10 ? ' · ' + C.formatTime(resume.time) : '')
                : seen
                  ? 'Odgledano'
                  : out > Date.now()
                    ? 'Uskoro · ' + day
                    : day
            )
          );
          if (e.overview) append(b, el('p', 'episode-text', String(e.overview).slice(0, 220)));
          append(list, b);
        });
      M.items(list);
    }
    seasons.forEach(function (s) {
      var b = button(
        s === '0' ? 'Posebne' : s === 'Ostalo' ? s : 'Sezona ' + s,
        function () {
          selectSeason(s);
        },
        'quiet'
      );
      b.dataset.season = s;
      append(tabs, b);
    });
    if (mark) append(tabs, mark);
    append(area, tabs, list);
    selectSeason(selected);
    append(layer.body, area);
    imageLoader.refresh();
  }
  // Shared learning: each device tells the catalogue which source or subtitle worked for a title, and reads what the others found.
  // Only the title, the item's key and ok/bad travel: nothing about the viewer. Sent as plain text, so no CORS preflight and it survives closing.
  function healthURL() {
    return C.DEFAULT_ADDON.replace(/manifest\.json$/, 'health');
  }
  function reportHealth(kind, title, item, ok) {
    if (!item || !/^tt\d+(:\d+:\d+)?$/.test(title || '')) return;
    var HEALTH = healthURL(),
      body = JSON.stringify({ kind: kind, title: title, item: item, result: ok ? 'ok' : 'bad' });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(HEALTH, new Blob([body], { type: 'text/plain' }))) return;
    } catch (_) {}
    try {
      var x = new XMLHttpRequest();
      x.open('POST', HEALTH, true);
      x.setRequestHeader('Content-Type', 'text/plain');
      x.send(body);
    } catch (_) {}
  }
  function openStreams(meta, videoId, episode, automatic, fromStart) {
    automatic = automatic === true;
    metrics.start('sources');
    metrics.start('selection');
    requests.cancelBackground();
    var layer = pushLayer('sources', 'Izvori');
    layer.meta = meta;
    layer.videoId = videoId;
    var preparing = meta.type === 'series' ? 'Pripremam epizodu…' : 'Pripremam film…',
      status = el('p', 'loading', automatic ? preparing : 'Tražim izvore…'),
      tally = el('p', 'muted sources-tally', ''),
      list = el('div', 'stream-list');
    // Played with one press, the search for a source happens behind the film's own picture: its title, a duck that paddles, and a quiet way to pick by hand. The list shows only when asked for, or when nothing could start by itself.
    if (automatic) {
      var art = el('div', 'prepare-art');
      if (meta.background)
        art.style.backgroundImage =
          'url(' + JSON.stringify(N.imageURL(meta.background, 'hero', networkPolicy().slow)) + ')';
      append(layer.body, art);
      layer.node.classList.add('is-preparing');
    }
    append(
      layer.body,
      automatic ? titleNode(meta) : el('h1', '', meta.name),
      el('p', 'muted', episode ? episode.title || episode.name || videoId : ''),
      status
    );
    if (automatic) {
      var openedAt = Date.now(),
        manual = button(
          'Odaberi izvor sam',
          function () {
            if (Date.now() - openedAt < 900) return;
            listShown = true;
            paint();
            focus(list.querySelector('button'));
          },
          'quiet',
          'sources-manual'
        );
      append(layer.body, manual);
      focus(manual);
    }
    /* focus off Natrag, and a quick second OK does nothing */ append(layer.body, tally, list);
    var providers = state.addons
        .filter(function (a) {
          return C.supports(a.manifest, 'stream', meta.type, videoId);
        })
        .sort(function (a, b) {
          return (
            Number(b.manifest.name === experience.preferredAddon()) -
            Number(a.manifest.name === experience.preferredAddon())
          );
        }),
      probe = document.createElement('video'),
      preferences = {
        maxQuality: networkPolicy().quality,
        lowData: networkPolicy().slow,
        downlink: networkPolicy().downlink,
        preferredAddon: experience.preferredAddon(),
        tv: M.lite,
        compatibility: config.compatibleSources,
        safe: config.safeVideo === true,
        quietAudio: config.quietAudio === true && !M.lite,
        audioLanguage: config.audioLanguage,
        dub: dubFor(meta),
        meta: meta,
        canPlay: function (type) {
          return probe.canPlayType(type);
        }
      },
      candidates = [],
      latest = null,
      painted = false,
      dirty = false,
      listShown = !automatic,
      othersOpen = false,
      unavailableOpen = false,
      selection,
      sourceCount = 0,
      sourceGroups = Object.create(null),
      retryButton = null,
      emptyMessage = null,
      providerIndex = 0,
      seenProviders = Object.create(null),
      addonDiscovery = state.addonDiscovery,
      sourceScope = viewerScope();
    var failureKey = viewerScope() + '|' + videoId + '|',
      health = { source: {}, subtitle: {} };
    function evaluate(results) {
      var groups = C.planSources(results, config, location.protocol),
        seen = Object.create(null),
        ordered = E.rank(groups.available, Object.assign({}, preferences, { maxQuality: 4320 })).filter(
          function (entry) {
            if (seen[entry.plan.url]) return false;
            seen[entry.plan.url] = true;
            return true;
          }
        ),
        dubbed = preferences.dub ? ordered.filter(hasDub) : [],
        ranked = dubbed.length
          ? dubbed
          : ordered.filter(function (entry) {
              return (
                E.quality(entry.stream) <= preferences.maxQuality &&
                !E.sourceIssue(entry.stream, preferences) &&
                !E.compatibilityIssue(entry.stream, preferences) &&
                !sourceFailures[failureKey + entry.plan.url] &&
                E.healthVerdict(health.source[E.healthKey(entry.stream, M.lite)]) >= 0
              );
            }); // dubbed sources are never set aside (failure, crash, codec guess): the viewer asked for the dub, not for English
      return {
        groups: groups,
        ordered: ordered,
        ranked: ranked,
        other: ordered.filter(function (entry) {
          return ranked.indexOf(entry) < 0;
        })
      };
    }
    function hasDub(entry) {
      return !!preferences.dub && E.dubbedIn(entry.stream, preferences.dub).length > 0;
    }
    function playEntry(entry, auto) {
      listShown = true;
      list.hidden = false;
      if (auto && preferences.dub && !hasDub(entry))
        toast('Nema sinkroniziranog izvora za ovaj naslov, puštam izvorni zvuk');
      metrics.end('selection');
      selection.commit();
      startPlayer(meta, videoId, entry.stream, entry.plan, episode, {
        automatic: auto,
        fromStart: !!fromStart,
        entry: entry,
        candidates: candidates,
        attempt: 1,
        failed: Object.create(null),
        health: health
      });
    }
    function streamCard(entry, id) {
      var stream = entry.stream,
        plan = entry.plan,
        b = button(
          '',
          function () {
            if (plan.error) {
              toast(plan.error);
              return;
            }
            playEntry(entry, false);
          },
          'stream' + (plan.error ? ' unavailable' : ''),
          'source-' + ++sourceCount
        ),
        copy = el('div'),
        label = E.sourceLabel(stream),
        head = el('strong', '', label.title);
      if (label.ready !== null)
        append(
          head,
          el(
            'span',
            'stream-ready' + (label.ready ? ' is-ready' : ''),
            label.ready ? 'Spremno odmah' : 'Treba preuzeti'
          )
        );
      append(copy, head);
      if (label.details.length) append(copy, el('span', 'stream-details', label.details.join(' · ')));
      if (label.file) append(copy, el('span', 'stream-file', label.file));
      var warning =
        plan.error ||
        plan.warning ||
        E.sourceIssue(stream, preferences) ||
        E.compatibilityIssue(stream, preferences) ||
        (sourceFailures[failureKey + plan.url] ? 'Ovaj izvor se maloprije nije mogao pokrenuti' : '') ||
        (E.healthVerdict(health.source[E.healthKey(stream, M.lite)]) < 0 ? 'Drugima nedavno nije radio' : '') ||
        (E.quality(stream) > preferences.maxQuality ? 'Iznad odabrane kvalitete' : '');
      var dubbedIn = dubTags(E.dubbedIn(stream, DUB_ORDER));
      if (id === 'other' || id === 'unavailable') append(copy, el('p', 'stream-from', String(entry.addon || '')));
      if (dubbedIn) append(copy, el('p', 'stream-note', 'Sinkronizirano · ' + dubbedIn));
      if (warning) append(copy, el('p', 'stream-warning', warning));
      append(b, copy);
      return b;
    }
    function group(id, title, entries) {
      var view = sourceGroups[id],
        byAddon = id.indexOf('addon:') === 0,
        below = '[data-focus="sources-other"],[data-focus="sources-unavailable"],[data-focus="sources-retry"]';
      if (!view) {
        view = sourceGroups[id] = {
          host: id === 'ranked' ? list : el('div', byAddon ? 'stream-list source-group' : ''),
          known: Object.create(null),
          limit: 24,
          more: null
        };
        if (byAddon) {
          view.heading = el('h3', 'source-heading', '');
          var before = list.querySelector(below);
          list.insertBefore(view.heading, before);
          list.insertBefore(view.host, before);
        } else if (id !== 'ranked') {
          var toggle = button(
            '',
            function () {
              var open = view.host.hidden;
              view.host.hidden = !open;
              toggle.setAttribute('aria-expanded', String(open));
              if (id === 'other') othersOpen = open;
              else unavailableOpen = open;
            },
            'quiet',
            id === 'other' ? 'sources-other' : 'sources-unavailable'
          );
          view.toggle = toggle;
          view.host.hidden = id === 'other' ? !othersOpen : !unavailableOpen;
          append(list, toggle, view.host);
        }
      }
      if (view.heading) view.heading.textContent = title + ' · ' + entries.length;
      if (view.toggle) {
        view.toggle.textContent = title + ' (' + entries.length + ')';
        view.toggle.setAttribute('aria-expanded', String(!view.host.hidden));
      }
      var fresh = [];
      entries.slice(0, view.limit).forEach(function (entry) {
        var key =
          entry.plan.url ||
          entry.addon +
            '|' +
            String(entry.stream.infoHash || entry.stream.url || entry.stream.title || entry.stream.name);
        if (view.known[key]) return;
        var node = streamCard(entry, id);
        view.known[key] = node;
        view.host.insertBefore(node, view.more || (id === 'ranked' && list.querySelector(below)) || null);
        fresh.push(node);
      });
      if (entries.length > view.limit) {
        if (!view.more) {
          view.more = button(
            'Još izvora',
            function () {
              view.limit += 24;
              var added = group(
                id,
                title,
                byAddon
                  ? latest.snapshot.ranked.filter(function (e) {
                      return 'addon:' + e.addon === id;
                    })
                  : id === 'ranked'
                    ? latest.snapshot.ranked
                    : id === 'other'
                      ? latest.snapshot.other
                      : latest.snapshot.groups.unavailable
              );
              if (added.length) focus(added[0]);
            },
            'quiet',
            'sources-more-' + id.replace(/[^a-z0-9]+/gi, '-')
          );
          view.host.appendChild(view.more);
        }
      } else if (view.more) {
        view.more.remove();
        view.more = null;
      }
      return fresh;
    }
    function paint() {
      if (!latest || !layer.node.isConnected) return;
      if (state.layers[state.layers.length - 1] !== layer) {
        dirty = true;
        return;
      }
      var focused = painted && list.contains(document.activeElement),
        snapshot = latest.snapshot;
      dirty = !!focused;
      if (!focused) {
        list.textContent = '';
        sourceGroups = Object.create(null);
        retryButton = null;
        emptyMessage = null;
        sourceCount = 0;
      }
      if (!listShown && latest.complete && !snapshot.ranked.length) listShown = true;
      list.hidden = !listShown;
      layer.node.classList.toggle('is-preparing', !listShown);
      status.hidden = listShown && (snapshot.ordered.length > 0 || latest.complete);
      if (!listShown) status.textContent = snapshot.ranked.length ? 'Samo trenutak…' : preparing;
      var addonNames = [],
        addonEntries = Object.create(null);
      snapshot.ranked.forEach(function (entry) {
        var name = String(entry.addon || 'Dodatak');
        if (!addonEntries[name]) {
          addonEntries[name] = [];
          addonNames.push(name);
        }
        addonEntries[name].push(entry);
      });
      addonNames.forEach(function (name) {
        group('addon:' + name, name, addonEntries[name]);
      });
      if (snapshot.other.length) group('other', 'Ostali izvori', snapshot.other);
      if (snapshot.groups.unavailable.length) group('unavailable', 'Nepodržani izvori', snapshot.groups.unavailable);
      if (!snapshot.ranked.length && latest.complete && !emptyMessage) {
        if (hasSources()) {
          emptyMessage = textBlock(
            'Nema preporučenog izvora',
            snapshot.other.length ? 'Ostale izvore možeš odabrati ručno' : 'Provjeri dodatke ili odaberi drugi naslov'
          );
          append(list, emptyMessage);
        } else {
          emptyMessage = textBlock('Nema povezanog izvora', 'Poveži svoj TorBox pa pusti naslov ponovno');
          retryButton = button(
            'Poveži izvor',
            function () {
              closeToDetail();
              openSetup();
            },
            'primary',
            'sources-connect'
          );
          append(list, emptyMessage, retryButton);
        }
      }
      if (latest.complete && !retryButton) {
        retryButton = button(
          'Ponovi',
          function () {
            popLayer();
            openStreams(meta, videoId, episode, automatic, fromStart);
          },
          'quiet',
          'sources-retry'
        );
        append(list, retryButton);
      }
      if (!focused) M.items(list);
      if (listShown && !painted && list.querySelector('button')) focus(list.querySelector('button'));
      painted = painted || (listShown && !!list.querySelector('button'));
    }
    selection = window.LumaSources.create({
      count: 1,
      automatic: automatic,
      delay: 3000,
      allowed: function () {
        return state.layers[state.layers.length - 1] === layer && !state.player;
      },
      rank: function (results) {
        var ranked = evaluate(results).ranked;
        return preferences.dub && selection.pending() && !ranked.some(hasDub) ? [] : ranked;
      },
      select: function (entry) {
        playEntry(entry, true);
      },
      update: function (results, complete) {
        var snapshot = evaluate(results);
        candidates.splice.apply(candidates, [0, candidates.length].concat(snapshot.ranked));
        latest = { snapshot: snapshot, complete: complete };
        var all = snapshot.ordered.concat(snapshot.groups.unavailable);
        tally.textContent = all.length
          ? 'Izvora: ' + all.length + (preferences.dub ? ' · sinkroniziranih: ' + all.filter(hasDub).length : '')
          : '';
        if (snapshot.ranked.length) metrics.end('sources');
        paint();
      }
    });
    function launch(addon) {
      if (
        viewerScope() !== sourceScope ||
        seenProviders[addon.url] ||
        !C.supports(addon.manifest, 'stream', meta.type, videoId)
      )
        return;
      seenProviders[addon.url] = true;
      var index = ++providerIndex;
      selection.add(1);
      json(C.resourceURL(addon.url, 'stream', meta.type, videoId), {
        priority: 0,
        valid: function () {
          return viewerScope() === sourceScope && state.layers.indexOf(layer) >= 0;
        }
      }).then(
        function (data) {
          selection.accept(index, {
            addon: addon.manifest.name,
            streams: Array.isArray(data.streams) ? data.streams.slice(0, 600) : []
          });
        },
        function (error) {
          selection.accept(index, { addon: addon.manifest.name, error: error.message, streams: [] });
        }
      );
    }
    function discovered(addon) {
      if (!addon) {
        selection.accept(0, { streams: [] });
        return;
      }
      launch(addon);
    }
    layer.cleanup = function () {
      selection.destroy();
      if (addonDiscovery)
        addonDiscovery.listeners = addonDiscovery.listeners.filter(function (fn) {
          return fn !== discovered;
        });
      requests.refresh();
    };
    layer.refresh = function () {
      if (dirty) paint();
    };
    list.addEventListener('focusout', function () {
      if (dirty)
        setTimeout(function () {
          if (!list.contains(document.activeElement)) paint();
        }, 0);
    });
    if (automatic)
      setTimeout(function () {
        if (!listShown) {
          listShown = true;
          paint();
        }
      }, 8000);
    // What other devices found comes first (it decides the order), but never holds the search up for more than a second.
    var launched = false;
    function go() {
      if (launched || !layer.node.isConnected) return;
      launched = true;
      providers.forEach(launch);
      if (meta._sample) {
        selection.add(1);
        selection.accept(++providerIndex, { addon: 'ChillDuck', streams: [sampleStream] });
      }
      if (addonDiscovery && addonDiscovery.loading) addonDiscovery.listeners.push(discovered);
      else discovered(null);
    }
    if (meta._sample || !/^tt\d+(:\d+:\d+)?$/.test(videoId)) go();
    else {
      json(healthURL() + '/' + encodeURIComponent(videoId) + '.json', { priority: 0 })
        .then(
          function (d) {
            if (d && d.source) health.source = d.source;
            if (d && d.subtitle) health.subtitle = d.subtitle;
            preferences.health = health.source;
          },
          function () {}
        )
        .then(go);
      setTimeout(go, 1000);
    }
  }

  function episodeForPlay(meta, resumeId) {
    var last =
      !resumeId &&
      Object.keys(history)
        .map(function (k) {
          return history[k];
        })
        .filter(function (h) {
          return h && h.meta && C.key(h.meta) === C.key(meta);
        })
        .sort(function (a, b) {
          return b.at - a.at;
        })[0];
    if (last && last.done) {
      var after = E.nextEpisode(meta, last.videoId);
      if (after) return after;
    } // watched to the end (saved at 0:00): the next one
    var selected = resumeId || (last || {}).videoId,
      ordered = meta.videos
        .filter(function (e) {
          return (
            Number(e.season) > 0 &&
            Number(e.episode) > 0 &&
            e.available !== false &&
            (!e.released || !isFinite(Date.parse(e.released)) || Date.parse(e.released) <= Date.now())
          );
        })
        .slice()
        .sort(function (a, b) {
          return Number(a.season) - Number(b.season) || Number(a.episode) - Number(b.episode);
        }),
      resume = ordered.find(function (e) {
        return e.id === selected;
      });
    var exact =
      selected &&
      meta.videos.find(function (e) {
        return e.id === selected;
      });
    if (exact) return exact;
    if (resume) return resume;
    return ordered[0] || null;
  }
  // The last five searches of this profile, kept on the device; a search counts once Traži is pressed or a result is opened.
  function recentSearches() {
    var list = store.read(dataKey('searches'), []);
    return Array.isArray(list)
      ? list
          .filter(function (q) {
            return typeof q === 'string';
          })
          .slice(0, 5)
      : [];
  }
  function rememberSearch(query) {
    query = String(query || '')
      .trim()
      .slice(0, 80);
    if (query.length < 2 || /^\d+$/.test(query)) return;
    var key = query.toLowerCase();
    store.write(
      dataKey('searches'),
      [query]
        .concat(
          recentSearches().filter(function (q) {
            return q.toLowerCase() !== key;
          })
        )
        .slice(0, 5)
    );
  }
  function renderSearch(screen) {
    screen.classList.add('browse-screen', 'search-screen', 'is-editing');
    append(screen, createHero());
    updateHero(state.hero || sample);
    var content = el('div', 'page-content browse-catalogs');
    append(content, el('h1', '', 'Što ti se gleda?'));
    var layout = el('div', 'search-layout'),
      left = el('div', 'search-editor'),
      results = el('div', 'search-results');
    var input = el('input', 'search-box');
    input.type = 'search';
    input.value = state.query;
    input.placeholder = 'Naslov ili glumac';
    input.setAttribute('enterkeyhint', 'search');
    input.setAttribute('aria-label', 'Pretraži naslove ili glumce');
    input.dataset.focus = 'search-input';
    searchView = results;
    function search() {
      if (!results.isConnected || state.page !== 'search') return;
      state.query = input.value.trim();
      rememberSearch(state.query);
      searchDebounce.flush(state.query);
    }
    function showRecent() {
      if (input.value.trim()) return;
      results.textContent = '';
      var list = recentSearches();
      if (!list.length) return;
      var box = el('div', 'recent-searches');
      append(box, el('h2', '', 'Nedavne pretrage'));
      list.forEach(function (q, i) {
        var b = button(
          '',
          function () {
            focus(left.querySelector('.keyboard button') || input);
            input.value = q;
            scheduleSearch();
            search();
          },
          'quiet recent',
          'recent-' + i
        );
        append(b, icon('search'), el('span', '', q));
        append(box, b);
      });
      append(
        box,
        button(
          'Obriši nedavne',
          function () {
            store.write(dataKey('searches'), null);
            results.textContent = '';
            focus(input);
          },
          'quiet recent-clear',
          'recent-clear'
        )
      );
      append(results, box);
    }
    function scheduleSearch(event) {
      if (event && event.type === 'change' && input.value.trim() === state.query) return;
      state.searchGeneration++;
      requests.refresh();
      state.query = input.value.trim();
      results.textContent = '';
      searchDebounce.input(state.query);
      showRecent();
      if (/2512$/.test(state.query)) santa();
    }
    input.addEventListener('input', scheduleSearch);
    input.addEventListener('change', scheduleSearch);
    input.addEventListener('keydown', function (e) {
      if (e.keyCode === 13) {
        e.preventDefault();
        search();
      }
    });
    append(left, input);
    append(
      left,
      keyboard(
        'ABCDEFGHIJKLMNOPQRSTUVWXYZČĆĐŠŽ0123456789',
        function (k) {
          input.value =
            k === 'erase'
              ? input.value.slice(0, -1)
              : k === 'Obriši sve'
                ? ''
                : input.value + (k === 'Razmak' ? ' ' : k);
          scheduleSearch();
        },
        search,
        'Traži',
        [
          button(
            'Mobitelom',
            function () {
              openPhone(fromPhone, onSearch);
            },
            'wide quiet',
            'search-phone'
          )
        ].concat(
          nativeLevel >= 2
            ? [
                button(
                  'Glasom',
                  function () {
                    tellNative({ do: 'voice' });
                  },
                  'wide quiet',
                  'search-voice'
                )
              ]
            : []
        )
      )
    );
    function fromPhone(text, go) {
      input.value = text;
      scheduleSearch();
      if (go) search();
    }
    function onSearch() {
      return input.isConnected && state.page === 'search';
    }
    typePoll(fromPhone, onSearch);
    var editSearch = button(
      '',
      function () {
        stopCardTrailer();
        screen.classList.add('is-editing');
        focus(input);
      },
      'quiet search-edit',
      'search-edit'
    );
    append(editSearch, icon('chevron'), el('span', '', 'Promijeni pretragu'));
    append(content, editSearch);
    append(layout, left, results);
    append(content, layout);
    append(screen, content);
    if (state.query && !searchDebounce.pending()) {
      if (state.query === submittedQuery) runSearch(state.query, results);
      else searchDebounce.input(state.query);
    }
    showRecent();
  }
  function keyboard(chars, onKey, onSearch, label, extras) {
    var k = el('div', 'keyboard');
    chars.split('').forEach(function (c) {
      append(
        k,
        button(c, function () {
          onKey(c);
        })
      );
    });
    var erase = button(
      '',
      function () {
        onKey('erase');
      },
      'quiet',
      'key-erase'
    );
    erase.setAttribute('aria-label', 'Obriši zadnji znak');
    append(erase, icon('backspace'));
    append(k, erase);
    ['Razmak', 'Obriši sve'].forEach(function (c) {
      append(
        k,
        button(
          c,
          function () {
            onKey(c);
          },
          'wide quiet'
        )
      );
    });
    if (extras && extras.length) {
      k.classList.add(extras.length > 1 ? 'has-extras' : 'has-extra');
      extras.forEach(function (b) {
        b.classList.add('extra');
        append(k, b);
      });
    }
    if (onSearch) append(k, button(label || 'Traži', onSearch, 'wide primary'));
    return k;
  }
  function runSearch(query, container) {
    var generation = ++state.searchGeneration;
    container.textContent = '';
    if (!query) return;
    // A children's profile searches only what Djeca already offers: catalogue search results carry no genre, so they cannot be told apart.
    if (kidsOnly()) {
      var ok = dubState().ok,
        seen = Object.create(null),
        found = (dubList || [])
          .filter(function (m) {
            return !config.kidsDub || ok[m.id];
          })
          .concat(
            ((genrePageCache.kids && genrePageCache.kids.rows) || []).reduce(function (all, row) {
              return all.concat(row.items || []);
            }, [])
          )
          .filter(function (m) {
            var key = C.key(m);
            if (seen[key] || !kidSafe(m) || Q.score(m, query) <= 0) return false;
            seen[key] = true;
            return true;
          });
      if (found.length)
        append(container, shelf({ title: 'Za djecu', cols: 4, all: true, items: found }, 'search-0', true));
      else
        append(
          container,
          textBlock('Nema rezultata za „' + query + '”.', 'Ovaj profil traži samo među naslovima iz Djece')
        );
      mountShelves(container, false);
      imageLoader.refresh();
      return;
    }
    append(container, el('p', 'loading', 'Tražim „' + query + '”…'));
    var jobs = Q.jobs(state.addons, query);
    // The catalog knows only original titles. The Croatian metadata source is asked as well, so "Sam u kući" finds Home Alone.
    if (jobs.length)
      ['movie', 'series'].forEach(function (type) {
        jobs.push({
          addon: { url: HR_META, manifest: { id: 'luma.hr', name: 'TMDB' } },
          catalog: { type: type, id: 'top' },
          extra: { search: query },
          croatian: true
        });
      });
    if (!jobs.length) {
      container.textContent = '';
      append(
        container,
        textBlock(
          'Nema dodatka za pretraživanje',
          state.ready ? 'Provjeri dodatke u Postavkama' : 'Katalozi se još učitavaju. Pokušaj ponovno za trenutak.'
        )
      );
      return;
    }
    var rows = [],
      remaining = jobs.length,
      paintTimer,
      scope = viewerScope(),
      policy = networkPolicy();
    function valid() {
      return (
        generation === state.searchGeneration &&
        viewerScope() === scope &&
        container.isConnected &&
        state.page === 'search' &&
        query === state.query
      );
    }
    function schedulePaint() {
      if (valid()) {
        clearTimeout(paintTimer);
        paintTimer = setTimeout(paint, 80);
      }
    }
    var castSearch = Q.createCastSearch({
      query: query,
      limit: policy.slow ? 12 : 24,
      concurrency: policy.slow ? 1 : 2,
      valid: valid,
      changed: schedulePaint,
      get: function (url) {
        return json(url, { priority: 1, valid: valid });
      },
      providers: function (meta, row) {
        return state.addons
          .filter(function (a) {
            return C.supports(a.manifest, 'meta', meta.type, meta.id);
          })
          .sort(function (a, b) {
            function priority(addon) {
              return addon.url === row.addon.url ? 0 : addon.url === C.DEFAULT_ADDON ? 1 : 2;
            }
            return priority(a) - priority(b);
          })
          .map(function (a) {
            return C.resourceURL(a.url, 'meta', meta.type, meta.id);
          });
      }
    });
    function paint() {
      if (!valid()) return;
      clearTimeout(paintTimer);
      if (container.contains(document.activeElement)) {
        container._lumaSearchPending = paint;
        return;
      }
      container._lumaSearchPending = null;
      var items = Q.rank(rows, query),
        types = [];
      if (!items.length && (remaining || castSearch.pending())) return;
      container.textContent = '';
      items.forEach(function (m) {
        if (types.indexOf(m.type) < 0) types.push(m.type);
      });
      types.sort(function (a, b) {
        function at(t) {
          return t === 'movie' ? 0 : t === 'series' ? 1 : 2;
        }
        return at(a) - at(b);
      });
      types.forEach(function (type, i) {
        append(
          container,
          shelf(
            {
              title: type === 'movie' ? 'Filmovi' : type === 'series' ? 'Serije' : type,
              cols: 4,
              all: true,
              items: items.filter(function (m) {
                return m.type === type;
              })
            },
            'search-' + i,
            true
          )
        );
      });
      if (items.length) updateHero(items[0]);
      else
        append(container, textBlock('Nema rezultata za „' + query + '”.', 'Pokušaj kraći naziv ili puno ime glumca'));
      mountShelves(container, false);
      imageLoader.refresh();
      M.reveal(container);
    }
    jobs.forEach(function (row) {
      json(C.resourceURL(row.addon.url, 'catalog', row.catalog.type, row.catalog.id, row.extra), {
        priority: 0,
        valid: valid
      })
        .then(
          function (data) {
            if (!valid()) return;
            var raw = (Array.isArray(data.metas) ? data.metas : []).slice(0, 500);
            if (row.croatian)
              raw = raw
                .filter(function (m) {
                  return m && /^tt\d+$/.test(m.imdb_id || m.id);
                })
                .map(function (m) {
                  return Object.assign({}, m, { id: m.imdb_id || m.id });
                });
            row.place = Object.create(null);
            raw.forEach(function (m, i) {
              if (m && row.place[m.id] == null) row.place[m.id] = i + (row.croatian ? 1000 : 0);
            });
            row.items = C.uniqueMetas(
              raw.filter(function (m) {
                return m && Q.score(m, query) > 0;
              }),
              row.addon.url
            );
            rows.push(row);
            if (!row.croatian) castSearch.add(row, raw);
          },
          function () {}
        )
        .then(function () {
          remaining--;
          schedulePaint();
        });
    });
  }

  // Keep this screen concise: labels, values and actions; no standing tutorial or source badges.
  function renderSettings(screen) {
    var content = el('div', 'page-content settings-page'),
      layout = el('div', 'settings-layout'),
      tabs = el('div', 'settings-tabs'),
      list = el('div', 'settings-panels'),
      panels = {};
    tabs.setAttribute('role', 'tablist');
    append(content, el('h1', '', 'Postavke'));
    // Categories on the left, the chosen category's settings on the right: moving focus over a category shows it, as TV menus do.
    function showTab(id) {
      state.settingsTab = id;
      Object.keys(panels).forEach(function (key) {
        panels[key].node.hidden = key !== id;
        panels[key].tab.setAttribute('aria-selected', String(key === id));
      });
    }
    function section(title, id) {
      var node = el('section', 'settings-section'),
        body = el('div', 'settings-fields'),
        tab = button(
          title,
          function () {
            showTab(id);
            if (phoneRails()) {
              state.settingsOpen = true;
              content.classList.add('is-open');
              screen.scrollTop = 0;
            }
          },
          'settings-tab',
          'settings-tab-' + id
        );
      tab.setAttribute('role', 'tab');
      tab.addEventListener('focus', function () {
        showTab(id);
      });
      node.setAttribute('role', 'tabpanel');
      node.setAttribute('aria-label', title);
      panels[id] = { node: node, tab: tab };
      append(tabs, tab);
      append(node, el('h2', '', title), body);
      append(list, node);
      return body;
    }
    function actions(body) {
      var row = el('div', 'actions');
      append(body, row);
      return row;
    }
    function switchButton(label, value, change, id) {
      var b = button(
        value(),
        function () {
          change();
          saveSettings();
          b.textContent = value();
          b.setAttribute('aria-pressed', String(!/^isključ/i.test(value())));
        },
        'toggle switch',
        id
      );
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(!/^isključ/i.test(value())));
      return b;
    }
    var accountBody = section('Račun', 'account');
    (function () {
      var me = profile(),
        mine = avatarIndex(me),
        head = el('div', 'profile-head'),
        picker = el('div', 'avatar-picker');
      append(
        head,
        avatarNode(me, 'account-avatar'),
        append(
          el('div'),
          el('strong', '', profileName(me)),
          el('p', 'note', me.id === 'main' ? 'Glavni profil' : 'Profil na ovom uređaju')
        )
      );
      append(accountBody, head);
      append(
        accountBody,
        el(
          'p',
          'note',
          signedIn()
            ? 'Spremljen uz tvoj TorBox račun. Na drugom uređaju se prijavi istim TorBoxom i nastavi gdje si stao'
            : 'Samo na ovom uređaju. Prijavi se s TorBoxom da ga imaš svugdje'
        )
      );
      append(accountBody, el('p', 'setting-label', 'Patkica'));
      var own = D.clean(me.duck);
      function dress(id) {
        saveSettings();
        touchProfile();
        render();
        focus(app.querySelector('[data-focus="' + id + '"]'));
      }
      function pick(id, label, duckLook, on, act) {
        var b = button('', act, 'avatar-choice', id);
        b.setAttribute('aria-label', label);
        b.setAttribute('aria-pressed', String(on));
        append(b, face(duckLook));
        append(picker, b);
      }
      if (own)
        pick('avatar-own', 'Moja patkica', own, !!me.own, function () {
          me.own = true;
          dress('avatar-own');
        });
      freeAvatars(me).forEach(function (n) {
        pick('avatar-' + n, 'Patkica ' + (n + 1), D.ready[n], n === mine && !(own && me.own), function () {
          me.avatar = n;
          delete me.own;
          dress('avatar-' + n);
        });
      });
      append(accountBody, picker);
      append(
        actions(accountBody),
        button(
          own ? 'Preuredi svoju patkicu' : 'Složi svoju patkicu',
          function () {
            openMaker(own || look(me), function (made) {
              me.duck = made;
              me.own = true;
              dress('avatar-make');
            });
          },
          'quiet',
          'avatar-make'
        )
      );
      var row = actions(accountBody);
      append(
        row,
        button(
          'Promijeni ime',
          function () {
            renameProfile(me);
          },
          'quiet',
          'profile-rename'
        ),
        button('Promijeni profil', openProfiles, 'quiet', 'profile-switch'),
        button('Tvoja ' + new Date().getFullYear() + '. na ChillDucku', openYear, 'quiet', 'profile-year')
      );
      if (me.id !== 'main')
        append(
          row,
          button(
            'Ukloni ovaj profil',
            function () {
              removeProfile(me);
            },
            'quiet',
            'profile-remove'
          )
        );
      function again() {
        render();
        focus(app.querySelector('[data-focus="profile-kids"]'));
      }
      settingRow(
        accountBody,
        'Dječji profil',
        switchButton(
          'Dječji profil',
          function () {
            return me.kids ? 'Uključeno' : 'Isključeno';
          },
          function () {
            if (!me.kids && !config.pin) {
              setTimeout(function () {
                setPin(function () {
                  me.kids = true;
                  state.unlocked = true;
                  saveSettings();
                  touchProfile();
                  again();
                });
              }, 0);
              return;
            }
            if (me.kids) delete me.kids;
            else {
              me.kids = true;
              state.unlocked = true;
            }
            touchProfile();
            setTimeout(again, 0);
          },
          'profile-kids'
        )
      );
      append(
        accountBody,
        el(
          'p',
          'note',
          'Dječji profil vidi samo Djecu, svoju listu i pretragu obiteljskih naslova. Izlaz iz njega i Postavke traže PIN'
        )
      );
      if (config.pin)
        append(
          actions(accountBody),
          button(
            'Promijeni PIN',
            function () {
              setPin();
            },
            'quiet',
            'pin-change'
          )
        );
    })();
    if (!hasSources()) append(accountBody, button('Poveži TorBox', openSetup, 'primary', 'settings-login'));
    var homeBody = section('Početna', 'home');
    (function () {
      var hide = config.homeHide ? config.homeHide.split(',') : [],
        groups = homeOrder();
      function changed(id) {
        saveSettings();
        discoverySignature = '';
        render();
        focus(app.querySelector('[data-focus="' + id + '"]'));
      }
      append(homeBody, el('p', 'note', 'Koji se redovi prikazuju na Početnoj, u Filmovima i Serijama, i kojim redom'));
      groups.forEach(function (g, i) {
        var shown = hide.indexOf(g.id) < 0,
          row = el('div', 'setting-inline home-row'),
          toggle = button(
            shown ? 'Prikazano' : 'Skriveno',
            function () {
              config.homeHide = (
                shown
                  ? hide.concat([g.id])
                  : hide.filter(function (x) {
                      return x !== g.id;
                    })
              ).join(',');
              changed('home-show-' + g.id);
            },
            'toggle',
            'home-show-' + g.id
          ),
          up = button(
            'Gore',
            function () {
              var ids = groups.map(function (x) {
                return x.id;
              });
              ids.splice(i, 1);
              ids.splice(i - 1, 0, g.id);
              config.homeOrder = ids.join(',');
              changed(i > 1 ? 'home-up-' + g.id : 'home-show-' + g.id);
            },
            'quiet',
            'home-up-' + g.id
          );
        toggle.setAttribute('aria-pressed', String(shown));
        toggle.setAttribute('aria-label', g.label + ': ' + (shown ? 'prikazano' : 'skriveno'));
        up.setAttribute('aria-label', g.label + ': pomakni gore');
        up.disabled = !i;
        append(row, el('span', '', g.label), toggle, up);
        append(homeBody, row);
      });
      var sizes = [
        [1, 'Standardna'],
        [1.1, 'Veća'],
        [1.2, 'Najveća']
      ];
      function sizeName() {
        return (sizes.filter(function (x) {
          return x[0] === config.zoom;
        })[0] || sizes[0])[1];
      }
      var size = button(
        sizeName(),
        function () {
          var at = sizes
            .map(function (x) {
              return x[0];
            })
            .indexOf(config.zoom);
          config.zoom = sizes[(Math.max(0, at) + 1) % sizes.length][0];
          applyZoom();
          saveSettings();
          size.textContent = sizeName();
        },
        'toggle',
        'text-size'
      );
      size.setAttribute('aria-label', 'Veličina slova');
      settingRow(homeBody, 'Veličina slova i slike na ovom uređaju', size);
    })();
    var playbackSettings = section('Reprodukcija', 'playback'),
      autoSettings = section('Automatika', 'auto'),
      captionSettings = section('Titlovi', 'captions');
    function settingRow(body, label, control) {
      var row = el('div', 'setting-inline');
      append(row, el('span', '', label), control);
      append(body, row);
    }
    var connectionNames = { auto: 'Automatski', slow: 'Slabija · do 1080p', normal: 'Standardna' },
      connectionButton = button(
        connectionNames[config.connectionMode],
        function () {
          var modes = ['auto', 'slow', 'normal'];
          config.connectionMode = modes[(modes.indexOf(config.connectionMode) + 1) % modes.length];
          saveSettings();
          connectionButton.textContent = connectionNames[config.connectionMode];
          qualityButton.textContent = qualityLabel();
        },
        'quiet',
        'connection-mode'
      );
    settingRow(playbackSettings, 'Veza', connectionButton);
    settingRow(
      playbackSettings,
      'Gledanje jednim klikom',
      switchButton(
        'Gledanje jednim klikom',
        function () {
          return config.oneClick ? 'Uključeno' : 'Isključeno';
        },
        function () {
          config.oneClick = !config.oneClick;
        },
        'one-click'
      )
    );
    function qualityLabel() {
      var limit = networkPolicy().quality;
      return limit === 2160 ? 'Do 4K' : limit + 'p';
    }
    var qualityButton = button(
      qualityLabel(),
      function () {
        var values = networkPolicy().slow ? [1080, 720] : [2160, 1080, 720];
        config.maxQuality = values[(values.indexOf(networkPolicy().quality) + 1) % values.length];
        saveSettings();
        qualityButton.textContent = qualityLabel();
      },
      'quiet',
      'quality-limit'
    );
    settingRow(playbackSettings, 'Kvaliteta', qualityButton);
    settingRow(
      playbackSettings,
      'Oprezna reprodukcija',
      switchButton(
        'Oprezna reprodukcija',
        function () {
          return config.safeVideo ? 'Uključeno' : 'Isključeno';
        },
        function () {
          config.safeVideo = !config.safeVideo;
        },
        'safe-video'
      )
    );
    settingRow(
      playbackSettings,
      'Kompatibilniji izvori',
      switchButton(
        'Kompatibilniji izvori',
        function () {
          return config.compatibleSources ? 'Uključeno' : 'Isključeno';
        },
        function () {
          config.compatibleSources = !config.compatibleSources;
        },
        'compatible-sources'
      )
    );
    var languageButton = button(
      config.audioLanguage === 'original' ? 'Izvorni jezik' : 'Engleski',
      function () {
        config.audioLanguage = config.audioLanguage === 'original' ? 'en' : 'original';
        saveSettings();
        languageButton.textContent = config.audioLanguage === 'original' ? 'Izvorni jezik' : 'Engleski';
      },
      'quiet',
      'audio-language'
    );
    settingRow(playbackSettings, 'Zvuk', languageButton);
    var dubButton = button(
      config.kidsDub ? 'Sinkronizirano (HRV, BiH, SRB)' : 'Izvorni jezik',
      function () {
        config.kidsDub = !config.kidsDub;
        saveSettings();
        if (config.kidsDub) loadDubList();
        dubButton.textContent = config.kidsDub ? 'Sinkronizirano (HRV, BiH, SRB)' : 'Izvorni jezik';
      },
      'quiet',
      'kids-dub'
    );
    settingRow(playbackSettings, 'Zvuk za dječje i animirane', dubButton);
    settingRow(
      playbackSettings,
      'Popis sinkroniziranih crtića',
      button('Provjeri ponovno', dubRecheck, 'quiet', 'dub-recheck')
    );
    settingRow(
      autoSettings,
      'Automatska sljedeća epizoda',
      switchButton(
        'Automatska sljedeća epizoda',
        function () {
          return config.autoNext ? 'Uključeno' : 'Isključeno';
        },
        function () {
          config.autoNext = !config.autoNext;
        },
        'auto-next'
      )
    );
    var delayButton = button(
      config.nextDelay + ' s',
      function () {
        var delays = [5, 10, 15];
        config.nextDelay = delays[(delays.indexOf(config.nextDelay) + 1) % delays.length];
        saveSettings();
        delayButton.textContent = config.nextDelay + ' s';
      },
      'quiet',
      'next-delay'
    );
    settingRow(autoSettings, 'Odbrojavanje', delayButton);
    settingRow(
      autoSettings,
      'Preskoči uvod',
      switchButton(
        'Preskoči uvod · IntroDB',
        function () {
          return config.introDB ? 'Uključeno' : 'Isključeno';
        },
        function () {
          config.introDB = !config.introDB;
        },
        'skip-intro-setting'
      )
    );
    if (!touchScreen())
      settingRow(
        autoSettings,
        'Automatski traileri',
        switchButton(
          'Automatski traileri',
          function () {
            return config.autoTrailers ? 'Uključeni' : 'Isključeni';
          },
          function () {
            config.autoTrailers = !config.autoTrailers;
            stopPreviews();
          },
          'toggle-trailers'
        )
      );
    // The preview shows the real on-screen look over a film frame, so the viewer judges legibility from the sofa before starting a film.
    var captionPreview = el('div', 'caption-preview'),
      frame = state.hero && (state.hero.background || state.hero.poster);
    if (frame) append(captionPreview, image(frame, ''));
    append(captionPreview, append(el('p'), el('span', '', 'Ovako će titlovi izgledati\ntijekom gledanja.')));
    append(captionSettings, captionPreview);
    settingRow(
      captionSettings,
      'Zadani titlovi',
      switchButton(
        'Zadani titlovi',
        function () {
          return config.subtitleLanguage === 'hr' ? 'Hrvatski' : 'Isključeni';
        },
        function () {
          config.subtitleLanguage = config.subtitleLanguage === 'hr' ? 'off' : 'hr';
        },
        'subtitle-preference'
      )
    );
    function captionChoice(label, key, options, id) {
      var b = button(
        pick(options, config[key])[1],
        function () {
          config[key] = options[(options.indexOf(pick(options, config[key])) + 1) % options.length][0];
          applyCaptionStyle();
          saveSettings();
          b.textContent = pick(options, config[key])[1];
        },
        'quiet',
        id
      );
      settingRow(captionSettings, label, b);
    }
    captionChoice('Veličina', 'subtitleSize', CAPTION_SIZES, 'subtitle-size');
    captionChoice('Boja', 'subtitleColor', CAPTION_COLORS, 'subtitle-color');
    captionChoice('Podloga', 'subtitleBackground', CAPTION_BACKS, 'subtitle-background');
    captionChoice('Položaj', 'subtitlePosition', CAPTION_SPOTS, 'subtitle-position');
    settingRow(
      captionSettings,
      'Automatsko usklađivanje vremena',
      switchButton(
        'Automatsko usklađivanje vremena',
        function () {
          return config.subtitleSync ? 'Uključeno' : 'Isključeno';
        },
        function () {
          config.subtitleSync = !config.subtitleSync;
        },
        'subtitle-sync'
      )
    );
    var deviceBody = section('Uređaj', 'device');
    if (!touchScreen())
      settingRow(
        deviceBody,
        'Zvukovi sučelja',
        switchButton(
          'Zvukovi sučelja',
          function () {
            return config.uiSounds !== false ? 'Uključeni' : 'Isključeni';
          },
          function () {
            config.uiSounds = config.uiSounds === false;
          },
          'ui-sounds'
        )
      );
    settingRow(
      deviceBody,
      'Zvuk pri pokretanju',
      switchButton(
        'Zvuk pri pokretanju',
        function () {
          return config.introSound !== false ? 'Uključen' : 'Isključen';
        },
        function () {
          config.introSound = config.introSound === false;
          if (config.introSound && window.LumaIntro) introSound(null, LumaIntro.times.nod - 0.1);
          else hushIntro();
        },
        'intro-sound'
      )
    );
    if (!touchScreen())
      settingRow(
        deviceBody,
        'Mobitel kao daljinski',
        button(remoteId() ? 'Prikaži kôd' : 'Poveži mobitel', openRemote, 'quiet', 'remote-open')
      );
    if (nativeLevel)
      settingRow(
        deviceBody,
        'Aplikacija na televizoru',
        nativeLevel < NATIVE_LATEST
          ? button('Nadogradi', openUpdate, 'quiet', 'native-update')
          : el('span', 'note', 'Najnovija verzija')
      );
    var sources = section('TorBox', 'addons');
    append(
      sources,
      el(
        'p',
        'note',
        hasSources()
          ? 'Prijavljen si s TorBoxom. Profili se spremaju uz tvoj TorBox račun'
          : 'Prijavi se s TorBoxom da gledaš filmove i serije i imaš profile na svim uređajima'
      )
    );
    append(
      actions(sources),
      button(
        hasSources() ? 'Prijavi se drugim TorBoxom' : 'Prijavi se s TorBoxom',
        function () {
          openTorbox();
        },
        'quiet',
        'torbox-connect'
      )
    );
    if (signedIn()) {
      var devices = el('div', 'device-list');
      append(
        sources,
        el('p', 'setting-label', 'Prijavljeni uređaji'),
        devices,
        el(
          'p',
          'note',
          'Odjava makne profile i TorBox s tog uređaja. TorBox ključ i dalje vrijedi: za izgubljeni uređaj ga promijeni na torbox.app'
        )
      );
      append(devices, el('p', 'note', 'Učitavam…'));
      cloud({ action: 'sessions' }).then(
        function (r) {
          devices.textContent = '';
          (r.sessions || []).forEach(function (d, i) {
            var row = el('div', 'device-row'),
              seen = new Date(Date.parse(d.last_seen)).toLocaleDateString('hr-HR', {
                day: 'numeric',
                month: 'numeric',
                year: 'numeric'
              });
            var b = button(
              d.current ? 'Odjavi se' : 'Odjavi',
              function () {
                b.disabled = true;
                cloud({ action: 'signout', target: d.current ? undefined : d.id }).then(
                  function () {
                    if (d.current) signedOutHere('Odjavljen si s ovog uređaja');
                    else {
                      row.remove();
                      toast('Uređaj je odjavljen');
                    }
                  },
                  function () {
                    b.disabled = false;
                    toast('Odjava trenutačno ne radi');
                  }
                );
              },
              'quiet',
              'device-' + i
            );
            append(
              row,
              append(
                el('div', 'device-text'),
                el('strong', '', d.device),
                el('span', 'muted', d.current ? 'Ovaj uređaj' : 'Zadnje korišten ' + seen)
              ),
              b
            );
            append(devices, row);
          });
        },
        function () {
          devices.textContent = '';
          append(devices, el('p', 'note', 'Popis uređaja trenutačno nije dostupan'));
        }
      );
    }
    if (state.errors.length)
      append(
        sources,
        textBlock(
          'Nedostupni izvori',
          state.errors
            .map(function (e) {
              return (e.url ? hostName(e.url) + ': ' : '') + e.error;
            })
            .join(' '),
          'message error'
        )
      );
    settingRow(
      section('O aplikaciji', 'about'),
      versionLabel(),
      button('Otvori', openDiagnostics, 'quiet', 'open-diagnostics')
    );
    // On a phone the categories are a list and each opens as its own page; styles.css shows this button only there.
    var back = button(
      'Postavke',
      function () {
        state.settingsOpen = false;
        content.classList.remove('is-open');
        screen.scrollTop = 0;
      },
      'settings-back',
      'settings-back'
    );
    back.insertBefore(icon('chevron'), back.firstChild);
    list.insertBefore(back, list.firstChild);
    if (state.settingsOpen && phoneRails()) content.classList.add('is-open');
    append(layout, tabs, list);
    append(content, layout);
    append(screen, content);
    showTab(panels[state.settingsTab] ? state.settingsTab : 'account');
  }
  function openDiagnostics() {
    var l = pushLayer('diagnostics-layer', 'Dijagnostika'),
      v = document.createElement('video'),
      dl = el('dl', 'diagnostics');
    [
      ['Verzija', versionLabel()],
      ['Build', build || 'lokalno'],
      ['Preglednik', navigator.userAgent],
      ['Rezolucija', window.innerWidth + ' × ' + window.innerHeight],
      ['Spremanje', store.available() ? 'Dostupno' : 'Samo ova sesija'],
      ['H.264 / AAC', v.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"') || 'Nije prijavljeno'],
      ['HLS', v.canPlayType('application/vnd.apple.mpegurl') || 'Nije prijavljeno'],
      ['HLS.js / MSE', window.Hls && Hls.isSupported() ? 'Učitan' : 'Učitava se po potrebi'],
      ['Veza', location.protocol === 'https:' ? 'HTTPS' : 'HTTP'],
      ['Podaci o naslovima', 'TMDB. Ovaj proizvod koristi TMDB API, ali ga TMDB ne podržava niti certificira.']
    ].forEach(function (pair) {
      append(dl, el('dt', '', pair[0]), el('dd', '', pair[1]));
    });
    append(
      l.body,
      dl,
      button(
        'Test slike i zvuka',
        function () {
          openStreams(sample, sample.id);
        },
        'quiet',
        'sample-test'
      )
    );
    healthMarks(l.body);
    initialFocus(l.node);
  }
  // What shared learning set aside in the last 14 days. Vrati takes a mark away; the server allows it only for the owner's TorBox account.
  function healthMarks(host) {
    var box = el('section', 'health-marks'),
      status = el('p', 'muted', 'Učitavam…');
    append(box, el('h2', '', 'Izvori i titlovi koje su drugi označili'), status);
    append(host, box);
    json(healthURL() + '/flagged.json', { priority: 1 }).then(
      function (d) {
        var list = d && Array.isArray(d.items) ? d.items : [];
        status.textContent = list.length
          ? 'Ne nude se sami; i dalje su u „Ostali izvori” i na popisu titlova.'
          : 'Ništa nije označeno.';
        list.forEach(function (x, i) {
          var parts = String(x.title).split(':'),
            row = el('div', 'health-mark'),
            name = el('strong', '', parts[0]),
            what = x.kind === 'subtitle' ? 'Titl' : 'Izvor · ' + (/@tv$/.test(x.item) ? 'TV' : 'preglednik');
          append(
            row,
            append(
              el('div', 'health-text'),
              name,
              el(
                'span',
                'muted',
                [
                  what,
                  parts[1] ? 'S' + parts[1] + ' E' + parts[2] : '',
                  x.bad + '× nije radio' + (x.ok ? ', ' + x.ok + '× jest' : '')
                ]
                  .filter(Boolean)
                  .join(' · ')
              )
            )
          );
          json(C.resourceURL(TMDB_EN, 'meta', parts[1] ? 'series' : 'movie', parts[0]), { priority: 2 }).then(
            function (m) {
              if (m && m.meta && m.meta.name) name.textContent = m.meta.name;
            },
            function () {}
          );
          if (signedIn()) {
            var b = button(
              'Vrati',
              function () {
                b.disabled = true;
                fetch(healthURL() + '/reset', {
                  method: 'POST',
                  headers: { 'Content-Type': 'text/plain' },
                  body: JSON.stringify({
                    account: config.account.id,
                    session: config.account.session,
                    title: x.title,
                    kind: x.kind,
                    item: x.item
                  })
                }).then(
                  function (r) {
                    if (r.status === 204) {
                      row.remove();
                      toast('Oznaka je maknuta');
                    } else {
                      b.disabled = false;
                      if (r.status === 403) {
                        Array.prototype.forEach.call(
                          box.querySelectorAll('[data-focus^="health-reset-"]'),
                          function (n) {
                            n.remove();
                          }
                        );
                        focus(box.querySelector('button') || status);
                      }
                      toast(
                        r.status === 403 ? 'Oznake može micati samo vlasnik' : 'Oznaka se trenutačno ne može maknuti'
                      );
                    }
                  },
                  function () {
                    b.disabled = false;
                    toast('Oznaka se trenutačno ne može maknuti');
                  }
                );
              },
              'quiet',
              'health-reset-' + i
            );
            append(row, b);
          }
          append(box, row);
        });
      },
      function () {
        status.textContent = 'Popis trenutačno nije dostupan.';
      }
    );
  }

  // TorBox Stream (TorBox Pro): a TorBox source comes back as HLS that TorBox converts for this device, so codecs no longer decide whether
  // a film plays. Without Pro, or when it fails, the source plays directly as before; a "not on your plan" answer is remembered for a day.
  var tbStreamBroken = false;
  function tbStreamable(plan) {
    return (
      !plan._tb &&
      !plan.error &&
      !!torboxKey() &&
      /\/resolve\/torbox\//.test(plan.url || '') &&
      !tbStreamBroken &&
      Date.now() - (config.tbStreamOff || 0) > 864e5
    );
  }
  function startPlayer(meta, videoId, stream, plan, episode, playContext) {
    if (tbStreamable(plan)) {
      var direct = Object.assign({}, plan, { _tb: true }),
        hints = (stream && stream.behaviorHints) || {},
        from = state.layers[state.layers.length - 1],
        gone = function () {
          return state.player || state.layers[state.layers.length - 1] !== from;
        };
      if (!(from && from.node.classList.contains('is-preparing'))) toast('Pripremam video…'); // the loading screen already says it
      Promise.race([
        new Promise(function (_, no) {
          setTimeout(function () {
            no({ code: 'slow' });
          }, 25000);
        }),
        typeCall({
          action: 'torbox-stream',
          key: torboxKey(),
          url: plan.url,
          file: String(hints.filename || ''),
          audio: config.kidsDub && kidsOnly() ? ['hr'] : config.audioLanguage === 'en' ? ['en'] : [],
          height: networkPolicy().quality
        })
      ]).then(
        function (r) {
          if (gone()) return; // the viewer left while TorBox was preparing it
          startPlayer(
            meta,
            videoId,
            stream,
            Object.assign({}, plan, { url: String(r.url), hls: true, _tb: true, _tbFrom: direct }),
            episode,
            playContext
          );
        },
        function (error) {
          var code = error && error.code;
          if (code === 402) {
            config.tbStreamOff = Date.now();
            saveSettings();
          }
          if (code !== 409 && code !== 404 && code !== 'slow') tbStreamBroken = true;
          /* only "not cached" and "which file" are about this one source; anything else stops trying until the app restarts */ if (
            !gone()
          )
            startPlayer(meta, videoId, stream, direct, episode, playContext);
        }
      );
      return;
    }
    if (eggTune) {
      try {
        eggTune.pause();
      } catch (_) {}
      eggTune = null;
    }
    var startKey = viewerScope() + '|' + videoId + '|' + (plan._tbFrom || plan).url,
      startTimer = null,
      healthItem = meta._sample ? '' : E.healthKey(stream, M.lite),
      okTicks = 0;
    if (!meta._sample)
      store.write('starting', {
        key: startKey,
        src: healthItem,
        title: videoId,
        quality: E.quality(stream),
        dub: !!dubFor(meta) && E.dubbedIn(stream, dubFor(meta)).length > 0
      });
    metrics.start('video');
    requests.cancelBackground();
    M.playback(true);
    var layer = pushLayer('player', meta.name);
    layer.node.textContent = '';
    var node = layer.node,
      video = el('video');
    node.tabIndex = -1;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.playsInline = true;
    video.controls = false;
    video.muted = false;
    video.defaultMuted = false;
    try {
      video.volume = 1;
    } catch (_) {}
    // Direct video does not require CORS. HLS.js and external subtitles do.
    var top = el('div', 'player-top'),
      title = el('div', 'player-title'),
      backButton = button('', closeToDetail, 'quiet player-back', 'player-back');
    append(backButton, icon('chevron'), el('span', '', 'Natrag'));
    append(
      title,
      el('h2', '', meta.name),
      el(
        'p',
        '',
        episode
          ? (episode.season != null && episode.episode != null
              ? 'S' + episode.season + ' · E' + episode.episode + ' · '
              : '') + (episode.title || episode.name || 'Epizoda')
          : stream.name || 'Video'
      )
    );
    append(top, backButton, title);
    var bottom = el('div', 'player-bottom'),
      track = el('div', 'play-track'),
      bar = el('i');
    track.tabIndex = 0;
    track.dataset.focus = 'player-timeline';
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', 'Premotavanje');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '0');
    track.setAttribute('aria-valuenow', '0');
    var thumb = el('b');
    append(track, bar, thumb);
    var times = el('div', 'play-times'),
      elapsed = el('span', '', '0:00'),
      duration = el('span', '', '0:00');
    append(times, elapsed, duration);
    var controls = el('div', 'player-controls'),
      status = el('div', 'player-status is-loading', 'Pripremam video…'),
      pausedMark = el('div', 'player-state');
    status.setAttribute('role', 'status');
    append(pausedMark, icon('pause'));
    if (window.MutationObserver)
      new MutationObserver(function () {
        status.classList.toggle('is-loading', /…$/.test(status.textContent));
      }).observe(status, { childList: true, characterData: true, subtree: true });
    function labelled(b, symbol, text) {
      b.textContent = '';
      append(b, icon(symbol), el('span', '', text));
      return b;
    }
    function nudge(seconds) {
      showControls();
      if (!seeker.by(seconds)) toast('Ovaj izvor još ne dopušta premotavanje');
    }
    var subs = labelled(
      button(
        '',
        function () {
          audioMenu.hidden = true;
          moreMenu.hidden = true;
          subtitleMenu.hidden = !subtitleMenu.hidden;
          showControls();
          if (!subtitleMenu.hidden) {
            M.enter(subtitleMenu, { y: 10, duration: 0.22 });
            initialFocus(subtitleMenu);
          }
        },
        'quiet',
        'player-subtitles'
      ),
      'captions',
      'Titlovi'
    );
    var audio = labelled(button('', openAudio, 'quiet', 'player-audio'), 'sound', 'Zvuk');
    audio.hidden = true;
    var nextSource = labelled(
      button(
        '',
        function () {
          if (!tryNextSource(true)) popLayer();
        },
        'quiet',
        'player-source-next'
      ),
      'source',
      'Drugi izvor'
    );
    // Playback speed: one button that steps through the four speeds. A new source or episode starts at normal speed again.
    var SPEEDS = [1, 1.25, 1.5, 0.75],
      speed = button(
        '',
        function () {
          video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
          showControls();
        },
        'quiet',
        'player-speed'
      );
    function showSpeed() {
      labelled(speed, 'speed', 'Brzina ' + String(video.playbackRate).replace('.', ',') + '×');
    }
    showSpeed();
    video.addEventListener('ratechange', showSpeed);
    // In a browser on a laptop or phone the film sits in a tab, so the player offers the whole screen. A TV app already has it.
    var whole = null;
    if (!M.lite && (document.fullscreenEnabled || video.webkitEnterFullscreen)) {
      whole = labelled(
        button(
          '',
          function () {
            showControls();
            if (document.fullscreenElement) document.exitFullscreen();
            else if (node.requestFullscreen && document.fullscreenEnabled) {
              var asked = node.requestFullscreen();
              if (asked && asked.catch) asked.catch(function () {});
            } else video.webkitEnterFullscreen();
          },
          'quiet',
          'player-fullscreen'
        ),
        'expand',
        'Cijeli zaslon'
      );
    }
    var playButton = button(
        '',
        function () {
          togglePlay();
          showControls();
        },
        'player-play',
        'player-play'
      ),
      back10 = labelled(
        button(
          '',
          function () {
            nudge(-10);
          },
          'player-nudge',
          'player-back10'
        ),
        'rewind',
        '10'
      ),
      forward10 = button(
        '',
        function () {
          nudge(10);
        },
        'player-nudge',
        'player-forward10'
      );
    append(forward10, el('span', '', '10'), icon('forward'));
    back10.setAttribute('aria-label', '10 sekundi natrag');
    forward10.setAttribute('aria-label', '10 sekundi naprijed');
    function paintPlay() {
      var stopped = video.paused || video.ended;
      playButton.textContent = '';
      append(playButton, icon(stopped ? 'play' : 'pause'));
      playButton.setAttribute('aria-label', stopped ? 'Reproduciraj' : 'Pauziraj');
    }
    paintPlay();
    // What is used every minute stays on the bar; speed, another source and starting over wait under Više.
    var moreMenu = el('div', 'player-subtitles player-more-menu'),
      more = labelled(
        button(
          '',
          function () {
            subtitleMenu.hidden = true;
            audioMenu.hidden = true;
            moreMenu.hidden = !moreMenu.hidden;
            showControls();
            if (!moreMenu.hidden) {
              M.enter(moreMenu, { y: 10, duration: 0.22 });
              initialFocus(moreMenu);
            }
          },
          'quiet',
          'player-more'
        ),
        'more',
        'Više'
      );
    moreMenu.hidden = true;
    append(
      moreMenu,
      el('h3', '', 'Više'),
      speed,
      nextSource,
      labelled(
        button(
          '',
          function () {
            moreMenu.hidden = true;
            seeker.to(0, true);
            play();
            showControls();
            focus(playButton);
          },
          'quiet',
          'player-restart'
        ),
        'restart',
        'Od početka'
      )
    );
    function offerSource() {
      subtitleMenu.hidden = true;
      audioMenu.hidden = true;
      moreMenu.hidden = false;
      showControls();
      focus(nextSource);
    } // nothing else could start by itself: Drugi izvor opens the full list
    var next = E.nextEpisode(meta, videoId),
      nextFilm = !next && meta.type === 'movie' ? marathonNext(meta) : null;
    append(
      controls,
      back10,
      playButton,
      forward10,
      el('span', 'spacer'),
      subs,
      audio,
      next
        ? labelled(
            button(
              '',
              function () {
                goNext();
              },
              'quiet',
              'player-next'
            ),
            'next',
            'Sljedeća epizoda'
          )
        : null,
      whole,
      more
    );
    append(bottom, track, times, controls);
    var subtitleMenu = el('div', 'player-subtitles'),
      audioMenu = el('div', 'player-subtitles player-audio-menu'),
      captions = el('div', 'player-captions');
    subtitleMenu.hidden = true;
    audioMenu.hidden = true;
    captions.hidden = true;
    append(captions, el('span'));
    append(node, video, captions, top, status, pausedMark, bottom, subtitleMenu, audioMenu, moreMenu);
    if (window.MutationObserver) {
      var menuWatch = new MutationObserver(function () {
        node.classList.toggle('has-menu', !subtitleMenu.hidden || !audioMenu.hidden || !moreMenu.hidden);
      });
      menuWatch.observe(subtitleMenu, { attributes: true, attributeFilter: ['hidden'] });
      menuWatch.observe(moreMenu, { attributes: true, attributeFilter: ['hidden'] });
      menuWatch.observe(audioMenu, { attributes: true, attributeFilter: ['hidden'] });
    } // an open panel covers the middle: the pause mark steps aside
    var skipIntro = button(
      '',
      function () {
        if (!introSegment) return;
        try {
          video.currentTime = introSegment.end;
          updateIntro();
          saveProgress(true);
        } catch (_) {
          toast('Preskakanje trenutačno nije dostupno');
        }
      },
      'skip-intro quiet',
      'player-skip-intro'
    );
    append(skipIntro, el('span', '', 'Preskoči uvod'), icon('next'));
    skipIntro.hidden = true;
    var nextPanel = el('div', 'next-episode-panel'),
      nextLabel = el('h3'),
      nextActions = el('div', 'actions'),
      nextCancel = button(
        'Otkaži',
        function () {
          cancelNext();
          showControls();
        },
        'quiet',
        'next-cancel'
      );
    nextPanel.hidden = true;
    nextPanel.setAttribute('role', 'dialog');
    nextPanel.setAttribute('aria-label', 'Sljedeća epizoda');
    append(
      nextActions,
      button(
        'Pokreni',
        function () {
          goNext();
        },
        'primary',
        'next-now'
      ),
      nextCancel
    );
    append(nextPanel, nextLabel, nextActions);
    append(node, skipIntro, nextPanel);
    var ratePanel = el('div', 'next-episode-panel rate-panel'),
      rateActions = el('div', 'actions');
    ratePanel.hidden = true;
    ratePanel.setAttribute('role', 'dialog');
    ratePanel.setAttribute('aria-label', 'Ocjena');
    function rated(value) {
      if (value) {
        experience.rate(meta, value);
        touchProfile();
        discoverySignature = '';
      }
      ratePanel.hidden = true;
      closeToDetail();
      openAfter(meta);
    }
    var rateUp = button(
        '',
        function () {
          rated(1);
        },
        'primary',
        'rate-up'
      ),
      rateDown = button(
        '',
        function () {
          rated(-1);
        },
        'quiet',
        'rate-down'
      );
    append(rateUp, icon('thumb'), el('span', '', 'Sviđa mi se'));
    append(rateDown, icon('thumb'), el('span', '', 'Nije za mene'));
    append(
      rateActions,
      rateUp,
      rateDown,
      button(
        'Preskoči',
        function () {
          rated(0);
        },
        'quiet',
        'rate-skip'
      )
    );
    append(ratePanel, el('h3', '', 'Kako ti se svidio film?'), rateActions);
    append(node, ratePanel);
    var introSegment = null,
      nextTimer = null,
      nextDeadline = 0,
      sourceRemembered = false,
      switchingSource = false;
    var hls = null,
      closed = false,
      started = false,
      lastSaved = 0,
      resumed = false,
      completionSaved = false,
      healthTimer,
      subtitleController = null,
      controlsState,
      seeker,
      health,
      fatalMessage = '',
      manualAudio = false,
      recovery = { network: 0, media: 0, at: 0 },
      waitingOnline = false;
    function menu() {
      return !subtitleMenu.hidden ? subtitleMenu : !audioMenu.hidden ? audioMenu : !moreMenu.hidden ? moreMenu : null;
    }
    var player = {
      video: video,
      node: node,
      show: showControls,
      toggle: togglePlay,
      seek: seek,
      subtitles: subtitleMenu,
      menu: menu,
      nextPanel: nextPanel,
      cancelNext: cancelNext,
      key: playerKey
    };
    Object.defineProperty(player, 'nextPanel', {
      get: function () {
        return ratePanel.hidden ? nextPanel : ratePanel;
      }
    });
    state.player = player;
    // The phone remote shows what is playing and where: told every two seconds, at once when a phone asks, and once more on leaving.
    player.tell = function (off) {
      if (remote)
        remote.say(
          'now',
          off === true
            ? { off: true }
            : {
                id: meta.id,
                poster: meta.poster,
                title: meta.name,
                sub: title.lastChild.textContent,
                time: Math.round(video.currentTime || 0),
                duration: isFinite(video.duration) ? Math.round(video.duration) : 0,
                paused: video.paused
              }
        );
    };
    player.to = function (seconds) {
      showControls();
      return seeker.to(seconds, true);
    };
    var nowTimer = setInterval(player.tell, 2000);
    controlsState = P.controls({
      paused: function () {
        return video.paused || video.ended;
      },
      menuOpen: function () {
        return !!menu() || !nextPanel.hidden;
      },
      toggle: togglePlay,
      focus: function () {
        focus(track);
      },
      visibility: function (visible) {
        var height = visible ? bottom.offsetHeight + 18 : 0;
        node.classList.toggle('idle', !visible);
        top.setAttribute('aria-hidden', String(!visible));
        bottom.setAttribute('aria-hidden', String(!visible));
        captions.style.bottom = visible ? height + 'px' : '';
        if (subtitleController)
          subtitleController.setControlsVisible(
            visible,
            Math.max(30, Math.min(80, ((node.clientHeight - height) / node.clientHeight) * 100))
          );
        if (!visible && (top.contains(document.activeElement) || bottom.contains(document.activeElement))) node.focus();
      }
    });
    seeker = P.seeker({
      video: video,
      preview: function (point) {
        paintTimeline(point == null ? video.currentTime : point);
        track.classList.toggle('is-seeking', point != null);
      },
      commit: function () {
        health.seek();
      },
      error: function () {
        toast('Premotavanje nije dostupno za ovaj izvor');
      }
    });
    health = P.watchdog({
      video: video,
      startupTimeout: networkPolicy().slow ? 45000 : 20000,
      timeout: networkPolicy().slow ? 30000 : 20000,
      repeatThreshold: networkPolicy().slow ? 20000 : 12000,
      buffering: function (value) {
        if (!fatalMessage) status.textContent = value ? 'Učitavam video…' : '';
      },
      fail: function (reason) {
        fail(
          reason === 'repeated-buffering'
            ? 'Ovaj izvor prečesto zastaje. Odaberi drugi izvor.'
            : 'Video ne napreduje. Odaberi drugi izvor.'
        );
      }
    });
    function paintTimeline(time) {
      elapsed.textContent = C.formatTime(time);
      var total = isFinite(video.duration) ? video.duration : 0,
        part = total ? Math.max(0, Math.min(1, time / total)) : 0;
      bar.style.transform = 'scaleX(' + part + ')';
      thumb.style.left = part * 100 + '%';
      thumb.dataset.time = C.formatTime(time);
      track.setAttribute('aria-valuemax', String(Math.floor(total)));
      track.setAttribute('aria-valuenow', String(Math.floor(time || 0)));
      track.setAttribute('aria-valuetext', C.formatTime(time) + ' / ' + C.formatTime(total));
    }
    function showControls() {
      if (controlsState) controlsState.show();
    }
    function play() {
      if (closed) return;
      if (health) health.resume();
      var p = video.play();
      if (p && p.catch)
        p.catch(function (error) {
          if (closed || video.error || (error && error.name === 'AbortError')) return;
          if (error && error.name === 'NotAllowedError') {
            health.pause();
            status.textContent = 'Pritisni OK za reprodukciju';
            showControls();
          } else fail('Video se ne može pokrenuti. Odaberi drugi izvor.');
        });
    }
    function togglePlay() {
      if (closed) return;
      seeker.commit();
      if (video.paused) play();
      else video.pause();
    }
    function seek(amount) {
      showControls();
      focus(track);
      if (!seeker.by(amount)) toast('Ovaj izvor još ne dopušta premotavanje');
    }
    function playerKey(code, event) {
      if (menu() || !nextPanel.hidden || !ratePanel.hidden) return false;
      if (code === 13) {
        if (event.repeat) return true;
        if (document.activeElement === skipIntro && !skipIntro.hidden) return false;
        if (!controlsState.visible()) {
          controlsState.ok();
          return true;
        }
        if (
          document.activeElement === track ||
          document.activeElement === node ||
          !node.contains(document.activeElement)
        ) {
          controlsState.ok();
          return true;
        }
        showControls();
        return false;
      }
      if (code === 32) {
        togglePlay();
        showControls();
        return true;
      }
      if (code === 70 && whole) {
        whole.click();
        return true;
      } // F and M, as in browser video players; no remote sends them
      if (code === 77) {
        video.muted = !video.muted;
        toast(video.muted ? 'Zvuk je isključen' : 'Zvuk je uključen');
        showControls();
        return true;
      }
      if (code === 37 || code === 39) {
        if (!controlsState.visible() || document.activeElement === track || document.activeElement === node) {
          seek(code === 37 ? -config.seekStep : config.seekStep);
          return true;
        }
      }
      if (code === 37 || code === 39) showControls(); // moving along the buttons counts as using them: the controls must not fade out from under the focus
      if (code === 38 || code === 40) {
        showControls();
        if (document.activeElement === node || document.activeElement === track) {
          focus(code === 40 ? playButton : top.querySelector('button'));
          return true;
        }
        if (
          (code === 38 && controls.contains(document.activeElement)) ||
          (code === 40 && top.contains(document.activeElement))
        ) {
          focus(track);
          return true;
        }
      }
      return false;
    }
    track.addEventListener('click', function (e) {
      showControls();
      focus(track);
      var r = track.getBoundingClientRect();
      if (r.width && isFinite(video.duration)) seeker.to(((e.clientX - r.left) / r.width) * video.duration, true);
    });
    function saveProgress(force) {
      if (closed || !started || videoId === 'custom-direct' || (video.ended && completionSaved)) return;
      var now = Date.now();
      if (!force && now - lastSaved < 10000) return;
      lastSaved = now;
      if (video.ended) completionSaved = true;
      var before = history[meta.type + ':' + videoId];
      history[meta.type + ':' + videoId] = {
        time: video.ended ? 0 : video.currentTime,
        duration: isFinite(video.duration) ? video.duration : 0,
        at: now,
        meta: slimMeta(C.cleanMeta(meta)),
        videoId: videoId,
        done:
          video.ended ||
          (isFinite(video.duration) && video.duration > 0 && video.currentTime >= video.duration * 0.9) ||
          !!(before && before.done)
      };
      var keys = Object.keys(history).sort(function (a, b) {
        return history[b].at - history[a].at;
      });
      keys.slice(150).forEach(function (k) {
        delete history[k];
      });
      store.write(dataKey('history'), history);
      touchProfile();
    }
    function fail(message) {
      if (closed || fatalMessage) return;
      if (navigator.onLine === false && !waitingOnline) {
        waitingOnline = true;
        video.pause();
        status.textContent = 'Nema interneta. Film se nastavlja kad se veza vrati';
        window.addEventListener('online', function back() {
          window.removeEventListener('online', back);
          if (closed) return;
          var point = Number(video.currentTime) || Number(playContext.resumeTime);
          switchingSource = true;
          popLayer();
          startPlayer(meta, videoId, stream, plan, episode, Object.assign({}, playContext, { resumeTime: point }));
        });
        return;
      }
      if (plan._tbFrom && !switchingSource) {
        tbStreamBroken = true;
        switchingSource = true;
        var point = Number(video.currentTime) || Number(playContext.resumeTime);
        popLayer();
        startPlayer(
          meta,
          videoId,
          stream,
          plan._tbFrom,
          episode,
          Object.assign({}, playContext, { resumeTime: point })
        );
        return;
      } // TorBox Stream failed: the same source, played directly
      sourceFailures[viewerScope() + '|' + videoId + '|' + (plan._tbFrom || plan).url] = true;
      reportHealth('source', videoId, healthItem, false);
      if (tryNextSource(false)) return;
      fatalMessage = message;
      health.pause();
      video.pause();
      status.textContent = message;
      offerSource();
    }
    function tryNextSource(manual) {
      if (
        closed ||
        switchingSource ||
        !playContext ||
        (!manual && (!playContext.automatic || playContext.attempt >= 3)) ||
        state.layers[state.layers.length - 1] !== layer
      )
        return false;
      playContext.failed[(plan._tbFrom || plan).url] = true;
      var other = playContext.candidates.find(function (entry) {
        return (
          !playContext.failed[entry.plan.url] && !sourceFailures[viewerScope() + '|' + videoId + '|' + entry.plan.url]
        );
      });
      if (!other) return false;
      switchingSource = true;
      var point = Number(video.currentTime) || Number(playContext.resumeTime),
        context = Object.assign({}, playContext, { entry: other, attempt: playContext.attempt + 1, resumeTime: point });
      popLayer();
      startPlayer(meta, videoId, other.stream, other.plan, episode, context);
      return true;
    }
    function cancelNext(restore) {
      clearInterval(nextTimer);
      nextTimer = null;
      nextPanel.hidden = true;
      ratePanel.hidden = true;
      if (restore !== false && nextPanel.contains(document.activeElement)) focus(track);
    }
    function goNext(automatic) {
      if (closed || !(next || nextFilm) || state.layers[state.layers.length - 1] !== layer) return;
      cancelNext(false);
      if (automatic === true && !autoplay.next()) {
        askNap();
        return;
      }
      if (nextFilm) {
        var film = nextFilm;
        closeToDetail();
        popLayer();
        openDetails(film, true, null, true);
        return;
      }
      closeToDetail();
      openStreams(meta, next.id, next, automatic === true || config.oneClick);
    }
    function askNap() {
      var nap = pushLayer('nap', 'ChillDuck'),
        box = el('div', 'welcome nap'),
        stay = button(
          'Gledam dalje',
          function () {
            autoplay.reset();
            popLayer();
            goNext(false);
          },
          'primary',
          'nap-stay'
        ),
        sleep = button(
          'Duck nap',
          function () {
            autoplay.reset();
            closeToDetail();
          },
          '',
          'nap-sleep'
        );
      // 💤 is drawn as text: TV browsers often have no emoji font.
      var title = el('h1', '', 'Still watching or taking a duck nap?\u00a0');
      append(title, el('span', 'nap-z', 'zZ'));
      append(box, duck(), title, el('div', 'nap-actions'));
      append(box.lastChild, stay, sleep);
      append(nap.body, box);
      focus(stay);
    }
    function beginNext() {
      if (!(next || nextFilm) || (!next && !nextFilm) || (next && !config.autoNext) || document.hidden || closed)
        return;
      cancelNext(false);
      nextDeadline = Date.now() + config.nextDelay * 1000;
      subtitleMenu.hidden = true;
      nextPanel.hidden = false;
      M.enter(nextPanel, { y: 12, duration: 0.24 });
      focus(nextCancel);
      function tick() {
        if (closed || document.hidden) {
          cancelNext(false);
          return;
        }
        var seconds = Math.max(0, Math.ceil((nextDeadline - Date.now()) / 1000));
        nextLabel.textContent = (nextFilm ? 'Sljedeći film za ' : 'Sljedeća epizoda za ') + seconds + ' s';
        if (!seconds) goNext(true);
      }
      tick();
      nextTimer = setInterval(tick, 250);
    }
    function updateIntro() {
      var show = !!(
        introSegment &&
        !closed &&
        isFinite(video.duration) &&
        introSegment.end < video.duration &&
        video.currentTime >= introSegment.start &&
        video.currentTime < introSegment.end &&
        !video.ended
      );
      if (skipIntro.hidden === !show) return;
      skipIntro.hidden = !show;
      if (show) {
        M.enter(skipIntro, { y: 8, duration: 0.2 });
        if (node.classList.contains('idle') && !menu()) focus(skipIntro);
      } else if (document.activeElement === skipIntro) {
        if (controlsState.visible()) focus(track);
        else node.focus();
      }
    }
    if (config.introDB && meta.type === 'series') {
      var currentEpisode =
        episode ||
        meta.videos.find(function (e) {
          return e.id === videoId;
        });
      segments.resolve(meta, currentEpisode).then(function (segment) {
        if (closed) return;
        introSegment = segment;
        updateIntro();
      });
    }
    function updateSubtitleMenu(view) {
      var old = document.activeElement,
        oldKey = old && old.dataset.focus;
      subtitleMenu.textContent = '';
      append(subtitleMenu, el('h3', '', 'Titlovi'));
      function option(label, id, pressed) {
        var b = button(
          label,
          function () {
            subtitleController.select(id);
            subtitleMenu.hidden = true;
            focus(subs);
            showControls();
          },
          'quiet',
          'subtitle-' + id
        );
        b.setAttribute('aria-pressed', String(pressed));
        append(subtitleMenu, b);
      }
      option('Automatski · hrvatski', 'auto', view.automatic);
      option('Isključeni', 'off', view.off);
      var timing = el('div', 'subtitle-timing'),
        offsetText =
          (view.offset > 0 ? '+' : '') +
          Number(view.offset || 0)
            .toFixed(1)
            .replace('.', ',') +
          ' s';
      append(timing, el('span', '', 'Vrijeme titlova · ' + offsetText));
      [
        ['Ranije −0,5 s', -0.5, 'earlier'],
        ['Kasnije +0,5 s', 0.5, 'later'],
        ['Vrati na 0', null, 'reset']
      ].forEach(function (item) {
        var b = button(
          item[0],
          function () {
            subtitleController.setOffset(item[1] == null ? 0 : (view.offset || 0) + item[1]);
          },
          'quiet',
          'subtitle-time-' + item[2]
        );
        b.disabled = !view.selected;
        append(timing, b);
      });
      append(subtitleMenu, timing);
      view.choices.forEach(function (t) {
        option(t.label + (t.failed ? ' · pokušaj opet' : ''), t.id, !view.automatic && view.selected === t.id);
      });
      var message = view.loading
        ? 'Tražim i učitavam titlove…'
        : view.error ||
          (!view.choices.some(function (t) {
            return t.croatian;
          })
            ? 'Hrvatski titlovi nisu pronađeni za ovaj izvor'
            : '');
      if (view.synced && !message)
        message = 'Vrijeme titla je automatski usklađeno. Za izvorno vrijeme odaberi titl ručno s popisa.';
      if (view.failedProviders && !view.loading) message += (message ? ' ' : '') + 'Neki dodaci nisu odgovorili';
      if (message) append(subtitleMenu, el('p', 'subtitle-note', message));
      labelled(
        subs,
        'captions',
        view.selected
          ? view.choices.find(function (t) {
              return t.id === view.selected && t.croatian;
            })
            ? 'Titlovi · HR'
            : 'Titlovi · uključeni'
          : 'Titlovi'
      );
      if (!subtitleMenu.hidden && subtitleMenu.contains(old) === false) {
        var restored = oldKey && subtitleMenu.querySelector('[data-focus="' + oldKey + '"]');
        focus(restored || subtitleMenu.querySelector('button'));
      }
    }
    // Shared subtitle reports: one switched away from within a minute, or shifted by hand, did not fit; ten minutes watched with it did.
    var subNow = { key: '', since: 0, seconds: 0, shifted: false, sent: Object.create(null) };
    function subSend(key, ok) {
      if (!key || subNow.sent[key]) return;
      subNow.sent[key] = true;
      reportHealth('subtitle', videoId, key, ok);
    }
    function judgeSubtitle(view) {
      var key = view.key || '';
      if (key !== subNow.key) {
        if (subNow.key && key && !view.automatic && Date.now() - subNow.since < 60000) subSend(subNow.key, false);
        subNow = { key: key, since: Date.now(), seconds: 0, shifted: false, sent: subNow.sent };
      }
      if (key && !view.synced && Math.abs(Number(view.offset) || 0) >= 1 && !subNow.shifted) {
        subNow.shifted = true;
        subSend(key, false);
      }
    }
    function subTick() {
      if (subNow.key && !subNow.shifted && ++subNow.seconds === 600) subSend(subNow.key, true);
    }
    subtitleController = window.LumaSubtitles.create({
      video: video,
      stream: stream,
      meta: meta,
      videoId: videoId,
      episode: episode,
      preferred: config.subtitleLanguage,
      translate:
        config.subtitleLanguage === 'hr' && !meta._sample && /^tt\d+(:\d+:\d+)?$/.test(videoId)
          ? translateSubtitle(meta, videoId)
          : null,
      protocol: location.protocol,
      health: (playContext.health || {}).subtitle,
      report: function (key, ok) {
        reportHealth('subtitle', videoId, key, ok);
      },
      onChange: function (view) {
        judgeSubtitle(view);
        updateSubtitleMenu(view);
      },
      autosync: config.subtitleSync,
      onCue: function (text) {
        captions.firstChild.textContent = text;
        captions.hidden = !text;
      }
    });
    subtitleController.add(stream.subtitles, 'Izvor', true);
    var subtitleJobs =
      meta._sample || videoId === 'custom-direct'
        ? []
        : state.addons
            .filter(function (a) {
              return C.supports(a.manifest, 'subtitles', meta.type, videoId);
            })
            .map(function (a) {
              var extra = window.LumaSubtitles.extras(stream),
                retry = Object.keys(extra).length > 0;
              function basic() {
                return json(C.resourceURL(a.url, 'subtitles', meta.type, videoId), { priority: 0 });
              }
              return json(C.resourceURL(a.url, 'subtitles', meta.type, videoId, extra), { priority: 0 })
                .then(
                  function (data) {
                    var items = Array.isArray(data.subtitles) ? data.subtitles : [];
                    if (
                      !retry ||
                      config.subtitleLanguage !== 'hr' ||
                      items.some(function (s) {
                        return (
                          s &&
                          window.LumaSubtitles.isCroatian(s.lang, s.label) &&
                          window.LumaSubtitles.matchScore(s, {
                            stream: stream,
                            meta: meta,
                            videoId: videoId,
                            episode: episode
                          }) > -500
                        );
                      })
                    )
                      return data;
                    return basic().then(
                      function (fallback) {
                        return { subtitles: items.concat(Array.isArray(fallback.subtitles) ? fallback.subtitles : []) };
                      },
                      function () {
                        return data;
                      }
                    );
                  },
                  function (error) {
                    if (retry) return basic();
                    throw error;
                  }
                )
                .then(function (data) {
                  return { items: data.subtitles, provider: a.manifest.name };
                });
            });
    subtitleController.providers(subtitleJobs);
    function audioTracks() {
      return hls && hls.audioTracks && hls.audioTracks.length ? hls.audioTracks : video.audioTracks || [];
    }
    function chooseAudio(index) {
      var tracks = audioTracks();
      try {
        if (hls && tracks === hls.audioTracks) hls.audioTrack = index;
        else {
          for (var i = 0; i < tracks.length; i++) tracks[i].enabled = i === index;
        }
      } catch (_) {
        toast('Ovaj TV ne dopušta promjenu zvuka za taj izvor');
      }
    }
    function ensureAudioTrack() {
      if (closed) return;
      var tracks = audioTracks();
      audio.hidden = tracks.length < 2;
      if (!tracks.length || manualAudio) return;
      var selected = E.selectAudio(tracks, meta, dubFor(meta) || config.audioLanguage);
      if (selected >= 0) chooseAudio(selected);
    }
    function openAudio() {
      subtitleMenu.hidden = true;
      moreMenu.hidden = true;
      audioMenu.textContent = '';
      var tracks = audioTracks();
      append(audioMenu, el('h3', '', 'Zvuk'));
      for (var i = 0; i < tracks.length; i++)
        (function (index) {
          var t = tracks[index],
            given = String(t.label || t.name || '').trim(),
            name = E.languageName(t.language || t.lang || given),
            label =
              !given || E.language(given) || /^[a-z]{3}$/i.test(given)
                ? name || given.toUpperCase() || 'Zapis ' + (index + 1)
                : name && given.toLowerCase().indexOf(name.toLowerCase()) < 0
                  ? name + ' · ' + given
                  : given,
            b = button(
              label,
              function () {
                manualAudio = true;
                chooseAudio(index);
                audioMenu.hidden = true;
                focus(audio);
                showControls();
              },
              'quiet',
              'audio-track-' + index
            );
          b.setAttribute(
            'aria-pressed',
            String(hls && tracks === hls.audioTracks ? hls.audioTrack === index : !!t.enabled)
          );
          append(audioMenu, b);
        })(i);
      audioMenu.hidden = false;
      showControls();
      initialFocus(audioMenu);
    }
    if (video.audioTracks && video.audioTracks.addEventListener)
      video.audioTracks.addEventListener('addtrack', ensureAudioTrack);
    video.addEventListener('loadedmetadata', function () {
      // A debrid addon answers a dead link with a short "couldn't start this stream" clip instead of an error. A film that lasts two minutes is that clip.
      var expected = E.runtimeSeconds(meta);
      if (
        !meta._sample &&
        expected >= 900 &&
        isFinite(video.duration) &&
        video.duration > 0 &&
        video.duration < Math.min(300, expected / 4)
      ) {
        fail('Dodatak nije mogao otvoriti ovaj izvor. Odaberi drugi');
        return;
      }
      ensureAudioTrack();
      updateIntro();
      duration.textContent = isFinite(video.duration) ? C.formatTime(video.duration) : 'Uživo';
      if (!resumed) {
        resumed = true;
        var saved = history[meta.type + ':' + videoId],
          point =
            playContext && isFinite(playContext.resumeTime)
              ? playContext.resumeTime
              : playContext && playContext.fromStart
                ? 0
                : C.resumePoint(saved, video.duration);
        if (point)
          try {
            video.currentTime = isFinite(video.duration) ? Math.max(0, Math.min(point, video.duration - 0.1)) : point;
            health.seek();
          } catch (_) {}
      }
      paintTimeline(video.currentTime);
    });
    video.addEventListener('seeking', function () {
      health.seek();
    });
    video.addEventListener('timeupdate', function () {
      var current = video.currentTime;
      if (seeker.pending() == null && controlsState.visible()) paintTimeline(current);
      updateIntro();
      saveProgress(false);
    });
    video.addEventListener('play', function () {
      health.resume();
      node.classList.remove('is-paused');
      paintPlay();
    });
    video.addEventListener('playing', function () {
      if (startTimer === null)
        startTimer = setTimeout(function () {
          startSettled(startKey);
        }, 8000);
      metrics.end('video');
      cancelNext(false);
      if (!sourceRemembered && playContext && !playContext.automatic && playContext.entry) {
        experience.rememberAddon(playContext.entry.addon);
        sourceRemembered = true;
      }
      started = true;
      completionSaved = false;
      if (!fatalMessage) status.textContent = '';
      health.playing();
      controlsState.playing();
    });
    video.addEventListener('pause', function () {
      if (closed) return;
      health.pause();
      node.classList.add('is-paused');
      paintPlay();
      saveProgress(true);
      controlsState.pause();
    });
    video.addEventListener('ended', function () {
      saveProgress(true);
      status.textContent = next || nextFilm ? '' : 'Video je završio';
      showControls();
      beginNext();
      if (!next && !nextFilm && meta.type === 'movie' && !meta._sample) {
        if (experience.rating(meta) === 0) {
          ratePanel.hidden = false;
          M.enter(ratePanel, { y: 12, duration: 0.24 });
          focus(rateUp);
        } else {
          closeToDetail();
          openAfter(meta);
        }
      }
    });
    video.addEventListener('error', function () {
      var code = video.error && video.error.code;
      if (hls && (code === 2 || code === 3)) return;
      fail(
        code === 3
          ? 'TV ne može dekodirati ovaj video ili zvuk. Odaberi drugi izvor.'
          : code === 4
            ? 'Ovaj se izvor ne može otvoriti: veza ne daje video ili ga ovaj uređaj ne podržava. Odaberi drugi izvor.'
            : 'Video se ne može učitati (mreža ili izvor). Provjeri vezu i pokušaj drugi izvor.'
      );
    });
    var pointer = null;
    node.addEventListener('mousemove', function (e) {
      if (pointer && Math.abs(pointer.x - e.clientX) + Math.abs(pointer.y - e.clientY) > 5) showControls();
      pointer = { x: e.clientX, y: e.clientY };
    });
    node.addEventListener('click', function (e) {
      if (e.target === node || e.target === video) controlsState.ok();
    });
    layer.cleanup = function () {
      clearInterval(nowTimer);
      player.tell(true);
      clearTimeout(startTimer);
      startSettled(startKey);
      saveProgress(true);
      closed = true;
      cancelNext(false);
      clearInterval(healthTimer);
      controlsState.destroy();
      seeker.destroy();
      health.destroy();
      if (video.audioTracks && video.audioTracks.removeEventListener)
        video.audioTracks.removeEventListener('addtrack', ensureAudioTrack);
      if (subtitleController) subtitleController.destroy();
      if (hls) hls.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
      state.player = null;
      M.playback(false);
      drain();
    };
    // A browser that cannot decode a file's sound (Chrome and Dolby AC3/EAC3 or DTS) plays the picture in silence and reports no error.
    // Chrome and Safari count decoded audio bytes, Firefox says whether there is sound: none after 4 s of playing means silence.
    var playedTicks = 0,
      lastTime = -1;
    function checkSound() {
      if (playedTicks < 0 || video.paused || video.readyState < 3 || video.currentTime === lastTime) {
        lastTime = video.currentTime;
        return;
      }
      lastTime = video.currentTime;
      if (++playedTicks < 4) return;
      playedTicks = -1;
      // Only a browser's own decoder counts bytes. A TV, the Android app or Safari's built-in HLS play through the system and leave both
      // counters at 0 even with sound, so silence is judged only when the picture was counted.
      if (M.lite) return;
      var silent =
        'webkitAudioDecodedByteCount' in video
          ? video.webkitVideoDecodedByteCount > 0 && video.webkitAudioDecodedByteCount === 0
          : video.mozHasAudio === false;
      if (!silent) return;
      if (!config.quietAudio) {
        config.quietAudio = true;
        saveSettings();
      } // from now on sources that name AAC go first on this device
      sourceFailures[viewerScope() + '|' + videoId + '|' + (plan._tbFrom || plan).url] = true;
      var skips = (playContext && playContext.silentSkips) || 0;
      if (playContext && skips < 3) {
        playContext.silentSkips = skips + 1;
        if (tryNextSource(true)) {
          toast('Ovaj izvor ima zvuk koji preglednik ne podržava. Puštam drugi izvor');
          return;
        }
      }
      toast('Zvuk ovog izvora (Dolby ili DTS) preglednik ne podržava. Odaberi drugi izvor');
      offerSource();
    }
    healthTimer = setInterval(function () {
      if (!closed) {
        health.tick();
        checkSound();
        if (started && !video.paused) {
          subTick();
          if (okTicks >= 0 && ++okTicks >= 120) {
            okTicks = -1;
            reportHealth('source', videoId, healthItem, true);
          }
        }
      }
    }, 1000);
    focus(track);
    showControls();
    if (plan.hls && !video.canPlayType('application/vnd.apple.mpegurl')) {
      P.ensureHls()
        .then(function (Hls) {
          if (closed) return;
          if (!Hls.isSupported()) {
            fail('Ovaj preglednik ne prijavljuje podršku za HLS ni MediaSource. Pokušaj izravni MP4.');
            return;
          }
          hls = new Hls(P.hlsConfig(networkPolicy().slow, false));
          subtitleController.setHls(hls);
          hls.on(Hls.Events.MEDIA_ATTACHED, function () {
            if (!closed) hls.loadSource(plan.url);
          });
          hls.on(Hls.Events.MANIFEST_PARSED, function () {
            if (closed) return;
            if (playContext && playContext.automatic && !P.capHls(hls, networkPolicy().quality)) {
              fail('Ovaj izvor nema odabranu kvalitetu. Odaberi drugi izvor.');
              return;
            }
            play();
          });
          hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, ensureAudioTrack);
          hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, subtitleController.refresh);
          if (Hls.Events.SUBTITLE_FRAG_PROCESSED)
            hls.on(Hls.Events.SUBTITLE_FRAG_PROCESSED, subtitleController.refresh);
          hls.on(Hls.Events.ERROR, function (_, data) {
            if (!data.fatal || closed) return;
            if (Date.now() - recovery.at > 120000) recovery.network = recovery.media = 0;
            recovery.at = Date.now();
            /* errors far apart each get a new try */ if (
              data.type === Hls.ErrorTypes.NETWORK_ERROR &&
              recovery.network++ < 1
            ) {
              hls.startLoad(video.currentTime || -1);
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && recovery.media++ < 1) {
              hls.recoverMediaError();
              return;
            }
            fail('HLS reprodukcija nije uspjela. Odaberi drugi izvor.');
          });
          hls.attachMedia(video);
        })
        .catch(function () {
          if (!closed) fail('HLS player nije dostupan. Pokušaj ponovno ili odaberi drugi izvor.');
        });
    } else {
      video.src = plan.url;
      play();
    }
  }
  function back() {
    if (state.player && state.player.nextPanel && !state.player.nextPanel.hidden) {
      state.player.cancelNext();
      state.player.show();
      return;
    }
    if (state.player && state.player.menu()) {
      var menu = state.player.menu(),
        opener = menu.classList.contains('player-audio-menu')
          ? 'player-audio'
          : menu.classList.contains('player-more-menu')
            ? 'player-more'
            : 'player-subtitles';
      menu.hidden = true;
      focus(state.player.node.querySelector('[data-focus="' + opener + '"]'));
      state.player.show();
      return;
    }
    if (state.player && state.layers[state.layers.length - 1].kind === 'player') {
      closeToDetail();
      return;
    } // Back from a film goes to its details; the source list is behind Drugi izvor
    if (state.layers.length) {
      popLayer();
      return;
    }
    if (state.page !== 'home') {
      setPage('home');
      return;
    }
    var active = document.activeElement;
    if (!touchScreen() && navHere() && !(active && active.closest('.topbar'))) {
      focus(navHere());
      return;
    } // Back from the titles goes to the menu first
    toast('Već si na početnoj stranici. Za izlaz pritisni Home na daljinskom.');
  }
  ['mousedown', 'touchstart'].forEach(function (type) {
    document.addEventListener(
      type,
      function () {
        autoplay.reset();
      },
      { passive: true }
    );
  });
  ['mousemove', 'mousedown', 'touchstart'].forEach(function (type) {
    document.addEventListener(
      type,
      function () {
        if (!stopSaver()) idleReset();
      },
      { passive: true }
    );
  });
  idleReset();
  document.addEventListener(
    'keydown',
    function () {
      autoplay.reset();
    },
    true
  );
  document.addEventListener(
    'keydown',
    function (e) {
      if (introOn || keysHeld || stopSaver()) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (
        e.repeat &&
        (e.keyCode === 13 || e.keyCode === 32) &&
        !state.player &&
        !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)
      ) {
        e.preventDefault();
        return;
      }
      /* a held OK presses once */ idleReset();
      if ([13, 37, 38, 39, 40].indexOf(e.keyCode) >= 0) metrics.input(e.timeStamp);
      var code = e.keyCode || e.which,
        editing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === 'MediaRewind' || (nativeLevel && code === 227)) code = 412;
      else if (e.key === 'MediaFastForward' || (nativeLevel && code === 228)) code = 417; // Android TV's WebView sends ◀◀ ▶▶ with its own numbers
      if (code >= 48 && code <= 57) eggDigit(String(code - 48));
      else if (code >= 96 && code <= 105) eggDigit(String(code - 96));
      // Full-screen trailer covers the page: the first key only brings the page back. OK still opens the title, media keys still control the trailer.
      if (heroTrailerFull() && [13, 32, 415, 19, 179, 10252, 413].indexOf(code) < 0) {
        e.preventDefault();
        e.stopPropagation();
        stopHeroTrailer();
        return;
      }
      if (code === 191 && !editing && !state.layers.length && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setPage('search');
        return;
      } // / opens search, as on most sites
      if ([27, 461, 10009].indexOf(code) >= 0 || (code === 8 && !editing)) {
        e.preventDefault();
        e.stopPropagation();
        uiSound('back');
        back();
        return;
      }
      var keyLayer = state.layers[state.layers.length - 1];
      if (keyLayer && keyLayer.key && keyLayer.key(code)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      } // a layer with keys of its own (Kino najave)
      var trailerLayer = state.layers[state.layers.length - 1],
        trailerHandle = trailerLayer && trailerLayer.trailer && trailerLayer.trailer();
      if (trailerHandle && [415, 19, 179, 10252, 413].indexOf(code) >= 0) {
        e.preventDefault();
        if (code === 413) popLayer();
        else if (code === 415) trailerHandle.play();
        else if (code === 19) trailerHandle.pause();
        else trailerHandle.toggle();
        return;
      }
      var previewHandle = cardTrailer || heroTrailer;
      if (previewHandle && [415, 19, 179, 10252, 413].indexOf(code) >= 0) {
        e.preventDefault();
        if (code === 413) stopPreviews();
        else if (code === 415) previewHandle.play();
        else if (code === 19) previewHandle.pause();
        else previewHandle.toggle();
        return;
      }
      var top = state.layers[state.layers.length - 1];
      if (state.player && top && top.node.classList.contains('player')) {
        if (state.player.key(code, e)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if ([415, 19, 179, 10252, 413].indexOf(code) >= 0) {
          e.preventDefault();
          if (code === 413) popLayer();
          else if (code === 415) {
            var promise = state.player.video.play();
            if (promise && promise.catch)
              promise.catch(function () {
                toast('Pritisni OK za reprodukciju');
              });
          } else if (code === 19) state.player.video.pause();
          else state.player.toggle();
          if (state.player) state.player.show();
          return;
        }
        if (code === 412 || code === 417) {
          e.preventDefault();
          state.player.seek(code === 412 ? -config.seekStep : config.seekStep);
          return;
        }
      }
      if ([37, 38, 39, 40].indexOf(code) >= 0) {
        if (editing && (code === 37 || code === 39)) {
          var caret = e.target.selectionStart,
            len = (e.target.value || '').length;
          if (caret !== e.target.selectionEnd || (code === 37 ? caret > 0 : caret < len)) return;
        }
        /* arrows move the caret until it reaches the edge, then leave the field */ e.preventDefault();
        var from = document.activeElement;
        navigate({ 37: 'left', 38: 'up', 39: 'right', 40: 'down' }[code]);
        if (document.activeElement !== from) uiSound('move');
        return;
      }
      if (code === 9) {
        var nodes = focusable(),
          i = nodes.indexOf(document.activeElement);
        if (nodes.length) {
          e.preventDefault();
          focus(nodes[(i + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length]);
        }
        return;
      }
      if ((code === 13 || code === 32) && !editing) {
        e.preventDefault();
        var focused = document.activeElement;
        if (focused && (focused.id === 'hero' || focused.tagName === 'BUTTON')) uiSound('ok');
        if (focused && focused.id === 'hero' && state.hero) {
          if (heroTrailerBlocked && heroTrailer) heroTrailer.play();
          else openDetails(state.hero, true);
        } else if (focused && focused.tagName === 'BUTTON') focused.click();
      }
    },
    true
  );
  // Mouse: moving it brings the page back too. The distance check ignores the browser's synthetic moves after a layout change.
  var trailerMouse = null;
  document.addEventListener('mousemove', function (e) {
    if (!heroTrailerFull()) {
      trailerMouse = null;
      return;
    }
    if (!trailerMouse) trailerMouse = [e.clientX, e.clientY];
    else if (Math.abs(e.clientX - trailerMouse[0]) + Math.abs(e.clientY - trailerMouse[1]) > 12) stopHeroTrailer();
  });
  document.addEventListener('focusin', function (e) {
    if (searchView && searchView._lumaSearchPending && !searchView.contains(e.target)) searchView._lumaSearchPending();
    if (e.target.closest('.card-slot')) {
      stopHeroTrailer();
      return;
    }
    stopCardTrailer();
    var hero = document.getElementById('hero');
    if (hero && hero.contains(e.target)) queueHeroTrailer();
    else stopHeroTrailer();
    imageLoader.refresh();
    if (discoveryPending) refreshDiscovery();
  });
  document.addEventListener(
    'scroll',
    function () {
      if (!window.IntersectionObserver) {
        mountShelves(document.getElementById('main'), false);
        imageLoader.refresh();
      }
      if (cardTrailerKey && !cardPreviewVisible()) stopCardTrailer();
      if (heroTrailer && !heroVisible()) stopHeroTrailer();
      else if (!heroTrailerKey && state.hero && heroTrailerAllowed(state.hero)) queueHeroTrailer();
    },
    true
  );
  window.addEventListener('resize', function () {
    if (!window.IntersectionObserver) {
      mountShelves(document.getElementById('main'), false);
      imageLoader.refresh();
    }
    if (cardTrailerKey && !cardPreviewVisible()) stopCardTrailer();
    if (heroTrailer && !heroVisible()) stopHeroTrailer();
    else if (!heroTrailerKey && state.hero && heroTrailerAllowed(state.hero)) queueHeroTrailer();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stopPreviews();
      var layer = state.layers[state.layers.length - 1],
        trailer = layer && layer.trailer && layer.trailer();
      if (trailer) trailer.pause();
    }
    if (document.hidden && state.player) {
      state.player.cancelNext(false);
      state.player.video.pause();
    } else if (!document.hidden && !state.player) {
      if (signedIn()) syncAccount();
      else pullProfile();
    }
    if (!document.hidden && remoteId()) remoteListen();
    checkUpdate();
  });
  // TVs resume the app instead of restarting it, so a new deploy is picked up when the app is reopened, never mid-playback.
  function checkUpdate() {
    if (document.hidden || state.player || !window.fetch) return;
    fetch('version.json?t=' + Date.now())
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (info) {
        var tried = null;
        try {
          tried = sessionStorage.getItem('luma-reloaded');
        } catch (_) {}
        if (!info || document.hidden || state.player || !window.LumaRuntime.shouldReload(build, info.v, tried)) return;
        try {
          sessionStorage.setItem('luma-reloaded', info.v);
        } catch (_) {
          return;
        }
        location.reload();
      })
      .catch(function () {});
  }
  window.addEventListener('pagehide', stopPreviews);
  window.addEventListener('offline', function () {
    toast('Mrežna veza je prekinuta. Provjeri vezu televizora.');
  });
  window.addEventListener('online', function () {
    toast('Mrežna veza je ponovno dostupna');
  });
  applyZoom();
  window.addEventListener('resize', applyZoom);
  startIntro();
  remoteListen();
  setTimeout(nagUpdate, 8000);
  loadCatalogs();
  if (!store.available()) warnStorage();
  checkUpdate();
  setTimeout(releaseNotice, 4000);
  if (config.kidsDub) loadDubList();
  if (config.profiles.length > 1 && !kidsOnly()) openProfiles();
  syncAccount();
  if (!hasSources() && !state.layers.length) openSetup();
  (function () {
    var open = /^#open=(movie|series):(tt\d+)$/.exec(location.hash);
    if (!open) return;
    try {
      window.history.replaceState(null, '', location.pathname + location.search);
    } catch (_) {}
    window.lumaOpen(open[1], open[2]);
  })();
})();
