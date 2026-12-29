import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, BookMarked, RotateCcw, X } from 'lucide-react';
import { getCardBackSvg, getCardSvg } from '../utils/cardAssets';
import '../styles/manual.css';

const lessons = [
  {
    label: 'The race', title: 'Two players, one secret',
    story: 'You used a 9 and Alice used a 10. You both saw the 6 of hearts in Bob’s upper-left slot. Bob has never seen it. Who will spot the next 6 first?',
    rule: 'A 9 or 10 lets you peek at a rival’s card. Whoever matches first gets the discard. If you match Bob’s card, give Bob one of yours. A known Queen is a great gift for Bob and a 12-point saving for you.',
  },
  {
    label: 'Read a swap', title: 'Why did Alice take it?',
    story: 'Alice used a Queen to peek at Bob’s card, then took it. Watch where it lands. Later, you draw a Jack. You know your own 10 is expensive.',
    cards: [['10S', 'Your card'], [null, 'Alice took this'], [null, 'Bob received']],
    question: 'Which card would you consider targeting with your Jack?',
    options: ['The card Alice took', 'The card Bob received'],
    answer: 0,
    insight: 'Alice saw that card before choosing it. It might be low, or she might simply have wanted to unload a King. A Jack swaps blind, so this is a bet. A Queen lets you check first.',
    rule: 'Follow the card to its new slot. If Alice replaces it, your clue is gone. A blind Jack swap tells you less because the power reveals neither card.',
  },
  {
    label: 'Memory', title: 'Which corner is still a mystery?',
    story: 'Your opening peek showed a 2 and a 10. You replaced the 10 with an Ace. Later you used a 7 to find a 4 in the upper right. Now you draw an 8.',
    cards: [[null, 'Upper left'], ['4D', 'Upper right'], ['2S', 'Lower left'], ['AH', 'Lower right']],
    question: 'Where would you spend this peek?',
    options: ['Upper left', 'Lower right'],
    answer: 0,
    insight: 'The Ace is still where you put it. Peek at the upper left to learn your last unknown card. Your other three add up to 7.',
    rule: 'Discard a drawn 7 or 8 to peek at one of your cards. During the opening ten seconds, say the two positions to yourself. Update just the slot that changes.',
  },
  {
    label: 'Kings', title: 'The match you should skip',
    story: 'A black King hits the discard pile. You remember a red King in your hand. Your only other card is a 3.',
    cards: [['KC', 'Discard pile'], ['KH', 'Yours'], ['3S', 'Yours']],
    question: 'Which move leaves you with the lower score?',
    options: ['Match my King', 'Keep my King'],
    answer: 1,
    insight: 'Keeping the red King leaves you at 2. Matching it leaves you at 3. Reverse the colors and discarding your black King saves 13 points!',
    rule: 'All Kings match. Red Kings score −1 and black Kings score 13. Discard a freshly drawn King to peek at one card on each side before deciding whether to swap.',
  },
  {
    label: 'Endgame', title: 'One last turn for everyone',
    story: 'You have an Ace and a 2. Bob has a single face-down card. You saw him put it there, but you have no idea what he drew.',
    cards: [['AD', 'Yours'], ['2C', 'Yours'], [null, 'Bob’s last card']],
    question: 'If you call CABO on 3, are you sure to win?',
    options: ['Yes, 3 is safe', 'Bob can still win'],
    answer: 1,
    insight: 'Bob could already have a 2. Even if he has a 10, his final draw could be an Ace. Calling now protects your 3 and limits how many chances he gets.',
    rule: 'Call at the end of your turn. Each rival gets one last turn. They can peek at your cards but cannot swap or discard them. You can no longer match. Lowest total wins and equal scores share the win.',
  },
];

function Face({ card }) {
  const suits = { S: 'spades', H: 'hearts', C: 'clubs', D: 'diamonds' };
  const rank = card?.slice(0, -1);
  const suit = card?.at(-1);
  return <img draggable="false" alt={card ? rank + ' of ' + suits[suit] : 'Face down'}
    src={card ? getCardSvg(rank, suit) : getCardBackSvg()} />;
}

function Race() {
  const [phase, setPhase] = useState('ready');
  const timers = useRef([]);
  const stop = () => timers.current.forEach(clearTimeout);
  useEffect(() => stop, []);
  const start = () => {
    stop();
    setPhase('wait');
    const delay = 1100 + Math.random() * 1400;
    timers.current = [
      setTimeout(() => setPhase('go'), delay),
      setTimeout(() => setPhase('late'), delay + 1700),
    ];
  };
  const playing = phase === 'wait' || phase === 'go';
  const [miss, setMiss] = useState(null);
  const message = {
    ready: 'Start the race. When a 6 lands, tap Bob’s upper-left card before Alice does.',
    wait: 'That’s a 4. Wait for the 6…',
    go: 'Six! Tap Bob’s upper-left card!',
    early: 'Too early! You matched a 6 against a 4. That costs one penalty card.',
    won: 'You beat Alice! Bob’s 6 goes on the pile. Now you choose what to give him.',
    late: 'Alice got there first! She gives Bob a card. Let this match go.',
    wrong: 'That card wasn’t a 6. A wrong match adds a penalty card to your hand.',
  };
  const pick = index => {
    stop();
    setMiss(index);
    setPhase(phase === 'wait' ? 'early' : index === 0 ? 'won' : 'wrong');
  };
  const claimed = phase === 'won' || phase === 'late';
  return <>
    <div className="guide-felt guide-race">
      <figure>
        <div className="guide-grid">
          {['upper left', 'upper right', 'lower left', 'lower right'].map((slot, i) =>
            <button key={slot} disabled={!playing} aria-label={'Bob’s ' + slot} onClick={() => pick(i)}>
              {!(claimed && i === 0) && <Face card={i === 0 && !playing ? '6H' : i === miss && phase === 'wrong' ? ['6H','8C','2D','JS'][i] : null} />}
            </button>)}
        </div>
        <figcaption>Bob’s hand</figcaption>
      </figure>
      <figure>
        <div key={phase} className="guide-deal">
          <Face card={claimed ? '6H' : phase === 'go' || phase === 'wrong' ? '6S' : '4C'} />
        </div>
        <figcaption>Discard pile</figcaption>
      </figure>
    </div>
    <p role="status" className="guide-feedback">{message[phase]}</p>
    <button className="btn-primary" onClick={start} disabled={playing}>
      {playing ? 'Race in progress' : phase === 'ready' ? 'Start practice race' : <><RotateCcw size={15}/> Race again</>}
    </button>
    <p className="guide-note">Practice only. Alice waits 1.7 seconds. In a real game, select Match Discard (M), then the card. The next draw closes the window.</p>
  </>;
}

function Decision({ lesson, index }) {
  const [choice, setChoice] = useState(null);
  const memory = index === 2;
  return <>
    <div className={'guide-felt' + (memory ? ' guide-memory' : '')}>
      {lesson.cards.map(([card, caption], i) => (
        <figure key={caption} className={index === 1 && i === 1 ? 'guide-track' : ''}>
          <div className="guide-deal" style={{ animationDelay: i * 90 + 'ms' }}><Face card={card} /></div>
          <figcaption>{caption}</figcaption>
        </figure>
      ))}
    </div>
    <p className="guide-question">{lesson.question}</p>
    <div className="guide-options">
      {lesson.options.map((text, i) => <button key={text} className="btn-ghost" aria-pressed={choice === i}
        onClick={() => setChoice(i)}>{text}</button>)}
    </div>
    <div aria-live="polite">{choice !== null && <p className="guide-feedback">
      <strong>{choice === lesson.answer ? 'Good read. ' : 'Think it through. '}</strong>{lesson.insight}
    </p>}</div>
  </>;
}

function Manual({ close }) {
  const dialog = useRef(null);
  const body = useRef(null);
  const [index, setIndex] = useState(0);
  const lesson = lessons[index];
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => { body.current.scrollTop = 0; }, [index]);
  return createPortal(
    <dialog className="guide" ref={dialog} aria-labelledby="guide-title" onCancel={close}
      onKeyDown={e => e.stopPropagation()} onClick={e => { if (e.target === dialog.current) close(); }}>
      <header>
        <div><small>HUSHFLIP</small><h2 id="guide-title">Strategy manual</h2></div>
        <button className="btn-ghost" aria-label="Close manual" onClick={close}><X size={19} /></button>
      </header>
      <nav aria-label="Lessons">
        {lessons.map((item, i) => <button key={item.label} aria-current={i === index ? 'step' : undefined}
          onClick={() => setIndex(i)}>{item.label}</button>)}
      </nav>
      <section ref={body}>
        <h3 aria-live="polite">{lesson.title}</h3>
        <p>{lesson.story}</p>
        {index === 0 ? <Race /> : <Decision key={index} lesson={lesson} index={index} />}
        <aside><small>TABLE TIP</small>{lesson.rule}</aside>
      </section>
      <footer>
        <button className="btn-ghost" disabled={!index} onClick={() => setIndex(index - 1)}><ArrowLeft size={15}/> Back</button>
        <span>{index + 1} / {lessons.length}</span>
        <button className="btn-primary" onClick={() => index === lessons.length - 1 ? close() : setIndex(index + 1)}>
          {index === lessons.length - 1 ? 'Done' : 'Next'} <ArrowRight size={15}/>
        </button>
      </footer>
    </dialog>, document.body);
}

export default function ManualButton({ home = false }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className={home ? 'home-icon-btn' : 'btn-ghost'} onClick={() => setOpen(true)} aria-haspopup="dialog">
      <BookMarked size={home ? 17 : 16} /><span>Manual</span>
    </button>
    {open && <Manual close={() => setOpen(false)} />}
  </>;
}
