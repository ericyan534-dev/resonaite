const test = require('node:test');
const assert = require('node:assert');
const { request, setup, guest, waitFor, AUDIO } = require('./helpers');

async function done(app, g, jobId) {
  return waitFor(async () => {
    const r = await request(app).get(`/api/generate/${jobId}`).set(g.auth);
    return ['completed', 'failed'].includes(r.body.status) ? r.body : null;
  });
}

test('generation within limits', async (t) => {
  const { app, provider, db } = await setup();
  const g = await guest(app);

  await t.test('one generation runs end to end into the library', async () => {
    const q = (await request(app).get('/api/generate/quota').set(g.auth)).body;
    assert.deepEqual([q.enabled, q.remainingToday], [true, 1]);
    const start = await request(app).post('/api/generate').set(g.auth).send({ prompt: 'warm piano for reading', enhance: true }).expect(202);
    const job = await done(app, g, start.body.jobId);
    assert.equal(job.status, 'completed', job.error);
    assert.equal(job.track.title, 'Moss and Glass');
    assert.equal(job.track.durationSeconds, 151.2);
    assert.equal(provider.lastInput.instrumental, true);
    assert.equal(provider.lastInput.model, 'V6_MINI');
    // The description is never stored.
    assert.equal(db.prepare('SELECT prompt FROM generation_jobs WHERE id = ?').get(start.body.jobId).prompt, '');
    const lib = (await request(app).get('/api/library').set(g.auth)).body.tracks;
    assert.ok(lib.some((x) => x.track.id === job.track.id));
  });

  await t.test('the generated audio streams through a signed URL with byte ranges', async () => {
    const track = (await request(app).get('/api/tracks?source=generated').set(g.auth)).body.tracks[0];
    const res = await request(app).get(track.streamUrl).set('Range', 'bytes=0-99').expect(206);
    assert.equal(res.headers['content-range'], `bytes 0-99/${AUDIO.length}`);
    await request(app).get(track.streamUrl.replace(/sig=[^&]+/, 'sig=forged')).expect(403);
    const other = await guest(app);
    const theirs = (await request(app).get('/api/tracks?source=generated').set(other.auth)).body.tracks;
    assert.equal(theirs.length, 0);
  });

  await t.test('the account quota stops a second generation', async () => {
    const res = await request(app).post('/api/generate').set(g.auth).send({ prompt: 'another one' }).expect(429);
    assert.equal(res.body.code, 'account_quota');
    assert.match(res.body.error, /used up/);
  });

  await t.test('a refusal before the provider accepts does not use the quota', async () => {
    const h = await guest(app);
    provider.createCode = 402;
    const start = await request(app).post('/api/generate').set(h.auth).send({ prompt: 'drone' }).expect(202);
    const job = await done(app, h, start.body.jobId);
    assert.equal(job.status, 'failed');
    assert.match(job.error, /did not count/);
    provider.createCode = 200;
    const q = (await request(app).get('/api/generate/quota').set(h.auth)).body;
    assert.equal(q.remainingToday, 1);
  });

  await t.test('the global daily cap stops everyone', async () => {
    // GEN_GLOBAL_DAY is 3 in tests: one used above, two more here.
    for (let i = 0; i < 2; i++) {
      const h = await guest(app);
      const s = await request(app).post('/api/generate').set(h.auth).send({ prompt: `piece ${i}` }).expect(202);
      await done(app, h, s.body.jobId);
    }
    const late = await guest(app);
    const res = await request(app).post('/api/generate').set(late.auth).send({ prompt: 'one more' }).expect(429);
    assert.equal(res.body.code, 'global_quota');
  });

  await t.test('descriptions are length-capped and required', async () => {
    const h = await guest(app);
    db.prepare('DELETE FROM generation_jobs').run();
    await request(app).post('/api/generate').set(h.auth).send({ prompt: '' }).expect(400);
    await request(app).post('/api/generate').set(h.auth).send({ prompt: 'x'.repeat(401) }).expect(400);
  });
});
