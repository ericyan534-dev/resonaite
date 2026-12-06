const test = require('node:test');
const assert = require('node:assert');
const { request, setup, guest } = require('./helpers');

test('sessions log the time actually spent', async (t) => {
  const { app, db } = await setup();
  const g = await guest(app);

  await t.test('a one-minute session logs one minute', async () => {
    const s = await request(app).post('/api/sessions').set(g.auth).send({ presetName: 'focus', moodBefore: 'calm' }).expect(201);
    // The session started 61 seconds ago.
    db.prepare('UPDATE sessions SET started_at = ? WHERE id = ?').run(new Date(Date.now() - 61_000).toISOString(), s.body.sessionId);
    await request(app).patch(`/api/sessions/${s.body.sessionId}`).set(g.auth).send({ durationSeconds: 60, roundsCompleted: 0, moodAfter: 'focused' }).expect(200);
    const stats = await request(app).get('/api/sessions/stats').set(g.auth).expect(200);
    assert.equal(stats.body.totalSessions, 1);
    assert.equal(stats.body.totalSeconds, 60);
    assert.equal(stats.body.totalMinutes, 1);
    assert.equal(stats.body.recentSessions[0].moodBefore, 'calm');
    assert.equal(stats.body.recentSessions[0].moodAfter, 'focused');
  });

  await t.test('a claimed duration longer than the wall clock is capped', async () => {
    const s = await request(app).post('/api/sessions').set(g.auth).send({ presetName: 'relax' }).expect(201);
    const res = await request(app).patch(`/api/sessions/${s.body.sessionId}`).set(g.auth).send({ durationSeconds: 1500 }).expect(200);
    assert.ok(res.body.durationSeconds <= 31, `got ${res.body.durationSeconds}`);
  });

  await t.test('a session keeps its growth rings as numbers only', async () => {
    const s = await request(app).post('/api/sessions').set(g.auth).send({ presetName: 'focus' }).expect(201);
    db.prepare('UPDATE sessions SET started_at = ? WHERE id = ?').run(new Date(Date.now() - 125_000).toISOString(), s.body.sessionId);
    await request(app).patch(`/api/sessions/${s.body.sessionId}`).set(g.auth)
      .send({ durationSeconds: 120, rings: [{ depth: 1.234, signal: 0.5, note: 'dropped' }, { depth: 99, signal: -1 }, 'junk'] }).expect(200);
    const stats = await request(app).get('/api/sessions/stats').set(g.auth).expect(200);
    const mine = stats.body.recentSessions.find((x) => x.id === s.body.sessionId);
    assert.deepEqual(mine.rings, [{ depth: 1.23, signal: 0.5 }, { depth: 8, signal: 0 }, { depth: 0, signal: 0 }]);
    const raw = db.prepare('SELECT rings_json FROM sessions WHERE id = ?').get(s.body.sessionId).rings_json;
    assert.ok(!raw.includes('dropped'));
  });

  await t.test('a session keeps a compact trace, numbers only, for its owner', async () => {
    const s = await request(app).post('/api/sessions').set(g.auth).send({ presetName: 'relax' }).expect(201);
    db.prepare('UPDATE sessions SET started_at = ? WHERE id = ?').run(new Date(Date.now() - 65_000).toISOString(), s.body.sessionId);
    const trace = [[1, 0.31234, 1.234], [2, null, 1.5], [3, 'x', 99], 'junk', ...Array.from({ length: 700 }, (_, i) => [i + 4, 0.3, 1])];
    await request(app).patch(`/api/sessions/${s.body.sessionId}`).set(g.auth).send({ durationSeconds: 60, trace }).expect(200);
    const got = (await request(app).get(`/api/sessions/${s.body.sessionId}/trace`).set(g.auth).expect(200)).body.trace;
    assert.deepEqual(got.slice(0, 3), [[1, 0.312, 1.23], [2, null, 1.5], [3, null, 8]]);
    assert.ok(got.length <= 600);
    const other = await guest(app);
    await request(app).get(`/api/sessions/${s.body.sessionId}/trace`).set(other.auth).expect(404);
  });

  await t.test('an unfinished session is not counted', async () => {
    const before = (await request(app).get('/api/sessions/stats').set(g.auth)).body.totalSessions;
    await request(app).post('/api/sessions').set(g.auth).send({ presetName: 'sleep' }).expect(201);
    const after = (await request(app).get('/api/sessions/stats').set(g.auth)).body.totalSessions;
    assert.equal(after, before);
  });

  await t.test('another account cannot close my session', async () => {
    const other = await guest(app);
    const s = await request(app).post('/api/sessions').set(g.auth).send({ presetName: 'focus' }).expect(201);
    await request(app).patch(`/api/sessions/${s.body.sessionId}`).set(other.auth).send({ durationSeconds: 5 }).expect(404);
  });

  await t.test('unknown moods are refused', async () => {
    await request(app).post('/api/sessions').set(g.auth).send({ moodBefore: 'ecstatic' }).expect(400);
  });
});
