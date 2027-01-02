  function signedIn() {
    return !!(config.account && config.account.id && config.account.session);
  }
  function syncable(p) {
    return !!p && signedIn();
  }
  function keyFor(p, name) {
    return p.id === 'main' ? name : name + ':' + p.id;
  }
  // A main profile nobody has used yet: not saved, so a new device can take the account's first profile into it.
  function untouched(p) {
    return (
      p.id === 'main' &&
      !p.cloud &&
      !p.name &&
      p.avatar == null &&
      !Object.keys(store.read('history', {}) || {}).length &&
      !store.read('bookmarks', []).length
    );
  }
  // Saved and uploaded titles keep no episode list: details and play always fetch the full title, and a series' list is tens of KB.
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
  // Another device saved this profile since this one last read it: its history, list and seen marks are merged in before pushing again.
  function mergeRemote(p, row) {
    var d = row.data || {},
      active = profile() === p,
      hk = keyFor(p, 'history'),
      bk = keyFor(p, 'bookmarks'),
      sk = keyFor(p, 'seen');
    var local = active ? history : store.read(hk, {}) || {},
      remote = d.history && typeof d.history === 'object' && !Array.isArray(d.history) ? d.history : {};
    Object.keys(remote).forEach(function (k) {
      var r = remote[k],
        l = local[k];
      if (r && (!l || (Number(r.at) || 0) > (Number(l.at) || 0))) local[k] = r;
    });
    store.write(hk, local);
    var list = active ? bookmarks : store.read(bk, []) || [];
    (Array.isArray(d.bookmarks) ? d.bookmarks : []).forEach(function (m) {
      if (
        m &&
        !list.some(function (x) {
          return C.key(x) === C.key(m);
        })
      )
        list.push(m);
    });
    store.write(bk, list.slice(0, 150));
    if (d.seen && typeof d.seen === 'object' && !Array.isArray(d.seen))
      store.write(sk, Object.assign({}, d.seen, store.read(sk, {}) || {}));
  }
  var staleTries = 0;
  function pushProfile(other, done) {
    var active = !other || typeof other !== 'object' || other === profile(),
      p = active ? profile() : other;
    done = typeof done === 'function' ? done : function () {};
    if (active) {
      clearTimeout(pushTimer);
      pushTimer = null;
    } // a timer may hand it a number
    if (pushing && !active) {
      setTimeout(function () {
        pushProfile(p, done);
      }, 2000);
      return;
    }
    if (!syncable(p) || pushing || untouched(p)) {
      done();
      return;
    }
    pushing = true;
    delete p.dirty;
    if (active) keepPrefs();
    if (!config.device) {
      config.device = Math.random().toString(36).slice(2, 12);
      store.write('settings', config);
    } // this device's tag, so a retried create finds its own row
    var body = {
      action: p.cloud ? 'push' : 'create',
      avatar: avatarIndex(p),
      data: {
        client: config.device + ':' + p.id,
        name: p.name || '',
        duck: D.clean(p.duck),
        own: !!p.own,
        kids: !!p.kids,
        pin: (p.kids && config.pin) || undefined,
        seen: store.read('seen' + (p.id === 'main' ? '' : ':' + p.id), {}),
        prefs: p.prefs,
        bookmarks: (active ? bookmarks : store.read(keyFor(p, 'bookmarks'), []) || []).slice(0, 150).map(slimMeta),
        history: slimHistory(active ? history : store.read(keyFor(p, 'history'), {}) || {}),
        experience: store.read('experience:' + scopeOf(p.id), {})
      }
    };
    if (p.cloud) {
      body.id = p.cloud.id;
      body.at = p.cloud.at;
    } // the server refuses (409) a push over a newer save
    var again = false,
      stale = false,
      acct = config.account.id;
    cloud(body, p)
      .then(
        function (row) {
          staleTries = 0;
          p.cloud = { id: row.id, at: row.updated_at, account: acct };
        },
        function (error) {
          p.dirty = true;
          if (error && error.code === 409 && p.cloud && staleTries < 3) {
            staleTries++;
            stale = true;
            return;
          }
          if (error && error.code === 404 && p.cloud) {
            if (removedElsewhere(p)) return;
            delete p.cloud;
            again = true;
          }
        }
      ) // 404: the saved profile no longer exists, so it is made again; any other failure waits for the next change or start
      .then(fin, fin);
    function fin() {
      pushing = false;
      store.write('settings', config);
      if (stale) {
        cloud({ action: 'pull', id: p.cloud.id }, p).then(
          function (row) {
            mergeRemote(p, row);
            p.cloud.at = row.updated_at;
            p.dirty = true;
            store.write('settings', config);
            pushProfile(p, done);
          },
          function () {
            done();
          }
        );
        return;
      }
      if (again && profile() === p) touchProfile();
      done();
    }
  }
  // Every profile here that the account lacks, or that changed here, goes up one at a time: one made on the TV shows on the phone without being opened on the TV first.
  function pushAll() {
    var list = config.profiles.filter(function (p) {
      return syncable(p) && !untouched(p) && (!p.cloud || p.dirty);
    });
    (function next() {
      var p = list.shift();
      if (p) pushProfile(p, next);
    })();
  }
  function touchProfile() {
    var p = profile();
    p.dirty = true;
    store.write('settings', config);
    if (syncable(p) && !pushTimer) pushTimer = setTimeout(pushProfile, state.player ? 60000 : 6000);
  }
  function applyProfile(p, row) {
    var d = row.data || {};
    store.write(keyFor(p, 'bookmarks'), C.uniqueMetas(Array.isArray(d.bookmarks) ? d.bookmarks : []).slice(0, 150));
    store.write(
      keyFor(p, 'history'),
      d.history && typeof d.history === 'object' && !Array.isArray(d.history) ? d.history : {}
    );
    if (d.experience && typeof d.experience === 'object' && !Array.isArray(d.experience)) {
      store.write('experience:' + scopeOf(p.id), d.experience);
      experience.reload();
    }
    if (d.prefs && typeof d.prefs === 'object' && !Array.isArray(d.prefs)) {
      p.prefs = {};
      PREFS.forEach(function (k) {
        if (k in d.prefs) p.prefs[k] = d.prefs[k];
      });
      if (profile() === p) usePrefs(p);
    }
    if (d.seen && typeof d.seen === 'object' && !Array.isArray(d.seen)) store.write(keyFor(p, 'seen'), d.seen);
    if (typeof d.name === 'string' && d.name) p.name = d.name.slice(0, 14);
    else delete p.name;
    if (d.kids === true) {
      p.kids = true;
      if (typeof d.pin === 'string' && /^\d{4}$/.test(d.pin)) config.pin = d.pin;
    } else delete p.kids;
    if (D.clean(d.duck)) {
      p.duck = d.duck;
      p.own = d.own === true;
    } else {
      delete p.duck;
      delete p.own;
    }
    p.cloud = { id: row.id, at: row.updated_at, account: config.account && config.account.id };
    delete p.dirty;
    store.write('settings', config);
  }
  // The account's profiles meet this device's: one deleted elsewhere goes here too, one made elsewhere is added (an untouched
  // main profile takes the first), one never saved to an account is saved into this one, and one of another account leaves
  // this device (it stays in that account) so nothing of one account is copied into another.
  function accountSync(rows) {
    var acct = config.account.id,
      ids = {},
      next = Date.now(),
      before = profilesSig() + '#' + config.profile;
    rows.forEach(function (r) {
      ids[r.id] = r;
    });
    config.profiles.slice().forEach(function (p) {
      if (!p.cloud) return;
      if (!p.cloud.account) {
        delete p.cloud;
        p.dirty = true;
      } else if (p.cloud.account !== acct || !ids[p.cloud.id]) forgetProfile(p);
    });
    rows.forEach(function (r) {
      if (
        config.profiles.some(function (p) {
          return p.cloud && p.cloud.id === r.id;
        })
      )
        return;
      var mine =
        config.device &&
        r.data &&
        config.profiles.filter(function (p) {
          return !p.cloud && r.data.client === config.device + ':' + p.id;
        })[0];
      if (mine) {
        mine.cloud = { id: r.id, at: r.updated_at, account: acct };
        mine.dirty = true;
        return;
      }
      var main = config.profiles.filter(untouched)[0];
      var target = main || (config.profiles.length < MAX_PROFILES ? { id: 'p' + next++, avatar: r.avatar } : null);
      if (!target) return;
      if (!main) config.profiles.push(target);
      applyProfile(target, r);
    });
    if (!config.profiles.length) config.profiles = [{ id: 'main', avatar: null }];
    if (
      !config.profiles.some(function (p) {
        return p.id === config.profile;
      })
    )
      config.profile = config.profiles[0].id;
    if (rows.length) config.welcomed = true;
    usePrefs(profile());
    saveSettings();
    restoreGuest();
    doneCache = lineCache = null;
    var view = currentViewSignature();
    if (view !== activeViewSignature || profilesSig() + '#' + config.profile !== before) {
      activeViewSignature = view;
      renderSoon();
    }
    refreshPicker();
    pullProfile();
    pushAll();
  }
  // Signed in with TorBox: the key becomes this device's source, and the account's profiles come along.
  function signIn(row) {
    config.account = { id: row.account, session: row.session };
    var addon = 'https://torrentio.strem.fun/torbox=' + row.key + '/manifest.json';
    if (config.addons.indexOf(addon) < 0)
      config.addons = config.addons
        .filter(function (u) {
          return !TORBOX_ADDON.test(u);
        })
        .concat([addon]);
    accountSync(Array.isArray(row.profiles) ? row.profiles : []);
  }
  // This device's session was signed out, here or from another device: the account's profiles and the TorBox key leave it.
  var signOutLater = null;
  function signedOutHere(message) {
    if (!config.account) return;
    if (state.player) {
      if (!signOutLater)
        signOutLater = setTimeout(function () {
          signOutLater = null;
          signedOutHere(message);
        }, 30000);
      return;
    }
    /* not under a playing film */ var acct = config.account.id;
    delete config.account;
    config.addons = config.addons.filter(function (u) {
      return !TORBOX_ADDON.test(u);
    });
    config.profiles
      .filter(function (p) {
        return p.cloud && p.cloud.account === acct;
      })
      .forEach(forgetProfile);
    saveSettings();
    toast(message || 'Ovaj uređaj je odjavljen. Prijavi se ponovo s TorBoxom');
    renderSoon();
  }
  // How the list of signed-in devices names this one.
  function deviceName() {
    var ua = navigator.userAgent,
      b = /Edg\//.test(ua)
        ? 'Edge'
        : /OPR\//.test(ua)
          ? 'Opera'
          : /Firefox\//.test(ua)
            ? 'Firefox'
            : /Chrome\//.test(ua)
              ? 'Chrome'
              : /Safari\//.test(ua)
                ? 'Safari'
                : '';
    return M.lite
      ? 'TV'
      : (window.matchMedia && matchMedia('(pointer:coarse)').matches ? 'Mobitel' : 'Računalo') + (b ? ' · ' + b : '');
  }
  function torboxKey() {
    var u = config.addons.filter(function (x) {
        return TORBOX_ADDON.test(x);
      })[0],
      m = u && /torbox=([^\/|]+)/.exec(u);
    return m ? m[1] : '';
  }
  // At start: a device that has TorBox but no account yet (from before the sign-in) is signed in with its key, quietly.
  function syncAccount() {
    if (signedIn()) {
      cloud({ action: 'list' }).then(
        function (r) {
          accountSync(r.profiles || []);
        },
        function (error) {
          if (error && error.code === 401 && config.account && !/^s1\./.test(config.account.session)) {
            delete config.account;
            saveSettings();
            syncAccount();
          }
        }
      );
      return;
    } // a session from before per-device sign-out: signed in again with the key, quietly
    if (torboxKey())
      typeCall({ action: 'torbox-login', key: torboxKey(), label: deviceName() }).then(signIn, function () {});
  }
  function pullProfile() {
    var p = profile();
    if (!syncable(p)) return;
    if (!p.cloud || p.dirty) {
      pushProfile();
      return;
    }
    cloud({ action: 'pull', id: p.cloud.id }, p).then(
      function (row) {
        if (profile() !== p || p.dirty || state.player || row.updated_at === p.cloud.at) return;
        applyProfile(p, row);
        restoreGuest();
        doneCache = lineCache = null;
        activeViewSignature = currentViewSignature();
        renderSoon();
      },
      function (error) {
        if (error && error.code === 404 && profile() === p && !removedElsewhere(p)) {
          delete p.cloud;
          touchProfile();
        }
      }
    );
  }
  // Saved in this account and gone from it: another device removed it, so it leaves this one too (made again only for an older, account-less save).
  function removedElsewhere(p) {
    if (!p.cloud || !p.cloud.account || !config.account || p.cloud.account !== config.account.id) return false;
    forgetProfile(p);
    toast('Profil je uklonjen na drugom uređaju');
    return true;
  }
  function reloadViewer() {
    restoreGuest();
    doneCache = lineCache = null;
    activeViewSignature = currentViewSignature();
    state.page = 'home';
    heroEntries.home = true;
    loadCatalogs();
  }
  function switchProfile(id) {
    if (state.player || id === config.profile) return;
    if (
      !config.profiles.some(function (p) {
        return p.id === id;
      })
    ) {
      toast('Taj profil više ne postoji');
      openProfiles();
      return;
    } // a tile left over from before a sync: that profile is gone
    if (pushTimer) pushProfile();
    if (
      config.profiles.some(function (p) {
        return p.id === config.profile;
      })
    )
      keepPrefs();
    config.profile = id;
    usePrefs(profile());
    saveSettings();
    if (config.kidsDub) loadDubList();
    reloadViewer();
    pullProfile();
    setTimeout(releaseNotice, 1500);
  }
