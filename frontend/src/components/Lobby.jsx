import React, { useState } from 'react';
import { Volume2, VolumeX, BookOpen, Users, LogOut, Sparkles } from 'lucide-react';
import caboLogoImg from '../assets/cabo-logo.svg';
import { getCardSvg, getCardBackSvg } from '../utils/cardAssets';
import HomeCard3D from './HomeCard3D';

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
  onJoinRoom,
  onStartGame,
  onLeaveRoom,
  onUpdateSettings,
}) {
  const [copied, setCopied] = useState(false);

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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 900, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>🃏</span> CABO Room
          </h1>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn-ghost" onClick={onOpenRules}>
              <BookOpen size={16} /> Rules
            </button>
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
              color: '#fde047',
              margin: '8px 0 12px',
              textShadow: '0 0 24px rgba(253, 224, 71, 0.4)',
            }}
          >
            ROOM {roomState.code}
          </div>

          {/* 3-stat counter box (Matching photo layout) */}
          <div className="retro-stat-box">
            <div className="retro-stat-item">
              <div className="retro-stat-num">{roomState.players?.length || 0}</div>
              <div className="retro-stat-label">Players</div>
            </div>
            <div className="retro-stat-item">
              <div className="retro-stat-num">4</div>
              <div className="retro-stat-label">Cards / Hand</div>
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
                    <span style={{ background: '#f59e0b', color: '#0f172a', fontSize: '11px', fontWeight: 800, padding: '1px 6px', borderRadius: '4px' }}>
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

        {/* Settings Card */}
        <div className="glass-panel" style={{ padding: '18px', marginBottom: '20px' }}>
          <h3 style={{ margin: '0 0 10px 0', fontSize: '16px' }}>Game Settings</h3>
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: isHost ? 'pointer' : 'default', fontSize: '14px' }}>
            <input
              type="checkbox"
              checked={roomState.settings?.aid}
              disabled={!isHost}
              onChange={(e) => onUpdateSettings({ aid: e.target.checked })}
              style={{ width: '18px', height: '18px', cursor: 'pointer' }}
            />
            <span>
              <strong>Memory Aid:</strong> Keep showing cards you have seen (Untick for hard mode: cards vanish after 6 seconds)
            </span>
          </label>
        </div>

        {/* Start Game */}
        {isHost ? (
          <button
            className="btn-retro-action"
            style={{ background: '#f59e0b', color: '#09090b', borderColor: '#f59e0b', marginTop: '10px' }}
            onClick={onStartGame}
          >
            <span>START GAME NOW</span>
            <span className="retro-arrow">→</span>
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
  const aceSpades = getCardSvg('A', 'S');
  const redKing = getCardSvg('K', 'H');
  const queenDiamonds = getCardSvg('Q', 'D');
  const jackClubs = getCardSvg('J', 'C');
  const cardBack = getCardBackSvg();

  return (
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

      {/* Top Navigation Bar */}
      <header className="home-topbar">
        <div className="home-brand">
          <div className="home-logo-badge" title="CABO Online">
            <img src={caboLogoImg} alt="CABO Logo" className="home-logo-img" draggable={false} />
          </div>
          <div className="home-brand-copy">
            <div className="home-brand-kicker">TACTICAL MEMORY CARD GAME</div>
            <div className="home-brand-sub">MULTIPLAYER TABLE</div>
          </div>
        </div>

        <div className="home-topbar-actions">
          <button className="home-icon-btn" onClick={onOpenRules} title="Game Rules">
            <BookOpen size={17} />
            <span>Rules</span>
          </button>
          <button className="home-icon-btn" onClick={onToggleSound} title="Toggle Sound">
            {soundEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
        </div>
      </header>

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

          <div className="home-depth-scene">
            <HomeCard3D
              frontSrc={jackClubs}
              backSrc={cardBack}
              label="Jack of Clubs"
              className="home-card-back"
              initialFlipped={true}
            />
            <HomeCard3D
              frontSrc={queenDiamonds}
              backSrc={cardBack}
              label="Queen of Diamonds"
              className="home-card-queen"
            />
            <HomeCard3D
              frontSrc={redKing}
              backSrc={cardBack}
              label="King of Hearts"
              className="home-card-king"
            />
            <HomeCard3D
              frontSrc={aceSpades}
              backSrc={cardBack}
              label="Ace of Spades"
              className="home-card-ace"
            />
          </div>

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
            <span className="home-pill">
              <Sparkles size={12} /> PLAY ONLINE
            </span>
            <h2>Enter the Table</h2>
            <p>Start a private room or join with a 4-letter code.</p>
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
                if (e.key === 'Enter' && !roomCodeInput.trim()) onCreateRoom();
              }}
              className="home-input"
            />
          </div>

          {/* Primary Action: Create Room */}
          <button className="home-btn-create" onClick={onCreateRoom}>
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
              maxLength={4}
              placeholder="CODE"
              aria-label="Room code"
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onJoinRoom();
              }}
              className="home-code-input"
            />
            <button className="home-btn-join" onClick={onJoinRoom}>
              <span>JOIN ROOM</span>
              <span className="home-btn-arrow">→</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

