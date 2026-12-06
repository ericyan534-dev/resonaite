const test = require('node:test');
const assert = require('node:assert');
const { request, setup, guest } = require('./helpers');

test('accounts', async (t) => {
  const { app } = await setup();

  await t.test('one click makes a real guest account that can use the app', async () => {
    const g = await guest(app);
    assert.equal(g.user.isGuest, true);
    assert.equal(g.user.email, null);
    const me = await request(app).get('/api/auth/me').set(g.auth).expect(200);
    assert.equal(me.body.isGuest, true);
    assert.ok(me.body.createdAt);
    const tracks = await request(app).get('/api/tracks').set(g.auth).expect(200);
    assert.equal(tracks.body.tracks.length, 15);
  });

  await t.test('register validates input and refuses duplicates', async () => {
    await request(app).post('/api/auth/register').send({ email: 'bad', password: 'longenough' }).expect(400);
    await request(app).post('/api/auth/register').send({ email: 'a@b.co', password: 'short' }).expect(400);
    const ok = await request(app).post('/api/auth/register').send({ email: 'A@B.co', password: 'longenough' }).expect(201);
    assert.equal(ok.body.user.email, 'a@b.co');
    await request(app).post('/api/auth/register').send({ email: 'a@b.co', password: 'longenough' }).expect(409);
  });

  await t.test('login accepts the right password only', async () => {
    await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'wrongpass' }).expect(401);
    const res = await request(app).post('/api/auth/login').send({ email: 'a@b.co', password: 'longenough' }).expect(200);
    assert.ok(res.body.token);
  });

  await t.test('a guest account can be saved with an email and keeps its id', async () => {
    const g = await guest(app);
    const res = await request(app).post('/api/auth/claim').set(g.auth).send({ email: 'g@x.co', password: 'longenough' }).expect(200);
    assert.equal(res.body.user.id, g.user.id);
    assert.equal(res.body.user.isGuest, false);
    await request(app).post('/api/auth/login').send({ email: 'g@x.co', password: 'longenough' }).expect(200);
  });

  await t.test('guest accounts cannot be signed into with a password', async () => {
    const g = await guest(app);
    const { getDb } = require('../src/config/database');
    const row = getDb().prepare('SELECT email FROM users WHERE id = ?').get(g.user.id);
    await request(app).post('/api/auth/login').send({ email: row.email, password: 'anything-at-all' }).expect(401);
  });

  await t.test('a deleted account stops working', async () => {
    const g = await guest(app);
    await request(app).delete('/api/users/me').set(g.auth).expect(200);
    await request(app).get('/api/auth/me').set(g.auth).expect(401);
  });

  await t.test('requests without a token are refused', async () => {
    await request(app).get('/api/tracks').expect(401);
    await request(app).get('/api/library').expect(401);
  });
});
