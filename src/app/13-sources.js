  // Shared learning: each device tells the catalogue which source or subtitle worked for a title, and reads what the others found.
  // Only the title, the item's key and ok/bad travel: nothing about the viewer. Sent as plain text, so no CORS preflight and it survives closing.
  function healthURL() {
    return C.DEFAULT_ADDON.replace(/manifest\.json$/, 'health');
  }
  function reportHealth(kind, title, item, ok) {
    if (!item || !/^tt\d+(:\d+:\d+)?$/.test(title || '')) return;
    var HEALTH = healthURL(),
      body = JSON.stringify({ kind: kind, title: title, item: item, result: ok ? 'ok' : 'bad' });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(HEALTH, new Blob([body], { type: 'text/plain' }))) return;
    } catch (_) {}
    try {
      var x = new XMLHttpRequest();
      x.open('POST', HEALTH, true);
      x.setRequestHeader('Content-Type', 'text/plain');
      x.send(body);
    } catch (_) {}
  }
  function openStreams(meta, videoId, episode, automatic, fromStart) {
    automatic = automatic === true;
    metrics.start('sources');
    metrics.start('selection');
    requests.cancelBackground();
    var layer = pushLayer('sources', 'Izvori');
    layer.meta = meta;
    layer.videoId = videoId;
    var preparing = meta.type === 'series' ? 'Pripremam epizodu…' : 'Pripremam film…',
      status = el('p', 'loading', automatic ? preparing : 'Tražim izvore…'),
      tally = el('p', 'muted sources-tally', ''),
      list = el('div', 'stream-list');
    // Played with one press, the search for a source happens behind the film's own picture: its title, a duck that paddles, and a quiet way to pick by hand. The list shows only when asked for, or when nothing could start by itself.
    if (automatic) {
      var art = el('div', 'prepare-art');
      if (meta.background)
        art.style.backgroundImage =
          'url(' + JSON.stringify(N.imageURL(meta.background, 'hero', networkPolicy().slow)) + ')';
      append(layer.body, art);
      layer.node.classList.add('is-preparing');
    }
    append(
      layer.body,
      automatic ? titleNode(meta) : el('h1', '', meta.name),
      el('p', 'muted', episode ? episode.title || episode.name || videoId : ''),
      status
    );
    if (automatic) {
      var openedAt = Date.now(),
        manual = button(
          'Odaberi izvor sam',
          function () {
            if (Date.now() - openedAt < 900) return;
            listShown = true;
            paint();
            focus(list.querySelector('button'));
          },
          'quiet',
          'sources-manual'
        );
      append(layer.body, manual);
      focus(manual);
    }
    /* focus off Natrag, and a quick second OK does nothing */ append(layer.body, tally, list);
    var providers = state.addons
        .filter(function (a) {
          return C.supports(a.manifest, 'stream', meta.type, videoId);
        })
        .sort(function (a, b) {
          return (
            Number(b.manifest.name === experience.preferredAddon()) -
            Number(a.manifest.name === experience.preferredAddon())
          );
        }),
      probe = document.createElement('video'),
      preferences = {
        maxQuality: networkPolicy().quality,
        lowData: networkPolicy().slow,
        downlink: networkPolicy().downlink,
        preferredAddon: experience.preferredAddon(),
        tv: M.lite,
        compatibility: config.compatibleSources,
        safe: config.safeVideo === true,
        quietAudio: config.quietAudio === true && !M.lite,
        audioLanguage: config.audioLanguage,
        dub: dubFor(meta),
        meta: meta,
        canPlay: function (type) {
          return probe.canPlayType(type);
        }
      },
      candidates = [],
      latest = null,
      painted = false,
      dirty = false,
      listShown = !automatic,
      othersOpen = false,
      unavailableOpen = false,
      selection,
      sourceCount = 0,
      sourceGroups = Object.create(null),
      retryButton = null,
      emptyMessage = null,
      providerIndex = 0,
      seenProviders = Object.create(null),
      addonDiscovery = state.addonDiscovery,
      sourceScope = viewerScope();
    var failureKey = viewerScope() + '|' + videoId + '|',
      health = { source: {}, subtitle: {} };
    function evaluate(results) {
      var groups = C.planSources(results, config, location.protocol),
        seen = Object.create(null),
        ordered = E.rank(groups.available, Object.assign({}, preferences, { maxQuality: 4320 })).filter(
          function (entry) {
            if (seen[entry.plan.url]) return false;
            seen[entry.plan.url] = true;
            return true;
          }
        ),
        dubbed = preferences.dub ? ordered.filter(hasDub) : [],
        ranked = dubbed.length
          ? dubbed
          : ordered.filter(function (entry) {
              return (
                E.quality(entry.stream) <= preferences.maxQuality &&
                !E.sourceIssue(entry.stream, preferences) &&
                !E.compatibilityIssue(entry.stream, preferences) &&
                !sourceFailures[failureKey + entry.plan.url] &&
                E.healthVerdict(health.source[E.healthKey(entry.stream, M.lite)]) >= 0
              );
            }); // dubbed sources are never set aside (failure, crash, codec guess): the viewer asked for the dub, not for English
      return {
        groups: groups,
        ordered: ordered,
        ranked: ranked,
        other: ordered.filter(function (entry) {
          return ranked.indexOf(entry) < 0;
        })
      };
    }
    function hasDub(entry) {
      return !!preferences.dub && E.dubbedIn(entry.stream, preferences.dub).length > 0;
    }
    function playEntry(entry, auto) {
      listShown = true;
      list.hidden = false;
      if (auto && preferences.dub && !hasDub(entry))
        toast('Nema sinkroniziranog izvora za ovaj naslov, puštam izvorni zvuk');
      metrics.end('selection');
      selection.commit();
      startPlayer(meta, videoId, entry.stream, entry.plan, episode, {
        automatic: auto,
        fromStart: !!fromStart,
        entry: entry,
        candidates: candidates,
        attempt: 1,
        failed: Object.create(null),
        health: health
      });
    }
    function streamCard(entry, id) {
      var stream = entry.stream,
        plan = entry.plan,
        b = button(
          '',
          function () {
            if (plan.error) {
              toast(plan.error);
              return;
            }
            playEntry(entry, false);
          },
          'stream' + (plan.error ? ' unavailable' : ''),
          'source-' + ++sourceCount
        ),
        copy = el('div'),
        label = E.sourceLabel(stream),
        head = el('strong', '', label.title);
      if (label.ready !== null)
        append(
          head,
          el(
            'span',
            'stream-ready' + (label.ready ? ' is-ready' : ''),
            label.ready ? 'Spremno odmah' : 'Treba preuzeti'
          )
        );
      append(copy, head);
      if (label.details.length) append(copy, el('span', 'stream-details', label.details.join(' · ')));
      if (label.file) append(copy, el('span', 'stream-file', label.file));
      var warning =
        plan.error ||
        plan.warning ||
        E.sourceIssue(stream, preferences) ||
        E.compatibilityIssue(stream, preferences) ||
        (sourceFailures[failureKey + plan.url] ? 'Ovaj izvor se maloprije nije mogao pokrenuti' : '') ||
        (E.healthVerdict(health.source[E.healthKey(stream, M.lite)]) < 0 ? 'Drugima nedavno nije radio' : '') ||
        (E.quality(stream) > preferences.maxQuality ? 'Iznad odabrane kvalitete' : '');
      var dubbedIn = dubTags(E.dubbedIn(stream, DUB_ORDER));
      if (id === 'other' || id === 'unavailable') append(copy, el('p', 'stream-from', String(entry.addon || '')));
      if (dubbedIn) append(copy, el('p', 'stream-note', 'Sinkronizirano · ' + dubbedIn));
      if (warning) append(copy, el('p', 'stream-warning', warning));
      append(b, copy);
      return b;
    }
    function group(id, title, entries) {
      var view = sourceGroups[id],
        byAddon = id.indexOf('addon:') === 0,
        below = '[data-focus="sources-other"],[data-focus="sources-unavailable"],[data-focus="sources-retry"]';
      if (!view) {
        view = sourceGroups[id] = {
          host: id === 'ranked' ? list : el('div', byAddon ? 'stream-list source-group' : ''),
          known: Object.create(null),
          limit: 24,
          more: null
        };
        if (byAddon) {
          view.heading = el('h3', 'source-heading', '');
          var before = list.querySelector(below);
          list.insertBefore(view.heading, before);
          list.insertBefore(view.host, before);
        } else if (id !== 'ranked') {
          var toggle = button(
            '',
            function () {
              var open = view.host.hidden;
              view.host.hidden = !open;
              toggle.setAttribute('aria-expanded', String(open));
              if (id === 'other') othersOpen = open;
              else unavailableOpen = open;
            },
            'quiet',
            id === 'other' ? 'sources-other' : 'sources-unavailable'
          );
          view.toggle = toggle;
          view.host.hidden = id === 'other' ? !othersOpen : !unavailableOpen;
          append(list, toggle, view.host);
        }
      }
      if (view.heading) view.heading.textContent = title + ' · ' + entries.length;
      if (view.toggle) {
        view.toggle.textContent = title + ' (' + entries.length + ')';
        view.toggle.setAttribute('aria-expanded', String(!view.host.hidden));
      }
      var fresh = [];
      entries.slice(0, view.limit).forEach(function (entry) {
        var key =
          entry.plan.url ||
          entry.addon +
            '|' +
            String(entry.stream.infoHash || entry.stream.url || entry.stream.title || entry.stream.name);
        if (view.known[key]) return;
        var node = streamCard(entry, id);
        view.known[key] = node;
        view.host.insertBefore(node, view.more || (id === 'ranked' && list.querySelector(below)) || null);
        fresh.push(node);
      });
      if (entries.length > view.limit) {
        if (!view.more) {
          view.more = button(
            'Još izvora',
            function () {
              view.limit += 24;
              var added = group(
                id,
                title,
                byAddon
                  ? latest.snapshot.ranked.filter(function (e) {
                      return 'addon:' + e.addon === id;
                    })
                  : id === 'ranked'
                    ? latest.snapshot.ranked
                    : id === 'other'
                      ? latest.snapshot.other
                      : latest.snapshot.groups.unavailable
              );
              if (added.length) focus(added[0]);
            },
            'quiet',
            'sources-more-' + id.replace(/[^a-z0-9]+/gi, '-')
          );
          view.host.appendChild(view.more);
        }
      } else if (view.more) {
        view.more.remove();
        view.more = null;
      }
      return fresh;
    }
    function paint() {
      if (!latest || !layer.node.isConnected) return;
      if (state.layers[state.layers.length - 1] !== layer) {
        dirty = true;
        return;
      }
      var focused = painted && list.contains(document.activeElement),
        snapshot = latest.snapshot;
      dirty = !!focused;
      if (!focused) {
        list.textContent = '';
        sourceGroups = Object.create(null);
        retryButton = null;
        emptyMessage = null;
        sourceCount = 0;
      }
      if (!listShown && latest.complete && !snapshot.ranked.length) listShown = true;
      list.hidden = !listShown;
      layer.node.classList.toggle('is-preparing', !listShown);
      status.hidden = listShown && (snapshot.ordered.length > 0 || latest.complete);
      if (!listShown) status.textContent = snapshot.ranked.length ? 'Samo trenutak…' : preparing;
      var addonNames = [],
        addonEntries = Object.create(null);
      snapshot.ranked.forEach(function (entry) {
        var name = String(entry.addon || 'Dodatak');
        if (!addonEntries[name]) {
          addonEntries[name] = [];
          addonNames.push(name);
        }
        addonEntries[name].push(entry);
      });
      addonNames.forEach(function (name) {
        group('addon:' + name, name, addonEntries[name]);
      });
      if (snapshot.other.length) group('other', 'Ostali izvori', snapshot.other);
      if (snapshot.groups.unavailable.length) group('unavailable', 'Nepodržani izvori', snapshot.groups.unavailable);
      if (!snapshot.ranked.length && latest.complete && !emptyMessage) {
        if (hasSources()) {
          emptyMessage = textBlock(
            'Nema preporučenog izvora',
            snapshot.other.length ? 'Ostale izvore možeš odabrati ručno' : 'Provjeri dodatke ili odaberi drugi naslov'
          );
          append(list, emptyMessage);
        } else {
          emptyMessage = textBlock('Nema povezanog izvora', 'Poveži svoj TorBox pa pusti naslov ponovno');
          retryButton = button(
            'Poveži izvor',
            function () {
              closeToDetail();
              openSetup();
            },
            'primary',
            'sources-connect'
          );
          append(list, emptyMessage, retryButton);
        }
      }
      if (latest.complete && !retryButton) {
        retryButton = button(
          'Ponovi',
          function () {
            popLayer();
            openStreams(meta, videoId, episode, automatic, fromStart);
          },
          'quiet',
          'sources-retry'
        );
        append(list, retryButton);
      }
      if (!focused) M.items(list);
      if (listShown && !painted && list.querySelector('button')) focus(list.querySelector('button'));
      painted = painted || (listShown && !!list.querySelector('button'));
    }
    selection = window.LumaSources.create({
      count: 1,
      automatic: automatic,
      delay: 3000,
      allowed: function () {
        return state.layers[state.layers.length - 1] === layer && !state.player;
      },
      rank: function (results) {
        var ranked = evaluate(results).ranked;
        return preferences.dub && selection.pending() && !ranked.some(hasDub) ? [] : ranked;
      },
      select: function (entry) {
        playEntry(entry, true);
      },
      update: function (results, complete) {
        var snapshot = evaluate(results);
        candidates.splice.apply(candidates, [0, candidates.length].concat(snapshot.ranked));
        latest = { snapshot: snapshot, complete: complete };
        var all = snapshot.ordered.concat(snapshot.groups.unavailable);
        tally.textContent = all.length
          ? 'Izvora: ' + all.length + (preferences.dub ? ' · sinkroniziranih: ' + all.filter(hasDub).length : '')
          : '';
        if (snapshot.ranked.length) metrics.end('sources');
        paint();
      }
    });
    function launch(addon) {
      if (
        viewerScope() !== sourceScope ||
        seenProviders[addon.url] ||
        !C.supports(addon.manifest, 'stream', meta.type, videoId)
      )
        return;
      seenProviders[addon.url] = true;
      var index = ++providerIndex;
      selection.add(1);
      json(C.resourceURL(addon.url, 'stream', meta.type, videoId), {
        priority: 0,
        valid: function () {
          return viewerScope() === sourceScope && state.layers.indexOf(layer) >= 0;
        }
      }).then(
        function (data) {
          selection.accept(index, {
            addon: addon.manifest.name,
            streams: Array.isArray(data.streams) ? data.streams.slice(0, 600) : []
          });
        },
        function (error) {
          selection.accept(index, { addon: addon.manifest.name, error: error.message, streams: [] });
        }
      );
    }
    function discovered(addon) {
      if (!addon) {
        selection.accept(0, { streams: [] });
        return;
      }
      launch(addon);
    }
    layer.cleanup = function () {
      selection.destroy();
      if (addonDiscovery)
        addonDiscovery.listeners = addonDiscovery.listeners.filter(function (fn) {
          return fn !== discovered;
        });
      requests.refresh();
    };
    layer.refresh = function () {
      if (dirty) paint();
    };
    list.addEventListener('focusout', function () {
      if (dirty)
        setTimeout(function () {
          if (!list.contains(document.activeElement)) paint();
        }, 0);
    });
    if (automatic)
      setTimeout(function () {
        if (!listShown) {
          listShown = true;
          paint();
        }
      }, 8000);
    // What other devices found comes first (it decides the order), but never holds the search up for more than a second.
    var launched = false;
    function go() {
      if (launched || !layer.node.isConnected) return;
      launched = true;
      providers.forEach(launch);
      if (meta._sample) {
        selection.add(1);
        selection.accept(++providerIndex, { addon: 'ChillDuck', streams: [sampleStream] });
      }
      if (addonDiscovery && addonDiscovery.loading) addonDiscovery.listeners.push(discovered);
      else discovered(null);
    }
    if (meta._sample || !/^tt\d+(:\d+:\d+)?$/.test(videoId)) go();
    else {
      json(healthURL() + '/' + encodeURIComponent(videoId) + '.json', { priority: 0 })
        .then(
          function (d) {
            if (d && d.source) health.source = d.source;
            if (d && d.subtitle) health.subtitle = d.subtitle;
            preferences.health = health.source;
          },
          function () {}
        )
        .then(go);
      setTimeout(go, 1000);
    }
  }

  function episodeForPlay(meta, resumeId) {
    var last =
      !resumeId &&
      Object.keys(history)
        .map(function (k) {
          return history[k];
        })
        .filter(function (h) {
          return h && h.meta && C.key(h.meta) === C.key(meta);
        })
        .sort(function (a, b) {
          return b.at - a.at;
        })[0];
    if (last && last.done) {
      var after = E.nextEpisode(meta, last.videoId);
      if (after) return after;
    } // watched to the end (saved at 0:00): the next one
    var selected = resumeId || (last || {}).videoId,
      ordered = meta.videos
        .filter(function (e) {
          return (
            Number(e.season) > 0 &&
            Number(e.episode) > 0 &&
            e.available !== false &&
            (!e.released || !isFinite(Date.parse(e.released)) || Date.parse(e.released) <= Date.now())
          );
        })
        .slice()
        .sort(function (a, b) {
          return Number(a.season) - Number(b.season) || Number(a.episode) - Number(b.episode);
        }),
      resume = ordered.find(function (e) {
        return e.id === selected;
      });
    var exact =
      selected &&
      meta.videos.find(function (e) {
        return e.id === selected;
      });
    if (exact) return exact;
    if (resume) return resume;
    return ordered[0] || null;
  }
