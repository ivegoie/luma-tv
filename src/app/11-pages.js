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
          return !m._tvDub && !st.seen[m.id] && !dubSkip[m.id];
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
          var checkedAhead = Object.create(null);
          raw.forEach(function (m) {
            if (m.seeds > 0) checkedAhead[m.id] = Array.isArray(m.dub) && m.dub.length ? m.dub : ['hr'];
          });
          dubList = C.uniqueMetas(raw, 'luma:dub');
          dubList.forEach(function (m) {
            if (checkedAhead[m.id]) m._tvDub = checkedAhead[m.id];
            if (!m.background) m.background = 'https://images.metahub.space/background/medium/' + m.id + '/img';
          });
        },
        function () {
          dubFailed = Date.now();
          setTimeout(function () {
            if ((config.kidsDub || state.page === 'kids') && !dubList) {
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
        return m._tvDub || checked.ok[m.id];
      });
    confirmed.forEach(function (m) {
      m._dub = dubTags(checked.ok[m.id] || m._tvDub);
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
    if (state.page === 'kids') {
      screen.classList.add('kids-screen');
      loadDubList();
    }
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
    if (id === 'kids' && dubList) {
      var dubbed = dubList.filter(function (m) {
        return m._tvDub && experience.rating(m) !== -1 && (!kidsOnly() || kidSafe(m));
      });
      dubbed.forEach(function (m) {
        m._dub = dubTags(m._tvDub);
      });
      add({ title: 'Sinkronizirani crtići', items: dubbed }, 'dubbed');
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
