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
