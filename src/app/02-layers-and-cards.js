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
