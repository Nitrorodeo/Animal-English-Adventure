import { ARCHETYPES } from '../content/archetypes';
import type { ParentRole } from '../content/types';
import { BORN_BY_GAMES, MAX_BABIES } from './family';
import { actorId, getFamily, type GameState } from './state';

/**
 * Naissances gagnées en jouant (demande du parent du 2026-12-01 : « ma fille s'amusait plus à faire des bébés
 * qu'à jouer au jeu »). Premier bébé : 2 jeux réussis avec Papa ET 2 avec Maman. Second : 3 autres avec chacun.
 * Un même jeu refait avec le même parent ne compte qu'une fois ; les grandes aventures ne comptent pas.
 * Les jeux déjà réussis comptent, et ceux faits en avance comptent pour le bébé suivant.
 */
export const BIRTH_GAMES = { first: 2, second: 3 } as const;

export interface ParentGames {
  role: ParentRole;
  /** jeux réussis pour ce bébé, jamais plus que `need` */
  done: number;
  need: number;
  left: number;
}

export interface BirthProgress {
  baby: 1 | 2;
  parents: [ParentGames, ParentGames];
  ready: boolean;
}

/** Jeux différents réussis avec ce parent (ceux qui ont leur coche verte). */
export function parentGamesDone(state: GameState, speciesId: string, role: ParentRole): number {
  const me = actorId({ speciesId, kind: 'adult', role });
  return ARCHETYPES.filter((a) => (state.player.gamesDone[`${me}|${a.id}`] ?? 0) > 0).length;
}

/** Où en est la prochaine naissance ; null = famille au complet. */
export function birthProgress(state: GameState, speciesId: string): BirthProgress | null {
  const { babies } = getFamily(state, speciesId);
  if (babies.length >= MAX_BABIES) return null;
  const second = babies.length === 1;
  const need = second ? BIRTH_GAMES.second : BIRTH_GAMES.first;
  // un premier bébé né avant la règle n'a coûté aucun jeu : on n'en retire aucun à ceux déjà réussis
  const spent = second && babies[0]!.milestones.includes(BORN_BY_GAMES) ? BIRTH_GAMES.first : 0;
  const of = (role: ParentRole): ParentGames => {
    const done = Math.min(need, Math.max(0, parentGamesDone(state, speciesId, role) - spent));
    return { role, done, need, left: need - done };
  };
  const parents: [ParentGames, ParentGames] = [of('father'), of('mother')];
  return { baby: second ? 2 : 1, parents, ready: parents.every((p) => p.left === 0) };
}
