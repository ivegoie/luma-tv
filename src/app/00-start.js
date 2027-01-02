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
