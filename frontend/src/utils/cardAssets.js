/**
 * cardAssets.js
 * Imports all 52 playing card SVGs + card back from src/Cards new
 */
const cardSvgModules = import.meta.glob('../Cards new/*.svg', { eager: true, import: 'default' });

const SUIT_MAP = {
  S: 'spades',
  H: 'hearts',
  D: 'diamonds',
  C: 'clubs',
};

const RANK_MAP = {
  A: 'ace',
  '2': '2',
  '3': '3',
  '4': '4',
  '5': '5',
  '6': '6',
  '7': '7',
  '8': '8',
  '9': '9',
  '10': '10',
  J: 'jack',
  Q: 'queen',
  K: 'king',
};

/**
 * Returns the SVG asset URL for a card back
 */
export function getCardBackSvg() {
  return (
    cardSvgModules['../Cards new/card back red (1).svg'] ||
    cardSvgModules['../Cards new/card back red.svg'] ||
    Object.entries(cardSvgModules).find(([k]) => k.toLowerCase().includes('back'))?.[1] ||
    ''
  );
}

/**
 * Returns the SVG asset URL for a given rank and suit.
 * rank: 'A' | '2'..'10' | 'J' | 'Q' | 'K'
 * suit: 'S' | 'H' | 'D' | 'C'
 */
export function getCardSvg(rank, suit) {
  if (!rank || !suit) return getCardBackSvg();
  const suitName = SUIT_MAP[suit.toUpperCase()];
  const rankName = RANK_MAP[String(rank).toUpperCase()];
  if (!suitName || !rankName) return getCardBackSvg();

  const key = `../Cards new/${rankName} of ${suitName}.svg`;
  return cardSvgModules[key] || getCardBackSvg();
}
