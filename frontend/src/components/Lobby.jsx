import React, { useState } from 'react';
import { Volume2, VolumeX, BookOpen, Users, LogOut } from 'lucide-react';
import HomeCard3D from './HomeCard3D';
import ScrollHeroSequence from './ScrollHeroSequence';
import ManualButton from './ManualButton';

export function RoundChoice({ value, onChange, min, valid }) {
  const unlimited = value === '0';
  return (
    <div className="round-choice" role="group" aria-label="Rounds per match">
      <span>Rounds per match</span>
      <div className="round-switch">
        <button type="button" aria-pressed={unlimited} onClick={() => onChange('0')}>Unlimited</button>
        <button type="button" aria-pressed={!unlimited} onClick={() => unlimited && onChange('')}>Custom</button>
      </div>
      {!unlimited && (
        <input type="text" inputMode="numeric" aria-label="Number of rounds" placeholder={min + '–999'}
          autoFocus maxLength={3} value={value} onChange={e => onChange(e.target.value.replace(/^0+/, ''))} />
      )}
      {!valid && <small>Enter a whole number from {min} to 999.</small>}
    </div>
  );
}

export default function Lobby({
  roomState,
  playerName,
  setPlayerName,
  roomCodeInput,
  setRoomCodeInput,
  soundEnabled,
  onToggleSound,
  onOpenRules,
  onCreateRoom,
  entryPending,
  onJoinRoom,
  onStartGame,
  onSaveRounds,
  onLeaveRoom,
}) {
  const [copied, setCopied] = useState(false);
  const saved = String(roomState?.roundLimit || 0);
  const [roundLimit, setRoundLimit] = useState(saved);
  const min = (roomState?.round || 0) + 1;
  const valid = roundLimit === '0' || (/^[1-9]\d{0,2}$/.test(roundLimit) && Number(roundLimit) >= min);
  const choice = <RoundChoice value={roundLimit} onChange={setRoundLimit} min={min} valid={valid} />;

  const handleCopyLink = () => {
    if (!roomState?.code) return;
    const link = `${window.location.origin}/?room=${roomState.code}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // If in lobby phase of an active room
  if (roomState && roomState.phase === 'lobby') {
    const isHost = roomState.hostId === roomState.you;
    return (
      <div style={{ maxWidth: '580px', margin: '0 auto', paddingTop: '20px' }}>
        {/* Top Header */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h1 style={{ margin: 0, fontFamily: 'var(--font-serif)', fontSize: '26px', fontWeight: 900, letterSpacing: '0.02em', color: '#faf5e8', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>🃏</span> CABO Room
          </h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button className="btn-ghost" onClick={onOpenRules}>
              <BookOpen size={16} /> Rules
            </button>
            <ManualButton />
            <button className="btn-ghost" onClick={onToggleSound}>
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
            <button className="btn-ghost" onClick={onLeaveRoom}>
              <LogOut size={16} /> Leave
            </button>
          </div>
        </div>

        {/* Room Code Card */}
        <div className="glass-panel" style={{ padding: '24px', textAlign: 'center', marginBottom: '16px' }}>
          <div className="retro-assignment-tag">YOUR TABLE ASSIGNMENT</div>
          <div
            className="retro-headline"
            style={{
              fontSize: '44px',
              letterSpacing: '6px',
              color: '#EDC967',
              margin: '8px 0 12px',
              textShadow: '0 0 24px rgba(237, 201, 103, 0.4)',
            }}
          >
            ROOM {roomState.code}
          </div>

          <div className="retro-stat-box">
            <div className="retro-stat-item">
              <div className="retro-stat-num">{roomState.players?.length || 0}</div>
              <div className="retro-stat-label">Players</div>
            </div>
            <div className="retro-stat-item">
              <div className="retro-stat-num">{roomState.roundLimit || '∞'}</div>
              <div className="retro-stat-label">{roomState.roundLimit ? 'Rounds' : 'Unlimited rounds'}</div>
            </div>
            <div className="retro-stat-item">
              <div className="retro-stat-num">10s</div>
              <div className="retro-stat-label">Peek Time</div>
            </div>
          </div>

          <button className="btn-retro-action" onClick={handleCopyLink} style={{ margin: '8px 0 0' }}>
            <span>{copied ? '✓ INVITE LINK COPIED' : 'COPY INVITE LINK'}</span>
            <span className="retro-arrow">→</span>
          </button>
        </div>

        {/* Players Card */}
        <div className="glass-panel" style={{ padding: '18px', marginBottom: '16px' }}>
          <h3 style={{ margin: '0 0 12px 0', fontSize: '16px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Users size={18} /> Players in Room ({roomState.players?.length || 0}/8)
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {roomState.players?.map((p) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  background: 'rgba(255, 255, 255, 0.08)',
                  padding: '8px 12px',
                  borderRadius: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontWeight: 700 }}>{p.name}</span>
                  {p.id === roomState.hostId && (
                    <span style={{ background: 'linear-gradient(135deg, #EDC967, #D2AC47)', color: '#280A14', fontSize: '11px', fontWeight: 800, padding: '1px 7px', borderRadius: '999px' }}>
                      👑 Host
                    </span>
                  )}
                  {p.id === roomState.you && (
                    <span style={{ background: 'rgba(255,255,255,0.2)', fontSize: '11px', padding: '1px 6px', borderRadius: '4px' }}>
                      You
                    </span>
                  )}
                </div>
                {!p.connected && (
                  <span style={{ color: '#94a3b8', fontSize: '12px' }}>Offline</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {isHost && (
          <div className="glass-panel lobby-rounds">
            {choice}
            {saved !== roundLimit && (
              <div className="round-save">
                <button className="btn-ghost" onClick={() => setRoundLimit(saved)}>Cancel</button>
                <button className="btn-primary" disabled={!valid} onClick={() => onSaveRounds(roundLimit)}>Save rounds</button>
              </div>
            )}
          </div>
        )}
        {/* Start Game */}
        {isHost ? (
          <button
            className="btn-primary"
            style={{ width: '100%', padding: '13px 18px', fontSize: '15px', justifyContent: 'space-between', marginTop: '10px', letterSpacing: '1.2px' }}
            onClick={onStartGame}
            disabled={saved !== roundLimit}
          >
            <span>START GAME NOW</span>
            <span>→</span>
          </button>
        ) : (
          <p style={{ textAlign: 'center', opacity: 0.8, fontSize: '14px' }}>
            Waiting for the host to start the game...
          </p>
        )}
      </div>
    );
  }

  // Not in a room: Home Page (Create Room / Join Room)
  return (
    <>
      {/* 1. Full-Screen Scroll-Controlled 3D Card Sequence Hero */}
      <ScrollHeroSequence
        soundEnabled={soundEnabled}
        onToggleSound={onToggleSound}
        onOpenRules={onOpenRules}
        onPlayNowClick={() => {
          document
            .getElementById('home-play-section')
            ?.scrollIntoView({ behavior: 'smooth' });
        }}
      />

      {/* 2. Interactive 3D Deck + Create / Join Room Section */}
      <div id="home-play-section" className="home-play-wrap">
        <div className="home-shell">
          {/* Subtle geometric orbital rings & gold node accents */}
          <div className="home-orbit-ring home-orbit-1" aria-hidden="true" />
          <div className="home-orbit-ring home-orbit-2" aria-hidden="true" />
          <div className="home-orbit-ring home-orbit-3" aria-hidden="true" />
          <div className="home-left-markers" aria-hidden="true">
            <span className="home-dot-sm" />
            <span className="home-dot-ring" />
            <span className="home-dot-sm" />
          </div>

          {/* Main Split Hero + Create/Join Panel */}
          <main className="home-grid">
        {/* Left: Depth-Layered Floating Cards */}
        <section className="home-hero">
          <div className="home-eyebrow">
            <span>PEEK</span>
            <span className="home-sep">·</span>
            <span>SWAP</span>
            <span className="home-sep">·</span>
            <span>MATCH</span>
            <span className="home-sep">·</span>
            <span>CALL</span>
          </div>

          <HomeCard3D />

          <p className="home-hero-sub">
            Remember your hand, read your rivals, and lock in the lowest score before someone calls <strong>CABO</strong>.
          </p>

          <div className="home-stats-strip">
            <div className="home-stat">
              <div className="home-stat-val">52</div>
              <div className="home-stat-lbl">VECTOR CARDS</div>
            </div>
            <div className="home-stat-divider" />
            <div className="home-stat">
              <div className="home-stat-val">2–8</div>
              <div className="home-stat-lbl">PLAYERS</div>
            </div>
            <div className="home-stat-divider" />
            <div className="home-stat">
              <div className="home-stat-val">-1</div>
              <div className="home-stat-lbl">RED KING LOW</div>
            </div>
          </div>
        </section>

        {/* Right: Create Room & Join Room Card */}
        <section className="home-action-card">
          <div className="home-card-header">
            <span className="home-pill">PLAY ONLINE</span>
            <h2>Enter the Table</h2>
            <p>Start a private room or join with a 6-letter code.</p>
          </div>

          {/* Name Input */}
          <div className="home-field">
            <label htmlFor="cabo-player-name">Your Player Name</label>
            <input
              id="cabo-player-name"
              type="text"
              value={playerName}
              maxLength={16}
              placeholder="Enter your name..."
              onChange={(e) => setPlayerName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !roomCodeInput.trim() && valid) onCreateRoom(roundLimit);
              }}
              className="home-input"
            />
          </div>

          {choice}
          <button className="home-btn-create" disabled={!valid || entryPending} onClick={() => onCreateRoom(roundLimit)}>
            <span>CREATE NEW ROOM</span>
            <span className="home-btn-arrow">→</span>
          </button>

          <div className="home-or-divider">
            <span>OR JOIN AN EXISTING TABLE</span>
          </div>

          {/* Join Existing Room */}
          <div className="home-join-row">
            <input
              type="text"
              value={roomCodeInput}
              maxLength={6}
              placeholder="CODE"
              aria-label="Room code"
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onJoinRoom();
              }}
              className="home-code-input"
            />
            <button className="home-btn-join" disabled={entryPending} onClick={onJoinRoom}>
              <span>JOIN ROOM</span>
              <span className="home-btn-arrow">→</span>
            </button>
          </div>
        </section>
          </main>
        </div>
      </div>
    </>
  );
}

