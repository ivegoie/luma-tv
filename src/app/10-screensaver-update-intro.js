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
