'use strict';
/**
 * CABO online - multiplayer server (Express + Socket.IO)
 * All game state is held in memory, one object per room.
 */
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { isDeepStrictEqual } = require('node:util');
const { Server } = require('socket.io');

const fs = require('fs');

const app = express();
const server = http.createServer(app);
const allowedOrigins = new Set([
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean),
  process.env.FRONTEND_URL && process.env.FRONTEND_URL.trim().replace(/\/$/, ''),
  ...(process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173']),
].filter(Boolean));
const isAllowedOrigin = (origin) => !origin || allowedOrigins.has(origin.replace(/\/$/, ''));
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => callback(isAllowedOrigin(origin) ? null : new Error('Origin not allowed'), true),
  },
  allowRequest: (req, callback) => callback(null, isAllowedOrigin(req.headers.origin)),
  maxHttpBufferSize: 16 * 1024,
});

const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
const localDist = path.join(__dirname, 'dist');

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader("Content-Security-Policy", "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https: wss:; worker-src 'self' blob:");
  next();
});

app.get('/health', (_req, res) => res.send('ok'));

if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (_req, res) => res.sendFile(path.join(frontendDist, 'index.html')));
} else if (fs.existsSync(localDist)) {
  app.use(express.static(localDist));
  app.get('*', (_req, res) => res.sendFile(path.join(localDist, 'index.html')));
} else {
  app.get('/', (_req, res) => res.json({ name: 'CABO Online Backend API', status: 'running', ws: 'socket.io' }));
}

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 8;
const rooms = new Map();
const disconnectTimers = new Map();
const rateWindows = new Map();

function isRateLimited(key, maxEvents, windowMs) {
  const now = Date.now();
  const recent = (rateWindows.get(key) || []).filter((timestamp) => now - timestamp < windowMs);
  if (recent.length >= maxEvents) {
    rateWindows.set(key, recent);
    return true;
  }
  recent.push(now);
  rateWindows.set(key, recent);
  return false;
}

function clientAddress(socket) {
  // Use the transport peer address rather than a client supplied forwarding header.
  return socket.handshake.address || 'unknown';
}

/* ---------------------------- cards & helpers ---------------------------- */
const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const rid = (n = 8) => crypto.randomBytes(n).toString('hex');

function cardValue(rank, suit) {
  if (rank === 'A') return 1;
  if (rank === 'J') return 11;
  if (rank === 'Q') return 12;
  if (rank === 'K') return suit === 'H' || suit === 'D' ? -1 : 13;
  return parseInt(rank, 10);
}
function powerOf(rank) {
  if (rank === '7' || rank === '8') return 'own';
  if (rank === '9' || rank === '10') return 'other';
  if (rank === 'J') return 'jack';
  if (rank === 'Q') return 'queen';
  if (rank === 'K') return 'king';
  return null;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function makeDeck() {
  const d = [];
  for (const s of SUITS)
    for (const r of RANKS) d.push({ id: rid(12), rank: r, suit: s, value: cardValue(r, s) });
  return shuffle(d);
}
const cname = (c) => c.rank + SYM[c.suit];
const total = (p) => p.cards.reduce((s, c) => s + c.value, 0);

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do {
    c = Array.from({ length: 6 }, () => A[crypto.randomInt(A.length)]).join('');
  } while (rooms.has(c));
  return c;
}
function log(room, text) {
  room.logCount = (room.logCount || 0) + 1;
  room.log.push(text);
  if (room.log.length > 100) room.log.shift();
}
function findCard(room, id) {
  for (const p of room.players) {
    const i = p.cards.findIndex((c) => c.id === id);
    if (i >= 0) return { owner: p, idx: i, card: p.cards[i] };
  }
  return null;
}
function firstFreeCardSlot(player) {
  const occupied = new Set(player.cards.map((card) => card.slot).filter(Number.isInteger));
  let slot = 0;
  while (occupied.has(slot)) slot++;
  return slot;
}
function firstFreePenaltySlot(player) {
  const used = new Set(player.cards.filter((card) => card.penalty).map((card) => card.slot - 100));
  let slot = 0;
  while (used.has(slot)) slot++;
  return 100 + slot;
}
function swapCards(a, b) {
  const ca = a.card, cb = b.card;
  // Cards exchange hands, but the destination's position and penalty lane stay fixed.
  a.owner.cards[a.idx] = { ...cb, slot: ca.slot, penalty: ca.penalty };
  b.owner.cards[b.idx] = { ...ca, slot: cb.slot, penalty: cb.penalty };
}
function drawFromDeck(room) {
  if (room.deck.length === 0) {
    if (room.discard.length <= 1) return null;
    const top = room.discard.pop();
    room.deck = shuffle(room.discard.map(({ rank, suit, value }) => ({ id: rid(12), rank, suit, value })));
    room.discard = [top];
    log(room, 'The draw pile ran out - discard pile reshuffled.');
  }
  return room.deck.pop();
}
function peek(p, card) {
  if (p.socketId) io.to(p.socketId).emit('peek', card);
}

/* ------------------------------ room lifecycle --------------------------- */
const validLimit = value => typeof value === 'string' && /^(0|[1-9]\d{0,2})$/.test(value);

function newRoom(hostPlayer, roundLimit = 0) {
  const code = makeCode();
  const room = {
    code,
    hostId: hostPlayer.id,
    players: [hostPlayer],
    waiting: [],
    phase: 'lobby', // lobby | playing | over
    round: 0,
    roundLimit,
    history: [],
    deal: 0,
    deck: [],
    discard: [],
    turn: null,
    opp: null, // match opportunity {state:'open'|'claimed', value}
    pendingGive: null,
    caller: null,
    result: null,
    log: [],
    lastActive: Date.now(),
  };
  rooms.set(code, room);
  return room;
}
const members = room => [...room.players, ...room.waiting];
const cleanName = name => name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16);
function makePlayer(socket, name, room) {
  const taken = room ? members(room).map((p) => p.name) : [];
  let nm = cleanName(name);
  let base = nm, n = 2;
  while (taken.includes(nm)) nm = `${base} ${n++}`;
  return { id: rid(12), token: rid(16), name: nm, socketId: socket.id, connected: true, cards: [], total: 0, wins: 0 };
}
function bind(socket, room, p) {
  socket.data.needsSnapshot = true;
  if (socket.data.preview) {
    socket.leave(socket.data.preview);
    delete socket.data.preview;
  }
  socket.data.code = room.code;
  socket.data.pid = p.id;
  socket.join(room.code);
}
function ensureHost(room) {
  const host = room.players.find((p) => p.id === room.hostId);
  if (!host || !host.connected) {
    const next = room.players.find((p) => p.connected);
    if (next) room.hostId = next.id;
  }
}

function seatWaiting(room) {
  room.players.push(...room.waiting.filter(p => p.connected));
  room.waiting = room.waiting.filter(p => !p.connected);
  ensureHost(room);
}

function startRound(room) {
  if (room.phase !== 'playing') seatWaiting(room);
  room.players = room.players.filter((p) => p.connected);
  room.round++;
  room.deal++;
  room.deck = makeDeck();
  room.discard = [];
  room.opp = null;
  room.pendingGive = null;
  room.caller = null;
  room.result = null;
  room.initialPeekUntil = Date.now() + 10000;
  for (const p of room.players) {
    p.cards = [];
    for (let i = 0; i < 4; i++) p.cards.push({ ...room.deck.pop(), slot: i });
  }
  const first = room.players[(room.round - 1) % room.players.length];
  room.turn = { playerId: first.id, phase: 'draw', drawn: null, power: null, stage: 0 };
  room.phase = 'playing';
  log(room, `Round ${room.round} started. ${first.name} goes first. Memorise your two bottom cards (10s)!`);
  broadcast(room);
  // state first, then the private peeks of the two bottom cards
  for (const p of room.players) {
    peek(p, p.cards[2]);
    peek(p, p.cards[3]);
  }
}

function restartAfterDeparture(room) {
  if (!room.needsRedeal || room.players.some((p) => !p.connected)) return;
  room.needsRedeal = false;
  room.round--; // The interrupted deal never scored. Replay its round number.
  ensureHost(room);
  if (room.players.length >= 2) return startRound(room);
  returnToLobby(room);
}

function returnToLobby(room) {
  seatWaiting(room);
  if (!room.players.length) return closeRoom(room);
  room.phase = 'lobby';
  room.turn = room.pendingGive = room.opp = room.caller = room.result = null;
  room.deck = [];
  room.discard = [];
  room.initialPeekUntil = 0;
  for (const p of room.players) p.cards = [];
  broadcast(room);
}

function waitForRejoin(room, player) {
  log(room, `${player.name} is offline. Waiting up to 30 seconds for them to rejoin.`);
  ensureHost(room);
  broadcast(room);
  player.disconnectTimer = setTimeout(() => {
    if (rooms.get(room.code) !== room || player.connected || !room.players.includes(player)) return;
    room.players = room.players.filter((p) => p !== player);
    room.needsRedeal = true;
    log(room, `${player.name} timed out. The interrupted round will not count.`);
    if (room.players.some((p) => !p.connected)) broadcast(room);
    else restartAfterDeparture(room);
  }, 30000);
  player.disconnectTimer.unref();
}

function clearDisconnectTimer(playerId) {
  const timer = disconnectTimers.get(playerId);
  if (timer) {
    clearTimeout(timer);
    disconnectTimers.delete(playerId);
  }
}

function returnPlayerCardsToDeck(room, p) {
  if (p.cards && p.cards.length > 0) {
    for (const c of p.cards) {
      room.deck.push({ id: rid(12), rank: c.rank, suit: c.suit, value: c.value });
    }
    p.cards = [];
  }
  if (room.turn && room.turn.playerId === p.id && room.turn.drawn) {
    const d = room.turn.drawn;
    room.deck.push({ id: rid(12), rank: d.rank, suit: d.suit, value: d.value });
    room.turn.drawn = null;
  }
  if (room.deck.length > 1) shuffle(room.deck);
}

function advance(room) {
  const ps = room.players;
  if (ps.length === 0) return;
  const i = ps.findIndex((x) => x.id === room.turn?.playerId);
  const startIdx = i >= 0 ? i : 0;

  for (let step = 1; step <= ps.length; step++) {
    const candidate = ps[(startIdx + step) % ps.length];
    if (room.caller && candidate.id === room.caller) {
      endRound(room);
      return;
    }

    if (candidate.connected) {
      room.turn = { playerId: candidate.id, phase: 'draw', drawn: null, power: null, stage: 0 };
      return;
    }

    log(room, `${candidate.name} is offline — skipping their turn.`);
  }
}

function leaveMatch(room, p) {
  clearDisconnectTimer(p.id);
  if (room.waiting.includes(p)) {
    room.waiting = room.waiting.filter(x => x !== p);
    return false;
  }

  if (room.phase === 'lobby') {
    room.players = room.players.filter((x) => x.id !== p.id);
    log(room, `${p.name} left.`);
  } else {
    const wasTurn = room.phase === 'playing' && room.turn && room.turn.playerId === p.id;
    const wasCaller = room.caller === p.id;

    if (room.pendingGive && (room.pendingGive.from === p.id || room.pendingGive.to === p.id)) {
      room.pendingGive = null;
    }
    returnPlayerCardsToDeck(room, p);
    if (wasCaller) {
      room.caller = null;
    }

    if (room.phase === 'playing' && wasTurn && room.players.length - 1 >= 2) {
      advance(room);
    }

    room.players = room.players.filter((x) => x.id !== p.id);
    if (room.turn && room.turn.playerId === p.id) {
      room.turn = null;
    }
    log(room, `${p.name} left the match and was removed from the table.`);

    if (room.phase === 'playing' && room.players.length > 0 && room.players.length < 2) {
      log(room, 'Fewer than 2 players remain — round ended.');
      endRound(room);
    }
  }

  ensureHost(room);
  if (room.players.length === 0 || room.players.every((x) => !x.connected)) {
    for (const rem of room.players) clearDisconnectTimer(rem.id);
    if (room.waiting.some(x => x.connected)) {
      room.players = [];
      if (room.phase === 'playing') room.round--;
      returnToLobby(room);
      return true;
    }
    closeRoom(room);
    return true;
  }
  return false;
}

function endRound(room) {
  room.phase = 'over';
  room.turn = null;
  room.opp = null;
  room.pendingGive = null;
  const scores = room.players.map((p) => ({
    id: p.id,
    name: p.name,
    score: total(p),
    total: p.total + total(p),
    cards: p.cards.map((c) => ({ ...c }))
  }));
  const min = Math.min(...scores.map((s) => s.score));
  const winners = scores.filter((s) => s.score === min).map((s) => s.id);
  for (const p of room.players) {
    p.total += scores.find((s) => s.id === p.id).score;
    if (winners.includes(p.id)) p.wins++;
  }
  room.history.push({
    round: room.round,
    scores: scores.map(({ id, name, score }) => ({ id, name, score })),
    winners,
  });
  room.result = { scores, winners, min, history: room.history };
  log(room, `Round over! Winner${winners.length > 1 ? 's' : ''}: ${scores.filter((s) => winners.includes(s.id)).map((s) => s.name).join(', ')} (${min}).`);
  if (room.roundLimit && room.round >= room.roundLimit) finishMatch(room);
}

function finishMatch(room) {
  const { scores } = room.result;
  const best = Math.min(...scores.map(s => s.total));
  const leaders = scores.filter(s => s.total === best);
  room.result.final = { winners: leaders.map(s => s.id), min: best };
  log(room, `Match finished. Lowest total: ${leaders.map(s => s.name).join(', ')} (${best}).`);
}

/* ------------------------------ state for clients ------------------------ */
function publicState(room) {
  const over = room.phase === 'over';
  const t = room.turn;
  return {
    code: room.code,
    phase: room.phase,
    round: room.round,
    roundLimit: room.roundLimit,
    deal: room.deal,
    hostId: room.hostId,
    waiting: room.waiting.filter(p => p.connected).map(({ id, name }) => ({ id, name })),
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      total: p.total,
      wins: p.wins,
      score: over ? total(p) : null,
      cards: p.cards.map((c) => (over ? { ...c } : { id: c.id, slot: c.slot, penalty: Boolean(c.penalty) })),
    })),
    turn: t && {
      playerId: t.playerId,
      phase: t.phase,
      power: t.power,
      stage: t.stage,
      target: t.target,
      kOwn: t.kOwn,
      kOther: t.kOther,
      drawn: null,
      hasDrawn: !!t.drawn,
    },
    deckCount: room.deck.length,
    discardTop: room.discard.length ? { ...room.discard.at(-1) } : null,
    opp: room.opp ? { state: room.opp.state, value: room.opp.value } : null,
    pendingGive: room.pendingGive,
    caller: room.caller,
    result: room.result && { ...room.result },
    initialPeekUntil: room.initialPeekUntil || 0,
    log: room.log.slice(-40),
  };
}

function stateFor(room, viewer, shared = publicState(room)) {
  const turn = shared.turn?.playerId === viewer.id
    ? { ...shared.turn, drawn: room.turn.drawn } : shared.turn;
  return { ...shared, turn, you: viewer.id, watching: room.waiting.includes(viewer) };
}

// One redacted baseline per table. Private draws never enter this cache.
const baselines = new WeakMap();
function changesSince(previous, state, logCount) {
  const patch = {};
  const before = previous.state;
  for (const key of Object.keys(state)) {
    if (key === 'log' || key === 'players') continue;
    if (!isDeepStrictEqual(before[key], state[key])) patch[key] = state[key];
  }
  if (before.players.length !== state.players.length ||
      state.players.some((p, i) => before.players[i].id !== p.id)) {
    patch.players = state.players;
  } else {
    const changed = state.players.filter((p, i) => !isDeepStrictEqual(p, before.players[i]));
    if (changed.length) patch.changedPlayers = changed;
  }
  const added = logCount - previous.logCount;
  if (added) patch.newLog = state.log.slice(-added);
  return patch;
}
// Invite visitors see only the roster and round status, never table events.
function closeRoom(room) {
  const channel = 'preview:' + room.code;
  io.to(channel).emit('roomPreview', { error: 'This room has closed.' });
  io.in(channel).socketsLeave(channel);
  return rooms.delete(room.code);
}

function inviteSummary(room) {
  return {
    code: room.code,
    phase: room.phase,
    round: room.round,
    rematch: Boolean(room.result?.final || (room.roundLimit && room.round >= room.roundLimit)),
    full: members(room).length >= MAX_PLAYERS,
    players: room.players.map(({ name, connected }) => ({ name, connected })),
  };
}

function broadcast(room) {
  room.lastActive = Date.now();
  const channel = 'preview:' + room.code;
  if (io.sockets.adapter.rooms.has(channel)) {
    const summary = inviteSummary(room);
    const key = JSON.stringify(summary);
    if (room.previewKey !== key) io.to(channel).emit('roomPreview', summary);
    room.previewKey = key;
  } else {
    room.previewKey = null;
  }
  const shared = publicState(room);
  const previous = baselines.get(room);
  const logCount = room.logCount || 0;
  const patch = previous && changesSince(previous, shared, logCount);
  baselines.set(room, { state: shared, logCount });
  const changed = patch && Object.keys(patch).length;
  for (const p of members(room)) {
    const socket = io.sockets.sockets.get(p.socketId);
    if (!socket) continue;
    if (!patch || socket.data.needsSnapshot || socket.handshake.auth?.stateProtocol !== 1) {
      socket.data.needsSnapshot = false;
      socket.emit('state', stateFor(room, p, shared));
    } else if (changed) {
      const update = { ...patch, watching: room.waiting.includes(p) };
      if (patch.turn?.playerId === p.id) update.turn = { ...patch.turn, drawn: room.turn.drawn };
      socket.emit('statePatch', update);
    }
  }
}

// Broadcast a visible animation event to all players in the room.
// 'type' - the kind of action, 'actorId' - who did it, rest is payload (no private card data!).
function animBroadcast(room, payload) {
  io.to(room.code).emit('anim', payload);
}

/* ------------------------------ game actions ----------------------------- */
function penalty(room, p, why) {
  const c = drawFromDeck(room);
  if (c) p.cards.push({ ...c, slot: firstFreePenaltySlot(p), penalty: true });
  log(room, `${p.name} ${why} and takes a penalty card.`);
}

function handleMatch(room, p, m) {
  if (!room.opp) return 'Nothing to match right now';
  const f = findCard(room, m.cardId);
  if (!f) return 'Card not found';
  if (room.caller === p.id || f.owner.id === room.caller) return "The CABO player's cards are locked";

  if (room.opp.state === 'claimed') {
    penalty(room, p, 'tried to match after the opportunity was claimed');
    animBroadcast(room, { type: 'fumble', actorId: p.id, actorName: p.name, targetId: f.owner.id, cardIdx: f.idx, cardId: f.card.id });
    return null;
  }
  // All Kings match each other, even though red and black Kings score differently.
  const kingMatchesKing = f.card.rank === 'K' && (room.opp.value === -1 || room.opp.value === 13);
  if (f.card.value !== room.opp.value && !kingMatchesKing) {
    penalty(room, p, 'fumbled a match');
    animBroadcast(room, { type: 'fumble', actorId: p.id, actorName: p.name, targetId: f.owner.id, cardIdx: f.idx, cardId: f.card.id });
    return null;
  }
  // success
  const targetId = f.owner.id;
  const cardIdx = f.idx;
  f.owner.cards.splice(f.idx, 1);
  room.discard.push(f.card);
  animBroadcast(room, { type: 'match', actorId: p.id, actorName: p.name, targetId, cardIdx, cardId: f.card.id, cardLabel: cname(f.card) });
  room.opp.state = 'claimed';
  if (f.owner.id === p.id) {
    log(room, `🎯 ${p.name} successfully matched their own ${cname(f.card)} (value: ${f.card.value})!`);
  } else {
    log(room, `🎯 ${p.name} successfully matched ${f.owner.name}'s ${cname(f.card)} (value: ${f.card.value})!`);
    if (p.cards.length > 0) {
      room.pendingGive = { from: p.id, to: f.owner.id };
      log(room, `👉 ${p.name} must now give a compensation card from their hand to ${f.owner.name}.`);
    }
  }
  return null;
}

function handlePower(room, p, t, m) {
  const done = () => { t.phase = 'end'; t.power = null; t.stage = 0; t.target = null; t.kOwn = null; t.kOther = null; };
  if (m.skip) { log(room, `${p.name} skipped the power.`); done(); return null; }
  const own = (id) => { const f = findCard(room, id); return f && f.owner === p ? f : null; };
  const anyOther = (id) => { const f = findCard(room, id); return f && f.owner !== p ? f : null; };

  switch (t.power) {
    case 'own': {
      const f = own(m.own);
      if (!f) return 'Click one of your own cards';
      peek(p, f.card);
      log(room, `${p.name} looked at one of their own cards.`);
      animBroadcast(room, { type: 'peek_own', actorId: p.id, actorName: p.name, cardIdx: f.idx, cardId: f.card.id });
      done();
      return null;
    }
    case 'other': {
      const f = anyOther(m.other);
      if (!f) return "Click another player's card";
      peek(p, f.card);
      log(room, `${p.name} looked at one of ${f.owner.name}'s cards.`);
      // Only broadcast WHO peeked and WHOSE card — NOT the card value (stays private)
      animBroadcast(room, { type: 'peek_other', actorId: p.id, actorName: p.name, targetId: f.owner.id, targetName: f.owner.name, cardIdx: f.idx, cardId: f.card.id });
      done();
      return null;
    }
    case 'jack': {
      const a = own(m.own);
      if (!a) return 'Pick one of your own cards';
      const b = anyOther(m.other);
      if (!b) return "Pick another player's card";
      if (b.owner.id === room.caller) return "The CABO player's cards are locked from swapping";
      swapCards(a, b);
      log(room, `${p.name} blind-swapped a card with ${b.owner.name}.`);
      animBroadcast(room, {
        type: 'swap',
        actorId: p.id,
        actorName: p.name,
        targetId: b.owner.id,
        targetName: b.owner.name,
        ownIdx: a.idx,
        otherIdx: b.idx,
        ownCardId: a.owner.cards[a.idx].id,
        otherCardId: b.owner.cards[b.idx].id,
      });
      done();
      return null;
    }
    case 'queen': {
      if (t.stage === 0) {
        const f = anyOther(m.other);
        if (!f) return "Click another player's card to look at";
        peek(p, f.card);
        t.target = f.card.id;
        t.stage = 1;
        log(room, `${p.name} looked at one of ${f.owner.name}'s cards.`);
        animBroadcast(room, { type: 'peek_other', actorId: p.id, actorName: p.name, targetId: f.owner.id, targetName: f.owner.name, cardIdx: f.idx, cardId: f.card.id });
        return null;
      }
      if (m.swapOwn == null) { log(room, `${p.name} chose not to swap.`); done(); return null; }
      const a = own(m.swapOwn);
      if (!a) return 'Pick one of your own cards, or choose not to swap';
      const b = findCard(room, t.target);
      if (!b || b.owner === p) { done(); return 'That card is no longer available'; }
      if (b.owner.id === room.caller) {
        done();
        return "The CABO player's cards are locked from swapping";
      }
      swapCards(a, b);
      log(room, `${p.name} swapped a card with ${b.owner.name}.`);
      animBroadcast(room, {
        type: 'swap',
        actorId: p.id,
        actorName: p.name,
        targetId: b.owner.id,
        targetName: b.owner.name,
        ownIdx: a.idx,
        otherIdx: b.idx,
        ownCardId: a.owner.cards[a.idx].id,
        otherCardId: b.owner.cards[b.idx].id,
      });
      done();
      return null;
    }
    case 'king': {
      if (t.stage === 0) {
        const a = own(m.own), b = anyOther(m.other);
        if (!a || !b) return "Pick one of your cards and one of another player's cards";
        peek(p, a.card);
        peek(p, b.card);
        t.kOwn = a.card.id;
        t.kOther = b.card.id;
        t.stage = 1;
        log(room, `${p.name} looked at one of their cards and one of ${b.owner.name}'s.`);
        animBroadcast(room, {
          type: 'peek_both',
          actorId: p.id,
          actorName: p.name,
          targetId: b.owner.id,
          targetName: b.owner.name,
          ownIdx: a.idx,
          otherIdx: b.idx,
          ownCardId: a.card.id,
          otherCardId: b.card.id,
        });
        return null;
      }
      if (!m.swap) { log(room, `${p.name} chose not to swap.`); done(); return null; }
      const a = own(t.kOwn);
      const b = findCard(room, t.kOther);
      if (!a || !b || b.owner === p) { done(); return 'Those cards changed - no swap'; }
      if (b.owner.id === room.caller) {
        done();
        return "The CABO player's cards are locked from swapping";
      }
      swapCards(a, b);
      log(room, `${p.name} swapped a card with ${b.owner.name}.`);
      animBroadcast(room, {
        type: 'swap',
        actorId: p.id,
        actorName: p.name,
        targetId: b.owner.id,
        targetName: b.owner.name,
        ownIdx: a.idx,
        otherIdx: b.idx,
        ownCardId: a.owner.cards[a.idx].id,
        otherCardId: b.owner.cards[b.idx].id,
      });
      done();
      return null;
    }
  }
  done();
  return null;
}

function handleAct(room, p, m) {
  if (room.waiting.includes(p)) return 'You can play next round.';
  if (room.phase !== 'playing') return 'The round is not in progress';
  const t = room.turn;
  if (room.players.some((player) => !player.connected)) return 'Waiting for an offline player to rejoin';
  const mine = t.playerId === p.id;
  switch (m.type) {
    case 'draw': {
      if (!mine || t.phase !== 'draw') return 'You cannot draw now';
      if (room.pendingGive) return 'Waiting for a card to be given first';
      room.opp = null; // previous match window closes when the next player draws
      const c = drawFromDeck(room);
      if (!c) { log(room, 'No cards left to draw - turn skipped.'); t.phase = 'end'; return null; }
      t.drawn = c;
      t.phase = 'decide';
      log(room, `${p.name} drew a card.`);
      animBroadcast(room, { type: 'draw', actorId: p.id, actorName: p.name });
      return null;
    }
    case 'replace': {
      if (!mine || t.phase !== 'decide') return 'Not now';
      const f = findCard(room, m.cardId);
      if (!f || f.owner !== p) return 'Pick one of your own cards';
      const old = f.card;
      t.drawn.slot = old.slot;
      t.drawn.penalty = old.penalty;
      p.cards[f.idx] = t.drawn;
      room.discard.push(old);
      room.opp = { state: 'open', value: old.value };
      t.drawn = null;
      t.phase = 'end';
      log(room, `${p.name} put the drawn card in their hand and discarded ${cname(old)}.`);
      animBroadcast(room, { type: 'replace', actorId: p.id, actorName: p.name, cardIdx: f.idx, cardId: p.cards[f.idx].id });
      return null;
    }
    case 'discard': {
      if (!mine || t.phase !== 'decide') return 'Not now';
      const d = t.drawn;
      const pw = powerOf(d.rank);
      room.discard.push(d);
      room.opp = { state: 'open', value: d.value };
      t.drawn = null;
      animBroadcast(room, { type: 'discard', actorId: p.id, actorName: p.name });
      if (pw) {
        t.power = pw;
        t.stage = 0;
        t.phase = 'power_prompt';
        log(room, `${p.name} discarded ${cname(d)}. Special power is available!`);
      } else {
        t.power = null;
        t.stage = 0;
        t.phase = 'end';
        log(room, `${p.name} discarded ${cname(d)}.`);
      }
      return null;
    }
    case 'usePower': {
      if (!mine || t.phase !== 'power_prompt') return 'Not now';
      t.phase = 'power';
      log(room, `${p.name} activated the special power.`);
      return null;
    }
    case 'skipPower': {
      if (!mine || (t.phase !== 'power_prompt' && t.phase !== 'power')) return 'Not now';
      t.phase = 'end';
      t.power = null;
      t.stage = 0;
      log(room, `${p.name} skipped the special power.`);
      return null;
    }
    case 'power': {
      if (!mine || t.phase !== 'power') return 'No power to use now';
      return handlePower(room, p, t, m);
    }
    case 'endTurn': {
      if (room.pendingGive) return 'Waiting for a card to be given first';
      if (!mine || t.phase !== 'end') return 'Not now';
      advance(room);
      return null;
    }
    case 'callCabo': {
      if (!mine || t.phase !== 'end' || room.caller) return 'You cannot call CABO now';
      room.caller = p.id;
      log(room, `📣 ${p.name} called CABO! Their cards are locked - everyone else gets one last turn.`);
      advance(room);
      return null;
    }
    case 'match':
      return handleMatch(room, p, m);
    case 'give': {
      const g = room.pendingGive;
      if (!g || g.from !== p.id) return 'Nothing to give';
      const idx = p.cards.findIndex((c) => c.id === m.cardId);
      const target = room.players.find((x) => x.id === g.to);
      if (idx < 0 || !target) return 'Pick one of your own cards';
      const [givenCard] = p.cards.splice(idx, 1);
      target.cards.push({ ...givenCard, slot: firstFreeCardSlot(target) });
      room.pendingGive = null;
      log(room, `${p.name} gave a card to ${target.name}.`);
      animBroadcast(room, { type: 'give', actorId: p.id, actorName: p.name, targetId: target.id, cardIdx: idx, cardId: givenCard.id });
      return null;
    }
  }
  return 'Unknown action';
}

const PASS_TTL = 24 * 60 * 60 * 1000;
function signPass(secret, socket, payload) {
  const headers = socket.handshake.headers;
  return crypto.createHmac('sha256', secret)
    .update(JSON.stringify(['hushflip-entry-v1', headers.origin, headers['user-agent'], payload]))
    .digest('base64url');
}

function validPass(secret, socket, pass) {
  if (typeof pass !== 'string' || !/^\d{13}\.[\w-]{22}\.[\w-]{43}$/.test(pass)) return false;
  const [expires, nonce, signature] = pass.split('.');
  if (Number(expires) <= Date.now()) return false;
  const expected = signPass(secret, socket, expires + '.' + nonce);
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

// A remembered pass never renews itself. Only a fresh Siteverify success issues one.
async function verifyEntry(socket, action, { turnstileToken: token, entryPass }) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || validPass(secret, socket, entryPass)) return {};
  const failure = { error: 'Verification failed. Please try again.', verificationRequired: true };
  if (typeof token !== 'string' || !token.trim() || socket.data.verifying) return failure;
  socket.data.verifying = true;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return failure;
    const result = await response.json();
    const verified = result.success === true && result.action === action &&
      [...allowedOrigins].some(origin => {
        try { return new URL(origin).hostname === result.hostname; }
        catch { return false; }
      });
    if (!verified) return failure;
    const payload = (Date.now() + PASS_TTL) + '.' + crypto.randomBytes(16).toString('base64url');
    return { entryPass: payload + '.' + signPass(secret, socket, payload) };
  } catch {
    return failure;
  } finally {
    socket.data.verifying = false;
  }
}

/* -------------------------------- sockets -------------------------------- */
io.on('connection', (socket) => {
  // Only accept the game's flat payloads and Socket.IO acknowledgements.
  socket.use(([event, ...args], next) => {
    const ack = typeof args.at(-1) === 'function' ? args.pop() : null;
    const [data] = args;
    const reject = () => ack?.({ error: 'Invalid game request' });
    if (isRateLimited(socket.id + ':events', 100, 10000)) {
      ack?.({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    if (event === 'leave' && !args.length) return next();
    if (args.length !== 1 || !data || Object.getPrototypeOf(data) !== Object.prototype) return reject();
    const fields = Object.entries(data);
    if (fields.length > 8 || fields.some(([key, value]) =>
      key.length > 24 || (value !== null && typeof value !== 'boolean' &&
      (typeof value !== 'string' || value.length > (key === 'turnstileToken' && ['create', 'join'].includes(event) ? 2048 : 128))))) return reject();
    if (['create', 'join'].includes(event) && (typeof data.name !== 'string' || !cleanName(data.name))) {
      return ack?.({ error: 'Please enter your name.' });
    }
    if (['preview', 'join', 'resume'].includes(event) && typeof data.code !== 'string') return reject();
    if (event === 'resume' && (typeof data.token !== 'string' || !/^[a-f0-9]{32}$/.test(data.token))) return reject();
    if (event === 'act' && (typeof data.type !== 'string' ||
        ['skip', 'swap'].some(key => key in data && typeof data[key] !== 'boolean'))) return reject();
    next();
  });
  const getCtx = () => {
    const room = rooms.get(socket.data.code);
    const p = room && members(room).find((x) => x.id === socket.data.pid);
    return p && p.socketId === socket.id ? { room, p } : {};
  };

  socket.on('preview', ({ code }, cb = () => {}) => {
    if (getCtx().p) return cb({ error: 'Already seated in a room' });
    if (isRateLimited(clientAddress(socket) + ':preview', 24, 60000)) {
      return cb({ error: 'Too many invites opened. Please wait a minute.' });
    }
    const room = rooms.get(code.trim().toUpperCase());
    if (!room) return cb({ error: 'Room not found' });
    if (socket.data.preview) socket.leave(socket.data.preview);
    socket.data.preview = 'preview:' + room.code;
    socket.join(socket.data.preview);
    const summary = inviteSummary(room);
    room.previewKey = JSON.stringify(summary);
    cb(summary);
  });

  socket.on('create', async (d, cb = () => {}) => {
    const limit = d.roundLimit === undefined ? '0' : d.roundLimit;
    if (!validLimit(limit)) {
      return cb({ error: 'Choose 1 to 999 rounds or Unlimited.' });
    }
    if (getCtx().p) return cb({ error: 'Already seated in a room' });
    if (isRateLimited(`${clientAddress(socket)}:create`, 4, 60_000)) return cb({ error: 'Too many rooms created. Please wait a minute.' });
    const verification = await verifyEntry(socket, 'create', d);
    if (verification.error) return cb(verification);
    if (!socket.connected || getCtx().p) return cb({ error: 'Room session changed.' });
    const p = makePlayer(socket, d && d.name, null);
    const room = newRoom(p, Number(limit));
    bind(socket, room, p);
    log(room, `${p.name} created the room.`);
    cb({ ok: true, code: room.code, token: p.token, ...verification });
    broadcast(room);
  });

  socket.on('join', async (d, cb = () => {}) => {
    if (getCtx().p) return cb({ error: 'Already seated in a room' });
    const code = String((d && d.code) || '').toUpperCase().trim();
    if (isRateLimited(`${clientAddress(socket)}:join`, 12, 60_000)) return cb({ error: 'Too many join attempts. Please wait a minute.' });
    if (!/^[A-HJ-NP-Z]{6}$/.test(code)) return cb({ error: 'Room code must be 6 letters.' });
    const verification = await verifyEntry(socket, 'join', d);
    if (verification.error) return cb(verification);
    if (!socket.connected || getCtx().p) return cb({ error: 'Room session changed.' });
    const room = rooms.get(code);
    if (!room) return cb({ error: 'Room not found', ...verification });
    if (members(room).length >= MAX_PLAYERS) return cb({ error: `Room is full (max ${MAX_PLAYERS})`, ...verification });
    const p = makePlayer(socket, d.name, room);
    const watching = room.phase !== 'lobby';
    if (watching) room.waiting.push(p);
    else room.players.push(p);
    bind(socket, room, p);
    log(room, watching ? `${p.name} is watching.` : `${p.name} joined.`);
    cb({ ok: true, code, token: p.token, ...verification });
    broadcast(room);
  });

  socket.on('resume', (d, cb = () => {}) => {
    if (isRateLimited(`${clientAddress(socket)}:resume`, 12, 60_000)) return cb({ error: 'Too many resume attempts. Please wait a minute.' });
    if (getCtx().p) return cb({ error: 'Already seated in a room' });
    const room = rooms.get(String((d && d.code) || '').toUpperCase());
    const p = room && members(room).find((x) => x.token === (d && d.token));
    if (!p) return cb({ error: 'Session expired', reason: 'SESSION_EXPIRED' });
    if (p.connected && io.sockets.sockets.has(p.socketId)) return cb({ error: 'This seat is already open in another tab' });
    clearTimeout(p.disconnectTimer);
    clearDisconnectTimer(p.id);
    p.socketId = socket.id;
    p.connected = true;
    bind(socket, room, p);
    if (room.phase === 'lobby') seatWaiting(room);
    restartAfterDeparture(room);
    ensureHost(room);
    cb({ ok: true });
    broadcast(room);
  });

  socket.on('setRoundLimit', ({ roundLimit }, cb = () => {}) => {
    const { room, p } = getCtx();
    if (!room || room.hostId !== p.id || room.phase !== 'lobby') return cb({ error: 'Only the host can edit rounds before play.' });
    if (!validLimit(roundLimit) || (roundLimit !== '0' && Number(roundLimit) <= room.round)) {
      return cb({ error: `Choose ${room.round + 1} to 999 rounds or Unlimited.` });
    }
    if (room.roundLimit !== Number(roundLimit)) {
      if (isRateLimited(socket.id + ':rounds', 10, 10000)) return cb({ error: 'Please wait before changing rounds again.' });
      room.roundLimit = Number(roundLimit);
      broadcast(room);
    }
    cb({ ok: true });
  });

  socket.on('start', (_d, cb = () => {}) => {
    const { room, p } = getCtx();
    if (!room || room.hostId !== p.id) return cb({ error: 'Only the host can start' });
    if (room.phase !== 'lobby') return cb({ error: 'Already started' });
    if (room.players.filter((x) => x.connected).length < 2) return cb({ error: 'Need at least 2 players' });
    startRound(room);
    cb({ ok: true });
  });

  socket.on('nextRound', (_d, cb = () => {}) => {
    const { room, p } = getCtx();
    if (!room || room.hostId !== p.id || room.phase !== 'over') return cb({ error: 'Not now' });
    if (room.result?.final) return cb({ error: 'This match is finished.' });
    if (members(room).filter((x) => x.connected).length < 2) return cb({ error: 'Need at least 2 players' });
    startRound(room);
    cb({ ok: true });
  });

  socket.on('endMatch', (_d, cb = () => {}) => {
    const { room, p } = getCtx();
    if (!room || room.hostId !== p.id || room.phase !== 'over' || room.roundLimit || room.result?.final) {
      return cb({ error: 'Only the host can finish an unlimited match between rounds.' });
    }
    finishMatch(room);
    broadcast(room);
    cb({ ok: true });
  });

  socket.on('rematch', ({ roundLimit }, cb = () => {}) => {
    const { room, p } = getCtx();
    if (!room || room.hostId !== p.id || room.phase !== 'over' || !room.result?.final) {
      return cb({ error: 'Only the host can start a rematch after the match ends.' });
    }
    if (!validLimit(roundLimit)) return cb({ error: 'Choose 1 to 999 rounds or Unlimited.' });
    if (members(room).filter(x => x.connected).length < 2 || room.players.some(x => !x.connected)) {
      return cb({ error: 'At least two players are needed and everyone must be online.' });
    }
    room.roundLimit = Number(roundLimit);
    room.round = 0;
    room.history = [];
    room.log = [];
    baselines.delete(room);
    for (const player of room.players) {
      player.total = 0;
      player.wins = 0;
    }
    startRound(room);
    cb({ ok: true });
  });

  socket.on('act', (msg, cb = () => {}) => {
    if (isRateLimited(`${clientAddress(socket)}:act`, 80, 10_000)) return cb({ error: 'Too many actions. Please wait a moment.' });
    const { room, p } = getCtx();
    if (!room || !p) return cb({ error: 'Not in a room' });
    try {
      const err = handleAct(room, p, msg || {});
      broadcast(room);
      cb(err ? { error: err } : { ok: true });
    } catch (e) {
      console.error(e);
      cb({ error: 'Server error' });
    }
  });

  socket.on('leave', (cb) => {
    const { room, p } = getCtx();
    if (!room || !p) return;
    socket.leave(room.code);
    socket.data = {};
    const deleted = leaveMatch(room, p);
    if (!deleted) broadcast(room);
    if (typeof cb === 'function') cb();
  });

  socket.on('disconnect', () => {
    rateWindows.delete(socket.id + ':events');
    rateWindows.delete(socket.id + ':rounds');
    const { room, p } = getCtx();
    if (!room || !p || p.socketId !== socket.id) return;
    p.connected = false;
    p.socketId = null;
    if (room.waiting.includes(p)) {
      broadcast(room);
      const timer = setTimeout(() => {
        disconnectTimers.delete(p.id);
        room.waiting = room.waiting.filter(x => x !== p);
        if (rooms.get(room.code) === room) broadcast(room);
      }, 30000);
      timer.unref();
      disconnectTimers.set(p.id, timer);
      return;
    }
    if (room.phase === 'playing') {
      waitForRejoin(room, p);
      return;
    }
    ensureHost(room);
    broadcast(room);
    if (room.phase === 'lobby') {
      clearDisconnectTimer(p.id);
      const timer = setTimeout(() => {
        disconnectTimers.delete(p.id);
        if (!p.connected && room.phase === 'lobby') {
          room.players = room.players.filter((x) => x.id !== p.id);
          if (room.players.length === 0) closeRoom(room);
          else { ensureHost(room); broadcast(room); }
        }
      }, 30000);
      if (timer.unref) timer.unref();
      disconnectTimers.set(p.id, timer);
    }
  });
});

// remove abandoned rooms
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms)
    if (room.players.every((p) => !p.connected) && now - room.lastActive > 30 * 60 * 1000) closeRoom(room);
  for (const [key, timestamps] of rateWindows) {
    const recent = timestamps.filter((timestamp) => now - timestamp < 60_000);
    if (recent.length) rateWindows.set(key, recent);
    else rateWindows.delete(key);
  }
}, 10 * 60 * 1000);
if (cleanupInterval.unref) cleanupInterval.unref();

if (require.main === module) {
  server.listen(PORT, () => console.log(`CABO server running on port ${PORT}`));
}

module.exports = {
  app, server, io, rooms, newRoom, makePlayer, startRound, advance, endRound, broadcast, bind,
  handleAct, handleMatch, handlePower, cardValue, powerOf, total, makeDeck,
  drawFromDeck, swapCards, findCard, stateFor, penalty, leaveMatch
};
