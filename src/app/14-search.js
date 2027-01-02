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
