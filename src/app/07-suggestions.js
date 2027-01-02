  // "Iznenadi me" in a children's profile: one cartoon picked at random from what Djeca can play.
  function surprise() {
    var ok = dubState().ok,
      pool =
        config.kidsDub && dubList
          ? dubList.filter(function (m) {
              return ok[m.id] && m.type === 'movie';
            })
          : [];
    if (!pool.length)
      pool = ((genrePageCache.kids && genrePageCache.kids.rows) || [])
        .reduce(function (all, row) {
          return all.concat(row.items || []);
        }, [])
        .filter(kidSafe);
    pool = pool.filter(function (m) {
      return m && !m._sample && !isDone(m) && experience.rating(m) !== -1;
    });
    if (!pool.length) {
      toast('Još nemam prijedlog. Pokušaj kad se katalozi učitaju');
      return;
    }
    openDetails(pool[Math.floor(Math.random() * pool.length)]);
  }
  // "Predloži mi": the viewer names a mood and how much time there is; LUMA offers three films from those genres, better rated ones more often.
  var MOODS = [
      ['Smijeh', ['comedy']],
      ['Napetost', ['thriller', 'mystery']],
      ['Akcija', ['action', 'adventure']],
      ['Nešto dirljivo', ['drama', 'romance']],
      ['Uz obitelj', ['family']],
      ['Strah', ['horror']]
    ],
    SPANS = [
      ['Do sat i pol', 0, 100],
      ['Oko dva sata', 100, 135],
      ['Svejedno', 0, 0]
    ];
  function openMood() {
    var layer = pushLayer('mood', 'Predloži mi'),
      mood = null,
      pool = [],
      at = 0,
      heading = '',
      note = '',
      restart = null;
    function step(title, options, pick, prefix) {
      layer.body.textContent = '';
      var grid = el('div', 'mood-grid');
      if (options.length < 3) grid.style.gridTemplateColumns = 'repeat(' + options.length + ',16rem)';
      append(layer.body, el('h1', 'mood-title', title), grid);
      options.forEach(function (o, i) {
        var b = button(
            '',
            function () {
              pick(o);
            },
            'mood-option',
            prefix + '-' + i
          ),
          sub = Array.isArray(o[1])
            ? o[1].map(R.genreLabel).join(' · ')
            : prefix !== 'span'
              ? ''
              : o[2]
                ? o[1]
                  ? o[1] + '–' + o[2] + ' min'
                  : 'do ' + o[2] + ' min'
                : 'bilo koje duljine';
        append(b, el('span', 'mood-name', o[0]));
        if (sub) append(b, el('span', 'mood-sub', sub));
        append(grid, b);
      });
      focus(grid.querySelector('button'));
    }
    function askMood() {
      step(
        'Kakav film ti se gleda?',
        MOODS,
        function (o) {
          mood = o;
          step('Koliko imaš vremena?', SPANS, load, 'span');
        },
        'mood'
      );
      var more = el('div', 'mood-extra');
      var together = button('', askTogether, 'mood-extra-option', 'mood-together'),
        previews = button(
          '',
          function () {
            popLayer();
            openPreviews();
          },
          'mood-extra-option',
          'mood-previews'
        );
      append(together, icon('people'), el('span', '', 'Gledajmo zajedno'));
      append(previews, icon('trailer'), el('span', '', 'Kino najave'));
      append(more, together, previews);
      append(layer.body, more);
    }
    // Films of the given genres that fit the time, minus what this profile has finished or turned down. Two catalogue pages per genre.
    function films(keys, span, then, skip) {
      layer.body.textContent = '';
      append(layer.body, el('p', 'loading', 'Biram prijedloge…'));
      var jobs = [];
      keys.forEach(function (key) {
        var job = recommendations
          .genreJobs(state.addons, { preferredGenres: [] }, { genre: key, limit: 2 })
          .filter(function (j) {
            return j.catalog.type === 'movie';
          })[0];
        if (job) jobs.push(job);
      });
      var urls = [];
      jobs.forEach(function (job) {
        urls.push(
          [job.url, job.addon.url],
          [
            C.resourceURL(
              job.addon.url,
              'catalog',
              'movie',
              job.catalog.id,
              Object.assign({}, job.extra, { skip: 50 })
            ),
            job.addon.url
          ]
        );
      });
      Promise.all(
        urls.map(function (u) {
          return json(u[0], { priority: 1 })
            .then(function (data) {
              return catalogMetas(data.metas, u[1]);
            })
            .catch(function () {
              return [];
            });
        })
      ).then(function (lists) {
        if (!layer.node.isConnected) return;
        var seen = Object.create(null);
        then(
          [].concat.apply([], lists).filter(function (m) {
            var mins = R.runtimeMinutes(m.runtime),
              key = C.key(m);
            if (
              seen[key] ||
              !m.poster ||
              (skip ? skip[key] : isDone(m) || experience.rating(m) === -1) ||
              isToon(m) ||
              (mins && mins < 60) ||
              (span[2] && mins && !(mins > span[1] && mins <= span[2]))
            )
              return false;
            seen[key] = true;
            return true;
          })
        );
      });
    }
    function load(span) {
      films(mood[1], span, function (list) {
        pool = list
          .map(function (m) {
            return { meta: m, score: (parseFloat(m.imdbRating) || 6) + Math.random() * 2.5 };
          })
          .sort(function (a, b) {
            return b.score - a.score;
          })
          .map(function (e) {
            return e.meta;
          });
        at = 0;
        heading = mood[0];
        note = '';
        restart = askMood;
        show();
      });
    }
    function show() {
      layer.body.textContent = '';
      var row = el('div', 'actions'),
        again = button(restart === askMood ? 'Promijeni izbor' : 'Ispočetka', restart, 'quiet', 'mood-again');
      if (!pool.length) {
        append(row, again);
        append(
          layer.body,
          textBlock(
            'Nema prijedloga za ovaj izbor',
            restart === askMood
              ? 'Probaj drugo raspoloženje ili više vremena'
              : 'Probajte s manje zabrana ili više vremena'
          ),
          row
        );
        focus(again);
        return;
      }
      var host = el('section', 'shelf similar picks'),
        rail = el('div', 'rail grid');
      pool.slice(at, at + 3).forEach(function (m, i) {
        append(
          rail,
          card(Object.assign({}, m, { _note: [m.releaseInfo, m.runtime].filter(Boolean).join(' · ') }), 'pick-' + i)
        );
      });
      // When the quiz still leaves three films and no agreement: the focus runs over them, slows down and stops on one.
      if (restart === askTogether && rail.children.length > 1)
        append(
          row,
          button(
            'Neka ChillDuck odluči',
            function () {
              var cards = Array.prototype.map.call(rail.children, function (slot) {
                  return slot.querySelector('button');
                }),
                stop = Math.floor(Math.random() * cards.length),
                steps = cards.length * 4 + stop,
                i = 0,
                still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              function done() {
                keysHeld = false;
                focus(cards[stop]);
                uiSound('ok');
                toast('Večeras gledate: ' + cards[stop].getAttribute('aria-label'));
              }
              if (still) {
                done();
                return;
              }
              keysHeld = true;
              setTimeout(function () {
                keysHeld = false;
              }, 9000); // the remote comes back whatever happens
              (function turn() {
                if (!layer.node.isConnected) {
                  keysHeld = false;
                  return;
                }
                focus(cards[i % cards.length]);
                uiSound('move');
                if (i === steps) {
                  setTimeout(done, 500);
                  return;
                }
                i++;
                setTimeout(turn, 90 + Math.pow(i / steps, 3) * 420);
              })();
            },
            'quiet',
            'mood-spin'
          )
        );
      if (pool.length > 3)
        append(
          row,
          button(
            'Druga tri',
            function () {
              at = at + 3 < pool.length ? at + 3 : 0;
              show();
            },
            'quiet',
            'mood-more'
          )
        );
      append(row, again);
      append(host, rail);
      append(layer.body, el('h1', 'mood-title' + (note ? ' has-note is-result' : ''), heading));
      if (note) append(layer.body, el('p', 'mood-note', note));
      append(layer.body, host, row);
      imageLoader.refresh();
      focus(rail.querySelector('button'));
    }
    // "Gledajmo zajedno": a short quiz for two to four viewers. Each says what they feel like and what they refuse tonight, on the
    // one remote in turn or each on their own phone (quiz.html, where nobody sees the others' answers). The answer is the films that
    // give everyone what they asked for, or the nearest thing when no such film exists. A viewer who names a profile also keeps out
    // what that profile has finished or turned down.
    var quiz = null,
      rosterTimer = null;
    function quizStop() {
      clearInterval(rosterTimer);
      if (quiz) {
        quiz.close();
        quiz = null;
      }
    }
    layer.cleanup = quizStop;
    function askTogether() {
      quizStop();
      var viewers = [],
        count = 2,
        ORDER = ['Prvi', 'Drugi', 'Treći', 'Četvrti'],
        people = config.profiles;
      restart = askTogether;
      function who(i) {
        if (people.length < 2) {
          ask(i, null);
          return;
        }
        step(
          ORDER[i] + ' gledatelj: tko si?',
          people
            .map(function (p) {
              return [profileName(p), p];
            })
            .concat([['Gost', null]]),
          function (o) {
            ask(i, o[1]);
          },
          'who'
        );
      }
      function ask(i, p) {
        var name = p ? profileName(p) : ORDER[i] + ' gledatelj';
        step(
          name + ': kakav film ti se gleda?',
          MOODS,
          function (want) {
            var rest = MOODS.filter(function (o) {
              return o !== want;
            }).concat([['Sve može', []]]);
            step(
              name + ': a što večeras nikako?',
              rest,
              function (veto) {
                viewers[i] = { label: want[0], want: want[1], veto: veto[1], profile: p };
                if (i < count - 1) hand(i + 1);
                else time();
              },
              'veto'
            );
          },
          'mood'
        );
      }
      function hand(i) {
        layer.body.textContent = '';
        var row = el('div', 'actions'),
          go = button(
            'Idemo',
            function () {
              who(i);
            },
            'primary',
            'together-next'
          );
        append(row, go);
        append(
          layer.body,
          el('h1', 'mood-title has-note', 'Daljinski ide dalje'),
          el('p', 'mood-note', ORDER[i] + ' gledatelj odgovara na ista pitanja'),
          row
        );
        focus(go);
      }
      function time() {
        step('Koliko imate vremena?', SPANS, find, 'span');
      }
      function find(span) {
        var keys = [],
          labels = [],
          skip = null,
          all = viewers.length > 2 ? 'sve' : 'oboje';
        viewers.forEach(function (v) {
          v.want.forEach(function (k) {
            if (keys.indexOf(k) < 0) keys.push(k);
          });
          if (labels.indexOf(v.label) < 0) labels.push(v.label);
          if (v.profile) {
            skip = skip || Object.create(null);
            var mine = profileSkips(v.profile);
            Object.keys(mine).forEach(function (k) {
              skip[k] = true;
            });
          }
        });
        films(
          keys,
          span,
          function (list) {
            var picks = R.together(list, viewers),
              full = picks.filter(function (e) {
                return e.fits === viewers.length;
              });
            pool = (full.length >= 3 ? full : picks).map(function (e) {
              return e.meta;
            });
            at = 0;
            heading = labels.join(' + ');
            note =
              full.length >= 3
                ? 'Ovi filmovi pogađaju ' + all
                : full.length
                  ? 'Malo je filmova za ' + all + ', pa su prvi oni, a zatim najbliži'
                  : 'Nema filma koji pogađa ' + all + '. Ovo je najbliže';
            show();
          },
          skip
        );
      }
      // On phones: the TV shows a code and counts the answers as they arrive; whoever holds the remote decides when everyone is in.
      function phones() {
        var id = randomId(),
          answers = {},
          order = [],
          box = el('div', 'quiz-code'),
          seen = el('p', 'quiz-count', 'Još nitko nije odgovorio'),
          row = el('div', 'actions'),
          go = button(
            'Pokaži filmove',
            function () {
              viewers = order.map(function (k) {
                return answers[k];
              });
              quizStop();
              time();
            },
            'primary',
            'quiz-go'
          ),
          names = people.length > 1 ? people.map(profileName) : [];
        go.disabled = true;
        layer.body.textContent = '';
        append(row, go, button('Odustani', askTogether, 'quiet', 'quiz-cancel'));
        append(box, el('p', 'loading', 'Pripremam kôd…'));
        append(
          layer.body,
          el('h1', 'mood-title has-note is-result', 'Svatko odgovara na svom mobitelu'),
          el('p', 'mood-note', 'Skenirajte kôd. Odgovori ostaju skriveni dok ne pritisnete „Pokaži filmove“'),
          box,
          seen,
          row
        );
        focus(row.lastChild);
        quiz = channel('luma-quiz-' + id, function (event, data) {
          if (event === 'hello') {
            quiz.say('roster', { names: names });
            return;
          }
          var want = MOODS[data.want],
            veto = MOODS[data.veto],
            key = String(data.who || '');
          if (event !== 'answer' || !want || !/^[0-9a-f]{8,24}$/.test(key)) return;
          if (!answers[key] && order.length >= 4) {
            quiz.say('full', { who: key });
            return;
          }
          stopSaver();
          idleReset();
          if (!answers[key]) order.push(key);
          answers[key] = {
            label: want[0],
            want: want[1],
            veto: veto && veto !== want ? veto[1] : [],
            profile: (people.length > 1 && people[data.profile]) || null
          };
          quiz.say('got', { who: key });
          seen.textContent = 'Odgovorilo: ' + order.length;
          if (go.disabled && order.length > 1) {
            go.disabled = false;
            focus(go);
          }
        });
        rosterTimer = setInterval(function () {
          if (quiz) quiz.say('roster', { names: names });
        }, 3000);
        typeCall({ action: 'quiz-qr', id: id }).then(
          function (reply) {
            if (box.isConnected) {
              box.textContent = '';
              append(box, codeImage(String(reply.qr || ''), 'QR kôd za kviz na mobitelu'));
            }
          },
          function () {
            if (box.isConnected) {
              box.textContent = '';
              append(box, el('p', 'note', 'Kôd trenutačno nije dostupan. Odgovorite na televizoru'));
            }
          }
        );
      }
      step(
        'Kako odgovarate?',
        [
          ['Na televizoru', 0],
          ['Na mobitelima', 1]
        ],
        function (o) {
          if (o[1]) {
            phones();
            return;
          }
          step(
            'Koliko vas gleda?',
            [
              ['Dvoje', 2],
              ['Troje', 3],
              ['Četvero', 4]
            ],
            function (n) {
              count = n[1];
              who(0);
            },
            'count'
          );
        },
        'how'
      );
    }
    askMood();
  }
  // "Nove epizode": the most recently watched series are asked for their episode lists a few times a day.
  var newEps = { scope: '', at: 0, items: [], soon: [], loading: false };
  function loadNewEpisodes() {
    var scope = viewerScope();
    if (newEps.loading || (newEps.scope === scope && Date.now() - newEps.at < 3 * 3600000)) return;
    var last = Object.create(null);
    Object.keys(history).forEach(function (k) {
      var h = history[k];
      if (!h || !h.meta || h.meta.type !== 'series' || !h.videoId) return;
      var key = C.key(h.meta);
      if (!last[key] || h.at > last[key].at) last[key] = h;
    });
    var recent = Object.keys(last)
      .map(function (k) {
        return last[k];
      })
      .sort(function (a, b) {
        return b.at - a.at;
      })
      .slice(0, networkPolicy().slow ? 4 : 10);
    newEps.loading = true;
    Promise.all(
      recent.map(function (h) {
        var meta = C.cleanMeta(h.meta);
        return !meta
          ? null
          : getMeta(meta, { priority: 1 })
              .then(function (full) {
                if (!full) return null;
                var ep = R.newEpisode(full.videos, h.videoId, Date.now()),
                  due = ep ? null : R.comingEpisode(full.videos, h.videoId, Date.now());
                return ep
                  ? Object.assign({}, full, { _note: 'Nova epizoda · S' + ep.season + ' E' + ep.episode })
                  : due
                    ? Object.assign({}, full, {
                        _soon: true,
                        _note:
                          new Date(Date.parse(due.released)).toLocaleDateString('hr-HR', {
                            day: 'numeric',
                            month: 'numeric'
                          }) +
                          ' · S' +
                          due.season +
                          ' E' +
                          due.episode
                      })
                    : null;
              })
              .catch(function () {
                return null;
              });
      })
    ).then(function (list) {
      var had = newEps.items.length + newEps.soon.length;
      list = list.filter(Boolean);
      newEps = {
        scope: scope,
        at: Date.now(),
        items: list.filter(function (m) {
          return !m._soon;
        }),
        soon: list.filter(function (m) {
          return m._soon;
        }),
        loading: false
      };
      if (viewerScope() === scope && (list.length || had)) refreshDiscovery();
    });
  }
  function plural(n, one, few, many) {
    var d = n % 10,
      t = n % 100;
    return n + ' ' + (d === 1 && t !== 11 ? one : d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many);
  }
  function openYear() {
    var y = new Date().getFullYear(),
      stats = R.yearStats(
        Object.keys(history).map(function (k) {
          return history[k];
        }),
        y
      ),
      layer = pushLayer('year', 'Tvoja ' + y + '. na ChillDucku');
    if (!stats.titles) {
      append(layer.body, textBlock('Još nema što zbrojiti', 'Pregled se puni kako gledaš'));
      return;
    }
    var wrap = el('div', 'year-wrap'),
      copy = el('div', 'year-copy'),
      posters = el('div', 'year-posters'),
      lines = [
        plural(stats.films, 'film', 'filma', 'filmova') + ' i ' + plural(stats.series, 'serija', 'serije', 'serija')
      ];
    if (stats.genre) lines.push('Najviše gledaš: ' + stats.genre);
    if (stats.actor) lines.push('Najčešće lice: ' + stats.actor);
    append(
      copy,
      brandMark(),
      el('p', 'year-label', 'Tvoja ' + y + '.'),
      el(
        'h1',
        '',
        stats.hours >= 1
          ? plural(stats.hours, 'sat', 'sata', 'sati')
          : plural(stats.titles, 'naslov', 'naslova', 'naslova')
      )
    );
    lines.forEach(function (text) {
      append(copy, el('p', 'year-line', text));
    });
    stats.top.forEach(function (m) {
      if (m.poster) append(posters, image(m.poster, 'year-poster', m.name));
    });
    append(wrap, copy, posters);
    append(layer.body, wrap);
    imageLoader.refresh();
  }
  // Typing on a phone: the search screen shows a QR code; whatever is typed on the page it opens lands in the search box here.
  var TYPE_API = 'https://nhhwewykhznnlsorgtax.supabase.co/functions/v1/profiles',
    typeLink = { id: '', qr: '', at: 0, seen: '' },
    typeTimer = null,
    typeLayer = null;
