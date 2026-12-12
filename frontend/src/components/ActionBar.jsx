import React, { useState, useEffect } from 'react';
import { POWER_TEXT, powerForRank } from '../utils/constants';
import { RefreshCw, Trash2, Zap, ArrowRight, Eye, Shuffle, Flag, Lock, Clock, X } from 'lucide-react';

function DrawCardGoldIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="turn-banner-svg"
    >
      <rect
        x="4"
        y="3"
        width="13"
        height="18"
        rx="2.5"
        stroke="#F0A030"
        strokeWidth="1.8"
        fill="rgba(240, 160, 48, 0.14)"
      />
      <path
        d="M8 8.5h5M8 12h3.5"
        stroke="#FFE29A"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M17 14l3-3m0 0l-3-3m3 3H12.5"
        stroke="#FFE29A"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function WaitingTurnIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="turn-banner-svg muted"
    >
      <circle cx="12" cy="12" r="9" stroke="#9FB0C0" strokeWidth="1.8" />
      <path
        d="M12 7.5V12l3 2"
        stroke="#FFE29A"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function ActionBar({
  turn,
  isMyTurn,
  pendingGive,
  players,
  caboCallerId,
  selectedCards,
  isReplacing,
  setIsReplacing,
  initialPeekSecondsLeft,
  onDismissInitialPeek,
  onAct,
}) {
  const [showCaboConfirm, setShowCaboConfirm] = useState(false);

  useEffect(() => {
    if (turn?.phase !== 'end' || caboCallerId) {
      setShowCaboConfirm(false);
    }
  }, [turn?.phase, caboCallerId]);

  useEffect(() => {
    if (!showCaboConfirm) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowCaboConfirm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showCaboConfirm]);

  useEffect(() => {
    if (!isMyTurn || turn?.phase !== 'end') return;
    const onKeyDown = (event) => {
      const target = event.target;
      const isTyping = target?.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target?.tagName || '');
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || isTyping || document.querySelector('.modal-overlay')) return;
      if (event.key.toLowerCase() === 'e') {
        event.preventDefault();
        onAct('endTurn');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMyTurn, turn?.phase, onAct]);

  const getPlayerName = (id) => players.find((p) => p.id === id)?.name || '?';

  // Build stable transition key so turn/phase changes trigger the 200ms fade + slide-up
  const bannerKey = initialPeekSecondsLeft > 0
    ? 'initial-peek'
    : pendingGive
      ? `give-${pendingGive.from}-${pendingGive.to}`
      : `${turn?.playerId || 'none'}-${turn?.phase || 'idle'}-${isReplacing ? 'rep' : 'act'}-${turn?.stage || 0}`;

  // 1. Initial 10-Second Memorization Window
  if (initialPeekSecondsLeft > 0) {
    return (
      <section
        key={bannerKey}
        className="turn-banner turn-banner-accent"
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className="turn-pill turn-pill-live">
            <span className="turn-pill-dot" aria-hidden="true" />
            INITIAL PEEK · {initialPeekSecondsLeft}S LEFT
          </span>
        </div>
        <div className="turn-banner-main">
          <Eye size={22} className="turn-banner-lucide" aria-hidden="true" />
          <h2 className="turn-banner-heading">
            Memorize your bottom two cards
          </h2>
        </div>
        <p className="turn-banner-sub">
          Both bottom cards are highlighted on the table and flip face-down when the timer ends.
        </p>
        <div className="turn-banner-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={onDismissInitialPeek}
          >
            <span>I&apos;ve Memorized Them</span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  // 2. Compensation Card Pending (Rule 6.D)
  if (pendingGive) {
    const isMeGiver = pendingGive.from === turn?.playerId;
    return (
      <section
        key={bannerKey}
        className="turn-banner turn-banner-felt"
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className={`turn-pill ${isMeGiver ? 'turn-pill-live' : 'turn-pill-wait'}`}>
            <span className="turn-pill-dot" aria-hidden="true" />
            {isMeGiver ? 'ACTION REQUIRED' : 'COMPENSATION PENDING'}
          </span>
        </div>
        <div className="turn-banner-main">
          <DrawCardGoldIcon />
          <h2 className="turn-banner-heading">
            {isMeGiver
              ? `Opponent card matched — give one card to ${getPlayerName(pendingGive.to)}`
              : `Waiting for ${getPlayerName(pendingGive.from)} to give a card to ${getPlayerName(pendingGive.to)}`}
          </h2>
        </div>
        {isMeGiver && (
          <p className="turn-banner-sub">
            Click any card in your hand on the table to transfer it as compensation.
          </p>
        )}
      </section>
    );
  }

  if (!turn) return null;

  // 3. Not My Turn
  if (!isMyTurn) {
    const activePlayerName = getPlayerName(turn.playerId);
    const activePlayerOffline = players.find((player) => player.id === turn.playerId)?.connected === false;
    const isFinalPhase = turn.phase === 'final';
    return (
      <section
        key={bannerKey}
        className="turn-banner turn-banner-waiting"
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className="turn-pill turn-pill-wait">
            <span className="turn-pill-dot" aria-hidden="true" />
            {isFinalPhase
              ? `FINAL WINDOW · ${activePlayerName.toUpperCase()}`
              : `WAITING · ${activePlayerName.toUpperCase()}'S TURN`}
          </span>
        </div>
        <div className="turn-banner-main">
          <WaitingTurnIcon />
          <h2 className="turn-banner-heading">
            {activePlayerOffline
              ? `${activePlayerName} is offline — skipping their turn...`
              : `Waiting for ${activePlayerName} to play`}
          </h2>
        </div>
      </section>
    );
  }

  // 4. My Turn: Draw Phase
  if (turn.phase === 'draw') {
    return (
      <section
        key={bannerKey}
        className="turn-banner turn-banner-active"
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className="turn-pill turn-pill-live">
            <span className="turn-pill-dot" aria-hidden="true" />
            YOUR TURN
          </span>
        </div>
        <div className="turn-banner-main">
          <DrawCardGoldIcon />
          <h2 className="turn-banner-heading">
            Draw a card from the center deck
          </h2>
        </div>
      </section>
    );
  }

  // 5. My Turn: Decide Phase (Drawn a card - Replace or Discard)
  if (turn.phase === 'decide') {
    const power = turn.drawn ? powerForRank(turn.drawn.rank) : null;

    if (isReplacing) {
      return (
        <section
          key={bannerKey}
          className="turn-banner turn-banner-active"
          role="status"
          aria-live="polite"
        >
          <div className="turn-banner-header">
            <span className="turn-pill turn-pill-live">
              <span className="turn-pill-dot" aria-hidden="true" />
              YOUR TURN · SWAP CARD
            </span>
          </div>
          <div className="turn-banner-main">
            <RefreshCw size={22} className="turn-banner-lucide" aria-hidden="true" />
            <h2 className="turn-banner-heading">
              Click one of your cards to replace with {turn.drawn?.rank}
            </h2>
          </div>
          <div className="turn-banner-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setIsReplacing(false)}
            >
              Cancel Replace
            </button>
          </div>
        </section>
      );
    }

    return (
      <section
        key={bannerKey}
        className="turn-banner turn-banner-active"
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className="turn-pill turn-pill-live">
            <span className="turn-pill-dot" aria-hidden="true" />
            YOUR TURN · CARD DRAWN
          </span>
        </div>
        <div className="turn-banner-main">
          <DrawCardGoldIcon />
          <h2 className="turn-banner-heading">
            You drew <span className="turn-card-highlight">{turn.drawn?.rank}</span> — choose an action
          </h2>
        </div>
        {power && (
          <p className="turn-banner-sub">
            Discarding unlocks special power: <strong className="turn-sub-strong">{POWER_TEXT[power]}</strong>
          </p>
        )}
        <div className="turn-banner-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => setIsReplacing(true)}
          >
            <RefreshCw size={17} aria-hidden="true" />
            <span>Replace One of My Cards</span>
          </button>
          <button
            type="button"
            className="btn-danger"
            onClick={() => onAct('discard')}
          >
            <Trash2 size={17} aria-hidden="true" />
            <span>Discard Drawn Card</span>
          </button>
        </div>
      </section>
    );
  }

  // 6. My Turn: Power Prompt (Card was discarded, choose to Use or Skip power)
  if (turn.phase === 'power_prompt') {
    const pw = turn.power;
    return (
      <section
        key={bannerKey}
        className="turn-banner turn-banner-active"
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className="turn-pill turn-pill-live">
            <span className="turn-pill-dot" aria-hidden="true" />
            YOUR TURN · POWER READY
          </span>
        </div>
        <div className="turn-banner-main">
          <Zap size={22} className="turn-banner-lucide" aria-hidden="true" />
          <h2 className="turn-banner-heading">
            Power available: {POWER_TEXT[pw]}
          </h2>
        </div>
        <p className="turn-banner-sub">
          Match window is open — match any card on the table or activate your card power.
        </p>
        <div className="turn-banner-actions">
          <button
            type="button"
            className="btn-primary turn-action-primary"
            onClick={() => onAct('usePower')}
          >
            <Zap size={17} aria-hidden="true" />
            <span>Use Power</span>
          </button>
          <button
            type="button"
            className="btn-ghost turn-action-secondary"
            onClick={() => onAct('skipPower')}
          >
            <span>Skip Power</span>
          </button>
        </div>
      </section>
    );
  }

  // 7. My Turn: Power Active Execution Phase
  if (turn.phase === 'power') {
    const pw = turn.power;
    const st = turn.stage;

    // Queen stage 1 check
    let isTargetCabo = false;
    let targetOwnerName = '';
    if (pw === 'queen' && st === 1 && turn.target) {
      for (const p of players) {
        if (p.cards?.some((c) => c.id === turn.target)) {
          isTargetCabo = p.id === caboCallerId;
          targetOwnerName = p.name;
          break;
        }
      }
    }

    // King stage 1 check
    let isKingOtherCabo = false;
    let kingOtherOwnerName = '';
    if (pw === 'king' && st === 1 && turn.kOther) {
      for (const p of players) {
        if (p.cards?.some((c) => c.id === turn.kOther)) {
          isKingOtherCabo = p.id === caboCallerId;
          kingOtherOwnerName = p.name;
          break;
        }
      }
    }

    return (
      <section
        key={bannerKey}
        className={`turn-banner turn-banner-active power-bar-${pw}`}
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className="turn-pill turn-pill-live">
            <span className="turn-pill-dot" aria-hidden="true" />
            YOUR TURN · POWER ACTIVE
          </span>
        </div>
        <div className="turn-banner-main">
          <Zap size={22} className="turn-banner-lucide" aria-hidden="true" />
          <h2 className="turn-banner-heading">{POWER_TEXT[pw]}</h2>
        </div>

        {pw === 'own' && (
          <p className="turn-banner-sub">
            Click one of your <strong style={{ color: '#c4b5fd' }}>purple-highlighted</strong> cards to secretly peek for 5 seconds.
          </p>
        )}

        {pw === 'other' && (
          <p className="turn-banner-sub">
            Click an <strong style={{ color: '#fdba74' }}>orange-highlighted</strong> opponent card to secretly peek (CABO caller cards can be peeked).
          </p>
        )}

        {pw === 'jack' && (
          <>
            <p className="turn-banner-sub">
              Your card ({selectedCards.own ? <strong className="turn-selected-tag">Selected</strong> : 'pick 1'}) &amp;{' '}
              Opponent card ({selectedCards.other ? <strong className="turn-selected-tag">Selected</strong> : 'pick 1'}). Click another card anytime to change.
            </p>
            {selectedCards.own && selectedCards.other && (
              <div className="turn-banner-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => onAct('power', { own: selectedCards.own, other: selectedCards.other })}
                >
                  <Shuffle size={17} aria-hidden="true" />
                  <span>Swap Cards (Blind)</span>
                </button>
              </div>
            )}
          </>
        )}

        {pw === 'queen' && (
          <>
            {st === 0 ? (
              <p className="turn-banner-sub">
                Click an <strong style={{ color: '#fdba74' }}>orange-highlighted</strong> opponent card to peek, then decide whether to swap.
              </p>
            ) : isTargetCabo ? (
              <>
                <p className="turn-banner-sub">
                  You peeked at {targetOwnerName}&apos;s card. Because they called CABO, their cards are locked from swapping.
                </p>
                <div className="turn-banner-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onAct('power', { swapOwn: null })}
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="turn-banner-sub">
                  Click one of your <strong style={{ color: '#6ee7b7' }}>green-highlighted</strong> cards to swap with it, or keep your hand.
                </p>
                <div className="turn-banner-actions">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => onAct('power', { swapOwn: null })}
                  >
                    Keep Hand (Don&apos;t Swap)
                  </button>
                </div>
              </>
            )}
          </>
        )}

        {pw === 'king' && (
          <>
            {st === 0 ? (
              <>
                <p className="turn-banner-sub">
                  Your card ({selectedCards.own ? <strong className="turn-selected-tag">Selected</strong> : 'pick 1'}) &amp;{' '}
                  Opponent card ({selectedCards.other ? <strong className="turn-selected-tag">Selected</strong> : 'pick 1'}). Click another card to change.
                </p>
                {selectedCards.own && selectedCards.other && (
                  <div className="turn-banner-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => onAct('power', { own: selectedCards.own, other: selectedCards.other })}
                    >
                      <Eye size={17} aria-hidden="true" />
                      <span>Peek at Both Cards</span>
                    </button>
                  </div>
                )}
              </>
            ) : isKingOtherCabo ? (
              <>
                <p className="turn-banner-sub">
                  You peeked at both cards. {kingOtherOwnerName} called CABO, so their cards are locked from swapping.
                </p>
                <div className="turn-banner-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onAct('power', { swap: false })}
                  >
                    Done
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="turn-banner-sub">
                  Both cards are revealed on the table only to you. Would you like to swap them?
                </p>
                <div className="turn-banner-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onAct('power', { swap: true })}
                  >
                    <Shuffle size={17} aria-hidden="true" />
                    <span>Swap Cards</span>
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => onAct('power', { swap: false })}
                  >
                    Keep Cards (Don&apos;t Swap)
                  </button>
                </div>
              </>
            )}
          </>
        )}

        <div className="turn-banner-actions" style={{ marginTop: '10px' }}>
          <button
            type="button"
            className="btn-ghost turn-action-secondary"
            onClick={() => onAct('power', { skip: true })}
          >
            Skip Power
          </button>
        </div>
      </section>
    );
  }

  // 8. My Turn: End Turn / Call CABO Phase
  if (turn.phase === 'end') {
    return (
      <>
        <section
          key={bannerKey}
          className="turn-banner turn-banner-active"
          role="status"
          aria-live="polite"
        >
          <div className="turn-banner-header">
            <span className="turn-pill turn-pill-live">
              <span className="turn-pill-dot" aria-hidden="true" />
              YOUR TURN · WRAP UP
            </span>
          </div>
          <div className="turn-banner-main">
            <DrawCardGoldIcon />
            <h2 className="turn-banner-heading">
              {caboCallerId
                ? 'Turn complete — end your turn'
                : 'End your turn or call CABO'}
            </h2>
          </div>
          <p className="turn-banner-sub">
            Other players can still match the discard pile until the next draw.
          </p>
          <div className="turn-banner-actions">
            <button
              type="button"
              className="btn-primary turn-action-primary"
              onClick={() => onAct('endTurn')}
            >
              <span>End Turn</span>
              <kbd className="turn-action-shortcut">E</kbd>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            {!caboCallerId && (
              <button
                type="button"
                className="btn-cabo"
                onClick={() => setShowCaboConfirm(true)}
              >
                <Flag size={17} aria-hidden="true" />
                <span>Call CABO</span>
              </button>
            )}
          </div>
        </section>

        {showCaboConfirm && !caboCallerId && (
          <div
            className="modal-overlay"
            role="presentation"
            onClick={() => setShowCaboConfirm(false)}
          >
            <div
              className="cabo-confirm-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cabo-confirm-title"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="cabo-confirm-close"
                onClick={() => setShowCaboConfirm(false)}
                aria-label="Close dialog"
              >
                <X size={18} aria-hidden="true" />
              </button>

              <div className="cabo-confirm-emblem" aria-hidden="true">
                <Flag size={26} />
              </div>

              <span className="cabo-confirm-pill">
                <span className="turn-pill-dot" aria-hidden="true" />
                FINAL ROUND DECLARATION
              </span>

              <h3 id="cabo-confirm-title" className="cabo-confirm-title">
                Call CABO now?
              </h3>

              <p className="cabo-confirm-lead">
                Only call CABO if you believe your hand holds the lowest total score.
              </p>

              <ul className="cabo-confirm-rules">
                <li>
                  <span className="cabo-rule-icon" aria-hidden="true">
                    <Lock size={16} />
                  </span>
                  <span>
                    <strong>Your cards lock:</strong> opponents cannot swap, replace, or discard your cards.
                  </span>
                </li>
                <li>
                  <span className="cabo-rule-icon" aria-hidden="true">
                    <Clock size={16} />
                  </span>
                  <span>
                    <strong>One final turn:</strong> every other player gets one last turn before final reveal.
                  </span>
                </li>
              </ul>

              <div className="cabo-confirm-actions">
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowCaboConfirm(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-cabo cabo-confirm-cta"
                  onClick={() => {
                    setShowCaboConfirm(false);
                    onAct('callCabo');
                  }}
                >
                  <Flag size={17} aria-hidden="true" />
                  <span>Yes, Call CABO</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // 9. My Turn: CABO Final Window
  if (turn.phase === 'final') {
    return (
      <section
        key={bannerKey}
        className="turn-banner turn-banner-active"
        role="status"
        aria-live="polite"
      >
        <div className="turn-banner-header">
          <span className="turn-pill turn-pill-live">
            <span className="turn-pill-dot" aria-hidden="true" />
            YOUR TURN · FINAL OPPORTUNITY
          </span>
        </div>
        <div className="turn-banner-main">
          <Flag size={22} className="turn-banner-lucide" aria-hidden="true" />
          <h2 className="turn-banner-heading">
            Match any card in your hand or finish the round
          </h2>
        </div>
        <p className="turn-banner-sub">
          Discard any matching card against the top discard pile before revealing all hands.
        </p>
        <div className="turn-banner-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onAct('finish')}
          >
            <span>Finish Round &amp; Reveal Hands</span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  return null;
}
