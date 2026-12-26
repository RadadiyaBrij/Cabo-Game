// Run with node --test frontend/test-spectator.cjs after installing both apps.
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { io: connect } = require('socket.io-client');
const { server, io } = require('../backend/server');

test('an invited spectator reconnects and plays from the next deal', { timeout: 10000 }, async t => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const clients = [];
  t.after(() => {
    clients.forEach(s => s.disconnect());
    io.close();
  });
  function client() {
    const s = connect('http://127.0.0.1:' + server.address().port, { transports: ['websocket'] });
    clients.push(s);
    s.peeks = [];
    s.on('peek', card => s.peeks.push(card));
    s.on('state', state => { s.state = state; });
    return s;
  }
  async function send(s, event, data = {}) {
    const result = await s.timeout(2000).emitWithAck(event, data);
    assert.equal(result.ok, true, result.error);
    return result;
  }
  const a = client(), b = client(), c = client();
  const { code } = await send(a, 'create', { name: 'A', roundLimit: '3' });
  await send(b, 'join', { code, name: 'B' });
  const preview = await c.emitWithAck('preview', { code });
  assert.equal(preview.phase, 'lobby');
  assert.deepEqual(preview.players, [{ name: 'A', connected: true }, { name: 'B', connected: true }]);
  const playing = once(c, 'roomPreview');
  const animations = [];
  c.on('anim', ev => animations.push(ev));
  await send(a, 'start');
  assert.equal((await playing)[0].phase, 'playing');
  await send(a, 'act', { type: 'draw' });
  assert.match((await c.emitWithAck('join', { code, name: '  ' })).error, /name/);
  assert.equal(c.state, undefined);
  assert.deepEqual(animations, []);
  assert.deepEqual(c.peeks, []);
  assert.deepEqual(a.state.waiting, []);
  const live = await c.emitWithAck('preview', { code });
  assert.equal(live.phase, 'playing');
  assert.deepEqual(live.players, preview.players);
  assert.equal(live.turn, undefined);
  const announced = once(a, 'state');
  const joined = once(c, 'state');
  const { token } = await send(c, 'join', { code, name: 'C' });
  await Promise.all([joined, announced]);
  assert.equal(c.state.watching, true);
  assert.equal(c.state.turn.drawn, null);
  assert.equal(c.state.players.length, 2);
  assert.ok(c.state.players.every(p => p.cards.every(card => !card.rank)));
  assert.match((await c.emitWithAck('act', { type: 'match' })).error, /next round/);
  assert.equal(a.state.waiting[0].name, 'C');
  const left = new Promise(resolve => a.on('state', st => {
    if (!st.waiting.length) resolve();
  }));
  c.disconnect();
  await left;
  assert.equal(a.state.waiting.length, 0);
  const resumed = client();
  await send(resumed, 'resume', { code, token });
  for (const s of [a, b]) {
    if (s === b) await send(b, 'act', { type: 'draw' });
    const cardId = s.state.players.find(p => p.id === s.state.you).cards[0].id;
    await send(s, 'act', { type: 'replace', cardId });
    await send(s, 'act', { type: s === a ? 'callCabo' : 'endTurn' });
  }
  assert.equal(a.state.result.scores.length, 2);
  assert.equal(resumed.peeks.length, 0);
  const peek = new Promise(resolve => resumed.on('peek', () => {
    if (resumed.peeks.length === 2) resolve();
  }));
  await send(a, 'nextRound');
  await peek;
  assert.equal(resumed.state.round, 2);
  assert.equal(resumed.state.watching, false);
  assert.equal(resumed.state.waiting.length, 0);
  assert.equal(resumed.state.players.length, 3);
  const me = resumed.state.players.find(p => p.id === resumed.state.you);
  assert.equal(me.cards.length, 4);
  assert.equal(me.total, 0);
  assert.deepEqual(resumed.peeks.map(c => c.id), me.cards.slice(2).map(c => c.id));
});
