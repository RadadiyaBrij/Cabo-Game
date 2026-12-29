import React, { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { applyRoomPatch } from './utils/roomState';
import Lobby, { RoundChoice } from './components/Lobby';
import EntryCheck from './components/EntryCheck';
import RoundTable from './components/RoundTable';
import InspectCardModal from './components/InspectCardModal';
import ActionBar from './components/ActionBar';
import RulesModal from './components/RulesModal';
import ManualButton from './components/ManualButton';
import ResultsModal from './components/ResultsModal';
import { sounds } from './utils/audio';
import { BookOpen, Volume2, VolumeX, LogOut, ChevronDown, ChevronUp, Zap, X, ArrowRight, Eye } from 'lucide-react';

const DEFAULT_SERVER =
  import.meta.env.VITE_BACKEND_URL ||
  (typeof window !== 'undefined'
    ? window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
      ? 'http://localhost:3000'
      : window.location.origin
    : 'http://localhost:3000');

function inviteCode() {
  return (new URLSearchParams(window.location.search).get('room') || '').trim().toUpperCase();
}

function clearInvite() {
  const url = new URL(window.location.href);
  url.searchParams.delete('room');
  window.history.replaceState(window.history.state, '', url);
}

function InvitePage({ preview, name, setName, pending, onJoin }) {
  const playing = preview.phase === 'playing';
  const lobby = preview.phase === 'lobby';
  return (
    <form className="glass-panel invite-card" onSubmit={e => { e.preventDefault(); onJoin(); }}>
      <span className="invite-label">Private invitation</span>
      <h1>Room <span>{preview.code}</span></h1>
      <section aria-live="polite">
        <h2>{playing ? 'Playing now' : 'At the table'}
          <span>{lobby ? 'Lobby' : preview.phase === 'over' ? 'Round complete' : `Round ${preview.round}`}</span>
        </h2>
        <ul>{preview.players.map(p => (
          <li key={p.name}>{p.name}{!p.connected && ' (offline)'}</li>
        ))}</ul>
        <p>{preview.full ? 'This room is full.' : lobby ? 'Join the room before the host starts the game.'
          : preview.rematch ? 'Join to watch and play in the rematch.'
          : playing ? 'Watch this round and play automatically in the next one.'
          : 'Join now to play in the next round.'}</p>
      </section>
      <div className="home-field">
        <label htmlFor="invite-name">Your name (required)</label>
        <input id="invite-name" className="home-input" required maxLength={16} autoComplete="nickname"
          placeholder="Enter your name" value={name} onChange={e => setName(e.target.value)} />
      </div>
      <button type="submit" className="home-btn-create" disabled={!name.trim() || pending || preview.full}>
        {pending ? 'Joining…' : 'Join room'} <ArrowRight size={18} />
      </button>
      <a href="/">Back to home</a>
    </form>
  );
}

function RematchButton({ socket, players, previousLimit }) {
  const dialog = useRef(null);
  const [limit, setLimit] = useState(String(previousLimit));
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const valid = /^(0|[1-9]\d{0,2})$/.test(limit);
  const ready = players.length >= 2 && players.every(p => p.connected);

  function start() {
    setPending(true);
    socket.timeout(8000).emit('rematch', { roundLimit: limit }, (err, res) => {
      setPending(false);
      if (err || res?.error) setError(res?.error || 'Connection lost. Please try again.');
    });
  }

  return (
    <>
      <button className="btn-primary" onClick={() => {
        setLimit(String(previousLimit));
        setError('');
        dialog.current.showModal();
      }}>Rematch</button>
      <dialog ref={dialog} className="leave-prompt rematch-dialog" aria-labelledby="rematch-title"
        onKeyDown={event => event.stopPropagation()}>
        <h2 id="rematch-title">Set up rematch</h2>
        <p>Same room and players. Scores and history reset when you start.</p>
        <RoundChoice value={limit} onChange={setLimit} min={1} valid={valid} />
        {!ready && <p role="status">At least two players are needed and everyone must be online.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="turn-banner-actions">
          <button className="btn-ghost" onClick={() => dialog.current.close()}>Cancel</button>
          <button className="btn-primary" disabled={!valid || !ready || pending} onClick={start}>Start rematch</button>
        </div>
      </dialog>
    </>
  );
}

function Leaderboard({ players, myId }) {
  const standings = [...players].sort((a, b) => a.total - b.total);
  return (
    <section className="standings" aria-label="Match leaderboard">
      <header>Leaderboard <span>Lowest total leads</span></header>
      <ol aria-live="polite">
        {standings.map(player => {
          const rank = standings.findIndex(p => p.total === player.total) + 1;
          const name = player.name + (player.id === myId ? ' (You)' : '');
          return (
            <li key={player.id} className={rank === 1 && standings.at(-1).total !== player.total ? 'leading' : ''}>
              <span className="standing-rank" aria-label={`Rank ${rank}`}>{rank}</span>
              <span className="standing-name" title={name}>{name}</span>
              <strong>{player.total} <small>pts</small></strong>
              <span className="standing-wins">{player.wins} {player.wins === 1 ? 'win' : 'wins'}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default function App() {
  const leaveDialog = useRef(null);
  const [socket, setSocket] = useState(null);
  const [roomState, setRoomState] = useState(null);
  const [playerName, setPlayerName] = useState(() => localStorage.getItem('cabo_name') || '');
  const [roomCodeInput, setRoomCodeInput] = useState(inviteCode);
  const [joiningInvite, setJoiningInvite] = useState(() => Boolean(inviteCode()));
  const [preview, setPreview] = useState(null);
  const [joinPending, setJoinPending] = useState(false);
  const [entryCheck, setEntryCheck] = useState(null);

  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('cabo_sound') !== 'false');
  const [knownCards, setKnownCards] = useState({});
  const [peekUntil, setPeekUntil] = useState({});
  const [selectedCards, setSelectedCards] = useState({ own: null, other: null });
  const [isReplacing, setIsReplacing] = useState(false);
  const [initialPeekDismissed, setInitialPeekDismissed] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [hideResults, setHideResults] = useState(false);
  const [showFullLog, setShowFullLog] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [matchMode, setMatchMode] = useState(false);
  const [animEvents, setAnimEvents] = useState([]); // [{id, type, actorId, actorName, ...}]
  const [now, setNow] = useState(Date.now());

  const toastTimerRef = useRef(null);
  const lastKeyRef = useRef('');
  const animIdRef = useRef(0);
  const roomStateRef = useRef(null);

  // Push an anim bubble and auto-remove it after 2s
  const pushAnim = (ev) => {
    const id = ++animIdRef.current;
    setAnimEvents((prev) => [...prev, { ...ev, id }]);
    setTimeout(() => {
      setAnimEvents((prev) => prev.filter((e) => e.id !== id));
    }, 2200);
  };

  // Periodic clock for countdowns
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  const showToast = (msg) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(null), 2600);
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    localStorage.setItem('cabo_sound', String(next));
    showToast(next ? '🔊 Sound enabled' : '🔇 Sound muted');
  };


  useEffect(() => {
    document.body.classList.toggle('home-body-felt', !roomState);
    return () => document.body.classList.remove('home-body-felt');
  }, [roomState]);

  // Connect socket
  useEffect(() => {
    const s = io(DEFAULT_SERVER, {
      autoConnect: false,
      auth: { stateProtocol: 1 },
      transports: ['polling', 'websocket'],
      reconnectionAttempts: 10,
    });

    const showPreview = res => {
      if (!inviteCode() || roomStateRef.current) return;
      setJoiningInvite(false);
      if (res.error) {
        s.disconnect();
        clearInvite();
        setPreview(null);
        showToast(res.error);
      } else if (res.code === inviteCode()) setPreview(res);
    };
    s.on('roomPreview', showPreview);
    s.on('connect', () => {
      const requestedRoom = inviteCode();
      let sess = null;
      try {
        const legacy = localStorage.getItem('cabo_sess');
        if (legacy && !sessionStorage.getItem('cabo_sess')) sessionStorage.setItem('cabo_sess', legacy);
        localStorage.removeItem('cabo_sess');
        sess = JSON.parse(sessionStorage.getItem('cabo_sess') || 'null');
      } catch {
        sessionStorage.removeItem('cabo_sess');
      }

      const previewInvite = () => s.emit('preview', { code: requestedRoom }, showPreview);

      // A different invite always wins over this tab's previous seat.
      if (requestedRoom && sess?.code !== requestedRoom) {
        roomStateRef.current = null;
        setRoomState(null);
        setRoomCodeInput(requestedRoom);
        sessionStorage.removeItem('cabo_sess');
        previewInvite();
      } else if (sess) {
        s.emit('resume', sess, (res) => {
          if (res?.error) {
            if (res.reason === 'SESSION_EXPIRED') {
              sessionStorage.removeItem('cabo_sess');
              if (requestedRoom) return previewInvite();
            }
            if (requestedRoom) clearInvite();
            setJoiningInvite(false);
            setRoomState(null);
            roomStateRef.current = null;
            s.disconnect();
            showToast(res.error);
          }
        });
      }
    });

    s.on('connect_error', () => {
      if (inviteCode()) showToast('Unable to reach the game server. Reconnecting…');
    });
    const onReconnectFailed = () => {
      setJoiningInvite(false);
      showToast('Could not connect. Reload to try again.');
    };
    s.io.on('reconnect_failed', onReconnectFailed);

    s.on('disconnect', reason => {
      if (reason === 'io client disconnect') return;
      setEntryCheck(null);
      setJoinPending(false);
      showToast('⚠️ Disconnected from server — reconnecting...');
    });

    const receiveState = st => {
      // Sound cues based on log changes
      if (st.log.length && st.log !== roomStateRef.current?.log) {
        const latest = st.log[st.log.length - 1];
        if (latest.includes('called CABO')) sounds.cabo();
        else if (
          latest.includes('discarded a matching') ||
          latest.includes('successfully matched') ||
          latest.includes('matched and discarded')
        )
          sounds.match();
        else if (latest.includes('takes a penalty card') || latest.includes('fumbled')) sounds.penalty();
        else if (latest.includes('drew a card')) sounds.draw();
      }

      // New round detection
      if (st.code !== roomStateRef.current?.code || st.deal !== roomStateRef.current?.deal) {
        setInitialPeekDismissed(false);
        setKnownCards({});
        setPeekUntil({});
        setIsReplacing(false);
        setMatchMode(false);
        setSelectedCards({ own: null, other: null });
      }

      if (roomState && roomState.phase !== 'over' && st.phase === 'over') {
        sounds.win();
      }

      if (st.phase !== 'playing') {
        setMatchMode(false);
      }

      if (st.result?.final && !roomStateRef.current?.result?.final) setHideResults(false);
      roomStateRef.current = st;
      setPreview(null);
      setJoiningInvite(false);
      setRoomState(st);

      // If drawn card in decide phase, remember it for the current turn
      const t = st.turn;
      if (t?.drawn && t.playerId === st.you) {
        setKnownCards((k) => ({ ...k, [t.drawn.id]: t.drawn }));
      }

      // Reset selection when turn phase changes
      const prevKey = lastKeyRef.current;
      const key = t ? `${t.playerId}|${t.phase}|${t.stage}|${t.power}` : '';
      if (key !== prevKey) {
        lastKeyRef.current = key;
        setSelectedCards({ own: null, other: null });
        setIsReplacing(false);
        if (prevKey.endsWith('|king') && !key.endsWith('|king')) {
          setPeekUntil({});
        }
      }

      if (st.phase !== 'over') setHideResults(false);
    };
    s.on('state', receiveState);
    s.on('statePatch', patch => {
      if (roomStateRef.current) receiveState(applyRoomPatch(roomStateRef.current, patch));
    });

    // Peeks (initial 2 bottom cards or 7/8/9/10/Q/K powers)
    s.on('peek', (card) => {
      sounds.peek();
      setKnownCards((k) => ({ ...k, [card.id]: card }));
      const curTurn = roomStateRef.current?.turn;
      if (curTurn?.phase === 'power' && curTurn?.power === 'king') {
        // King power reveals both cards directly in-place on the table; do not open modal.
        return;
      }
      // Peek displays for 5 seconds (or until initialPeekUntil if in start window)
      const currentInitialPeek = roomStateRef.current?.initialPeekUntil || 0;
      const until = currentInitialPeek > Date.now() ? currentInitialPeek : Date.now() + 5000;
      setPeekUntil((p) => ({ ...p, [card.id]: until }));
    });

    // Visible action animations (draw, replace, peek, swap) — no private card info!
    s.on('anim', (ev) => {
      const id = ++animIdRef.current;
      setAnimEvents((prev) => [...prev, { ...ev, id }]);
      setTimeout(() => {
        setAnimEvents((prev) => prev.filter((e) => e.id !== id));
      }, 2200);
      // Also play matching sounds
      if (ev.type === 'draw') sounds.draw();
      if (ev.type === 'swap') sounds.match();
      if (ev.type === 'peek_own' || ev.type === 'peek_other' || ev.type === 'peek_both') sounds.peek();
    });

    setSocket(s);
    if (inviteCode() || sessionStorage.getItem('cabo_sess') || localStorage.getItem('cabo_sess')) s.connect();

    return () => {
      s.io.off('reconnect_failed', onReconnectFailed);
      s.removeAllListeners();
      s.disconnect();
    };
  }, []);

  // Initial memorization timer
  const initialPeekUntil = roomState?.initialPeekUntil || 0;
  const initialPeekSecondsLeft =
    !initialPeekDismissed && initialPeekUntil > now
      ? Math.max(0, Math.ceil((initialPeekUntil - now) / 1000))
      : 0;

  // Bottom 2 cards visible during initial memorization window
  useEffect(() => {
    if (initialPeekSecondsLeft > 0 && roomState?.you) {
      const me = roomState.players.find((p) => p.id === roomState.you);
      if (me && me.cards.length >= 4) {
        const c2 = me.cards[2]?.id;
        const c3 = me.cards[3]?.id;
        if (c2 && c3) {
          setPeekUntil((p) => ({
            ...p,
            [c2]: initialPeekUntil,
            [c3]: initialPeekUntil,
          }));
        }
      }
    }
  }, [initialPeekSecondsLeft, initialPeekUntil, roomState?.you]);

  // Keyboard hotkeys
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (leaveDialog.current?.open) return;
      if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === 'r') setShowRules((r) => !r);
      if (k === 's') toggleSound();
      if (k === 'm' && roomStateRef.current?.phase === 'playing' && !roomStateRef.current.watching) setMatchMode((m) => !m);
      if (e.key === 'Escape') setMatchMode(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [soundEnabled]);

  // Action dispatcher
  const handleAct = (type, data = {}) => {
    if (!socket) return;
    socket.emit('act', { type, ...data }, (res) => {
      if (res?.error) showToast(res.error);
    });
  };

  const enterRoom = (action, data) => {
    if (joinPending || entryCheck || preview?.full) return;
    if (!socket) return;
    const name = playerName.trim();
    if (!name) return showToast('Please enter your name first');
    if (action === 'join' && !/^[A-HJ-NP-Z]{6}$/.test(data.code)) return showToast('Please enter a valid 6-letter room code');
    const passKey = 'hushflip_entry_pass';
    const challenge = () => setEntryCheck({ action, submit: token => submit({ turnstileToken: token }), cancel: message => {
      setEntryCheck(null);
      if (message) showToast(message);
    } });
    const submit = credentials => {
      setEntryCheck(null);
      setJoinPending(true);
      if (!socket.connected) socket.connect();
      socket.timeout(60000).emit(action, { name, ...data, ...credentials }, (err, res) => {
        setJoinPending(false);
        if ((err || !res?.ok) && !inviteCode() && !roomStateRef.current) socket.disconnect();
        if (res?.verificationRequired && credentials.entryPass) {
          localStorage.removeItem(passKey);
          return challenge();
        }
        if (res?.entryPass) localStorage.setItem(passKey, res.entryPass);
        if (err || !res?.ok) return showToast(res?.error || 'Connection timed out. Please try again.');
        localStorage.setItem('cabo_name', name);
        sessionStorage.setItem('cabo_sess', JSON.stringify({ code: res.code, token: res.token }));
      });
    };
    if (!import.meta.env.VITE_TURNSTILE_SITE_KEY) return submit({});
    const entryPass = localStorage.getItem(passKey);
    if (entryPass && entryPass.length <= 128 && Number(entryPass.split('.')[0]) > Date.now()) {
      return submit({ entryPass });
    }
    localStorage.removeItem(passKey);
    challenge();
  };
  const handleCreateRoom = roundLimit => enterRoom('create', { roundLimit });
  const handleJoinRoom = () => enterRoom('join', { code: roomCodeInput.trim().toUpperCase() });

  const handleStartGame = () => {
    socket.emit('start', {}, (res) => {
      if (res?.error) showToast(res.error);
    });
  };

  const matchCommand = (event, data = {}) => {
    socket.emit(event, data, (res) => {
      if (res?.error) showToast(res.error);
    });
  };

  const handleLeaveRoom = () => {
    leaveDialog.current?.showModal();
  };

  const confirmLeave = () => {
    leaveDialog.current.close();
    setJoinPending(true);
    socket.timeout(3000).emit('leave', () => {
      socket.disconnect();
      setJoinPending(false);
      roomStateRef.current = null;
      setRoomState(null);
    });
    clearInvite();
    setRoomCodeInput('');
    sessionStorage.removeItem('cabo_sess');
  };

  const leavePrompt = (
    <dialog ref={leaveDialog} className="leave-prompt" aria-labelledby="leave-title">
      <LogOut size={24} aria-hidden="true" />
      <h2 id="leave-title">Leave room {roomState?.code}?</h2>
      <p>Your seat will be released.</p>
      <div className="turn-banner-actions">
        <button className="btn-primary" onClick={() => leaveDialog.current.close()}>Stay</button>
        <button className="btn-danger" onClick={confirmLeave}>Leave room</button>
      </div>
    </dialog>
  );

  // Card click handling
  const handleCardClick = (ownerId, cardId) => {
    if (!roomState || roomState.phase !== 'playing') return;
    const meId = roomState.you;
    const t = roomState.turn;
    const isMyTurn = t?.playerId === meId;

    // MATCH DISCARD MODE: When active, clicking ANY card (mine or others) immediately discards it for a match attempt!
    // Cannot cancel after clicking!
    if (matchMode) {
      setMatchMode(false); // Immediate resolution, cannot cancel now
      if (ownerId === roomState.caller && ownerId !== meId) {
        showToast("The CABO player's cards are locked from interference");
        return;
      }
      socket?.emit('act', { type: 'match', cardId }, (res) => {
        if (res?.error) showToast(res.error);
      });
      return;
    }

    // 1. Give compensation card (Rule 6.D)
    if (roomState.pendingGive && roomState.pendingGive.from === meId) {
      if (ownerId === meId) handleAct('give', { cardId });
      else showToast('Click one of YOUR cards to give as compensation');
      return;
    }

    // 2. Replacing card during decide phase
    if (isReplacing && isMyTurn && t?.phase === 'decide') {
      if (ownerId === meId) {
        setIsReplacing(false);
        handleAct('replace', { cardId });
      } else {
        showToast('Click one of YOUR cards to replace with the drawn card');
      }
      return;
    }

    // 3. Power phase target selection
    if (isMyTurn && t?.phase === 'power') {
      const mine = ownerId === meId;
      const isTargetCabo = ownerId === roomState.caller;

      if (t.power === 'jack') {
        if (isTargetCabo && !mine) {
          showToast("The CABO player's cards are locked from swapping");
          return;
        }
        const slot = mine ? 'own' : 'other';
        setSelectedCards((s) => ({ ...s, [slot]: s[slot] === cardId ? null : cardId }));
        sounds.card();
        return;
      }

      if (t.power === 'own') {
        if (mine) handleAct('power', { own: cardId });
        else showToast('Pick one of your own cards to peek at');
        return;
      }

      if (t.power === 'other') {
        if (!mine) handleAct('power', { other: cardId });
        else showToast("Pick another player's card to peek at");
        return;
      }

      if (t.power === 'queen') {
        if (t.stage === 0) {
          if (!mine) handleAct('power', { other: cardId });
          else showToast("Pick an opponent's card to peek at");
        } else {
          if (isTargetCabo && !mine) {
            showToast("The CABO player's cards are locked from swapping");
            return;
          }
          if (mine) handleAct('power', { swapOwn: cardId });
          else showToast('Pick one of YOUR cards to swap with, or click Keep Hand');
        }
        return;
      }

      if (t.power === 'king') {
        if (t.stage === 0) {
          const slot = mine ? 'own' : 'other';
          setSelectedCards((s) => ({ ...s, [slot]: s[slot] === cardId ? null : cardId }));
          sounds.card();
        }
        return;
      }
    }

    // Normal click outside match mode and outside active prompt:
    showToast('Click "Match Discard" below (or press M) to match a card');
  };

  // Drag and Drop card swapping for Jack, Queen, and King
  const handleDropCard = (fromCardId, toCardId, toOwnerId) => {
    if (!roomState || roomState.phase !== 'playing') return;
    const t = roomState.turn;
    const isMyTurn = t?.playerId === roomState.you;

    if (!isMyTurn || t?.phase !== 'power') return;

    if (toOwnerId === roomState.caller) {
      showToast("The CABO player's cards are locked from swapping");
      return;
    }

    if (t.power === 'jack') {
      handleAct('power', { own: fromCardId, other: toCardId });
      return;
    }

    if (t.power === 'queen' && t.stage === 1) {
      handleAct('power', { swapOwn: fromCardId });
      return;
    }

    if (t.power === 'king' && t.stage === 1) {
      handleAct('power', { swap: true });
      return;
    }
  };

  // Render home page (Create/Join) or active room lobby
  if (!roomState || roomState.phase === 'lobby') {
    const isHomePage = !roomState;
    return (
      <div className={isHomePage ? 'home-stage' : 'cabo-app'}>
        {leavePrompt}
        {toastMsg && (
          <div className="toast-container" role="status">
            <div className="toast-msg"><span aria-hidden="true">&#9830;</span><span>{toastMsg}</span></div>
          </div>
        )}
        {entryCheck && <EntryCheck request={entryCheck} />}
        {joiningInvite || preview ? (
          <main className="invite-entry">
            {preview ? <InvitePage preview={preview} name={playerName} setName={setPlayerName}
              pending={joinPending} onJoin={handleJoinRoom} />
              : <div className="glass-panel" role="status">Opening room {roomCodeInput}…</div>}
          </main>
        ) : <Lobby
          key={roomState ? roomState.code + roomState.hostId : 'home'}
          onSaveRounds={roundLimit => matchCommand('setRoundLimit', { roundLimit })}
          roomState={roomState}
          playerName={playerName}
          setPlayerName={setPlayerName}
          roomCodeInput={roomCodeInput}
          setRoomCodeInput={setRoomCodeInput}
          soundEnabled={soundEnabled}
          onToggleSound={toggleSound}
          onOpenRules={() => setShowRules(true)}
          onCreateRoom={handleCreateRoom}
          entryPending={joinPending}
          onJoinRoom={handleJoinRoom}
          onStartGame={handleStartGame}
          onLeaveRoom={handleLeaveRoom}
        />}
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </div>
    );
  }

  // Active game play
  const { watching, waiting = [] } = roomState;
  const matchActions = roomState.phase === 'over' && roomState.hostId === roomState.you && (
    <>
      {!roomState.result.final && (
        <button className="btn-primary" onClick={() => matchCommand('nextRound')}>Next Round <ArrowRight size={16} /></button>
      )}
      {!roomState.roundLimit && !roomState.result.final && (
        <button className="btn-ghost" onClick={() => matchCommand('endMatch')}>End Match</button>
      )}
      {roomState.result.final && (
        <RematchButton socket={socket} players={[...roomState.players, ...waiting.map(p => ({ ...p, connected: true }))]} previousLimit={roomState.roundLimit} />
      )}
    </>
  );
  const nextDeal = roomState.result?.final || (roomState.roundLimit && roomState.round >= roomState.roundLimit)
    ? 'the rematch' : `round ${roomState.round + 1}`;
  const waitingNotice = waiting.length > 0 && (
    <div className="watching-strip" role="status">
      <Eye size={18} aria-hidden="true" />
      <strong>Watching</strong>
      <span>{waiting.map(p => p.id === roomState.you ? 'You' : p.name).join(', ')}</span>
      <span>{watching ? 'You’ll join automatically when' : 'Waiting to play when'} {nextDeal} starts.</span>
    </div>
  );
  const caboCaller = roomState.players.find((p) => p.id === roomState.caller);
  const isMyTurn = roomState.turn?.playerId === roomState.you;
  const isSwapPowerActive =
    isMyTurn &&
    roomState.turn?.phase === 'power' &&
    (roomState.turn?.power === 'jack' ||
      (roomState.turn?.power === 'queen' && roomState.turn?.stage === 1) ||
      (roomState.turn?.power === 'king' && roomState.turn?.stage === 1));

  // Determine if a card is currently held or inspected
  let heldCard = null;
  let heldCards = null;
  let heldLabel = '';
  let heldSeconds = null;
  let onPutDownHeld = null;

  if (initialPeekSecondsLeft > 0 && roomState) {
    const me = roomState.players.find((p) => p.id === roomState.you);
    if (me && me.cards.length >= 4) {
      const c2Id = me.cards[2]?.id;
      const c3Id = me.cards[3]?.id;
      const c2 = c2Id ? knownCards[c2Id] : null;
      const c3 = c3Id ? knownCards[c3Id] : null;
      const list = [c2, c3].filter(Boolean);
      if (list.length > 0) {
        heldCards = list;
        heldLabel = 'MEMORIZE YOUR TWO BOTTOM CARDS';
        heldSeconds = initialPeekSecondsLeft;
        onPutDownHeld = () => {
          setInitialPeekDismissed(true);
          setPeekUntil({});
        };
      }
    }
  } else if (isMyTurn && roomState.turn?.phase === 'decide' && roomState.turn?.drawn) {
    heldCard = roomState.turn.drawn;
    heldLabel = '🎴 Drawn Card';
  } else if (!(isMyTurn && roomState.turn?.phase === 'power' && roomState.turn?.power === 'king')) {
    const activePeekIds = Object.keys(peekUntil).filter(
      (cid) => (peekUntil[cid] || 0) > now && knownCards[cid]
    );
    if (activePeekIds.length > 0 && !isReplacing) {
      const peekCardId = activePeekIds[0];
      heldCard = knownCards[peekCardId];
      heldLabel = '👀 Secret Peek';
      heldSeconds = Math.max(0, Math.ceil(((peekUntil[peekCardId] || 0) - now) / 1000));
      onPutDownHeld = () => setPeekUntil((p) => ({ ...p, [peekCardId]: 0 }));
    }
  }

  return (
    <div className="cabo-app">
      {/* Toast (only for warnings/disconnections/info) */}
      {leavePrompt}
      {toastMsg && (
        <div className="toast-container" role="status">
          <div className="toast-msg"><span aria-hidden="true">&#9830;</span><span>{toastMsg}</span></div>
        </div>
      )}

      {/* Game Header */}
      <div
        className="glass-panel"
        style={{
          padding: '10px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        <div>
          <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '20px', color: '#faf5e8', letterSpacing: '0.03em' }}>Room <span style={{ color: '#EDC967' }}>{roomState.code}</span></strong>
          <span className="round-counter">Round {roomState.round} {roomState.roundLimit || roomState.result?.final ? `of ${roomState.roundLimit || roomState.round}` : '· Unlimited'}</span>
        </div>

        <Leaderboard players={roomState.players} myId={roomState.you} />

        {/* Utility buttons */}
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button className="btn-ghost" onClick={() => setShowRules(true)} title="Rules">
            <BookOpen size={16} /> Rules
          </button>
          <ManualButton />
          <button className="btn-ghost" onClick={toggleSound} title="Sound">
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          {roomState.phase === 'over' && hideResults && (
            <button className="btn-ghost" onClick={() => setHideResults(false)}>Scoreboard</button>
          )}
          {hideResults && matchActions}
          <button className="btn-ghost" onClick={handleLeaveRoom} title="Leave Game">
            <LogOut size={16} /> Leave
          </button>
        </div>
        {waitingNotice}
      </div>

      {/* Active Match Mode Sticky Banner */}
      {matchMode && (
        <div
          className="glass-panel"
          style={{
            position: 'sticky',
            top: '10px',
            zIndex: 50,
            background: 'linear-gradient(90deg, #b91c1c, #991b1b)',
            border: '2px solid #ef4444',
            padding: '12px 18px',
            borderRadius: '14px',
            textAlign: 'center',
            boxShadow: '0 8px 30px rgba(239, 68, 68, 0.6)',
            marginBottom: '14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '15px', fontWeight: 800 }}>
            <Zap size={22} />
            <span>⚡ MATCH MODE ACTIVE: Click ANY card (yours or opponent's) to match the discard pile!</span>
          </div>
          <button
            className="btn-ghost"
            style={{ background: '#FFF8EE', color: '#0E1620', borderColor: '#F7EF8A', fontWeight: 700 }}
            onClick={() => setMatchMode(false)}
          >
            <X size={16} /> Cancel Match (Esc)
          </button>
        </div>
      )}

      {/* Round Felt Poker Table with Real-time Highlights */}
      <RoundTable
        players={roomState.players}
        myId={roomState.you}
        callerId={roomState.caller}
        turn={roomState.turn}
        isMyTurn={isMyTurn}
        deckCount={roomState.deckCount}
        discardTop={roomState.discardTop}
        opp={roomState.opp}
        pendingGive={roomState.pendingGive}
        knownCards={knownCards}
        peekUntil={peekUntil}
        selectedCards={selectedCards}
        isSwapPowerActive={isSwapPowerActive}
        matchMode={matchMode}
        animEvents={animEvents}
        initialPeekSecondsLeft={initialPeekSecondsLeft}
        now={now}
        onCardClick={watching ? undefined : handleCardClick}
        onDropCard={handleDropCard}
        onDragCard={(cardId) => setSelectedCards((s) => ({ ...s, own: cardId }))}
        onDrawClick={watching ? undefined : () => {
          if (isMyTurn && roomState.turn?.phase === 'draw') {
            handleAct('draw');
          } else {
            showToast(isMyTurn ? 'Complete current step' : 'Not your turn to draw');
          }
        }}
        onToggleMatch={() => setMatchMode((m) => !m)}
      />

      {/* Floating Card Inspection (Photo 2 card inspection with Roboto Condensed & Dual-card view) */}
      <InspectCardModal
        card={heldCard}
        cards={heldCards}
        label={heldLabel}
        secondsLeft={heldSeconds}
        onPutDown={onPutDownHeld}
        isDrawnCard={Boolean(isMyTurn && roomState.turn?.phase === 'decide' && roomState.turn?.drawn)}
        isReplacing={isReplacing}
        onStartReplace={() => setIsReplacing(true)}
        onCancelReplace={() => setIsReplacing(false)}
        onDiscardDrawn={() => handleAct('discard')}
      />

      {/* Action Guidance & Turn Decision Bar */}
      {!watching && <ActionBar
        turn={roomState.turn}
        isMyTurn={isMyTurn}
        pendingGive={roomState.pendingGive}
        players={roomState.players}
        caboCallerId={roomState.caller}
        selectedCards={selectedCards}
        isReplacing={isReplacing}
        setIsReplacing={setIsReplacing}
        initialPeekSecondsLeft={initialPeekSecondsLeft}
        onDismissInitialPeek={() => {
          setInitialPeekDismissed(true);
          setPeekUntil({});
        }}
        onAct={handleAct}
      />}

      <aside className="glass-panel game-activity" aria-label="Game log">
        <header>
          <strong>{showFullLog ? 'Game log' : 'Recent moves'}</strong>
          <button
            aria-expanded={showFullLog}
            aria-controls="game-events"
            onClick={() => setShowFullLog(!showFullLog)}
          >
            {showFullLog ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {showFullLog ? 'Show Less' : 'Full Log'}
          </button>
        </header>
        <ol id="game-events" key={String(showFullLog)}>
          {roomState.log.slice(showFullLog ? 0 : -3).reverse().map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      </aside>

      {/* End of Round Results Modal */}
      {roomState.phase === 'over' && !hideResults && (
        <ResultsModal
          result={roomState.result}
          rounds={roomState.round}
          hostId={roomState.hostId}
          myId={roomState.you}
          matchActions={matchActions}
          waitingNotice={waitingNotice}
          onClose={() => setHideResults(true)}
        />
      )}

      {/* Rules Modal */}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {/* Floating Match Discard / Cancel Button */}
      {!watching && roomState.phase === 'playing' && (
        <button
          className={`match-floating-btn ${matchMode ? 'active' : ''}`}
          onClick={() => setMatchMode((m) => !m)}
          title={matchMode ? 'Cancel match selection (Esc)' : 'Match any card with the discard pile (Hotkey: M)'}
        >
          {matchMode ? <X size={18} /> : <Zap size={18} />}
          {matchMode ? 'Cancel Match (M)' : 'Match Discard (M)'}
        </button>
      )}
    </div>
  );
}
