import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { SUITS } from '../utils/constants';
import { triggerConfetti } from '../utils/audio';

function RoundHistory({ history, myId }) {
  const players = new Map();
  for (const round of history) {
    for (const p of round.scores) players.set(p.id, p.name);
  }
  const ids = [...players.keys()];
  return (
    <section className="history-section">
      <h3>Round history</h3>
      <div className="history-scroll" tabIndex={0} role="region" aria-label="Round scores, newest first">
        <table>
          <thead><tr>
            <th>Round</th><th>Winner</th>
            {ids.map(id => <th key={id}>{players.get(id)}{id === myId && ' (You)'}</th>)}
          </tr></thead>
          <tbody>
            {[...history].reverse().map(({ round, scores, winners }) => (
              <tr key={round}>
                <th scope="row">{round}</th>
                <td>{winners.map(id => players.get(id)).join(', ')}</td>
                {ids.map(id => (
                  <td key={id} className={winners.includes(id) ? 'winning-score' : ''}>
                    {scores.find(p => p.id === id)?.score ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Scoreboard({ scores, myId, rounds, final }) {
  const ranked = scores.map(player => ({
    ...player,
    rank: scores.findIndex(other => other.total === player.total) + 1,
  }));
  const podium = [1, 2, 3].map(rank => ranked.filter(p => p.rank === rank))
    .filter(group => group.length);

  return (
    <>
      <div className="final-heading">
        <span>{final ? 'Match complete' : 'Rounds played'} · {rounds} {rounds === 1 ? 'round' : 'rounds'}</span>
        <h2>{final ? 'Final scoreboard' : 'Match standings'}</h2>
        <p>{final ? "Lowest combined score wins" : "Lowest combined score leads"}</p>
      </div>
      <div className="final-podium">
        {podium.map(group => {
          const { rank, total } = group[0];
          return (
            <section key={rank} className={`podium-step place-${rank}`}>
              <b className="podium-medal">{rank}</b>
              <small>{rank === 1 ? (final ? (group.length > 1 ? 'Winners' : 'Winner') : '1st place') : rank === 2 ? '2nd place' : '3rd place'}</small>
              {group.map(p => <strong key={p.id}>{p.name}</strong>)}
              <span>{total} pts</span>
            </section>
          );
        })}
      </div>
      <table className="final-ranks" aria-label="Player rankings">
        <thead><tr><th>Rank</th><th>Player</th><th>Last round</th><th>Total</th></tr></thead>
        <tbody>
          {ranked.map(p => (
            <tr key={p.id} className={`place-${p.rank}`}>
              <td>{p.rank}</td>
              <th scope="row">{p.name}{p.id === myId && <small> (You)</small>}</th>
              <td>{p.score}</td>
              <td>{p.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}


export default function ResultsModal({ result, rounds, hostId, myId, matchActions, waitingNotice, onClose }) {
  useEffect(() => { triggerConfetti(); }, [Boolean(result?.final)]);
  if (!result) return null;

  const scores = [...result.scores].sort((a, b) => a.total - b.total);
  const winners = result.scores.filter(p => result.winners.includes(p.id));
  return (
    <div className="modal-overlay">
      <div className="modal-content final-board" role="dialog" aria-modal="true" aria-label="Match scores">
        <button className="final-close" aria-label="View table" onClick={onClose}><X size={20} /></button>
        <Scoreboard scores={scores} myId={myId} rounds={rounds} final={result.final} />
        {waitingNotice}
        <p className="round-outcome">
          Round {rounds} {winners.length > 1 ? 'winners' : 'winner'} · <strong>{winners.map(p => p.name).join(', ')}</strong> · {result.min} pts
        </p>
        <details className="result-hands" open={!result.final}>
          <summary>Round {rounds} hands</summary>
          {result.scores.map(p => (
            <div key={p.id} className="revealed-hand">
              <strong>{p.name}</strong>
              <span>{p.cards.map(c => (
                <b key={c.id} className={['H','D'].includes(c.suit) ? 'red-suit' : ''}>{c.rank}{SUITS[c.suit]}</b>
              ))}</span>
              <strong>{p.score} pts</strong>
            </div>
          ))}
        </details>
        <RoundHistory history={result.history || []} myId={myId} />
        <footer className="match-actions">
          <button className="btn-ghost" onClick={onClose}>View Table</button>
          {hostId === myId ? matchActions : <small>{result.final ? 'The host can start a rematch.' : 'Waiting for the host.'}</small>}
        </footer>
      </div>
    </div>
  );
}
