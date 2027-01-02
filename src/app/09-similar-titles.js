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
