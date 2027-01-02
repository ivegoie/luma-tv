  function back() {
    if (state.player && state.player.nextPanel && !state.player.nextPanel.hidden) {
      state.player.cancelNext();
      state.player.show();
      return;
    }
    if (state.player && state.player.menu()) {
      var menu = state.player.menu(),
        opener = menu.classList.contains('player-audio-menu')
          ? 'player-audio'
          : menu.classList.contains('player-more-menu')
            ? 'player-more'
            : 'player-subtitles';
      menu.hidden = true;
      focus(state.player.node.querySelector('[data-focus="' + opener + '"]'));
      state.player.show();
      return;
    }
    if (state.player && state.layers[state.layers.length - 1].kind === 'player') {
      closeToDetail();
      return;
    } // Back from a film goes to its details; the source list is behind Drugi izvor
    if (state.layers.length) {
      popLayer();
      return;
    }
    if (state.page !== 'home') {
      setPage('home');
      return;
    }
    var active = document.activeElement;
    if (!touchScreen() && navHere() && !(active && active.closest('.topbar'))) {
      focus(navHere());
      return;
    } // Back from the titles goes to the menu first
    toast('Već si na početnoj stranici. Za izlaz pritisni Home na daljinskom.');
  }
  ['mousedown', 'touchstart'].forEach(function (type) {
    document.addEventListener(
      type,
      function () {
        autoplay.reset();
      },
      { passive: true }
    );
  });
  ['mousemove', 'mousedown', 'touchstart'].forEach(function (type) {
    document.addEventListener(
      type,
      function () {
        if (!stopSaver()) idleReset();
      },
      { passive: true }
    );
  });
  idleReset();
  document.addEventListener(
    'keydown',
    function () {
      autoplay.reset();
    },
    true
  );
  document.addEventListener(
    'keydown',
    function (e) {
      if (introOn || keysHeld || stopSaver()) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (
        e.repeat &&
        (e.keyCode === 13 || e.keyCode === 32) &&
        !state.player &&
        !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)
      ) {
        e.preventDefault();
        return;
      }
      /* a held OK presses once */ idleReset();
      if ([13, 37, 38, 39, 40].indexOf(e.keyCode) >= 0) metrics.input(e.timeStamp);
      var code = e.keyCode || e.which,
        editing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === 'MediaRewind' || (nativeLevel && code === 227)) code = 412;
      else if (e.key === 'MediaFastForward' || (nativeLevel && code === 228)) code = 417; // Android TV's WebView sends ◀◀ ▶▶ with its own numbers
      if (code >= 48 && code <= 57) eggDigit(String(code - 48));
      else if (code >= 96 && code <= 105) eggDigit(String(code - 96));
      // Full-screen trailer covers the page: the first key only brings the page back. OK still opens the title, media keys still control the trailer.
      if (heroTrailerFull() && [13, 32, 415, 19, 179, 10252, 413].indexOf(code) < 0) {
        e.preventDefault();
        e.stopPropagation();
        stopHeroTrailer();
        return;
      }
      if (code === 191 && !editing && !state.layers.length && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setPage('search');
        return;
      } // / opens search, as on most sites
      if ([27, 461, 10009].indexOf(code) >= 0 || (code === 8 && !editing)) {
        e.preventDefault();
        e.stopPropagation();
        uiSound('back');
        back();
        return;
      }
      var keyLayer = state.layers[state.layers.length - 1];
      if (keyLayer && keyLayer.key && keyLayer.key(code)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      } // a layer with keys of its own (Kino najave)
      var trailerLayer = state.layers[state.layers.length - 1],
        trailerHandle = trailerLayer && trailerLayer.trailer && trailerLayer.trailer();
      if (trailerHandle && [415, 19, 179, 10252, 413].indexOf(code) >= 0) {
        e.preventDefault();
        if (code === 413) popLayer();
        else if (code === 415) trailerHandle.play();
        else if (code === 19) trailerHandle.pause();
        else trailerHandle.toggle();
        return;
      }
      var previewHandle = cardTrailer || heroTrailer;
      if (previewHandle && [415, 19, 179, 10252, 413].indexOf(code) >= 0) {
        e.preventDefault();
        if (code === 413) stopPreviews();
        else if (code === 415) previewHandle.play();
        else if (code === 19) previewHandle.pause();
        else previewHandle.toggle();
        return;
      }
      var top = state.layers[state.layers.length - 1];
      if (state.player && top && top.node.classList.contains('player')) {
        if (state.player.key(code, e)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if ([415, 19, 179, 10252, 413].indexOf(code) >= 0) {
          e.preventDefault();
          if (code === 413) popLayer();
          else if (code === 415) {
            var promise = state.player.video.play();
            if (promise && promise.catch)
              promise.catch(function () {
                toast('Pritisni OK za reprodukciju');
              });
          } else if (code === 19) state.player.video.pause();
          else state.player.toggle();
          if (state.player) state.player.show();
          return;
        }
        if (code === 412 || code === 417) {
          e.preventDefault();
          state.player.seek(code === 412 ? -config.seekStep : config.seekStep);
          return;
        }
      }
      if ([37, 38, 39, 40].indexOf(code) >= 0) {
        if (editing && (code === 37 || code === 39)) {
          var caret = e.target.selectionStart,
            len = (e.target.value || '').length;
          if (caret !== e.target.selectionEnd || (code === 37 ? caret > 0 : caret < len)) return;
        }
        /* arrows move the caret until it reaches the edge, then leave the field */ e.preventDefault();
        var from = document.activeElement;
        navigate({ 37: 'left', 38: 'up', 39: 'right', 40: 'down' }[code]);
        if (document.activeElement !== from) uiSound('move');
        return;
      }
      if (code === 9) {
        var nodes = focusable(),
          i = nodes.indexOf(document.activeElement);
        if (nodes.length) {
          e.preventDefault();
          focus(nodes[(i + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length]);
        }
        return;
      }
      if ((code === 13 || code === 32) && !editing) {
        e.preventDefault();
        var focused = document.activeElement;
        if (focused && (focused.id === 'hero' || focused.tagName === 'BUTTON')) uiSound('ok');
        if (focused && focused.id === 'hero' && state.hero) {
          if (heroTrailerBlocked && heroTrailer) heroTrailer.play();
          else openDetails(state.hero, true);
        } else if (focused && focused.tagName === 'BUTTON') focused.click();
      }
    },
    true
  );
  // Mouse: moving it brings the page back too. The distance check ignores the browser's synthetic moves after a layout change.
  var trailerMouse = null;
  document.addEventListener('mousemove', function (e) {
    if (!heroTrailerFull()) {
      trailerMouse = null;
      return;
    }
    if (!trailerMouse) trailerMouse = [e.clientX, e.clientY];
    else if (Math.abs(e.clientX - trailerMouse[0]) + Math.abs(e.clientY - trailerMouse[1]) > 12) stopHeroTrailer();
  });
  document.addEventListener('focusin', function (e) {
    if (searchView && searchView._lumaSearchPending && !searchView.contains(e.target)) searchView._lumaSearchPending();
    if (e.target.closest('.card-slot')) {
      stopHeroTrailer();
      return;
    }
    stopCardTrailer();
    var hero = document.getElementById('hero');
    if (hero && hero.contains(e.target)) queueHeroTrailer();
    else stopHeroTrailer();
    imageLoader.refresh();
    if (discoveryPending) refreshDiscovery();
  });
  document.addEventListener(
    'scroll',
    function () {
      if (!window.IntersectionObserver) {
        mountShelves(document.getElementById('main'), false);
        imageLoader.refresh();
      }
      if (cardTrailerKey && !cardPreviewVisible()) stopCardTrailer();
      if (heroTrailer && !heroVisible()) stopHeroTrailer();
      else if (!heroTrailerKey && state.hero && heroTrailerAllowed(state.hero)) queueHeroTrailer();
    },
    true
  );
  window.addEventListener('resize', function () {
    if (!window.IntersectionObserver) {
      mountShelves(document.getElementById('main'), false);
      imageLoader.refresh();
    }
    if (cardTrailerKey && !cardPreviewVisible()) stopCardTrailer();
    if (heroTrailer && !heroVisible()) stopHeroTrailer();
    else if (!heroTrailerKey && state.hero && heroTrailerAllowed(state.hero)) queueHeroTrailer();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (pushTimer) pushProfile(); // a like or a save made just before the app is closed still reaches the account
      stopPreviews();
      var layer = state.layers[state.layers.length - 1],
        trailer = layer && layer.trailer && layer.trailer();
      if (trailer) trailer.pause();
    }
    if (document.hidden && state.player) {
      state.player.cancelNext(false);
      state.player.video.pause();
    } else if (!document.hidden && !state.player) {
      if (signedIn()) syncAccount();
      else pullProfile();
    }
    if (!document.hidden && remoteId()) remoteListen();
    checkUpdate();
  });
  // TVs resume the app instead of restarting it, so a new deploy is picked up when the app is reopened, never mid-playback.
  function checkUpdate() {
    if (document.hidden || state.player || !window.fetch) return;
    fetch('version.json?t=' + Date.now())
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (info) {
        var tried = null;
        try {
          tried = sessionStorage.getItem('luma-reloaded');
        } catch (_) {}
        if (!info || document.hidden || state.player || !window.LumaRuntime.shouldReload(build, info.v, tried)) return;
        try {
          sessionStorage.setItem('luma-reloaded', info.v);
        } catch (_) {
          return;
        }
        location.reload();
      })
      .catch(function () {});
  }
  window.addEventListener('pagehide', stopPreviews);
  window.addEventListener('offline', function () {
    toast('Mrežna veza je prekinuta. Provjeri vezu televizora.');
  });
  window.addEventListener('online', function () {
    toast('Mrežna veza je ponovno dostupna');
  });
  applyZoom();
  window.addEventListener('resize', applyZoom);
  startIntro();
  remoteListen();
  setTimeout(nagUpdate, 8000);
  loadCatalogs();
  if (!store.available()) warnStorage();
  checkUpdate();
  setTimeout(releaseNotice, 4000);
  if (config.kidsDub) loadDubList();
  if (config.profiles.length > 1 && !kidsOnly()) openProfiles();
  syncAccount();
  if (!hasSources() && !state.layers.length) openSetup();
  (function () {
    var open = /^#open=(movie|series):(tt\d+)$/.exec(location.hash);
    if (!open) return;
    try {
      window.history.replaceState(null, '', location.pathname + location.search);
    } catch (_) {}
    window.lumaOpen(open[1], open[2]);
  })();
})();
