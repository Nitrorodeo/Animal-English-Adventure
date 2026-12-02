/**
 * Le tour de magie (2026-12-01, à la place du cache-cache jugé « nul » pour 7 ans) : une étoile est cachée
 * sous un panier de couleur, les paniers se mélangent, il faut retrouver l'étoile. Phrases et mélanges sont
 * écrits ici, une seule fois, pour le lecteur de scènes, l'écran et le catalogue des voix.
 */
import { COLORS } from './props';
import type { ColorId, Line } from './types';

const L = (en: string, fr: string): Line => ({ en, fr });

/** Paniers du jeu, quatre couleurs bien différentes. */
export const CUP_COLORS: readonly ColorId[] = ['red', 'blue', 'yellow', 'green'];

const frCup = (c: ColorId) => `le panier ${COLORS[c].fr}`;

/** « Under the red basket! » (réponse, et écho quand l'enfant cache l'étoile elle-même) */
export const underCup = (c: ColorId): Line => L(`Under the ${COLORS[c].en} basket!`, `Sous ${frCup(c)} !`);
export const foundCup = (c: ColorId): Line => L(`Yes! It's under the ${COLORS[c].en} basket!`, `Oui ! Elle est sous ${frCup(c)} !`);
export const hintCup = (c: ColorId): Line => L(`Look under the ${COLORS[c].en} basket!`, `Regarde sous ${frCup(c)} !`);
export const guessCup = (c: ColorId): Line => L(`Is it under the ${COLORS[c].en} basket?`, `Est-elle sous ${frCup(c)} ?`);
export const EMPTY_CUP: Line = L("Oh! It's empty!", "Oh ! C'est vide !");
export const GUESSED_CUP: Line = L('Hooray! I found the star!', "Hourra ! J'ai trouvé l'étoile !");
export const ABRACADABRA: Line = L('Abracadabra!', 'Abracadabra !');
/** réponses aux essais de l'animal (rang 0 : oui, rang 1 : non) */
export const CUP_YES_NO: readonly { line: Line; icon: string }[] = [
  { line: L('Yes, it is!', 'Oui !'), icon: '👍' },
  { line: L("No, it isn't.", 'Non.'), icon: '👎' },
];

/** Deux rangs échangés. */
export type Swap = readonly [number, number];

/** Les paniers après un échange. */
export function swapCups(order: readonly ColorId[], [a, b]: Swap): ColorId[] {
  const out = [...order];
  [out[a], out[b]] = [out[b]!, out[a]!];
  return out;
}

/** Les paniers après tous les échanges. */
export const mixCups = (cups: readonly ColorId[], swaps: readonly Swap[]): ColorId[] => swaps.reduce<ColorId[]>((o, s) => swapCups(o, s), [...cups]);

/** Premier essai de l'animal (toujours faux, c'est plus drôle) : le premier panier, de gauche à droite, sans étoile. */
export const firstGuess = (order: readonly ColorId[], star: ColorId): ColorId => order.find((c) => c !== star)!;

/**
 * Un mélange reproductible : jamais deux fois le même échange de suite, un échange sur deux au moins
 * déplace l'étoile (sinon il n'y a rien à suivre des yeux), et elle ne revient pas à sa place de départ.
 */
export function makeSwaps(n: number, count: number, start: number, seed: number): Swap[] {
  const pairs: Swap[] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) pairs.push([a, b]);
  let at = start;
  let h = seed >>> 0;
  const out: Swap[] = [];
  for (let i = 0; i < count; i++) {
    const last = out[out.length - 1];
    const landing = (p: Swap) => (p[0] === at ? p[1] : p[1] === at ? p[0] : at);
    let pool = pairs.filter((p) => !(last && p[0] === last[0] && p[1] === last[1]));
    if (i % 2 === 0 && i < count - 1) pool = pool.filter((p) => landing(p) !== at);
    if (i === count - 1) pool = pool.filter((p) => landing(p) !== start);
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    const pick = pool[(h >>> 8) % pool.length]!;
    at = landing(pick);
    out.push(pick);
  }
  return out;
}
