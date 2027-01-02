  function getMeta(meta, options) {
    if (meta._sample) return Promise.resolve(meta);
    var addons = state.addons.filter(function (a) {
      return C.supports(a.manifest, 'meta', meta.type, meta.id);
    });
    addons.sort(function (a, b) {
      return (a.url === meta._source ? -1 : 0) - (b.url === meta._source ? -1 : 0);
    });
    function next(i) {
      if (i >= addons.length) return Promise.resolve(meta);
      var a = addons[i];
      return json(C.resourceURL(a.url, 'meta', meta.type, meta.id), options)
        .then(function (data) {
          var full = C.cleanMeta(data.meta, a.url);
          if (full && C.key(full) === C.key(meta)) {
            recommendations.enrich(full);
            if (meta._dub) full._dub = meta._dub;
            return full;
          }
          return next(i + 1);
        })
        .catch(function (error) {
          if (N.isCanceled(error)) return meta;
          return next(i + 1);
        });
    }
    return next(0);
  }
  // Marking a film watched without playing it (seen elsewhere): it leaves the browse rows and feeds the recommendations.
  function markSeen(m, on) {
    doneCache = lineCache = null;
    discoverySignature = '';
    Object.keys(history).forEach(function (k) {
      var h = history[k];
      if (h && h.meta && C.key(h.meta) === C.key(m) && (on || h.done)) delete history[k];
    });
    if (on)
      history[m.type + ':' + m.id] = {
        time: 0,
        duration: 0,
        at: Date.now(),
        meta: C.cleanMeta(m),
        videoId: m.id,
        done: true,
        manual: true
      };
    store.write(dataKey('history'), history);
    touchProfile();
  }
  // "Gledaj redom": the films of a series play one after another for the rest of the evening.
  var marathon = { list: [], until: 0 };
  function marathonNext(meta) {
    if (Date.now() > marathon.until) return null;
    for (var i = 0; i < marathon.list.length - 1; i++) if (marathon.list[i].id === meta.id) return marathon.list[i + 1];
    return null;
  }
  function openDetails(meta, play, resumeId, auto) {
    if (state.page === 'search' && !state.layers.length) rememberSearch(state.query);
    clearTimeout(heroTimer);
    var layer = pushLayer('detail', 'Detalji');
    var current = meta,
      full = false;
    layer.refresh = function () {
      fill(current);
    };
    function home() {
      return (
        layer.node.querySelector('[data-focus="detail-resume"]') ||
        layer.node.querySelector('[data-focus="detail-play"]') ||
        layer.node.querySelector('.episode') ||
        layer.node.querySelector('[data-focus="detail-save"]')
      );
    }
    layer.home = home;
    function fill(m) {
      var kept =
        full && layer.meta && layer.meta.id === m.id
          ? Array.prototype.slice.call(layer.body.querySelectorAll('.shelf.similar'))
          : [];
      current = m;
      layer.meta = m;
      layer.body.textContent = '';
      var old = layer.node.querySelector('.detail-backdrop');
      if (old) old.remove();
      old = layer.node.querySelector('.detail-shade');
      if (old) old.remove();
      if (m.background) {
        var bg = image(m.background, 'detail-backdrop');
        layer.node.insertBefore(bg, layer.node.firstChild);
        layer.node.insertBefore(el('div', 'detail-shade'), layer.node.children[1]);
      }
      var content = el('div', 'detail-content');
      append(content, titleNode(m), metaLine(m));
      var desc = el('p', 'description-full');
      describe(desc, m, m.description || 'Opis nije dostupan iz povezanih dodataka');
      var more = button(
        'Više',
        function () {
          var open = desc.classList.toggle('is-open');
          more.textContent = open ? 'Manje' : 'Više';
        },
        'credit',
        'detail-more'
      );
      more.hidden = true;
      append(content, desc, more);
      function fits() {
        if (!desc.classList.contains('is-open')) more.hidden = desc.scrollHeight <= desc.clientHeight + 2;
      }
      setTimeout(fits, 0);
      new MutationObserver(fits).observe(desc, { childList: true, characterData: true, subtree: true });
      if (m.cast && m.cast.length) {
        var credits = el('p', 'detail-credits');
        append(credits, el('span', '', 'Glume'));
        m.cast.slice(0, 4).forEach(function (name, i) {
          append(
            credits,
            kidsOnly()
              ? el('span', 'credit-name', name)
              : button(
                  name,
                  function () {
                    findPerson(name);
                  },
                  'credit',
                  'detail-cast-' + i
                )
          );
        });
        append(content, credits);
      }
      var actions = el('div', 'actions'),
        resume = latestProgress(m),
        ep =
          resume &&
          m.videos.find(function (v) {
            return v.id === resume.videoId;
          });
      if (resume && (m.type !== 'series' || ep))
        append(
          actions,
          action(
            'Nastavi' +
              (ep ? ' · S' + ep.season + ' E' + ep.episode : '') +
              (resume.time >= 10 ? ' · ' + C.formatTime(resume.time) : ''),
            'play',
            function () {
              openStreams(m, resume.videoId, ep, config.oneClick);
            },
            'primary',
            'detail-resume'
          )
        );
      var soonOut = notOutYet(m);
      if (soonOut) {
        var remind = button(
            '',
            function () {
              bookmark(m, null);
              remindLabel();
            },
            'primary',
            'detail-play'
          ),
          remindLabel = function () {
            remind.textContent = '';
            append(
              remind,
              icon(isSaved(m) ? 'check' : 'plus'),
              el('span', '', isSaved(m) ? 'Podsjetit ću te' : 'Podsjeti me')
            );
          };
        remindLabel();
        append(actions, remind);
      } else if (m.type !== 'series') {
        var startOver = function () {
          openStreams(m, m.id, null, config.oneClick, !!resume);
        };
        if (resume) {
          var again = button('', startOver, 'quiet rate', 'detail-play');
          append(again, icon('restart'));
          again.setAttribute('aria-label', 'Od početka');
          append(actions, again);
        } else append(actions, action('Reproduciraj', 'play', startOver, 'primary', 'detail-play'));
      } else if (!resume) {
        var firstEpisode = episodeForPlay(m);
        if (firstEpisode)
          append(
            actions,
            action(
              'Reproduciraj',
              'play',
              function () {
                openStreams(m, firstEpisode.id, firstEpisode, config.oneClick);
              },
              'primary',
              'detail-play'
            )
          );
      }
      var saved = button(
        '',
        function () {
          bookmark(m, saved);
        },
        'quiet rate',
        'detail-save'
      );
      setSaved(saved, isSaved(m));
      if (!m._sample)
        append(
          actions,
          action(
            'Trailer',
            'trailer',
            function () {
              openTrailer(m);
            },
            'quiet',
            'detail-trailer'
          )
        );
      if (resume && m.type !== 'series') {
        var again2 = actions.querySelector('[data-focus="detail-play"]');
        if (again2) append(actions, again2);
      }
      if (!soonOut) append(actions, saved);
      append(content, actions);
      if (soonOut)
        append(
          content,
          el(
            'p',
            'note detail-soon',
            'U kinima od ' +
              new Date(Date.parse(m.released))
                .toLocaleDateString('hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric' })
                .replace(/\.?$/, '.') +
              ' Podsjeti me ga sprema u Moju listu i javlja ti kad izađe'
          )
        );
      append(layer.body, content);
      var like = button(
          '',
          function () {
            experience.rate(m, 1);
            touchProfile();
            updateFeedback();
          },
          'quiet rate',
          'detail-like'
        ),
        dislike = button(
          '',
          function () {
            experience.rate(m, -1);
            touchProfile();
            updateFeedback();
          },
          'quiet rate rate-down',
          'detail-dislike'
        );
      append(like, icon('thumb'));
      append(dislike, icon('thumb'));
      like.setAttribute('aria-label', 'Sviđa mi se');
      dislike.setAttribute('aria-label', 'Ne zanima me');
      function updateFeedback() {
        recommendations.enrich(m);
        like.setAttribute('aria-pressed', String(experience.rating(m) === 1));
        dislike.setAttribute('aria-pressed', String(experience.rating(m) === -1));
        discoverySignature = '';
      }
      append(actions, like, dislike);
      updateFeedback();
      if (m.type === 'movie' && !m._sample) {
        var seenButton = button(
          '',
          function () {
            var on = !isDone(m);
            markSeen(m, on);
            seenButton.setAttribute('aria-pressed', String(on));
            toast(on ? 'Označeno kao pogledano' : 'Oznaka je maknuta');
          },
          'quiet rate',
          'detail-seen'
        );
        append(seenButton, icon('check'));
        seenButton.setAttribute('aria-label', 'Već sam gledao');
        seenButton.setAttribute('aria-pressed', String(isDone(m)));
        append(actions, seenButton);
      }
      if (!m._sample && !kidsOnly() && config.profiles.length > 1) {
        var together = button(
          '',
          function () {
            shareTitle(m, together);
          },
          'quiet rate',
          'detail-shared'
        );
        append(together, icon('people'));
        together.setAttribute('aria-label', 'Zajednička lista');
        together.setAttribute('aria-pressed', String(isShared(m)));
        append(actions, together);
      }
      if (m.type === 'series' && (full || m.videos.length)) renderEpisodes(layer, m);
      if (full && kept.length === 2) append(layer.body, kept[0], kept[1]);
      else if (full) {
        var serial = el('section', 'shelf similar'),
          alike = el('section', 'shelf similar');
        serial.hidden = alike.hidden = true;
        append(layer.body, serial, alike);
        tmdbExtras(m)
          .then(function (extras) {
            return serial.isConnected ? collectionRow(serial, m, extras) : {};
          })
          .then(function (skip) {
            if (alike.isConnected) similarRow(alike, m, skip || {});
          });
      }
      if (m._sample)
        append(
          layer.body,
          el('p', 'note', 'Probni MP4 niske rezolucije. Uspjeh ovog testa ne potvrđuje 4K, HEVC ili druge izvore.')
        );
    }
    fill(meta);
    var landed = home();
    focus(landed);
    append(layer.body, el('p', 'loading', 'Učitavam detalje…'));
    getMeta(meta).then(function (m) {
      if (!layer.node.isConnected) return;
      var was = document.activeElement,
        key = was && layer.node.contains(was) && was.dataset.focus !== 'detail-back' ? was.dataset.focus : '';
      full = true;
      fill(m);
      if (state.layers[state.layers.length - 1] === layer) {
        var ep = m.type === 'series' ? episodeForPlay(m, resumeId) : null;
        if (play && ep) openStreams(m, ep.id, ep, config.oneClick);
        else if (play && m.type !== 'series' && !notOutYet(m))
          openStreams(m, resumeId || m.id, null, config.oneClick || !!auto);
        else
          focus(
            (key &&
              !(landed && landed.dataset.focus === key) &&
              layer.node.querySelector('[data-focus="' + key + '"]')) ||
              home()
          );
      }
    });
  }
  function renderEpisodes(layer, meta) {
    var area = el('section', 'episode-area');
    append(area, el('h2', '', 'Epizode'));
    var episodes = meta.videos.slice().sort(function (a, b) {
      return (Number(a.season) || 0) - (Number(b.season) || 0) || (Number(a.episode) || 0) - (Number(b.episode) || 0);
    });
    if (!episodes.length) {
      append(
        area,
        textBlock('Nema popisa epizoda', 'Povezani dodatak nije vratio epizode. Provjeri dodatak za metapodatke.')
      );
      append(layer.body, area);
      return;
    }
    var seasons = [];
    episodes.forEach(function (e) {
      var s = e.season == null ? 'Ostalo' : String(e.season);
      if (seasons.indexOf(s) < 0) seasons.push(s);
    });
    var tabs = el('div', 'season-tabs'),
      list = el('div', 'episode-list');
    var selected = seasons.indexOf('1') >= 0 ? '1' : seasons[0],
      resume = latestProgress(meta),
      resumeEpisode =
        resume &&
        episodes.find(function (e) {
          return e.id === resume.videoId;
        });
    if (resumeEpisode && resumeEpisode.season != null) selected = String(resumeEpisode.season);
    if (layer.season && seasons.indexOf(layer.season) >= 0) selected = layer.season;
    var seenStore = store.read(dataKey('seen'), {}),
      mine = (seenStore && seenStore[meta.id]) || {},
      mark = button(
        '',
        function () {
          var eps = inSeason(selected),
            all = eps.every(function (e) {
              return mine[e.id];
            });
          eps.forEach(function (e) {
            if (all) delete mine[e.id];
            else mine[e.id] = 1;
          });
          var next = store.read(dataKey('seen'), {});
          if (!next || typeof next !== 'object' || Array.isArray(next)) next = {};
          if (Object.keys(mine).length) next[meta.id] = mine;
          else delete next[meta.id];
          store.write(dataKey('seen'), next);
          touchProfile();
          selectSeason(selected);
          focus(mark);
          toast(
            mark.getAttribute('aria-pressed') === 'true' ? 'Sezona je označena kao pogledana' : 'Oznaka je maknuta'
          );
        },
        'quiet season-mark',
        'season-mark'
      );
    if (mark) append(mark, icon('check'), el('span', '', 'Pogledano'));
    function inSeason(s) {
      return episodes.filter(function (e) {
        return (e.season == null ? 'Ostalo' : String(e.season)) === s;
      });
    }
    function selectSeason(s) {
      selected = s;
      layer.season = s;
      list.textContent = '';
      Array.prototype.forEach.call(tabs.children, function (b) {
        if (b.dataset.season) b.setAttribute('aria-pressed', String(b.dataset.season === s));
      });
      if (mark) {
        var whole = inSeason(s).every(function (e) {
          return mine[e.id];
        });
        mark.setAttribute('aria-pressed', String(whole));
        mark.setAttribute('aria-label', whole ? 'Makni oznaku sa sezone' : 'Označi sezonu pogledanom');
      }
      episodes
        .filter(function (e) {
          return (e.season == null ? 'Ostalo' : String(e.season)) === s;
        })
        .forEach(function (e, i) {
          var b = button(
              '',
              function () {
                openStreams(meta, e.id, e, config.oneClick);
              },
              'episode',
              'episode-' + s + '-' + i
            ),
            art = el('div', 'episode-art'),
            here = !!resume && resume.videoId === e.id,
            local = history[meta.type + ':' + e.id],
            seen = !here && !!((local && local.done) || mine[e.id]),
            out = e.released ? Date.parse(e.released) : NaN,
            day = isNaN(out)
              ? ''
              : new Date(out).toLocaleDateString('hr-HR', { day: 'numeric', month: 'numeric', year: 'numeric' }),
            still = /^https:\/\//.test(e.thumbnail || '') ? e.thumbnail : meta.background;
          // A still, the episode number on it, then the name, when it aired (or where the viewer stopped) and what it is about.
          if (still) append(art, image(still, 'episode-still'));
          if (e.episode != null) append(art, el('span', 'episode-number', e.episode));
          if (seen) {
            b.classList.add('is-seen');
            append(art, append(el('span', 'episode-seen'), icon('check')));
          }
          if (here && resume.duration) {
            var line = el('div', 'progress'),
              bar = el('i');
            bar.style.width = Math.min(100, (resume.time / resume.duration) * 100) + '%';
            append(line, bar);
            append(art, line);
          }
          append(
            b,
            art,
            el('strong', '', e.title || e.name || 'Epizoda ' + (e.episode || i + 1)),
            el(
              'span',
              'episode-when',
              here
                ? 'Nastavi' + (resume.time >= 10 ? ' · ' + C.formatTime(resume.time) : '')
                : seen
                  ? 'Odgledano'
                  : out > Date.now()
                    ? 'Uskoro · ' + day
                    : day
            )
          );
          if (e.overview) append(b, el('p', 'episode-text', String(e.overview).slice(0, 220)));
          append(list, b);
        });
      M.items(list);
    }
    seasons.forEach(function (s) {
      var b = button(
        s === '0' ? 'Posebne' : s === 'Ostalo' ? s : 'Sezona ' + s,
        function () {
          selectSeason(s);
        },
        'quiet'
      );
      b.dataset.season = s;
      append(tabs, b);
    });
    if (mark) append(tabs, mark);
    append(area, tabs, list);
    selectSeason(selected);
    append(layer.body, area);
    imageLoader.refresh();
  }
