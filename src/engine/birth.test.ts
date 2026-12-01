import { describe, expect, it } from 'vitest';
// @ts-expect-error -- Node est là en test ; le projet n'embarque pas ses types
import { readFileSync } from 'node:fs';
import habitat from '../ui/Habitat.tsx?raw';
import { ARCHETYPES } from '../content/archetypes';
import { SPECIES } from '../content/species';
import type { ParentRole } from '../content/types';
import { BIRTH_LEFT, BIRTH_SOON } from '../content/utterances';
import { clipFor } from '../audio/clips';
import { BIRTH_GAMES, birthProgress, parentGamesDone } from './birth';
import { createBaby } from './family';
import { actorGames } from './quests';
import { loadGame, memoryStorage, saveGame } from './save';
import { gameKey, getFamily, newGameState, withFamily, type GameState } from './state';

const styles = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const ids = ARCHETYPES.map((a) => a.id);
/** réussit les jeux n° `from` à `to` (exclu) avec ce parent */
function play(s: GameState, role: ParentRole, from: number, to: number, speciesId = 'lion'): GameState {
  const gamesDone = { ...s.player.gamesDone };
  for (const id of ids.slice(from, to)) gamesDone[gameKey({ speciesId, kind: 'adult', role }, id)] = 1;
  return { ...s, player: { ...s.player, gamesDone } };
}
function birth(s: GameState, sex: 'girl' | 'boy', name: string): GameState {
  const r = createBaby(getFamily(s, 'lion'), sex, name, name);
  if (!r.ok) throw new Error(r.error);
  return withFamily(s, r.family);
}
const counts = (s: GameState) => birthProgress(s, 'lion')!.parents.map((p) => `${p.done}/${p.need}`);

describe('naissances gagnées en jouant', () => {
  it('au début, aucun bébé : il manque 2 jeux avec Papa et 2 avec Maman', () => {
    const p = birthProgress(newGameState(), 'lion')!;
    expect(p.baby).toBe(1);
    expect(p.ready).toBe(false);
    expect(counts(newGameState())).toEqual(['0/2', '0/2']);
  });

  it('il faut les deux parents : quatre jeux avec Papa seul ne suffisent pas', () => {
    let s = play(newGameState(), 'father', 0, 4);
    expect(counts(s)).toEqual(['2/2', '0/2']);
    expect(birthProgress(s, 'lion')!.ready).toBe(false);
    s = play(s, 'mother', 0, 1);
    expect(birthProgress(s, 'lion')!.ready).toBe(false);
    s = play(s, 'mother', 1, 2);
    expect(birthProgress(s, 'lion')!.ready).toBe(true);
  });

  it('le même jeu refait, une autre espèce, un bébé, la simple conversation : rien de cela ne compte', () => {
    const s = play(newGameState(), 'father', 0, 1);
    s.player.gamesDone['lion:father|' + ids[0]] = 9;
    s.player.gamesDone['lion:father|chat'] = 3;
    s.player.gamesDone['lion:baby:b1|' + ids[1]] = 1;
    expect(parentGamesDone(play(s, 'father', 0, 6, 'owl'), 'lion', 'father')).toBe(1);
  });

  it('second bébé : 3 autres jeux avec chacun, le compteur repart à 0/3', () => {
    let s = birth(play(play(newGameState(), 'father', 0, 2), 'mother', 0, 2), 'girl', 'Kiara');
    expect(birthProgress(s, 'lion')!.baby).toBe(2);
    expect(counts(s)).toEqual(['0/3', '0/3']);
    s = play(play(s, 'father', 2, 5), 'mother', 2, 4);
    expect(counts(s)).toEqual(['3/3', '2/3']);
    expect(birthProgress(s, 'lion')!.ready).toBe(false);
    s = play(s, 'mother', 4, 5);
    expect(birthProgress(s, 'lion')!.ready).toBe(true);
    s = birth(s, 'boy', 'Kion');
    expect(birthProgress(s, 'lion')).toBeNull();
  });

  it('les jeux faits en avance comptent pour le second bébé', () => {
    const s = birth(play(play(newGameState(), 'father', 0, 4), 'mother', 0, 2), 'girl', 'Kiara');
    expect(counts(s)).toEqual(['2/3', '0/3']);
  });

  it('un bébé déjà né reste, et aucun des jeux déjà réussis n’est retiré', () => {
    let s = birth(newGameState(), 'girl', 'Kiara');
    const fam = getFamily(s, 'lion');
    s = withFamily(s, { ...fam, babies: fam.babies.map((b) => ({ ...b, milestones: ['born'] })) });
    expect(counts(s)).toEqual(['0/3', '0/3']);
    s = play(play(s, 'father', 0, 3), 'mother', 0, 3);
    expect(getFamily(s, 'lion').babies).toHaveLength(1);
    expect(birthProgress(s, 'lion')!.ready).toBe(true);
  });

  it('le compte est le même après une sauvegarde relue', () => {
    const s = birth(play(play(newGameState(), 'father', 0, 4), 'mother', 0, 3), 'girl', 'Kiara');
    const storage = memoryStorage();
    saveGame(storage, s);
    const back = loadGame(storage).state;
    expect(birthProgress(back, 'lion')).toEqual(birthProgress(s, 'lion'));
  });

  it('chaque parent de chaque espèce a assez de jeux pour les deux bébés', () => {
    const total = BIRTH_GAMES.first + BIRTH_GAMES.second;
    for (const sp of SPECIES.filter((x) => x.familyReady))
      for (const role of ['father', 'mother'] as const)
        expect(actorGames(newGameState(), sp, { speciesId: sp.id, kind: 'adult', role }).length, `${sp.id} ${role}`).toBeGreaterThanOrEqual(total);
  });

  it('les phrases dites couvrent tous les restes possibles et ont leur voix enregistrée', () => {
    expect(BIRTH_LEFT).toHaveLength(Math.max(BIRTH_GAMES.first, BIRTH_GAMES.second));
    expect(clipFor(BIRTH_SOON.en, 'narrator', [])).toBeDefined();
    for (const r of ['father', 'mother'] as const) for (const l of BIRTH_LEFT) expect(clipFor(l.en, r, []), `${r} ${l.en}`).toBeDefined();
  });

  it('le décor montre le compteur tant que ce n’est pas prêt, et la naissance seulement ensuite', () => {
    expect(habitat).toContain('{birth && !birth.ready && !night && (');
    expect(habitat).toContain('{birth?.ready && !night && (');
    expect(habitat.match(/setShowFamily\(true\)/g)).toHaveLength(1);
  });

  it('le compteur reste discret : une pastille, et le détail seulement une fois touchée', () => {
    expect(habitat).toContain('className="birth-btn" onClick={toggle} aria-expanded={open}');
    expect(habitat).toMatch(/\{open && \(\s*<div className="birth-panel"/);
    const size = Number(/\.birth-btn \{[^}]*width: ([\d.]+)cqw/.exec(styles)![1]);
    expect(size).toBeLessThanOrEqual(5);
  });
});
