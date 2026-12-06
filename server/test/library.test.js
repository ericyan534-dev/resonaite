const test = require('node:test');
const assert = require('node:assert');
const { request, setup, guest } = require('./helpers');

test('library, likes and playlists', async (t) => {
  const { app } = await setup();
  const g = await guest(app);
  const tracks = (await request(app).get('/api/tracks').set(g.auth)).body.tracks;
  const [a, b] = tracks;

  await t.test('library tracks carry their licence and a static stream URL', () => {
    assert.match(a.streamUrl, /^\/audio\/.+\.m4a$/);
    assert.match(a.license, /^CC BY/);
    assert.ok(a.sourceUrl.startsWith('https://commons.wikimedia.org/'));
    for (const t of tracks) if (t.bpm !== null) assert.ok(t.bpm > 40 && t.bpm < 200);
  });

  await t.test('albums group the library by mode', async () => {
    const albums = (await request(app).get('/api/albums').set(g.auth)).body.albums;
    assert.deepEqual(albums.map((x) => x.moodCategory), ['Focus', 'Relax', 'Sleep']);
    assert.equal(albums.reduce((s, x) => s + x.trackCount, 0), 15);
    const detail = (await request(app).get(`/api/albums/${albums[0].id}`).set(g.auth)).body;
    assert.equal(detail.tracks.length, albums[0].trackCount);
  });

  await t.test('adding, liking and removing', async () => {
    await request(app).post(`/api/library/${a.id}`).set(g.auth).expect(201);
    await request(app).post(`/api/library/${a.id}`).set(g.auth).expect(200);
    await request(app).put(`/api/library/${b.id}/like`).set(g.auth).send({ liked: true }).expect(200);
    const lib = (await request(app).get('/api/library').set(g.auth)).body.tracks;
    assert.equal(lib.length, 2);
    assert.equal(lib.find((x) => x.track.id === b.id).liked, true);
    await request(app).delete(`/api/library/${a.id}`).set(g.auth).expect(200);
    await request(app).delete(`/api/library/${a.id}`).set(g.auth).expect(404);
  });

  await t.test('playlists: create, add, read, rename, remove', async () => {
    const p = (await request(app).post('/api/playlists').set(g.auth).send({ name: '  Morning  ' }).expect(201)).body;
    assert.equal(p.name, 'Morning');
    await request(app).post(`/api/playlists/${p.id}/tracks`).set(g.auth).send({ trackId: a.id }).expect(201);
    await request(app).post(`/api/playlists/${p.id}/tracks`).set(g.auth).send({ trackId: b.id }).expect(201);
    await request(app).post(`/api/playlists/${p.id}/tracks`).set(g.auth).send({ trackId: 'nope' }).expect(404);
    const full = (await request(app).get(`/api/playlists/${p.id}`).set(g.auth)).body;
    assert.deepEqual(full.tracks.map((x) => x.id), [a.id, b.id]);
    const list = (await request(app).get('/api/playlists').set(g.auth)).body.playlists;
    assert.equal(list[0].trackCount, 2);
    assert.ok(list[0].durationSeconds > 0);
    await request(app).patch(`/api/playlists/${p.id}`).set(g.auth).send({ name: 'Mornings' }).expect(200);
    await request(app).delete(`/api/playlists/${p.id}/tracks/${a.id}`).set(g.auth).expect(200);
    await request(app).post('/api/playlists').set(g.auth).send({ name: '' }).expect(400);
    const other = await guest(app);
    await request(app).get(`/api/playlists/${p.id}`).set(other.auth).expect(404);
    await request(app).delete(`/api/playlists/${p.id}`).set(g.auth).expect(200);
  });
});
