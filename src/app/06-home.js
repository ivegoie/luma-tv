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
