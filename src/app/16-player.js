  function startPlayer(meta, videoId, stream, plan, episode, playContext) {
    if (tbStreamable(plan)) {
      var direct = Object.assign({}, plan, { _tb: true }),
        hints = (stream && stream.behaviorHints) || {},
        from = state.layers[state.layers.length - 1],
        gone = function () {
          return state.player || state.layers[state.layers.length - 1] !== from;
        };
      if (!(from && from.node.classList.contains('is-preparing'))) toast('Pripremam video…'); // the loading screen already says it
      Promise.race([
        new Promise(function (_, no) {
          setTimeout(function () {
            no({ code: 'slow' });
          }, 25000);
        }),
        typeCall({
          action: 'torbox-stream',
          key: torboxKey(),
          url: plan.url,
          file: String(hints.filename || ''),
          audio: config.kidsDub && kidsOnly() ? ['hr'] : config.audioLanguage === 'en' ? ['en'] : [],
          height: networkPolicy().quality
        })
      ]).then(
        function (r) {
          if (gone()) return; // the viewer left while TorBox was preparing it
          startPlayer(
            meta,
            videoId,
            stream,
            Object.assign({}, plan, { url: String(r.url), hls: true, _tb: true, _tbFrom: direct }),
            episode,
            playContext
          );
        },
        function (error) {
          var code = error && error.code;
          if (code === 402) {
            config.tbStreamOff = Date.now();
            saveSettings();
          }
          if (code !== 409 && code !== 404 && code !== 'slow') tbStreamBroken = true;
          /* only "not cached" and "which file" are about this one source; anything else stops trying until the app restarts */ if (
            !gone()
          )
            startPlayer(meta, videoId, stream, direct, episode, playContext);
        }
      );
      return;
    }
    if (eggTune) {
      try {
        eggTune.pause();
      } catch (_) {}
      eggTune = null;
    }
    var startKey = viewerScope() + '|' + videoId + '|' + (plan._tbFrom || plan).url,
      startTimer = null,
      healthItem = meta._sample ? '' : E.healthKey(stream, M.lite),
      okTicks = 0;
    if (!meta._sample)
      store.write('starting', {
        key: startKey,
        src: healthItem,
        title: videoId,
        quality: E.quality(stream),
        dub: !!dubFor(meta) && E.dubbedIn(stream, dubFor(meta)).length > 0
      });
    metrics.start('video');
    requests.cancelBackground();
    M.playback(true);
    var layer = pushLayer('player', meta.name);
    layer.node.textContent = '';
    var node = layer.node,
      video = el('video');
    node.tabIndex = -1;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.playsInline = true;
    video.controls = false;
    video.muted = false;
    video.defaultMuted = false;
    try {
      video.volume = 1;
    } catch (_) {}
    // Direct video does not require CORS. HLS.js and external subtitles do.
    var top = el('div', 'player-top'),
      title = el('div', 'player-title'),
      backButton = button('', closeToDetail, 'quiet player-back', 'player-back');
    append(backButton, icon('chevron'), el('span', '', 'Natrag'));
    append(
      title,
      el('h2', '', meta.name),
      el(
        'p',
        '',
        episode
          ? (episode.season != null && episode.episode != null
              ? 'S' + episode.season + ' · E' + episode.episode + ' · '
              : '') + (episode.title || episode.name || 'Epizoda')
          : stream.name || 'Video'
      )
    );
    append(top, backButton, title);
    var bottom = el('div', 'player-bottom'),
      track = el('div', 'play-track'),
      bar = el('i');
    track.tabIndex = 0;
    track.dataset.focus = 'player-timeline';
    track.setAttribute('role', 'slider');
    track.setAttribute('aria-label', 'Premotavanje');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '0');
    track.setAttribute('aria-valuenow', '0');
    var thumb = el('b');
    append(track, bar, thumb);
    var times = el('div', 'play-times'),
      elapsed = el('span', '', '0:00'),
      duration = el('span', '', '0:00');
    append(times, elapsed, duration);
    var controls = el('div', 'player-controls'),
      status = el('div', 'player-status is-loading', 'Pripremam video…'),
      pausedMark = el('div', 'player-state');
    status.setAttribute('role', 'status');
    append(pausedMark, icon('pause'));
    if (window.MutationObserver)
      new MutationObserver(function () {
        status.classList.toggle('is-loading', /…$/.test(status.textContent));
      }).observe(status, { childList: true, characterData: true, subtree: true });
    function labelled(b, symbol, text) {
      b.textContent = '';
      append(b, icon(symbol), el('span', '', text));
      return b;
    }
    function nudge(seconds) {
      showControls();
      if (!seeker.by(seconds)) toast('Ovaj izvor još ne dopušta premotavanje');
    }
    var subs = labelled(
      button(
        '',
        function () {
          audioMenu.hidden = true;
          moreMenu.hidden = true;
          subtitleMenu.hidden = !subtitleMenu.hidden;
          showControls();
          if (!subtitleMenu.hidden) {
            M.enter(subtitleMenu, { y: 10, duration: 0.22 });
            initialFocus(subtitleMenu);
          }
        },
        'quiet',
        'player-subtitles'
      ),
      'captions',
      'Titlovi'
    );
    var audio = labelled(button('', openAudio, 'quiet', 'player-audio'), 'sound', 'Zvuk');
    audio.hidden = true;
    var nextSource = labelled(
      button(
        '',
        function () {
          if (!tryNextSource(true)) popLayer();
        },
        'quiet',
        'player-source-next'
      ),
      'source',
      'Drugi izvor'
    );
    // Playback speed: one button that steps through the four speeds. A new source or episode starts at normal speed again.
    var SPEEDS = [1, 1.25, 1.5, 0.75],
      speed = button(
        '',
        function () {
          video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
          showControls();
        },
        'quiet',
        'player-speed'
      );
    function showSpeed() {
      labelled(speed, 'speed', 'Brzina ' + String(video.playbackRate).replace('.', ',') + '×');
    }
    showSpeed();
    video.addEventListener('ratechange', showSpeed);
    // In a browser on a laptop or phone the film sits in a tab, so the player offers the whole screen. A TV app already has it.
    var whole = null;
    if (!M.lite && (document.fullscreenEnabled || video.webkitEnterFullscreen)) {
      whole = labelled(
        button(
          '',
          function () {
            showControls();
            if (document.fullscreenElement) document.exitFullscreen();
            else if (node.requestFullscreen && document.fullscreenEnabled) {
              var asked = node.requestFullscreen();
              if (asked && asked.catch) asked.catch(function () {});
            } else video.webkitEnterFullscreen();
          },
          'quiet',
          'player-fullscreen'
        ),
        'expand',
        'Cijeli zaslon'
      );
    }
    var playButton = button(
        '',
        function () {
          togglePlay();
          showControls();
        },
        'player-play',
        'player-play'
      ),
      back10 = labelled(
        button(
          '',
          function () {
            nudge(-10);
          },
          'player-nudge',
          'player-back10'
        ),
        'rewind',
        '10'
      ),
      forward10 = button(
        '',
        function () {
          nudge(10);
        },
        'player-nudge',
        'player-forward10'
      );
    append(forward10, el('span', '', '10'), icon('forward'));
    back10.setAttribute('aria-label', '10 sekundi natrag');
    forward10.setAttribute('aria-label', '10 sekundi naprijed');
    function paintPlay() {
      var stopped = video.paused || video.ended;
      playButton.textContent = '';
      append(playButton, icon(stopped ? 'play' : 'pause'));
      playButton.setAttribute('aria-label', stopped ? 'Reproduciraj' : 'Pauziraj');
    }
    paintPlay();
    // What is used every minute stays on the bar; speed, another source and starting over wait under Više.
    var moreMenu = el('div', 'player-subtitles player-more-menu'),
      more = labelled(
        button(
          '',
          function () {
            subtitleMenu.hidden = true;
            audioMenu.hidden = true;
            moreMenu.hidden = !moreMenu.hidden;
            showControls();
            if (!moreMenu.hidden) {
              M.enter(moreMenu, { y: 10, duration: 0.22 });
              initialFocus(moreMenu);
            }
          },
          'quiet',
          'player-more'
        ),
        'more',
        'Više'
      );
    moreMenu.hidden = true;
    append(
      moreMenu,
      el('h3', '', 'Više'),
      speed,
      nextSource,
      labelled(
        button(
          '',
          function () {
            moreMenu.hidden = true;
            seeker.to(0, true);
            play();
            showControls();
            focus(playButton);
          },
          'quiet',
          'player-restart'
        ),
        'restart',
        'Od početka'
      )
    );
    function offerSource() {
      subtitleMenu.hidden = true;
      audioMenu.hidden = true;
      moreMenu.hidden = false;
      showControls();
      focus(nextSource);
    } // nothing else could start by itself: Drugi izvor opens the full list
    var next = E.nextEpisode(meta, videoId),
      nextFilm = !next && meta.type === 'movie' ? marathonNext(meta) : null;
    append(
      controls,
      back10,
      playButton,
      forward10,
      el('span', 'spacer'),
      subs,
      audio,
      next
        ? labelled(
            button(
              '',
              function () {
                goNext();
              },
              'quiet',
              'player-next'
            ),
            'next',
            'Sljedeća epizoda'
          )
        : null,
      whole,
      more
    );
    append(bottom, track, times, controls);
    var subtitleMenu = el('div', 'player-subtitles'),
      audioMenu = el('div', 'player-subtitles player-audio-menu'),
      captions = el('div', 'player-captions');
    subtitleMenu.hidden = true;
    audioMenu.hidden = true;
    captions.hidden = true;
    append(captions, el('span'));
    append(node, video, captions, top, status, pausedMark, bottom, subtitleMenu, audioMenu, moreMenu);
    if (window.MutationObserver) {
      var menuWatch = new MutationObserver(function () {
        node.classList.toggle('has-menu', !subtitleMenu.hidden || !audioMenu.hidden || !moreMenu.hidden);
      });
      menuWatch.observe(subtitleMenu, { attributes: true, attributeFilter: ['hidden'] });
      menuWatch.observe(moreMenu, { attributes: true, attributeFilter: ['hidden'] });
      menuWatch.observe(audioMenu, { attributes: true, attributeFilter: ['hidden'] });
    } // an open panel covers the middle: the pause mark steps aside
    var skipIntro = button(
      '',
      function () {
        if (!introSegment) return;
        try {
          video.currentTime = introSegment.end;
          updateIntro();
          saveProgress(true);
        } catch (_) {
          toast('Preskakanje trenutačno nije dostupno');
        }
      },
      'skip-intro quiet',
      'player-skip-intro'
    );
    append(skipIntro, el('span', '', 'Preskoči uvod'), icon('next'));
    skipIntro.hidden = true;
    var nextPanel = el('div', 'next-episode-panel'),
      nextLabel = el('h3'),
      nextActions = el('div', 'actions'),
      nextCancel = button(
        'Otkaži',
        function () {
          cancelNext();
          showControls();
        },
        'quiet',
        'next-cancel'
      );
    nextPanel.hidden = true;
    nextPanel.setAttribute('role', 'dialog');
    nextPanel.setAttribute('aria-label', 'Sljedeća epizoda');
    append(
      nextActions,
      button(
        'Pokreni',
        function () {
          goNext();
        },
        'primary',
        'next-now'
      ),
      nextCancel
    );
    append(nextPanel, nextLabel, nextActions);
    append(node, skipIntro, nextPanel);
    var ratePanel = el('div', 'next-episode-panel rate-panel'),
      rateActions = el('div', 'actions');
    ratePanel.hidden = true;
    ratePanel.setAttribute('role', 'dialog');
    ratePanel.setAttribute('aria-label', 'Ocjena');
    function rated(value) {
      if (value) {
        experience.rate(meta, value);
        touchProfile();
        discoverySignature = '';
      }
      ratePanel.hidden = true;
      closeToDetail();
      openAfter(meta);
    }
    var rateUp = button(
        '',
        function () {
          rated(1);
        },
        'primary',
        'rate-up'
      ),
      rateDown = button(
        '',
        function () {
          rated(-1);
        },
        'quiet',
        'rate-down'
      );
    append(rateUp, icon('thumb'), el('span', '', 'Sviđa mi se'));
    append(rateDown, icon('thumb'), el('span', '', 'Nije za mene'));
    append(
      rateActions,
      rateUp,
      rateDown,
      button(
        'Preskoči',
        function () {
          rated(0);
        },
        'quiet',
        'rate-skip'
      )
    );
    append(ratePanel, el('h3', '', 'Kako ti se svidio film?'), rateActions);
    append(node, ratePanel);
    var introSegment = null,
      nextTimer = null,
      nextDeadline = 0,
      sourceRemembered = false,
      switchingSource = false;
    var hls = null,
      closed = false,
      started = false,
      lastSaved = 0,
      resumed = false,
      completionSaved = false,
      healthTimer,
      subtitleController = null,
      controlsState,
      seeker,
      health,
      fatalMessage = '',
      manualAudio = false,
      recovery = { network: 0, media: 0, at: 0 },
      waitingOnline = false;
    function menu() {
      return !subtitleMenu.hidden ? subtitleMenu : !audioMenu.hidden ? audioMenu : !moreMenu.hidden ? moreMenu : null;
    }
    var player = {
      video: video,
      node: node,
      show: showControls,
      toggle: togglePlay,
      seek: seek,
      subtitles: subtitleMenu,
      menu: menu,
      nextPanel: nextPanel,
      cancelNext: cancelNext,
      key: playerKey
    };
    Object.defineProperty(player, 'nextPanel', {
      get: function () {
        return ratePanel.hidden ? nextPanel : ratePanel;
      }
    });
    state.player = player;
    // The phone remote shows what is playing and where: told every two seconds, at once when a phone asks, and once more on leaving.
    player.tell = function (off) {
      if (remote)
        remote.say(
          'now',
          off === true
            ? { off: true }
            : {
                id: meta.id,
                poster: meta.poster,
                title: meta.name,
                sub: title.lastChild.textContent,
                time: Math.round(video.currentTime || 0),
                duration: isFinite(video.duration) ? Math.round(video.duration) : 0,
                paused: video.paused
              }
        );
    };
    player.to = function (seconds) {
      showControls();
      return seeker.to(seconds, true);
    };
    var nowTimer = setInterval(player.tell, 2000);
    controlsState = P.controls({
      paused: function () {
        return video.paused || video.ended;
      },
      menuOpen: function () {
        return !!menu() || !nextPanel.hidden;
      },
      toggle: togglePlay,
      focus: function () {
        focus(track);
      },
      visibility: function (visible) {
        var height = visible ? bottom.offsetHeight + 18 : 0;
        node.classList.toggle('idle', !visible);
        top.setAttribute('aria-hidden', String(!visible));
        bottom.setAttribute('aria-hidden', String(!visible));
        captions.style.bottom = visible ? height + 'px' : '';
        if (subtitleController)
          subtitleController.setControlsVisible(
            visible,
            Math.max(30, Math.min(80, ((node.clientHeight - height) / node.clientHeight) * 100))
          );
        if (!visible && (top.contains(document.activeElement) || bottom.contains(document.activeElement))) node.focus();
      }
    });
    seeker = P.seeker({
      video: video,
      preview: function (point) {
        paintTimeline(point == null ? video.currentTime : point);
        track.classList.toggle('is-seeking', point != null);
      },
      commit: function () {
        health.seek();
      },
      error: function () {
        toast('Premotavanje nije dostupno za ovaj izvor');
      }
    });
    health = P.watchdog({
      video: video,
      startupTimeout: networkPolicy().slow ? 45000 : 20000,
      timeout: networkPolicy().slow ? 30000 : 20000,
      repeatThreshold: networkPolicy().slow ? 20000 : 12000,
      buffering: function (value) {
        if (!fatalMessage) status.textContent = value ? 'Učitavam video…' : '';
      },
      fail: function (reason) {
        fail(
          reason === 'repeated-buffering'
            ? 'Ovaj izvor prečesto zastaje. Odaberi drugi izvor.'
            : 'Video ne napreduje. Odaberi drugi izvor.'
        );
      }
    });
    function paintTimeline(time) {
      elapsed.textContent = C.formatTime(time);
      var total = isFinite(video.duration) ? video.duration : 0,
        part = total ? Math.max(0, Math.min(1, time / total)) : 0;
      bar.style.transform = 'scaleX(' + part + ')';
      thumb.style.left = part * 100 + '%';
      thumb.dataset.time = C.formatTime(time);
      track.setAttribute('aria-valuemax', String(Math.floor(total)));
      track.setAttribute('aria-valuenow', String(Math.floor(time || 0)));
      track.setAttribute('aria-valuetext', C.formatTime(time) + ' / ' + C.formatTime(total));
    }
    function showControls() {
      if (controlsState) controlsState.show();
    }
    function play() {
      if (closed) return;
      if (health) health.resume();
      var p = video.play();
      if (p && p.catch)
        p.catch(function (error) {
          if (closed || video.error || (error && error.name === 'AbortError')) return;
          if (error && error.name === 'NotAllowedError') {
            health.pause();
            status.textContent = 'Pritisni OK za reprodukciju';
            showControls();
          } else fail('Video se ne može pokrenuti. Odaberi drugi izvor.');
        });
    }
    function togglePlay() {
      if (closed) return;
      seeker.commit();
      if (video.paused) play();
      else video.pause();
    }
    function seek(amount) {
      showControls();
      focus(track);
      if (!seeker.by(amount)) toast('Ovaj izvor još ne dopušta premotavanje');
    }
    function playerKey(code, event) {
      if (menu() || !nextPanel.hidden || !ratePanel.hidden) return false;
      if (code === 13) {
        if (event.repeat) return true;
        if (document.activeElement === skipIntro && !skipIntro.hidden) return false;
        if (!controlsState.visible()) {
          controlsState.ok();
          return true;
        }
        if (
          document.activeElement === track ||
          document.activeElement === node ||
          !node.contains(document.activeElement)
        ) {
          controlsState.ok();
          return true;
        }
        showControls();
        return false;
      }
      if (code === 32) {
        togglePlay();
        showControls();
        return true;
      }
      if (code === 70 && whole) {
        whole.click();
        return true;
      } // F and M, as in browser video players; no remote sends them
      if (code === 77) {
        video.muted = !video.muted;
        toast(video.muted ? 'Zvuk je isključen' : 'Zvuk je uključen');
        showControls();
        return true;
      }
      if (code === 37 || code === 39) {
        if (!controlsState.visible() || document.activeElement === track || document.activeElement === node) {
          seek(code === 37 ? -config.seekStep : config.seekStep);
          return true;
        }
      }
      if (code === 37 || code === 39) showControls(); // moving along the buttons counts as using them: the controls must not fade out from under the focus
      if (code === 38 || code === 40) {
        showControls();
        if (document.activeElement === node || document.activeElement === track) {
          focus(code === 40 ? playButton : top.querySelector('button'));
          return true;
        }
        if (
          (code === 38 && controls.contains(document.activeElement)) ||
          (code === 40 && top.contains(document.activeElement))
        ) {
          focus(track);
          return true;
        }
      }
      return false;
    }
    track.addEventListener('click', function (e) {
      showControls();
      focus(track);
      var r = track.getBoundingClientRect();
      if (r.width && isFinite(video.duration)) seeker.to(((e.clientX - r.left) / r.width) * video.duration, true);
    });
    function saveProgress(force) {
      if (closed || !started || videoId === 'custom-direct' || (video.ended && completionSaved)) return;
      var now = Date.now();
      if (!force && now - lastSaved < 10000) return;
      lastSaved = now;
      if (video.ended) completionSaved = true;
      var before = history[meta.type + ':' + videoId];
      history[meta.type + ':' + videoId] = {
        time: video.ended ? 0 : video.currentTime,
        duration: isFinite(video.duration) ? video.duration : 0,
        at: now,
        meta: slimMeta(C.cleanMeta(meta)),
        videoId: videoId,
        done:
          video.ended ||
          (isFinite(video.duration) && video.duration > 0 && video.currentTime >= video.duration * 0.9) ||
          !!(before && before.done)
      };
      var keys = Object.keys(history).sort(function (a, b) {
        return history[b].at - history[a].at;
      });
      keys.slice(150).forEach(function (k) {
        delete history[k];
      });
      store.write(dataKey('history'), history);
      touchProfile();
    }
    function fail(message) {
      if (closed || fatalMessage) return;
      if (navigator.onLine === false && !waitingOnline) {
        waitingOnline = true;
        video.pause();
        status.textContent = 'Nema interneta. Film se nastavlja kad se veza vrati';
        window.addEventListener('online', function back() {
          window.removeEventListener('online', back);
          if (closed) return;
          var point = Number(video.currentTime) || Number(playContext.resumeTime);
          switchingSource = true;
          popLayer();
          startPlayer(meta, videoId, stream, plan, episode, Object.assign({}, playContext, { resumeTime: point }));
        });
        return;
      }
      if (plan._tbFrom && !switchingSource) {
        tbStreamBroken = true;
        switchingSource = true;
        var point = Number(video.currentTime) || Number(playContext.resumeTime);
        popLayer();
        startPlayer(
          meta,
          videoId,
          stream,
          plan._tbFrom,
          episode,
          Object.assign({}, playContext, { resumeTime: point })
        );
        return;
      } // TorBox Stream failed: the same source, played directly
      sourceFailures[viewerScope() + '|' + videoId + '|' + (plan._tbFrom || plan).url] = true;
      reportHealth('source', videoId, healthItem, false);
      if (tryNextSource(false)) return;
      fatalMessage = message;
      health.pause();
      video.pause();
      status.textContent = message;
      offerSource();
    }
    function tryNextSource(manual) {
      if (
        closed ||
        switchingSource ||
        !playContext ||
        (!manual && (!playContext.automatic || playContext.attempt >= 3)) ||
        state.layers[state.layers.length - 1] !== layer
      )
        return false;
      playContext.failed[(plan._tbFrom || plan).url] = true;
      var other = playContext.candidates.find(function (entry) {
        return (
          !playContext.failed[entry.plan.url] && !sourceFailures[viewerScope() + '|' + videoId + '|' + entry.plan.url]
        );
      });
      if (!other) return false;
      switchingSource = true;
      var point = Number(video.currentTime) || Number(playContext.resumeTime),
        context = Object.assign({}, playContext, { entry: other, attempt: playContext.attempt + 1, resumeTime: point });
      popLayer();
      startPlayer(meta, videoId, other.stream, other.plan, episode, context);
      return true;
    }
    function cancelNext(restore) {
      clearInterval(nextTimer);
      nextTimer = null;
      nextPanel.hidden = true;
      ratePanel.hidden = true;
      if (restore !== false && nextPanel.contains(document.activeElement)) focus(track);
    }
    function goNext(automatic) {
      if (closed || !(next || nextFilm) || state.layers[state.layers.length - 1] !== layer) return;
      cancelNext(false);
      if (automatic === true && !autoplay.next()) {
        askNap();
        return;
      }
      if (nextFilm) {
        var film = nextFilm;
        closeToDetail();
        popLayer();
        openDetails(film, true, null, true);
        return;
      }
      closeToDetail();
      openStreams(meta, next.id, next, automatic === true || config.oneClick);
    }
    function askNap() {
      var nap = pushLayer('nap', 'ChillDuck'),
        box = el('div', 'welcome nap'),
        stay = button(
          'Gledam dalje',
          function () {
            autoplay.reset();
            popLayer();
            goNext(false);
          },
          'primary',
          'nap-stay'
        ),
        sleep = button(
          'Duck nap',
          function () {
            autoplay.reset();
            closeToDetail();
          },
          '',
          'nap-sleep'
        );
      // 💤 is drawn as text: TV browsers often have no emoji font.
      var title = el('h1', '', 'Still watching or taking a duck nap?\u00a0');
      append(title, el('span', 'nap-z', 'zZ'));
      append(box, duck(), title, el('div', 'nap-actions'));
      append(box.lastChild, stay, sleep);
      append(nap.body, box);
      focus(stay);
    }
    function beginNext() {
      if (!(next || nextFilm) || (!next && !nextFilm) || (next && !config.autoNext) || document.hidden || closed)
        return;
      cancelNext(false);
      nextDeadline = Date.now() + config.nextDelay * 1000;
      subtitleMenu.hidden = true;
      nextPanel.hidden = false;
      M.enter(nextPanel, { y: 12, duration: 0.24 });
      focus(nextCancel);
      function tick() {
        if (closed || document.hidden) {
          cancelNext(false);
          return;
        }
        var seconds = Math.max(0, Math.ceil((nextDeadline - Date.now()) / 1000));
        nextLabel.textContent = (nextFilm ? 'Sljedeći film za ' : 'Sljedeća epizoda za ') + seconds + ' s';
        if (!seconds) goNext(true);
      }
      tick();
      nextTimer = setInterval(tick, 250);
    }
    function updateIntro() {
      var show = !!(
        introSegment &&
        !closed &&
        isFinite(video.duration) &&
        introSegment.end < video.duration &&
        video.currentTime >= introSegment.start &&
        video.currentTime < introSegment.end &&
        !video.ended
      );
      if (skipIntro.hidden === !show) return;
      skipIntro.hidden = !show;
      if (show) {
        M.enter(skipIntro, { y: 8, duration: 0.2 });
        if (node.classList.contains('idle') && !menu()) focus(skipIntro);
      } else if (document.activeElement === skipIntro) {
        if (controlsState.visible()) focus(track);
        else node.focus();
      }
    }
    if (config.introDB && meta.type === 'series') {
      var currentEpisode =
        episode ||
        meta.videos.find(function (e) {
          return e.id === videoId;
        });
      segments.resolve(meta, currentEpisode).then(function (segment) {
        if (closed) return;
        introSegment = segment;
        updateIntro();
      });
    }
    function updateSubtitleMenu(view) {
      var old = document.activeElement,
        oldKey = old && old.dataset.focus;
      subtitleMenu.textContent = '';
      append(subtitleMenu, el('h3', '', 'Titlovi'));
      function option(label, id, pressed) {
        var b = button(
          label,
          function () {
            subtitleController.select(id);
            subtitleMenu.hidden = true;
            focus(subs);
            showControls();
          },
          'quiet',
          'subtitle-' + id
        );
        b.setAttribute('aria-pressed', String(pressed));
        append(subtitleMenu, b);
      }
      option('Automatski · hrvatski', 'auto', view.automatic);
      option('Isključeni', 'off', view.off);
      var timing = el('div', 'subtitle-timing'),
        offsetText =
          (view.offset > 0 ? '+' : '') +
          Number(view.offset || 0)
            .toFixed(1)
            .replace('.', ',') +
          ' s';
      append(timing, el('span', '', 'Vrijeme titlova · ' + offsetText));
      [
        ['Ranije −0,5 s', -0.5, 'earlier'],
        ['Kasnije +0,5 s', 0.5, 'later'],
        ['Vrati na 0', null, 'reset']
      ].forEach(function (item) {
        var b = button(
          item[0],
          function () {
            subtitleController.setOffset(item[1] == null ? 0 : (view.offset || 0) + item[1]);
          },
          'quiet',
          'subtitle-time-' + item[2]
        );
        b.disabled = !view.selected;
        append(timing, b);
      });
      append(subtitleMenu, timing);
      view.choices.forEach(function (t) {
        option(t.label + (t.failed ? ' · pokušaj opet' : ''), t.id, !view.automatic && view.selected === t.id);
      });
      var message = view.loading
        ? 'Tražim i učitavam titlove…'
        : view.error ||
          (!view.choices.some(function (t) {
            return t.croatian;
          })
            ? 'Hrvatski titlovi nisu pronađeni za ovaj izvor'
            : '');
      if (view.synced && !message)
        message = 'Vrijeme titla je automatski usklađeno. Za izvorno vrijeme odaberi titl ručno s popisa.';
      if (view.failedProviders && !view.loading) message += (message ? ' ' : '') + 'Neki dodaci nisu odgovorili';
      if (message) append(subtitleMenu, el('p', 'subtitle-note', message));
      labelled(
        subs,
        'captions',
        view.selected
          ? view.choices.find(function (t) {
              return t.id === view.selected && t.croatian;
            })
            ? 'Titlovi · HR'
            : 'Titlovi · uključeni'
          : 'Titlovi'
      );
      if (!subtitleMenu.hidden && subtitleMenu.contains(old) === false) {
        var restored = oldKey && subtitleMenu.querySelector('[data-focus="' + oldKey + '"]');
        focus(restored || subtitleMenu.querySelector('button'));
      }
    }
    // Shared subtitle reports: one switched away from within a minute, or shifted by hand, did not fit; ten minutes watched with it did.
    var subNow = { key: '', since: 0, seconds: 0, shifted: false, sent: Object.create(null) };
    function subSend(key, ok) {
      if (!key || subNow.sent[key]) return;
      subNow.sent[key] = true;
      reportHealth('subtitle', videoId, key, ok);
    }
    function judgeSubtitle(view) {
      var key = view.key || '';
      if (key !== subNow.key) {
        if (subNow.key && key && !view.automatic && Date.now() - subNow.since < 60000) subSend(subNow.key, false);
        subNow = { key: key, since: Date.now(), seconds: 0, shifted: false, sent: subNow.sent };
      }
      if (key && !view.synced && Math.abs(Number(view.offset) || 0) >= 1 && !subNow.shifted) {
        subNow.shifted = true;
        subSend(key, false);
      }
    }
    function subTick() {
      if (subNow.key && !subNow.shifted && ++subNow.seconds === 600) subSend(subNow.key, true);
    }
    subtitleController = window.LumaSubtitles.create({
      video: video,
      stream: stream,
      meta: meta,
      videoId: videoId,
      episode: episode,
      preferred: config.subtitleLanguage,
      translate:
        config.subtitleLanguage === 'hr' && !meta._sample && /^tt\d+(:\d+:\d+)?$/.test(videoId)
          ? translateSubtitle(meta, videoId)
          : null,
      protocol: location.protocol,
      health: (playContext.health || {}).subtitle,
      report: function (key, ok) {
        reportHealth('subtitle', videoId, key, ok);
      },
      onChange: function (view) {
        judgeSubtitle(view);
        updateSubtitleMenu(view);
      },
      autosync: config.subtitleSync,
      onCue: function (text) {
        captions.firstChild.textContent = text;
        captions.hidden = !text;
      }
    });
    subtitleController.add(stream.subtitles, 'Izvor', true);
    var subtitleJobs =
      meta._sample || videoId === 'custom-direct'
        ? []
        : state.addons
            .filter(function (a) {
              return C.supports(a.manifest, 'subtitles', meta.type, videoId);
            })
            .map(function (a) {
              var extra = window.LumaSubtitles.extras(stream),
                retry = Object.keys(extra).length > 0;
              function basic() {
                return json(C.resourceURL(a.url, 'subtitles', meta.type, videoId), { priority: 0 });
              }
              return json(C.resourceURL(a.url, 'subtitles', meta.type, videoId, extra), { priority: 0 })
                .then(
                  function (data) {
                    var items = Array.isArray(data.subtitles) ? data.subtitles : [];
                    if (
                      !retry ||
                      config.subtitleLanguage !== 'hr' ||
                      items.some(function (s) {
                        return (
                          s &&
                          window.LumaSubtitles.isCroatian(s.lang, s.label) &&
                          window.LumaSubtitles.matchScore(s, {
                            stream: stream,
                            meta: meta,
                            videoId: videoId,
                            episode: episode
                          }) > -500
                        );
                      })
                    )
                      return data;
                    return basic().then(
                      function (fallback) {
                        return { subtitles: items.concat(Array.isArray(fallback.subtitles) ? fallback.subtitles : []) };
                      },
                      function () {
                        return data;
                      }
                    );
                  },
                  function (error) {
                    if (retry) return basic();
                    throw error;
                  }
                )
                .then(function (data) {
                  return { items: data.subtitles, provider: a.manifest.name };
                });
            });
    subtitleController.providers(subtitleJobs);
    function audioTracks() {
      return hls && hls.audioTracks && hls.audioTracks.length ? hls.audioTracks : video.audioTracks || [];
    }
    function chooseAudio(index) {
      var tracks = audioTracks();
      try {
        if (hls && tracks === hls.audioTracks) hls.audioTrack = index;
        else {
          for (var i = 0; i < tracks.length; i++) tracks[i].enabled = i === index;
        }
      } catch (_) {
        toast('Ovaj TV ne dopušta promjenu zvuka za taj izvor');
      }
    }
    function ensureAudioTrack() {
      if (closed) return;
      var tracks = audioTracks();
      audio.hidden = tracks.length < 2;
      if (!tracks.length || manualAudio) return;
      var selected = E.selectAudio(tracks, meta, dubFor(meta) || config.audioLanguage);
      if (selected >= 0) chooseAudio(selected);
    }
    function openAudio() {
      subtitleMenu.hidden = true;
      moreMenu.hidden = true;
      audioMenu.textContent = '';
      var tracks = audioTracks();
      append(audioMenu, el('h3', '', 'Zvuk'));
      for (var i = 0; i < tracks.length; i++)
        (function (index) {
          var t = tracks[index],
            given = String(t.label || t.name || '').trim(),
            name = E.languageName(t.language || t.lang || given),
            label =
              !given || E.language(given) || /^[a-z]{3}$/i.test(given)
                ? name || given.toUpperCase() || 'Zapis ' + (index + 1)
                : name && given.toLowerCase().indexOf(name.toLowerCase()) < 0
                  ? name + ' · ' + given
                  : given,
            b = button(
              label,
              function () {
                manualAudio = true;
                chooseAudio(index);
                audioMenu.hidden = true;
                focus(audio);
                showControls();
              },
              'quiet',
              'audio-track-' + index
            );
          b.setAttribute(
            'aria-pressed',
            String(hls && tracks === hls.audioTracks ? hls.audioTrack === index : !!t.enabled)
          );
          append(audioMenu, b);
        })(i);
      audioMenu.hidden = false;
      showControls();
      initialFocus(audioMenu);
    }
    if (video.audioTracks && video.audioTracks.addEventListener)
      video.audioTracks.addEventListener('addtrack', ensureAudioTrack);
    video.addEventListener('loadedmetadata', function () {
      // A debrid addon answers a dead link with a short "couldn't start this stream" clip instead of an error. A film that lasts two minutes is that clip.
      var expected = E.runtimeSeconds(meta);
      if (
        !meta._sample &&
        expected >= 900 &&
        isFinite(video.duration) &&
        video.duration > 0 &&
        video.duration < Math.min(300, expected / 4)
      ) {
        fail('Dodatak nije mogao otvoriti ovaj izvor. Odaberi drugi');
        return;
      }
      ensureAudioTrack();
      updateIntro();
      duration.textContent = isFinite(video.duration) ? C.formatTime(video.duration) : 'Uživo';
      if (!resumed) {
        resumed = true;
        var saved = history[meta.type + ':' + videoId],
          point =
            playContext && isFinite(playContext.resumeTime)
              ? playContext.resumeTime
              : playContext && playContext.fromStart
                ? 0
                : C.resumePoint(saved, video.duration);
        if (point)
          try {
            video.currentTime = isFinite(video.duration) ? Math.max(0, Math.min(point, video.duration - 0.1)) : point;
            health.seek();
          } catch (_) {}
      }
      paintTimeline(video.currentTime);
    });
    video.addEventListener('seeking', function () {
      health.seek();
    });
    video.addEventListener('timeupdate', function () {
      var current = video.currentTime;
      if (seeker.pending() == null && controlsState.visible()) paintTimeline(current);
      updateIntro();
      saveProgress(false);
    });
    video.addEventListener('play', function () {
      health.resume();
      node.classList.remove('is-paused');
      paintPlay();
    });
    video.addEventListener('playing', function () {
      if (startTimer === null)
        startTimer = setTimeout(function () {
          startSettled(startKey);
        }, 8000);
      metrics.end('video');
      cancelNext(false);
      if (!sourceRemembered && playContext && !playContext.automatic && playContext.entry) {
        experience.rememberAddon(playContext.entry.addon);
        sourceRemembered = true;
      }
      started = true;
      completionSaved = false;
      if (!fatalMessage) status.textContent = '';
      health.playing();
      controlsState.playing();
    });
    video.addEventListener('pause', function () {
      if (closed) return;
      health.pause();
      node.classList.add('is-paused');
      paintPlay();
      saveProgress(true);
      controlsState.pause();
    });
    video.addEventListener('ended', function () {
      saveProgress(true);
      status.textContent = next || nextFilm ? '' : 'Video je završio';
      showControls();
      beginNext();
      if (!next && !nextFilm && meta.type === 'movie' && !meta._sample) {
        if (experience.rating(meta) === 0) {
          ratePanel.hidden = false;
          M.enter(ratePanel, { y: 12, duration: 0.24 });
          focus(rateUp);
        } else {
          closeToDetail();
          openAfter(meta);
        }
      }
    });
    video.addEventListener('error', function () {
      var code = video.error && video.error.code;
      if (hls && (code === 2 || code === 3)) return;
      fail(
        code === 3
          ? 'TV ne može dekodirati ovaj video ili zvuk. Odaberi drugi izvor.'
          : code === 4
            ? 'Ovaj se izvor ne može otvoriti: veza ne daje video ili ga ovaj uređaj ne podržava. Odaberi drugi izvor.'
            : 'Video se ne može učitati (mreža ili izvor). Provjeri vezu i pokušaj drugi izvor.'
      );
    });
    var pointer = null;
    node.addEventListener('mousemove', function (e) {
      if (pointer && Math.abs(pointer.x - e.clientX) + Math.abs(pointer.y - e.clientY) > 5) showControls();
      pointer = { x: e.clientX, y: e.clientY };
    });
    node.addEventListener('click', function (e) {
      if (e.target === node || e.target === video) controlsState.ok();
    });
    layer.cleanup = function () {
      clearInterval(nowTimer);
      player.tell(true);
      clearTimeout(startTimer);
      startSettled(startKey);
      saveProgress(true);
      closed = true;
      cancelNext(false);
      clearInterval(healthTimer);
      controlsState.destroy();
      seeker.destroy();
      health.destroy();
      if (video.audioTracks && video.audioTracks.removeEventListener)
        video.audioTracks.removeEventListener('addtrack', ensureAudioTrack);
      if (subtitleController) subtitleController.destroy();
      if (hls) hls.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
      state.player = null;
      M.playback(false);
      drain();
    };
    // A browser that cannot decode a file's sound (Chrome and Dolby AC3/EAC3 or DTS) plays the picture in silence and reports no error.
    // Chrome and Safari count decoded audio bytes, Firefox says whether there is sound: none after 4 s of playing means silence.
    var playedTicks = 0,
      lastTime = -1;
    function checkSound() {
      if (playedTicks < 0 || video.paused || video.readyState < 3 || video.currentTime === lastTime) {
        lastTime = video.currentTime;
        return;
      }
      lastTime = video.currentTime;
      if (++playedTicks < 4) return;
      playedTicks = -1;
      // Only a browser's own decoder counts bytes. A TV, the Android app or Safari's built-in HLS play through the system and leave both
      // counters at 0 even with sound, so silence is judged only when the picture was counted.
      if (M.lite) return;
      var silent =
        'webkitAudioDecodedByteCount' in video
          ? video.webkitVideoDecodedByteCount > 0 && video.webkitAudioDecodedByteCount === 0
          : video.mozHasAudio === false;
      if (!silent) return;
      if (!config.quietAudio) {
        config.quietAudio = true;
        saveSettings();
      } // from now on sources that name AAC go first on this device
      sourceFailures[viewerScope() + '|' + videoId + '|' + (plan._tbFrom || plan).url] = true;
      var skips = (playContext && playContext.silentSkips) || 0;
      if (playContext && skips < 3) {
        playContext.silentSkips = skips + 1;
        if (tryNextSource(true)) {
          toast('Ovaj izvor ima zvuk koji preglednik ne podržava. Puštam drugi izvor');
          return;
        }
      }
      toast('Zvuk ovog izvora (Dolby ili DTS) preglednik ne podržava. Odaberi drugi izvor');
      offerSource();
    }
    healthTimer = setInterval(function () {
      if (!closed) {
        health.tick();
        checkSound();
        if (started && !video.paused) {
          subTick();
          if (okTicks >= 0 && ++okTicks >= 120) {
            okTicks = -1;
            reportHealth('source', videoId, healthItem, true);
          }
        }
      }
    }, 1000);
    focus(track);
    showControls();
    if (plan.hls && !video.canPlayType('application/vnd.apple.mpegurl')) {
      P.ensureHls()
        .then(function (Hls) {
          if (closed) return;
          if (!Hls.isSupported()) {
            fail('Ovaj preglednik ne prijavljuje podršku za HLS ni MediaSource. Pokušaj izravni MP4.');
            return;
          }
          hls = new Hls(P.hlsConfig(networkPolicy().slow, false));
          subtitleController.setHls(hls);
          hls.on(Hls.Events.MEDIA_ATTACHED, function () {
            if (!closed) hls.loadSource(plan.url);
          });
          hls.on(Hls.Events.MANIFEST_PARSED, function () {
            if (closed) return;
            if (playContext && playContext.automatic && !P.capHls(hls, networkPolicy().quality)) {
              fail('Ovaj izvor nema odabranu kvalitetu. Odaberi drugi izvor.');
              return;
            }
            play();
          });
          hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, ensureAudioTrack);
          hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, subtitleController.refresh);
          if (Hls.Events.SUBTITLE_FRAG_PROCESSED)
            hls.on(Hls.Events.SUBTITLE_FRAG_PROCESSED, subtitleController.refresh);
          hls.on(Hls.Events.ERROR, function (_, data) {
            if (!data.fatal || closed) return;
            if (Date.now() - recovery.at > 120000) recovery.network = recovery.media = 0;
            recovery.at = Date.now();
            /* errors far apart each get a new try */ if (
              data.type === Hls.ErrorTypes.NETWORK_ERROR &&
              recovery.network++ < 1
            ) {
              hls.startLoad(video.currentTime || -1);
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && recovery.media++ < 1) {
              hls.recoverMediaError();
              return;
            }
            fail('HLS reprodukcija nije uspjela. Odaberi drugi izvor.');
          });
          hls.attachMedia(video);
        })
        .catch(function () {
          if (!closed) fail('HLS player nije dostupan. Pokušaj ponovno ili odaberi drugi izvor.');
        });
    } else {
      video.src = plan.url;
      play();
    }
  }
