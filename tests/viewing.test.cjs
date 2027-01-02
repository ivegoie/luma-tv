const { test } = require('node:test');
const assert = require('node:assert');
const V = require('../viewing.js');

const film = { id: 'tt1', type: 'movie', name: 'Film' };
const show = {
  id: 'tt9',
  type: 'series',
  name: 'Serija',
  videos: [
    { id: 'tt9:1:2', season: 1, episode: 2, released: '2020-01-02' },
    { id: 'tt9:1:1', season: 1, episode: 1, released: '2020-01-01' },
    { id: 'tt9:2:1', season: 2, episode: 1, released: '2020-06-01' },
    { id: 'tt9:0:1', season: 0, episode: 1, released: '2019-01-01' },
    { id: 'tt9:2:2', season: 2, episode: 2, released: '2999-01-01' }
  ]
};

test('saved entries drop episode lists, keep everything else', () => {
  const slim = V.slimMeta(show);
  assert.deepStrictEqual(slim.videos, []);
  assert.strictEqual(slim.name, 'Serija');
  assert.strictEqual(show.videos.length, 5, 'the original is not changed');
  assert.strictEqual(V.slimMeta(film), film);
  const h = V.slimHistory({ a: { meta: show, time: 5 }, b: null });
  assert.deepStrictEqual(h.a.meta.videos, []);
  assert.strictEqual(h.a.time, 5);
  assert.strictEqual(h.b, null);
});

test('two devices: the newer entry wins, lists join, nothing is lost', () => {
  const local = { x: { at: 10, time: 100 }, y: { at: 50, time: 5 } };
  const remote = { x: { at: 20, time: 200 }, y: { at: 40, time: 1 }, z: { at: 1 } };
  const h = V.mergeHistory(local, remote);
  assert.strictEqual(h.x.time, 200);
  assert.strictEqual(h.y.time, 5, 'an older remote entry does not replace a newer one');
  assert.ok(h.z);
  assert.deepStrictEqual(Object.keys(local), ['x', 'y'], 'the local copy is not changed');
  assert.deepStrictEqual(V.mergeHistory(null, ['bad']), {});
  const b = V.mergeBookmarks([film], [film, show, null]);
  assert.deepStrictEqual(b.map((m) => m.id), ['tt1', 'tt9']);
  assert.strictEqual(V.mergeBookmarks(new Array(149).fill(0).map((_, i) => ({ id: 'tt' + (i + 100), type: 'movie' })), [film, show]).length, 150);
  assert.deepStrictEqual(V.mergeSeen({ a: 1 }, { a: 2, b: 3 }), { a: 1, b: 3 }, 'this device keeps its own marks');
  assert.deepStrictEqual(V.mergeSeen({ a: 1 }, 'bad'), { a: 1 });
});

test('the newest entry for a title decides what is resumed', () => {
  assert.strictEqual(V.unfinished({ time: 95, duration: 100 }), false, 'the credits count as finished');
  assert.strictEqual(V.unfinished({ time: 50, duration: 100 }), true);
  assert.strictEqual(V.unfinished({ time: 0 }), false);
  const history = {
    old: { meta: show, videoId: 'tt9:1:1', at: 1, time: 300, duration: 1000 },
    new: { meta: show, videoId: 'tt9:1:2', at: 2, time: 990, duration: 1000 }
  };
  assert.strictEqual(V.latestProgress(history, show), null, 'a newer finished episode is not undone by an older unfinished one');
  history.new.time = 100;
  assert.strictEqual(V.latestProgress(history, show).videoId, 'tt9:1:2');
  assert.strictEqual(V.latestProgress({}, film), null);
});

test('Reproduciraj picks the right episode', () => {
  const now = Date.parse('2026-01-01');
  assert.strictEqual(V.episodeForPlay(show, {}, null, now).id, 'tt9:1:1', 'first out, specials and future episodes skipped');
  assert.strictEqual(V.episodeForPlay(show, {}, 'tt9:2:1', now).id, 'tt9:2:1', 'the one asked for');
  const watching = { a: { meta: show, videoId: 'tt9:1:2', at: 5, time: 100 } };
  assert.strictEqual(V.episodeForPlay(show, watching, null, now).id, 'tt9:1:2', 'the one being watched');
  const finished = { a: { meta: show, videoId: 'tt9:1:2', at: 5, done: true } };
  assert.strictEqual(V.episodeForPlay(show, finished, null, now).id, 'tt9:2:1', 'after a finished one, the next');
  assert.strictEqual(V.episodeForPlay({ id: 'tt5', type: 'series' }, {}, null, now), null, 'no episodes: nothing');
});

test('Nastavi gledati: one entry per title, the newest, only unfinished', () => {
  const history = {
    a: { meta: show, videoId: 'tt9:1:1', at: 1, time: 300, duration: 1000 },
    b: { meta: show, videoId: 'tt9:1:2', at: 3, time: 990, duration: 1000 },
    c: { meta: film, at: 2, time: 60, duration: 6000 },
    d: { meta: null, at: 9 },
    e: { meta: { id: 'tt2', type: 'movie' }, at: 4, time: 50, duration: 100, cloud: true }
  };
  const list = V.continueEntries(history, (h) => V.unfinished(h));
  assert.deepStrictEqual(list.map((h) => h.meta.id), ['tt2', 'tt1'], 'the finished newer episode hides the series');
});

test('for children: family, kids or dubbed, never horror, thriller, crime or war', () => {
  assert.strictEqual(V.kidSafe({ genres: ['Animation', 'Family'] }), true);
  assert.strictEqual(V.kidSafe({ genres: ['Animation'] }), false, 'animation alone is not enough');
  assert.strictEqual(V.kidSafe({ genres: ['Animation', 'Family', 'Horror'] }), false);
  assert.strictEqual(V.kidSafe({ genres: ['War & Politics', 'Kids'] }), false);
  assert.strictEqual(V.kidSafe({ genres: ['Comedy'], _dub: true }), true);
  assert.strictEqual(V.kidSafe({ genres: ['Thriller'], _dub: true }), false);
  assert.strictEqual(V.kidSafe(null), false);
});

test('dubbed cartoons: a requested dub beats a ready English file, and more seeders start sooner', () => {
  const E = require('../experience.js');
  const mk = (name, title, file) => ({ addon: 'Torrentio', plan: { kind: 'url' }, stream: { name: 'Torrentio\n' + name, title, url: 'https://x/' + file, behaviorHints: { filename: file } } });
  const entries = [
    mk('1080p [TB+]', 'Grinch.2018.1080p.BluRay.x264.AAC\n👤 50 💾 2 GB\n🇬🇧', 'en.mp4'),
    mk('1080p [TB download]', 'Grinch.(2018).1080p.hrvatski.sink\n👤 1 💾 1.6 GB\n🇭🇷', 'hr1.mp4'),
    mk('1080p [TB download]', 'Grinch.(2018).1080p.hrvatski.sink\n👤 8 💾 1.6 GB\n🇭🇷', 'hr8.mp4')
  ];
  assert.deepStrictEqual(E.rank(entries, { dub: ['hr', 'bs', 'sr'] }).map((e) => e.stream.behaviorHints.filename), ['hr8.mp4', 'hr1.mp4', 'en.mp4']);
  assert.strictEqual(E.rank(entries, {})[0].stream.behaviorHints.filename, 'en.mp4', 'without a dub asked for, the ready file first');
});

test('the shipped dubbed list: every title has a seeded dubbed torrent a TV plays', () => {
  const list = require('../dub-hr.json');
  assert.ok(list.items.length >= 50, 'a real list');
  for (const m of list.items) {
    assert.ok(/^tt\d+$/.test(m.id), m.name);
    assert.ok(m.seeds >= list.minSeeds, m.name + ' has enough seeders');
    assert.ok(Array.isArray(m.dub) && m.dub.length, m.name + ' says which dub');
  }
});

test('likes from two devices: the later vote wins, a removal included', () => {
  const V = require('../viewing.js');
  const phone = { order: ['a'], ratings: { 'movie:tt1': { value: 1, at: 200, meta: { id: 'tt1' } }, 'movie:tt2': { value: 0, at: 300 } } };
  const tv = { order: ['b'], ratings: { 'movie:tt2': { value: 1, at: 100, meta: { id: 'tt2' } }, 'movie:tt3': { value: -1, at: 50, meta: { id: 'tt3' } } } };
  const merged = V.mergeExperience(tv, phone);
  assert.strictEqual(merged.ratings['movie:tt1'].value, 1, 'a like made on the phone reaches the TV');
  assert.strictEqual(merged.ratings['movie:tt2'].value, 0, 'a like removed later on the phone stays removed');
  assert.strictEqual(merged.ratings['movie:tt3'].value, -1, 'the TV keeps its own dislike');
  assert.deepStrictEqual(merged.order, ['b'], 'the rest stays this device\'s');
  assert.strictEqual(V.mergeExperience(tv, null), tv);
});
