/** Joue une manche du tour de magie comme un enfant (outil des tests) : `mistakes` paniers vides soulevés d'abord. */
import type { RunAction, RunState } from './runner';

export function playCups(state: () => RunState, act: (a: RunAction) => unknown, mistakes = 0): void {
  const c = () => state().cups!;
  if (c().phase === 'show') act({ type: 'shuffle' });
  if (c().phase === 'hide') {
    act({ type: 'tapCup', cup: c().order[1]! });
    act({ type: 'shuffle' });
  }
  for (let i = 0; i < 20 && c().phase === 'mix'; i++) act({ type: 'swap' });
  if (c().phase === 'pick') {
    for (const bad of c().order.filter((x) => x !== c().star).slice(0, mistakes)) act({ type: 'tapCup', cup: bad });
    act({ type: 'tapCup', cup: c().star! });
  }
  // l'animal devine : non, puis oui
  if (c().phase === 'guess') act({ type: 'choose', option: mistakes ? 0 : 1 });
  if (c().phase === 'guess2') act({ type: 'choose', option: 0 });
}
