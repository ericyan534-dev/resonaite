process.env.AUTH_PER_HOUR = '3';
const test = require('node:test');
const assert = require('node:assert');
const { request, setup } = require('./helpers');

test('per-address limit on sign-in attempts', async () => {
  const { app } = await setup();
  const codes = [];
  for (let i = 0; i < 5; i++) {
    const res = await request(app).post('/api/auth/login').send({ email: 'x@y.co', password: 'whatever1' });
    codes.push(res.status);
  }
  assert.deepEqual(codes, [401, 401, 401, 429, 429]);
});

test('edge guard refuses traffic that did not come through the Worker', async () => {
  const { app } = await setup({ edgeGuard: true, guard: { edgeSecret: 's3cret' } });
  await request(app).get('/api/status').expect(200);
  await request(app).get('/healthz').expect(200);
  await request(app).post('/api/auth/guest').expect(403);
  await request(app).post('/api/auth/guest').set('x-edge-secret', 'wrong').expect(403);
  await request(app).post('/api/auth/guest').set('x-edge-secret', 's3cret').set('x-client-ip', '1.2.3.4').expect(201);
});

test('kill switch answers 503 behind the edge', async () => {
  const { app } = await setup({ edgeGuard: true, guard: { edgeSecret: 's', killSwitch: true } });
  await request(app).post('/api/auth/guest').set('x-edge-secret', 's').expect(503);
});

test('bodies are capped', async () => {
  const { app } = await setup();
  const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send(JSON.stringify({ email: 'x'.repeat(70000) }));
  assert.equal(res.status, 413);
});
