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
