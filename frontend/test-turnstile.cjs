const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
process.env.ALLOWED_ORIGINS = 'https://game.example';
process.env.TURNSTILE_SECRET_KEY = 'test-only';
const { server, io, rooms } = require('../backend/server');

test('require Siteverify success, correct action and allowed hostname for entry', async t => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const host = connect(url, { transports: ['websocket'] });
  const guest = connect(url, { transports: ['websocket'] });
  t.after(() => { host.disconnect(); guest.disconnect(); io.close(); });
  const send = (client, event, data) => client.timeout(3000).emitWithAck(event, data);
  let result = { success: true, action: 'create', hostname: 'game.example' };
  t.mock.method(global, 'fetch', async (endpoint, { body }) => {
    assert.equal(endpoint, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(body.get('secret'), 'test-only');
    return Response.json(result);
  });
  assert.ok((await send(host, 'create', { name: 'A' })).error);
  assert.equal(rooms.size, 0);
  const { code } = await send(host, 'create', { name: 'A', turnstileToken: 'x'.repeat(1024) });
  assert.ok(code);
  const join = () => send(guest, 'join', { code, name: 'B', turnstileToken: 'token' });
  assert.ok((await join()).error);
  result = { success: true, action: 'join', hostname: 'wrong.example' };
  assert.ok((await join()).error);
  result = { success: false, action: 'join', hostname: 'game.example' };
  assert.ok((await join()).error);
  assert.equal(rooms.get(code).players.length, 1);
  result.success = true;
  assert.ok((await join()).ok);
  assert.equal(rooms.get(code).players.length, 2);
});
