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
