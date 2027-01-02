  // With the library out of sight nobody may stay on the main profile: move to this device's profile, or have one made.
  function freeAvatars(except) {
    var taken = config.profiles
      .filter(function (p) {
        return p !== except && !(p.own && D.clean(p.duck));
      })
      .map(avatarIndex);
    return Array.apply(null, Array(AVATARS))
      .map(function (_, i) {
        return i;
      })
      .filter(function (i) {
        return taken.indexOf(i) < 0;
      });
  }
  // The ducks to start a profile with: one's own first, then the ready-made ones. picked(index, own duck or undefined)
  function faceTiles(grid, list, id, picked) {
    var make = button(
      '',
      function () {
        openMaker(D.random(), function (own) {
          picked(list[0], own);
        });
      },
      'profile-tile profile-face profile-make',
      id + 'own'
    );
    append(make, append(el('span', 'avatar profile-plus'), icon('plus')), el('span', '', 'Složi svoju'));
    append(grid, make);
    list.forEach(function (n) {
      var b = button(
        '',
        function () {
          picked(n);
        },
        'profile-tile profile-face',
        id + n
      );
      b.setAttribute('aria-label', 'Patkica ' + (n + 1));
      append(b, face(D.ready[n]));
      append(grid, b);
    });
  }
  // Puts a duck together: the duck itself stands large on its background, and beside it one kind of part at a time, each choice drawn close up.
  // A choice is drawn without the parts that would cover it (off). The big duck takes its glasses off only while its eyes are being picked (bare).
  var MAKER = [
    { part: 0, view: '20 18 56 56', off: [2, 3], across: 4 },
    { part: 1, view: '22 18 52 52', off: [2, 3], bare: [2], across: 3 },
    { part: 2, view: '19 18 58 58', off: [3], across: 4 },
    { part: 3, view: '9 1 78 78', off: [2], across: 5, tint: 4, plain: [0, 1, 10] },
    { part: 5, view: '6 14 84 84', off: [2, 3], across: 4, tint: 6, plain: [0] },
    { part: 7, ground: true, across: 4 }
  ];
  function openMaker(start, done) {
    var now = start.slice(),
      past = [],
      at = 0,
      layer = pushLayer('dress', 'Složi svoju patkicu'),
      wrap = el('div', 'maker'),
      side = el('div', 'maker-side'),
      stage = el('div', 'maker-stage'),
      big = el('span', 'maker-duck'),
      main = el('div', 'maker-main'),
      bar = el('div', 'maker-tabs'),
      tiles = el('div', 'maker-tiles'),
      colours = el('div', 'maker-colours'),
      drawn = [],
      icons = [];
    function worn(off, part, value) {
      var v = now.slice();
      (off || []).forEach(function (p) {
        v[p] = 0;
      });
      if (part != null) v[part] = value;
      return v;
    }
    function show(node, v, view) {
      node.style.backgroundImage = 'url("' + D.uri(v, view) + '")';
    }
    function change(next) {
      past.push(now);
      now = next;
      paint();
      if (!M.lite && big.animate && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches))
        big.animate([{ transform: 'scale(1.03,.95)' }, { transform: 'scale(.985,1.02)' }, { transform: 'none' }], {
          duration: 260,
          easing: 'cubic-bezier(.23,1,.32,1)'
        });
    }
    function paint() {
      var tab = MAKER[at];
      stage.style.backgroundColor = D.grounds[now[7]];
      show(big, worn(tab.bare), '6 4 84 94');
      drawn.forEach(function (d) {
        if (d.view) show(d.pic, worn(tab.off, d.part, d.value), d.view);
        d.node.setAttribute('aria-pressed', String(now[d.part] === d.value));
      });
      icons.forEach(function (pic, i) {
        var t = MAKER[i];
        if (t.ground) pic.style.backgroundColor = D.grounds[now[7]];
        else show(pic, worn(t.off), t.view);
      });
      colours.hidden = !tab.tint || tab.plain.indexOf(now[tab.part]) >= 0;
      undo.setAttribute('aria-disabled', String(!past.length));
    }
    function choice(host, part, value, name, view, colour) {
      var b = button(
          '',
          function () {
            if (now[part] === value) return;
            var v = now.slice();
            v[part] = value;
            change(v);
          },
          colour ? 'maker-colour' : 'maker-tile',
          'maker-' + part + '-' + value
        ),
        pic = el('span');
      b.setAttribute('aria-label', name);
      if (colour) pic.style.backgroundColor = colour;
      append(b, pic);
      append(host, b);
      drawn.push({ part: part, value: value, node: b, pic: pic, view: view });
    }
    function open(i) {
      var tab = MAKER[(at = i)];
      drawn = [];
      tiles.textContent = '';
      colours.textContent = '';
      tiles.className = 'maker-tiles' + (tab.ground ? ' is-ground' : '');
      var count = D.names(tab.part).length;
      tiles.style.setProperty('--across', tab.across);
      tiles.style.setProperty('--rows', Math.ceil(count / tab.across));
      Array.prototype.forEach.call(bar.children, function (b, n) {
        b.setAttribute('aria-selected', String(n === i));
      });
      D.names(tab.part).forEach(function (name, value) {
        choice(tiles, tab.part, value, name, tab.view, tab.ground && D.grounds[value]);
      });
      if (tab.tint)
        D.names(tab.tint).forEach(function (name, value) {
          choice(colours, tab.tint, value, name, null, D.colours[value]);
        });
      paint();
    }
    bar.setAttribute('role', 'tablist');
    MAKER.forEach(function (t, i) {
      var b = button(
          '',
          function () {
            open(i);
          },
          'maker-tab',
          'maker-tab-' + i
        ),
        pic = el('i');
      b.setAttribute('role', 'tab');
      append(b, pic, el('span', '', D.parts[t.part]));
      icons.push(pic);
      append(bar, b);
    });
    var undo = button(
      'Vrati',
      function () {
        if (past.length) {
          now = past.pop();
          paint();
        }
      },
      'quiet',
      'maker-undo'
    );
    append(stage, big);
    append(
      side,
      stage,
      button(
        'Spremi',
        function () {
          popLayer();
          done(now);
        },
        'primary maker-save',
        'maker-save'
      ),
      button(
        'Iznenadi me',
        function () {
          change(D.random());
        },
        'quiet',
        'maker-random'
      ),
      undo
    );
    append(main, bar, tiles, colours);
    append(wrap, side, main);
    append(layer.body, wrap);
    open(0);
    focus(bar.firstChild);
  }
  function openProfiles() {
    var layer = pushLayer('profiles', 'Tko gleda?');
    layer.picker = profilesSig();
    function list() {
      layer.body.textContent = '';
      var grid = el('div', 'profile-grid');
      config.profiles.forEach(function (p, i) {
        var b = button(
          '',
          function () {
            popLayer();
            switchProfile(p.id);
          },
          'profile-tile',
          'profile-' + i
        );
        append(b, avatarNode(p), el('span', '', profileName(p)));
        if (p.id === config.profile) b.setAttribute('aria-current', 'true');
        append(grid, b);
      });
      if (config.profiles.length < MAX_PROFILES) {
        var add = button('', choose, 'profile-tile profile-add', 'profile-add');
        append(add, append(el('span', 'avatar profile-plus'), icon('plus')), el('span', '', 'Novi profil'));
        append(grid, add);
      }
      append(layer.body, grid);
      focus(layer.body.querySelector('[aria-current]') || layer.body.querySelector('button'));
    }
    function choose() {
      layer.body.textContent = '';
      append(
        layer.body,
        el(
          'p',
          'profile-hint',
          config.profiles.length ? 'Odaberi patkicu za novi profil' : 'Napravi svoj profil: odaberi patkicu'
        )
      );
      var grid = el('div', 'profile-grid');
      faceTiles(grid, freeAvatars(null), 'profile-new-', function (n, own) {
        var created = { id: 'p' + Date.now(), avatar: n };
        if (own) {
          created.duck = own;
          created.own = true;
        }
        config.profiles.push(created);
        var first = !config.welcomed;
        config.welcomed = true;
        saveSettings();
        popLayer();
        switchProfile(created.id);
        toast('Profil je napravljen');
        if (first) openWelcome();
      });
      append(layer.body, grid);
      focus(grid.children[1]);
    }
    if (config.profiles.length) list();
    else choose();
  }
  function digitPad(body, length, hint, submit, mask) {
    var typed = '',
      busy = false,
      note = el('p', 'profile-hint', hint),
      boxes = el('div', 'code-entry'),
      pad = el('div', 'code-pad');
    note.setAttribute('role', 'status');
    function paint() {
      boxes.textContent = '';
      for (var i = 0; i < length; i++)
        append(boxes, el('span', '', typed.charAt(i) ? (mask ? '•' : typed.charAt(i)) : ''));
    }
    var api = {
      note: note,
      busy: function (v) {
        busy = v;
      },
      fail: function (text) {
        busy = false;
        typed = '';
        paint();
        note.textContent = text;
      }
    };
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Obriši', '0'].forEach(function (key) {
      append(
        pad,
        button(
          key,
          function () {
            if (busy) return;
            if (key === 'Obriši') typed = typed.slice(0, -1);
            else if (typed.length < length) typed += key;
            paint();
            if (typed.length === length) submit(typed, api);
          },
          key === 'Obriši' ? 'code-wide' : '',
          'code-' + key
        )
      );
    });
    paint();
    append(body, note, boxes, pad);
    focus(pad.querySelector('button'));
    return api;
  }
  // shortcut: the PIN is kept on this device only and five wrong tries just close the pad, upgrade if it ever has to resist a patient child
  function askPin(then) {
    if (!config.pin) {
      setPin(then);
      return;
    }
    var layer = pushLayer('profiles', 'Upiši PIN'),
      tries = 0;
    digitPad(
      layer.body,
      4,
      'Ovo je dječji profil. Za dalje upiši PIN',
      function (typed, pad) {
        if (typed === config.pin) {
          popLayer();
          then();
        } else if (++tries >= 5) {
          popLayer();
          toast('Pogrešan PIN');
        } else pad.fail('Pogrešan PIN. Pokušaj ponovno');
      },
      true
    );
    var own = config.addons.some(function (u) {
      return TORBOX_ADDON.test(u);
    });
    if (own)
      append(
        layer.body,
        button(
          'Zaboravljen PIN',
          function () {
            openTorbox(function () {
              popLayer();
              setPin(then);
            }, true);
          },
          'quiet pin-forgot',
          'pin-forgot'
        )
      );
  }
  function setPin(then) {
    var layer = pushLayer('profiles', 'PIN za dječji profil'),
      first = '';
    digitPad(
      layer.body,
      4,
      'Odaberi PIN od četiri znamenke',
      function (typed, pad) {
        if (!first) {
          first = typed;
          pad.fail('Upiši isti PIN još jednom');
        } else if (typed === first) {
          config.pin = typed;
          saveSettings();
          popLayer();
          toast('PIN je spremljen');
          if (then) then();
        } else {
          first = '';
          pad.fail('PIN-ovi se ne podudaraju. Odaberi PIN');
        }
      },
      true
    );
  }
  function renameProfile(p) {
    var layer = pushLayer('rename', 'Ime profila'),
      typed = (p.name || '').toUpperCase(),
      box = el('p', 'name-entry');
    function nice() {
      return typed.toLowerCase().replace(/(^|\s)\S/g, function (c) {
        return c.toUpperCase();
      });
    }
    function paint() {
      box.textContent = typed ? nice() : 'Upiši ime';
      box.classList.toggle('is-empty', !typed);
    }
    function save() {
      var name = nice().trim();
      if (name) p.name = name;
      else delete p.name;
      saveSettings();
      touchProfile();
      popLayer();
      render();
      focus(app.querySelector('[data-focus="profile-rename"]'));
    }
    // A phone types with its own keyboard; the letter grid is for the remote.
    if (touchScreen()) {
      var field = el('input', 'search-box');
      field.value = p.name || '';
      field.maxLength = 14;
      field.placeholder = 'Ime profila';
      field.setAttribute('aria-label', 'Ime profila');
      field.setAttribute('enterkeyhint', 'done');
      field.addEventListener('input', function () {
        typed = field.value.toUpperCase();
      });
      field.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        }
      });
      append(layer.body, field, button('Spremi', save, 'primary', 'rename-save'));
      field.focus();
      return;
    }
    paint();
    append(
      layer.body,
      box,
      keyboard(
        'ABCDEFGHIJKLMNOPQRSTUVWXYZČĆĐŠŽ',
        function (k) {
          typed =
            k === 'erase'
              ? typed.slice(0, -1)
              : k === 'Obriši sve'
                ? ''
                : (typed + (k === 'Razmak' ? ' ' : k)).slice(0, 14);
          paint();
        },
        save,
        'Spremi'
      )
    );
    focus(layer.body.querySelector('.keyboard button'));
  }
  function removeProfile(p) {
    var l = pushLayer('confirm', 'Ukloni profil');
    append(
      l.body,
      el('p', '', 'Ukloniti ' + (p.id === 'main' ? 'glavni profil' : profileName(p).toLowerCase()) + '?'),
      el(
        'p',
        'note',
        p.cloud && signedIn()
          ? 'Njegova lista i povijest gledanja brišu se na svim uređajima'
          : 'Njegova lista i povijest gledanja brišu se s ovog uređaja'
      )
    );
    append(
      l.body,
      button('Zadrži profil', popLayer, 'primary'),
      button(
        'Ukloni profil',
        function () {
          if (!(p.cloud && signedIn())) {
            popLayer();
            forgetProfile(p);
            return;
          }
          var b = this;
          b.disabled = true;
          cloud({ action: 'delete', id: p.cloud.id }).then(
            function () {
              popLayer();
              forgetProfile(p);
            },
            function (error) {
              if (error && error.code === 404) {
                popLayer();
                forgetProfile(p);
                return;
              }
              b.disabled = false;
              toast('Profil se trenutačno ne može ukloniti. Pokušaj ponovno');
            }
          );
        },
        'quiet',
        'confirm-remove-profile'
      )
    );
    initialFocus(l.node);
  }
  // The "Tko gleda?" picker is drawn once: when a sync adds or removes a profile under it, it is drawn again.
  function profilesSig() {
    return config.profiles
      .map(function (p) {
        return [p.id, p.name || '', p.avatar, p.own ? 1 : 0, p.kids ? 1 : 0].join(':');
      })
      .join('|');
  }
  function refreshPicker() {
    var top = state.layers[state.layers.length - 1];
    if (top && top.picker && top.picker !== profilesSig()) {
      popLayer();
      openProfiles();
    }
  }
  function forgetProfile(p) {
    var id = p.id;
    if (config.profile === id) {
      if (state.player) {
        setTimeout(function () {
          if (config.profiles.indexOf(p) >= 0) forgetProfile(p);
        }, 30000);
        return;
      }
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    ['bookmarks', 'history', 'searches', 'seen'].forEach(function (name) {
      store.write(keyFor(p, name), null);
    });
    config.profiles = config.profiles.filter(function (x) {
      return x.id !== id;
    });
    if (config.profile === id) {
      var next = config.profiles[0];
      config.profile = '';
      if (next) switchProfile(next.id);
      else {
        config.profiles = [{ id: 'main', avatar: null }];
        config.profile = 'main';
        usePrefs(profile());
        saveSettings();
        reloadViewer();
      }
    } else {
      saveSettings();
      renderSoon();
    }
    refreshPicker();
  }
