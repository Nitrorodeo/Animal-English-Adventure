/**
 * Deux jeux à la place du cache-cache (2026-12-01, Westimmo : « vraiment nul… un jeu pour un enfant de 2 ans » ;
 * « Tu peux pas me faire les 2 ») :
 *  - le tour de magie : une étoile sous un panier de couleur, les paniers tournent, où est-elle ?
 *  - la chasse au trésor : des « ? » sur le décor, des indices à écouter, des surprises drôles, un trésor.
 * Le tour de magie garde l'identifiant `hide_and_seek` : les coches vertes déjà gagnées restent.
 */
import { CUP_COLORS, foundCup, hintCup, makeSwaps, mixCups, underCup } from '../cups';
import { COLORS } from '../props';
import type { ActivityDef, Anchor, ColorId, Line, PlaceDef, QuestStep, ResponseOption, StepOf } from '../types';
import { ask, end, hash, L, marks, nameable, pickStable, say, tap } from './kit';

// ---------------------------------------------------------------------------
// Le tour de magie
// ---------------------------------------------------------------------------

const WHERE_STAR = L('Where is the star?', "Où est l'étoile ?");
const WATCH = L('Look! A star! Watch the star!', "Regarde ! Une étoile ! Suis bien l'étoile !");
const AGAIN = L('One more time! Watch the star!', "Encore une fois ! Suis bien l'étoile !");
const YOUR_TURN = L('Now you hide the star! My eyes are closed!', "Maintenant, c'est toi qui caches l'étoile ! J'ai les yeux fermés !");

function trick(mode: 'watch' | 'hide', line: Line, cups: ColorId[], star: ColorId, count: number, ms: number, seed: string): StepOf<'cups'> {
  return { kind: 'cups', speaker: 'actor', mode, line, cups, star, swaps: makeSwaps(cups.length, count, cups.indexOf(star), hash(seed)), ms, askLine: WHERE_STAR, items: ['where', 'star', star] };
}

/** « Where was the star? » : la bonne couleur parmi n. */
function askColor(cups: readonly ColorId[], star: ColorId, n: number): QuestStep {
  const others = cups.filter((c) => c !== star).slice(0, n - 1);
  const option = (c: ColorId): ResponseOption => ({ line: underCup(c), icon: COLORS[c].icon, correct: c === star });
  return ask('actor', 'Where was the star?', "Où était l'étoile ?", [star, ...others].map(option), hintCup(star), ['under', star], { onCorrect: foundCup(star) });
}

/** les trois places, dans l'ordre où on les voit */
const PLACES_3: readonly { id: string; line: Line; icon: string }[] = [
  { id: 'left', line: L('On the left!', 'À gauche !'), icon: '⬅️' },
  { id: 'middle', line: L('In the middle!', 'Au milieu !'), icon: '⏺️' },
  { id: 'right', line: L('On the right!', 'À droite !'), icon: '➡️' },
];

/** « Left, middle or right? » : la place de l'étoile à la fin du mélange. */
function askSide(step: StepOf<'cups'>): QuestStep {
  const at = mixCups(step.cups, step.swaps).indexOf(step.star);
  const p = PLACES_3[at]!;
  return ask('actor', 'And where is the star now?', "Et maintenant, l'étoile est où ?", PLACES_3.map((x, i) => ({ line: x.line, icon: x.icon, correct: i === at })), p.line, ['where', p.id], { keepOrder: true });
}

/** Les paniers d'une manche, autour de la couleur choisie. */
function cupsFor(star: ColorId, n: number, turn: number): ColorId[] {
  const i = CUP_COLORS.indexOf(star);
  const list = [...CUP_COLORS.slice(i), ...CUP_COLORS.slice(0, i)].slice(0, n);
  const k = turn % n;
  return [...list.slice(k), ...list.slice(0, k)];
}

/**
 * nombre d'échanges et durée de chacun (ms), pour les deux manches. 2026-12-02, Westimmo : « c'est une enfant de 7 ans,
 * elle est pas idiote […] les gobelets bougent beaucoup plus vite », puis le même jour « Je veux que ce soit encore plus
 * rapide » : environ trois fois plus vif qu'au départ, et plus d'échanges.
 */
export const SPEEDS = {
  beginner: [[6, 460], [7, 400]],
  intermediate: [[8, 340], [9, 300]],
  expert: [[10, 270], [12, 240]],
} as const;

export const magicBaskets: ActivityDef = {
  id: 'hide_and_seek',
  choices: () => [...CUP_COLORS],
  build(c, tier, choice) {
    const star = CUP_COLORS.find((x) => x === choice);
    if (!star) return undefined;
    const n = tier === 'expert' ? 4 : 3;
    const turn = hash(c.place.id) % n;
    const cups1 = cupsFor(star, n, turn);
    const star2 = cups1.find((x) => x !== star)!;
    const cups2 = cupsFor(star2, n, turn + 1);
    const [a, b] = SPEEDS[tier];
    const seed = choice + c.place.id;
    const one = trick('watch', WATCH, cups1, star, a[0], a[1], `${seed}1`);
    const two = trick('watch', AGAIN, cups2, star2, b[0], b[1], `${seed}2`);
    const steps: QuestStep[] = [say('actor', 'Magic time! Look at my magic baskets!', "C'est l'heure de la magie ! Regarde mes paniers magiques !", {}, 'happy'), one];
    if (tier === 'intermediate') steps.push(askSide(one));
    steps.push(two, askColor(cups2, star2, tier === 'beginner' ? 2 : n));
    // à l'enfant de faire le tour : l'animal se trompe d'abord, il ne voit pas
    if (tier !== 'beginner') steps.push(trick('hide', YOUR_TURN, cups1, star, a[0], a[1], `${seed}3`));
    steps.push(end('actor', 'You have magic eyes! Bravo!', 'Tu as des yeux magiques ! Bravo !'));
    return steps;
  },
  memoryEvent: () => 'played_magic_baskets',
};

// ---------------------------------------------------------------------------
// La chasse au trésor
// ---------------------------------------------------------------------------

interface Find {
  icon: string;
  line: Line;
}

/** Ce qu'on trouve avant le trésor. */
export const SURPRISES: readonly Find[] = [
  { icon: '🧦', line: L('A smelly sock!', 'Une chaussette qui pue !') },
  { icon: '🥾', line: L('An old boot!', 'Une vieille botte !') },
  { icon: '🎩', line: L('A magic hat!', 'Un chapeau magique !') },
  { icon: '🧸', line: L('A teddy bear!', 'Un ours en peluche !') },
  { icon: '🎺', line: L('A noisy trumpet!', 'Une trompette bruyante !') },
  { icon: '🦴', line: L('A big bone!', 'Un gros os !') },
  { icon: '🎈', line: L('A red balloon!', 'Un ballon rouge !') },
  { icon: '🥄', line: L('A silver spoon!', 'Une cuillère en argent !') },
];

export const HIDDEN_TREASURES: readonly Find[] = [
  { icon: '👑', line: L('Hooray! A golden crown!', 'Hourra ! Une couronne en or !') },
  { icon: '💎', line: L('Hooray! A blue diamond!', 'Hourra ! Un diamant bleu !') },
  { icon: '💰', line: L('Hooray! A bag of gold!', "Hourra ! Un sac d'or !") },
];

/** « près de l'arbre », « près du rocher », « près des fleurs » */
export function nearFr(wordFr: string): string {
  const m = /^(le |les |la |l['’])(.*)$/.exec(wordFr);
  if (!m) return `près de ${wordFr}`;
  return `près ${m[1] === 'le ' ? 'du ' : m[1] === 'les ' ? 'des ' : `de ${m[1]}`}${m[2]}`;
}

/** Ce qui n'a pas d'« à côté » (un reflet, la brume…) : pas d'indice là-dessus. */
const NOT_NEAR = /^(shade|shadow|mist|sunbeam|reflection|ground|crack|spray|foam|clearing|horizon)$/;

/** Ce qui couvre tout le sol : « près du sable » ne montre rien de précis, on ne s'en sert qu'à défaut d'autre chose. */
const VAGUE = /^(red dirt|dirt|sand|snow|ice|grass|golden grass|moss|path|sea|water)$/;

/** Mots qu'un enfant pourrait confondre sur le dessin : deux « ? » ne vont pas sur la même famille de choses. */
const LOOKALIKES: readonly RegExp[] = [
  /tree|baobab|acacia|\boak|pine|\bfirs?\b|birch|maple|redwood|spruce|aspen|\bgum\b|eucalyptus|cypress|pandanus|forest|trunk|branch/,
  /rock|stone|boulder|pebble|outcrop|headland|cliff|mesa|ledge/,
  /flower|blossom|lupin|dais|orchid|iris|lotus|heather|azalea|edelweiss|marigold|bluebell|hibiscus|poppy|wattle|lily|heliconia|bromeliad|bird of paradise|bottlebrush/,
  /leaf|leaves|plant|fern|vine|liana|bush|shrub|grass|straw|hay|reed|moss|clover|field|meadow|tussock|agave/,
  /mountain|hill|volcano|summit|canyon|gorge|valley/,
  /water|pond|lake|river|stream|brook|pool|\bsea\b|wave|torrent|rapids|\bfall\b/,
  /snow|\bice\b|iceberg|glacier|floe|shelf|block/,
];
const familyOf = (word: string) => LOOKALIKES.findIndex((r) => r.test(word));

/** Plus bas que ça (en %), la bulle du bas de l'écran cache le « ? ». */
export const LOW = 63;

/** Où se pose le « ? » (en % du décor). */
export const markAt = (a: Anchor) => ({ x: a.hit.x + a.hit.w / 2, y: Math.max(16, a.hit.y + a.hit.h / 2) });
const apart = (a: Anchor, b: Anchor) => {
  const p = markAt(a);
  const q = markAt(b);
  return Math.abs(p.x - q.x) >= 10 || Math.abs(p.y - q.y) >= 16;
};

/** n endroits à fouiller au plus, bien séparés ; le trésor, s'il est donné, est le premier de la liste. */
export function treasureSpots(place: PlaceDef, n: number, treasure?: string): Anchor[] {
  const all = nameable(place).filter((a) => !a.tags?.includes('sky') && !NOT_NEAR.test(a.word));
  const first = all.find((a) => a.id === treasure);
  if (treasure && !first) return [];
  const seed = (a: Anchor) => hash(`${treasure ?? ''}${a.id}`);
  const vague = (a: Anchor) => Number(VAGUE.test(a.word));
  // le haut et le milieu de l'image d'abord : en bas, la bulle cacherait le « ? »
  const low = (a: Anchor) => markAt(a).y > LOW;
  const rest = all.filter((a) => a !== first).sort((a, b) => Number(low(a)) - Number(low(b)) || vague(a) - vague(b) || seed(a) - seed(b));
  const out = first ? [first] : [];
  for (const strict of [true, false]) {
    for (const a of rest) {
      if (out.length >= n || out.includes(a)) continue;
      if (low(a) && (strict || out.length >= 3)) continue;
      if (strict && familyOf(a.word) >= 0 && out.some((b) => familyOf(b.word) === familyOf(a.word))) continue;
      if (out.every((b) => apart(a, b))) out.push(a);
    }
  }
  return out;
}

const clue = (a: Anchor) => L(`Look near the ${a.word}!`, `Cherche ${nearFr(a.wordFr)} !`);
const near = (a: Anchor) => L(`Near the ${a.word}!`, `P${nearFr(a.wordFr).slice(1)} !`);

export const treasureHunt: ActivityDef = {
  id: 'treasure_hunt',
  // quatre cachettes par décor : assez pour varier
  choices: (c) => treasureSpots(c.place, 4).filter((a) => treasureSpots(c.place, 3, a.id).length === 3).map((a) => a.id),
  build(c, tier, choice) {
    const spots = treasureSpots(c.place, { beginner: 3, intermediate: 4, expert: 5 }[tier], choice);
    const [chest, s1, s2, ...others] = spots;
    if (!chest || !s1 || !s2) return undefined;
    const seed = choice + c.place.id;
    const surprise = (i: number) => pickStable(SURPRISES, seed, i);
    const prize = pickStable(HIDDEN_TREASURES, seed);
    const dig = (a: Anchor, x: Find) => tap('actor', clue(a).en, clue(a).fr, a.id, clue(a), ['near', a.word], { mark: x.icon, onCorrect: x.line });
    const last = (en: string, fr: string) => tap('actor', en, fr, chest.id, clue(chest), ['where', 'treasure', chest.word], { mark: prize.icon, onCorrect: prize.line });
    const steps: QuestStep[] = [
      say('actor', "I hid a treasure! Let's find it!", "J'ai caché un trésor ! Trouvons-le !", {}, 'happy'),
      marks(spots.map((a) => a.id)),
      dig(s1, surprise(0)),
      dig(s2, surprise(1)),
      ...others.map((a) => say('actor', `It's not near the ${a.word}!`, `Il n'est pas ${nearFr(a.wordFr)} !`)),
      others.length ? last('Where is the treasure?', 'Où est le trésor ?') : last('One more place! Where is the treasure?', 'Plus qu’un endroit ! Où est le trésor ?'),
    ];
    if (tier !== 'beginner') {
      const found = [0, 1, 2, ...(tier === 'expert' ? [3] : [])].map((i): ResponseOption => ({ line: surprise(i).line, icon: surprise(i).icon, correct: i === 0 }));
      steps.push(ask('actor', 'What did we find first?', "Qu'est-ce qu'on a trouvé en premier ?", found, surprise(0).line, ['find'], { onCorrect: surprise(0).line }));
    }
    if (tier === 'expert') {
      const where = [chest, s1, s2, ...others].slice(0, 4).map((a): ResponseOption => ({ line: near(a), correct: a === chest }));
      steps.push(ask('actor', 'Where was the treasure?', 'Où était le trésor ?', where, near(chest), ['near', chest.word], { onCorrect: near(chest) }));
    }
    steps.push(marks([]), end('actor', 'You found the treasure! Bravo, explorer!', 'Tu as trouvé le trésor ! Bravo !'));
    return steps;
  },
  memoryEvent: () => 'found_treasure',
};
