/* What a profile watched, kept and may see: pure functions over its history and lists, tested in tests/viewing.test.cjs. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./core.js'), require('./experience.js'), require('./recommendations.js'));
  else root.LumaViewing = factory(root.LumaCore, root.LumaExperience, root.LumaRecommendations);
})(typeof window !== 'undefined' ? window : this, function (C, E, R) {
  'use strict';

  // Saved entries keep no episode list: a long series filled a TV's storage.
  function slimMeta(m) {
    return m && m.videos && m.videos.length ? Object.assign({}, m, { videos: [] }) : m;
  }
  function slimHistory(h) {
    var out = {};
    Object.keys(h || {}).forEach(function (k) {
      var e = h[k];
      out[k] = e && e.meta ? Object.assign({}, e, { meta: slimMeta(e.meta) }) : e;
    });
    return out;
  }

  // Another device's copy of a profile: the newer entry of each item wins, lists are joined, nothing is lost.
  function isMap(x) {
    return !!x && typeof x === 'object' && !Array.isArray(x);
  }
  function mergeHistory(local, remote) {
    var out = Object.assign({}, isMap(local) ? local : {});
    Object.keys(isMap(remote) ? remote : {}).forEach(function (k) {
      var r = remote[k],
        l = out[k];
      if (r && (!l || (Number(r.at) || 0) > (Number(l.at) || 0))) out[k] = r;
    });
    return out;
  }
  function mergeBookmarks(local, remote) {
    var out = (Array.isArray(local) ? local : []).slice();
    (Array.isArray(remote) ? remote : []).forEach(function (m) {
      if (
        m &&
        !out.some(function (x) {
          return C.key(x) === C.key(m);
        })
      )
        out.push(m);
    });
    return out.slice(0, 150);
  }
  function mergeSeen(local, remote) {
    return isMap(remote) ? Object.assign({}, remote, isMap(local) ? local : {}) : local;
  }

  // Likes and dislikes of two devices: per title the later vote wins, a removed vote included ({value:0} keeps when it was removed).
  function mergeExperience(local, remote) {
    if (!isMap(remote)) return local;
    if (!isMap(local)) return remote;
    var out = Object.assign({}, remote, local),
      ratings = Object.assign({}, isMap(remote.ratings) ? remote.ratings : {});
    Object.keys(isMap(local.ratings) ? local.ratings : {}).forEach(function (k) {
      var mine = local.ratings[k],
        theirs = ratings[k];
      if (!theirs || !(theirs.at > (mine && mine.at))) ratings[k] = mine;
    });
    out.ratings = ratings;
    return out;
  }

  // Stopped in the credits (the last tenth) counts as finished.
  function unfinished(h) {
    return !!h && h.time > 0 && !(h.duration > 0 && h.time >= h.duration * 0.9);
  }
  function entriesFor(history, meta) {
    return Object.keys(history || {})
      .map(function (k) {
        return history[k];
      })
      .filter(function (h) {
        return h && h.meta && C.key(h.meta) === C.key(meta);
      })
      .sort(function (a, b) {
        return b.at - a.at;
      });
  }
  // The newest entry for a title decides: a finished one is not resumed.
  function latestProgress(history, meta) {
    var h = entriesFor(history, meta)[0];
    return unfinished(h) ? h : null;
  }

  // The episode Reproduciraj starts: the one asked for, the one after a finished one, the last one watched, or the first out.
  function episodeForPlay(meta, history, resumeId, now) {
    var last = !resumeId && entriesFor(history, meta)[0];
    if (last && last.done) {
      var after = E.nextEpisode(meta, last.videoId);
      if (after) return after;
    }
    var videos = meta.videos || [],
      selected = resumeId || (last || {}).videoId,
      time = now || Date.now(),
      ordered = videos
        .filter(function (e) {
          return (
            Number(e.season) > 0 &&
            Number(e.episode) > 0 &&
            e.available !== false &&
            (!e.released || !isFinite(Date.parse(e.released)) || Date.parse(e.released) <= time)
          );
        })
        .slice()
        .sort(function (a, b) {
          return Number(a.season) - Number(b.season) || Number(a.episode) - Number(b.episode);
        });
    var exact =
      selected &&
      videos.find(function (e) {
        return e.id === selected;
      });
    return exact || ordered[0] || null;
  }

  // Nastavi gledati: the newest entry per title, only while it is unfinished (resumable: how a local entry is judged).
  function continueEntries(history, resumable) {
    var newest = {};
    return Object.keys(history || {})
      .sort(function (a, b) {
        return history[b].at - history[a].at;
      })
      .map(function (key) {
        var h = history[key];
        if (!h || !h.meta) return null;
        var t = C.key(h.meta);
        if (newest[t]) return null;
        newest[t] = true;
        return (h.cloud ? unfinished(h) : resumable(h)) ? h : null;
      })
      .filter(Boolean);
  }

  // For children: family, kids or a Croatian dub, and never horror, thriller, crime or war, whatever else it is.
  function kidSafe(meta) {
    if (!meta) return false;
    var keys = (meta.genres || []).map(R.genreKey);
    if (
      keys.some(function (k) {
        return /^(horror|thriller|crime|war|warpolitics)$/.test(k);
      })
    )
      return false;
    return !!meta._dub || keys.indexOf('family') >= 0 || keys.indexOf('kids') >= 0;
  }

  return {
    slimMeta: slimMeta,
    slimHistory: slimHistory,
    mergeHistory: mergeHistory,
    mergeBookmarks: mergeBookmarks,
    mergeSeen: mergeSeen,
    mergeExperience: mergeExperience,
    unfinished: unfinished,
    latestProgress: latestProgress,
    episodeForPlay: episodeForPlay,
    continueEntries: continueEntries,
    kidSafe: kidSafe
  };
});
