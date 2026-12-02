/** Le tour de magie et la chasse au trésor, à la place du cache-cache (2026-12-01). */
import { describe, expect, it } from 'vitest';
import { ACTIVITY_BY_ID } from '../content/activities';
import { LOW, markAt, nearFr, treasureSpots } from '../content/activities/magic';
import { ARCHETYPES } from '../content/archetypes';
import { CUP_COLORS, firstGuess, makeSwaps, mixCups } from '../content/cups';
import { SPECIES } from '../content/species';
import type { ActivityCtx, QuestScript, StepOf, Tier } from '../content/types';
import { getBiome } from '../content/world';
import { playCups } from './playCups';
import { canAdvance, cupsAlike, revealTarget, runAction, starShown, startRun, UNOPENED, type RunAction, type RunResult } from './runner';
import { finalizeSteps } from './script';

const TIERS: Tier[] = ['beginner', 'intermediate', 'expert'];
const FAMILIES = SPECIES.filter((s) => s.playable && s.familyReady);
const ctx = (speciesId: string, placeId: string): ActivityCtx => ({ species: SPECIES.find((s) => s.id === speciesId)!, place: getBiome(placeId as never), actorKind: 'adult', role: 'father', babies: ['girl', 'boy'], memories: [] });
const build = (id: string, tier: Tier, speciesId = 'lion', placeId = 'africa_baobab', choice?: string) => {
  const c = ctx(speciesId, placeId);
  const d = ACTIVITY_BY_ID[id]!;
  return d.build(c, tier, choice ?? d.choices(c)[0]!)!;
};
const script = (id: string, tier: Tier): QuestScript => ({ id: `${id}:${tier}`, archetypeId: id, speciesId: 'lion', biomeId: 'africa_baobab', actorKind: 'adult', tier, steps: finalizeSteps(build(id, tier), { tier, babies: 2, seed: 1 }) } as unknown as QuestScript);
const cupsOf = (tier: Tier) => build('hide_and_seek', tier).filter((s): s is StepOf<'cups'> => s.kind === 'cups');

/** un petit script fait d'une seule étape */
const only = (steps: QuestScript['steps']): QuestScript => ({ ...script('hide_and_seek', 'beginner'), steps: [...steps, { kind: 'celebrate', speaker: 'actor', line: { en: 'Bravo!', fr: 'Bravo !' } }] });

describe('le tour de magie remplace le cache-cache', () => {
  it('même identifiant (coches vertes gardées), chez papa et les bébés ; plus de « trouve-moi » dans ce jeu', () => {
    const a = ARCHETYPES.find((x) => x.id === 'hide_and_seek')!;
    expect([a.titleEn, a.roles]).toEqual(['Magic baskets', ['father', 'baby']]);
    for (const t of TIERS) expect(build('hide_and_seek', t).some((s) => s.kind === 'seek')).toBe(false);
  });

  it('plus on avance, plus il y a de paniers et de vitesse : vif dès le début (7 ans), jamais illisible', () => {
    expect(TIERS.map((t) => cupsOf(t)[0]!.cups.length)).toEqual([3, 3, 4]);
    const ms = TIERS.map((t) => Math.min(...cupsOf(t).map((s) => s.ms)));
    expect(ms[0]!).toBeGreaterThan(ms[1]!);
    expect(ms[1]!).toBeGreaterThan(ms[2]!);
    expect(ms[2]!).toBeGreaterThanOrEqual(220);
    expect(Math.max(...cupsOf('beginner').map((s) => s.ms))).toBeLessThanOrEqual(500);
    expect(TIERS.map((t) => Math.min(...cupsOf(t).map((s) => s.swaps.length)))).toEqual([6, 8, 10]);
    expect(TIERS.map((t) => cupsOf(t).some((s) => s.mode === 'hide'))).toEqual([false, true, true]);
  });

  it('le mélange déplace vraiment l’étoile, jamais deux fois de suite le même échange', () => {
    for (const n of [3, 4])
      for (const count of [5, 6, 7, 8, 9, 10, 12])
      for (let seed = 1; seed < 60; seed++)
        for (let start = 0; start < n; start++) {
          const cups = CUP_COLORS.slice(0, n);
          const sw = makeSwaps(n, count, start, seed);
          expect(sw).toHaveLength(count);
          expect(mixCups(cups, sw).indexOf(cups[start]!)).not.toBe(start);
          sw.slice(1).forEach((s, i) => expect(s).not.toEqual(sw[i]));
        }
  });

  it('à chaque niveau, « gauche, milieu, droite » dit bien où est l’étoile', () => {
    for (const choice of CUP_COLORS) {
      const steps = build('hide_and_seek', 'intermediate', 'lion', 'africa_baobab', choice);
      const c = steps.find((s): s is StepOf<'cups'> => s.kind === 'cups')!;
      const q = steps.find((s): s is StepOf<'ask'> => s.kind === 'ask')!;
      expect(q.options.findIndex((o) => o.correct)).toBe(mixCups(c.cups, c.swaps).indexOf(c.star));
    }
  });

  it('on suit l’étoile des yeux, on se trompe (panier vide, levé), on est aidé, on trouve', () => {
    const sc = only([cupsOf('beginner')[0]!]);
    let r: RunResult = startRun(sc);
    const act = (a: RunAction) => (r = runAction(sc, r.state, a));
    expect(r.state.cups).toMatchObject({ phase: 'show' });
    expect(r.state.cups!.lifted).toEqual([r.state.cups!.star]);
    act({ type: 'tapCup', cup: r.state.cups!.star! }); // toucher un panier lance le tour
    expect(r.state.cups).toMatchObject({ phase: 'mix', lifted: [] });
    expect(cupsAlike(r.state.cups!)).toBe(true); // tous pareils : la couleur ne dit plus rien
    const star = r.state.cups!.star!;
    expect(starShown(r.state.cups!, star)).toBe(true); // le temps que le panier redescende
    // pendant le mélange, toucher ne fait rien
    act({ type: 'tapCup', cup: 'red' });
    expect(r.state.cups!.phase).toBe('mix');
    // dès le premier échange et jusqu'à ce qu'on la trouve, l'étoile ne se voit plus du tout
    for (let i = 0; i < 20 && r.state.cups!.phase === 'mix'; i++) {
      act({ type: 'swap' });
      expect(starShown(r.state.cups!, star)).toBe(false);
    }
    expect(r.state.cups!.phase).toBe('pick');
    expect(cupsAlike(r.state.cups!)).toBe(true);
    const bad = r.state.cups!.order.filter((c) => c !== r.state.cups!.star);
    act({ type: 'tapCup', cup: bad[0]! });
    expect(cupsAlike(r.state.cups!)).toBe(false); // les couleurs reviennent pour écouter l'indice
    expect(r.state.bubble!.line.en).toBe(`Look under the ${r.state.cups!.star} basket!`);
    act({ type: 'tapCup', cup: bad[1]! });
    expect(r.state.cups!.lifted).toEqual(bad);
    expect(revealTarget(sc, r.state)).toEqual({ cup: r.state.cups!.star });
    expect(canAdvance(sc, r.state)).toBe(false);
    expect(r.state.cups!.order.some((c) => starShown(r.state.cups!, c))).toBe(false); // deux paniers vides levés, l'étoile toujours cachée
    act({ type: 'tapCup', cup: r.state.cups!.star! });
    expect(r.state.cups!.phase).toBe('done');
    expect(starShown(r.state.cups!, star)).toBe(true);
    expect(canAdvance(sc, r.state)).toBe(true);
  });

  it('à elle de cacher : l’animal se trompe d’abord, elle dit « non », puis « oui »', () => {
    const sc = only([cupsOf('expert').find((s) => s.mode === 'hide')!]);
    let r: RunResult = startRun(sc);
    expect(r.state.cups).toMatchObject({ phase: 'hide', star: null });
    const said: string[] = [];
    playCups(() => r.state, (a) => { r = runAction(sc, r.state, a); said.push(...r.say.map((u) => u.line.en)); });
    expect(said.some((t) => t.startsWith('Is it under the'))).toBe(true);
    expect(said).toContain("Oh! It's empty!");
    expect(said).toContain('Hooray! I found the star!');
    expect(r.state.answers.at(-1)).toMatchObject({ correct: true });
    expect(firstGuess(['red', 'blue'], 'red')).toBe('blue');
  });
});

describe('la chasse au trésor', () => {
  it('se joue partout, pour tous les animaux, aux trois niveaux', () => {
    let n = 0;
    for (const sp of FAMILIES)
      for (const b of sp.allowedBiomes) {
        const c = ctx(sp.id, b);
        const d = ACTIVITY_BY_ID.treasure_hunt!;
        expect(d.choices(c).length, b).toBeGreaterThanOrEqual(2);
        for (const choice of d.choices(c))
          for (const t of TIERS) {
            const steps = d.build(c, t, choice)!;
            const shown = steps.find((s): s is StepOf<'marks'> => s.kind === 'marks')!.show;
            expect(shown.length, `${b} ${t}`).toBeGreaterThanOrEqual(3);
            // les « ? » ne se recouvrent pas, et on peut tous les toucher
            const at = shown.map((id) => markAt(c.place.anchors.find((a) => a.id === id)!));
            at.forEach((p, i) => at.slice(i + 1).forEach((q) => expect(Math.abs(p.x - q.x) >= 10 || Math.abs(p.y - q.y) >= 16, `${b} ${shown}`).toBe(true)));
            for (const p of at) expect(p.x > 2 && p.x < 98 && p.y > 12 && p.y < 98, `${b} ${shown}`).toBe(true);
            // la bulle, en bas, ne cache pas de « ? » (la grotte de glace n'a pas assez d'endroits en haut)
            if (b !== 'an_ice_cave') for (const p of at) expect(p.y, `${b} ${shown}`).toBeLessThanOrEqual(LOW);
            // une seule chose par mot, et le trésor n'est jamais dit avant la fin
            const words = shown.map((id) => c.place.anchors.find((a) => a.id === id)!.word);
            expect(new Set(words).size, b).toBe(words.length);
            const taps = steps.filter((s): s is StepOf<'tapAnchor'> => s.kind === 'tapAnchor');
            expect(taps).toHaveLength(3);
            expect(taps.at(-1)!.anchor).toBe(choice);
            for (const s of taps.slice(0, 2)) expect(s.anchor).not.toBe(choice);
            for (const s of steps) if (s.kind === 'say') expect(s.line.en).not.toContain(`near the ${c.place.anchors.find((a) => a.id === choice)!.word}!`);
            n++;
          }
      }
    expect(n).toBeGreaterThan(500);
  });

  it('expert et intermédiaire : les indices éliminent tout sauf le trésor', () => {
    for (const t of ['intermediate', 'expert'] as Tier[]) {
      const steps = build('treasure_hunt', t);
      const shown = steps.find((s): s is StepOf<'marks'> => s.kind === 'marks')!.show.length;
      const nots = steps.filter((s) => s.kind === 'say' && s.line.en.startsWith("It's not near")).length;
      expect(shown - 2 - nots).toBe(1);
    }
  });

  it('les endroits sans « ? » ne grondent pas, un endroit trouvé reste ouvert', () => {
    const sc = script('treasure_hunt', 'beginner');
    let r: RunResult = startRun(sc);
    const act = (a: RunAction) => (r = runAction(sc, r.state, a));
    while (sc.steps[r.state.index]!.kind !== 'tapAnchor') act({ type: 'advance' });
    const step = sc.steps[r.state.index] as StepOf<'tapAnchor'>;
    const bare = getBiome('africa_baobab').anchors.find((a) => !(a.id in r.state.marks))!;
    act({ type: 'tapAnchor', anchor: bare.id });
    expect(r.state.wrong).toBe(0);
    act({ type: 'tapAnchor', anchor: step.anchor });
    expect(r.state.marks[step.anchor]).toBe(step.mark);
    expect(Object.values(r.state.marks).filter((m) => m === UNOPENED)).toHaveLength(2);
  });

  it('le français se contracte bien', () => {
    expect(['le rocher', 'la fleur', "l'arbre", 'les fleurs'].map(nearFr)).toEqual(['près du rocher', 'près de la fleur', "près de l'arbre", 'près des fleurs']);
    for (const sp of FAMILIES) for (const b of sp.allowedBiomes) for (const a of treasureSpots(getBiome(b), 5)) expect(nearFr(a.wordFr), a.wordFr).toMatch(/^près (du |des |de la |de l['’])/);
  });
});
