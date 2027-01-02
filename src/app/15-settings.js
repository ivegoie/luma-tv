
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
