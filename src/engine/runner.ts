/**
 * Lecteur de scènes : interprète un QuestScript étape par étape, sans interface ni minuterie.
 * Fonction pure (état + action → nouvel état + phrases à dire) : l'interface ne fait qu'afficher
 * l'état et jouer les phrases. Aucune pénalité : une erreur donne un indice, et après deux
 * erreurs la bonne réponse est montrée (la réussite est alors marquée « aidée »).
 */
import { ABRACADABRA, EMPTY_CUP, firstGuess, foundCup, GUESSED_CUP, guessCup, hintCup, swapCups, underCup } from '../content/cups';
import type { ActAction, ColorId, Line, MoveAction, PlaceId, PropPlacement, QuestScript, QuestStep, Speaker } from '../content/types';
import { COUNT_WORDS, WELL_DONE } from './dialogue';
import type { AnswerRecord } from './skills';

export type Feedback = null | 'try' | 'ok';

export interface Utter {
  who: Speaker;
  line: Line;
  /** phrase d'indice : « Try again! » + indice */
  retry?: boolean;
}

/** Paniers du tour de magie, dans l'ordre où on les voit (de gauche à droite). */
/** Paniers tous pareils : dès « Abracadabra! » et jusqu'au premier panier soulevé — sinon il suffirait de retenir la couleur. */
export const cupsAlike = (c: CupsState): boolean => c.phase === 'mix' || (c.phase === 'pick' && c.lifted.length === 0);
/**
 * L'étoile ne se voit que sous un panier soulevé (et le temps que son panier redescende, avant le premier échange).
 * 2026-12-02, Westimmo : « qu'on ne voie pas l'étoile à un moment donné, il faut vraiment jouer le jeu jusqu'au bout » :
 * dessinée en permanence, elle dépassait sous le panier qui passe derrière (il remonte et rapetisse).
 */
export const starShown = (c: CupsState, cup: ColorId): boolean => c.star === cup && (c.lifted.includes(cup) || (c.phase === 'mix' && c.swaps === 0));

export interface CupsState {
  order: ColorId[];
  /** panier de l'étoile ; null tant que l'enfant ne l'a pas cachée */
  star: ColorId | null;
  /** paniers soulevés */
  lifted: ColorId[];
  /** show : on regarde où elle est ; hide : à l'enfant de la cacher ; placed : elle vient de le faire ;
   *  mix : ils tournent ; pick : à l'enfant de trouver ; guess, guess2 : l'animal devine ; done : trouvée */
  phase: 'show' | 'hide' | 'placed' | 'mix' | 'pick' | 'guess' | 'guess2' | 'done';
  /** échanges déjà faits */
  swaps: number;
  ms: number;
}

export interface RunState {
  index: number;
  /** lieu affiché (change avec les étapes travel) */
  place: PlaceId;
  /** petits objets posés dans le décor */
  props: PropPlacement[];
  /** objets déjà touchés dans l'étape tapProps en cours */
  tapped: string[];
  wrong: number;
  feedback: Feedback;
  /** phrase affichée dans la bulle et qui la dit */
  bubble: Utter | null;
  /** personnages déplacés vers un point du décor */
  moves: Partial<Record<Speaker, { anchor: string; action: MoveAction }>>;
  /** animation en cours */
  acting: { who: Speaker; action: ActAction } | null;
  /** personnage caché (cache-cache) : invisible tant qu'il n'est pas trouvé */
  hiding: { who: Speaker; at: string; found: boolean } | null;
  answers: AnswerRecord[];
  /** trésor montré (étape reward) */
  treasure: string | null;
  /** numéro de voyage (déclenche le fondu) */
  travels: number;
  /** décor de nuit */
  night: boolean;
  /** habits portés : personnage → clés d'objets (PROPS) */
  wearing: Partial<Record<Speaker, string[]>>;
  /** photos prises pendant la scène (points du décor), dans l'ordre */
  photos: string[];
  /** chasse au trésor : point du décor → « ? » ou ce qu'on y a trouvé */
  marks: Record<string, string>;
  /** tour de magie en cours (reste à l'écran jusqu'à la fin du jeu) */
  cups: CupsState | null;
}

/** Endroit pas encore fouillé de la chasse au trésor. */
export const UNOPENED = '❓';

export interface RunResult {
  state: RunState;
  say: Utter[];
}

export type RunAction =
  | { type: 'choose'; option: number }
  | { type: 'tapAnchor'; anchor: string }
  | { type: 'tapProp'; prop: string }
  /** personnage touché : les rôles qu'il tient dans la scène (ex. ['actor', 'father']) */
  | { type: 'tapActor'; who: Speaker[] }
  /** tour de magie : le mélange commence, un échange est terminé, un panier est touché */
  | { type: 'shuffle' }
  | { type: 'swap' }
  | { type: 'tapCup'; cup: ColorId }
  | { type: 'advance' };

/** Durée (ms) des étapes automatiques ; null = la joueuse avance elle-même. */
export function autoDelay(step: QuestStep | undefined): number | null {
  if (!step) return null;
  if (step.kind === 'moveTo') return 2400;
  if (step.kind === 'moveBack') return 1100;
  if (step.kind === 'props' || step.kind === 'marks') return 350;
  if (step.kind === 'scene') return 1200;
  return null;
}

export function startRun(script: QuestScript): RunResult {
  const base: RunState = { index: -1, place: script.biomeId, props: [], tapped: [], wrong: 0, feedback: null, bubble: null, moves: {}, acting: null, hiding: null, answers: [], treasure: null, travels: 0, night: false, wearing: {}, photos: [], marks: {}, cups: null };
  return enter(script, base, 0);
}

/** Entrée dans l'étape i : effets automatiques et première phrase. */
function enter(script: QuestScript, prev: RunState, i: number): RunResult {
  const step = script.steps[i];
  let s: RunState = { ...prev, index: i, tapped: [], wrong: 0, feedback: null, bubble: null, acting: null, treasure: null, hiding: null };
  if (!step) return { state: s, say: [] };
  switch (step.kind) {
    case 'say':
    case 'celebrate':
    case 'ask':
    case 'tapAnchor':
    case 'tapProps':
    case 'command':
    case 'tapActor':
      s.bubble = { who: step.speaker, line: step.line };
      break;
    case 'cups':
      s.bubble = { who: step.speaker, line: step.line };
      s.cups = { order: [...step.cups], star: step.mode === 'watch' ? step.star : null, lifted: step.mode === 'watch' ? [step.star] : [], phase: step.mode === 'watch' ? 'show' : 'hide', swaps: 0, ms: step.ms };
      break;
    case 'marks':
      s.marks = Object.fromEntries(step.show.map((id) => [id, UNOPENED]));
      break;
    case 'scene':
      s.night = step.night;
      break;
    case 'seek':
      s.bubble = { who: step.speaker, line: step.line };
      s.hiding = { who: step.hider, at: step.hideAt, found: false };
      break;
    case 'travel':
      s = { ...s, place: step.to, props: [], moves: {}, marks: {}, cups: null, travels: s.travels + 1, bubble: { who: step.speaker, line: step.line } };
      break;
    case 'act':
      s.acting = { who: step.who, action: step.action };
      s.bubble = { who: step.speaker ?? step.who, line: step.line };
      break;
    case 'reward':
      s.treasure = step.treasure;
      s.bubble = { who: step.speaker, line: step.line };
      break;
    case 'moveTo':
      s.moves = { ...s.moves, [step.who ?? 'actor']: { anchor: step.anchor, action: step.action } };
      break;
    case 'moveBack': {
      const moves = { ...s.moves };
      delete moves[step.who ?? 'actor'];
      s.moves = moves;
      break;
    }
    case 'props':
      s.props = step.show;
      break;
  }
  return { state: s, say: s.bubble ? [s.bubble] : [] };
}

/** La joueuse peut passer à la suite (▶). */
export function canAdvance(script: QuestScript, s: RunState): boolean {
  const step = script.steps[s.index];
  if (!step) return false;
  switch (step.kind) {
    case 'say':
    case 'travel':
    case 'act':
    case 'reward':
      return true;
    case 'ask':
    case 'tapAnchor':
    case 'tapProps':
    case 'seek':
    case 'command':
    case 'tapActor':
    case 'cups':
      return s.feedback === 'ok';
    default:
      return autoDelay(step) !== null; // étapes automatiques : avance forcée possible
  }
}

export function isFinished(script: QuestScript, s: RunState): boolean {
  return script.steps[s.index]?.kind === 'celebrate' || s.index >= script.steps.length;
}

function success(s: RunState, who: Speaker, items: string[], onCorrect: Line | undefined, extra: Utter[] = []): RunResult {
  const bubble: Utter = { who, line: onCorrect ?? WELL_DONE };
  return { state: { ...s, feedback: 'ok', bubble, answers: [...s.answers, { items, correct: true, aided: s.wrong > 0 }] }, say: [...extra, bubble] };
}

function failure(s: RunState, who: Speaker, hint: Line, own?: Line): RunResult {
  const bubble: Utter = own ? { who, line: own } : { who, line: hint, retry: true };
  return { state: { ...s, feedback: 'try', wrong: s.wrong + 1, bubble }, say: [bubble] };
}

export function runAction(script: QuestScript, s: RunState, a: RunAction): RunResult {
  const step = script.steps[s.index];
  if (a.type === 'advance') {
    if (!canAdvance(script, s) && !isFinished(script, s)) return { state: s, say: [] };
    return enter(script, s, s.index + 1);
  }
  if (!step || s.feedback === 'ok') return { state: s, say: [] };
  switch (step.kind) {
    case 'ask': {
      if (a.type !== 'choose') break;
      const o = step.options[a.option];
      if (!o) break;
      return o.correct ? success(s, step.speaker, step.items, step.onCorrect) : failure(s, step.speaker, step.hint);
    }
    case 'tapAnchor': {
      if (a.type !== 'tapAnchor') break;
      // chasse au trésor : seuls les endroits encore marqués « ? » comptent, le reste du décor ne gronde pas
      if (step.mark && s.marks[a.anchor] !== UNOPENED) break;
      if (a.anchor !== step.anchor) return failure(s, step.speaker, step.hint);
      return success({ ...s, ...(step.photo ? { photos: [...s.photos, a.anchor] } : {}), ...(step.mark ? { marks: { ...s.marks, [a.anchor]: step.mark } } : {}) }, step.speaker, step.items, step.onCorrect);
    }
    case 'command': {
      if (a.type !== 'choose') break;
      const o = step.options[a.option];
      if (!o) break;
      const who = o.who ?? 'actor';
      const order: Utter = { who: 'narrator', line: o.line };
      const reply: Utter = { who, line: o.reply };
      // ordre impossible (« Fly! » pour un lion) : réponse drôle, ni erreur ni progrès
      if (!o.action) return { state: { ...s, bubble: reply, acting: null }, say: [order, reply] };
      const key = String(a.option);
      const tapped = s.tapped.includes(key) ? s.tapped : [...s.tapped, key];
      const next: RunState = { ...s, tapped, acting: { who, action: o.action }, bubble: reply };
      if (tapped.length < step.need) return { state: next, say: [order, reply] };
      return success(next, step.speaker, step.items, step.onCorrect, [order, reply]);
    }
    case 'tapProps': {
      if (a.type !== 'tapProp' || s.tapped.includes(a.prop)) break;
      if (step.targets.includes(a.prop)) {
        // dans l'ordre : un objet touché trop tôt donne l'indice (sans pénalité)
        if (step.ordered && step.targets[s.tapped.length] !== a.prop) return failure(s, step.speaker, step.hint);
        const tapped = [...s.tapped, a.prop];
        const counted: Utter[] = step.count ? [{ who: step.speaker, line: COUNT_WORDS[tapped.length - 1]! }] : [];
        let next: RunState = { ...s, tapped };
        if (step.wear) {
          const key = s.props.find((p) => p.id === a.prop)?.prop;
          if (key) next = { ...next, wearing: { ...s.wearing, [step.wear]: [...(s.wearing[step.wear] ?? []), key] } };
        }
        if (tapped.length < step.targets.length) {
          const bubble = counted[0] ?? s.bubble;
          return { state: { ...next, bubble }, say: counted };
        }
        return success(next, step.speaker, step.items, step.onCorrect, counted);
      }
      return failure(s, step.speaker, step.hint, step.wrong?.[a.prop]);
    }
    case 'tapActor': {
      if (a.type !== 'tapActor' || !a.who.length) break;
      if (a.who.includes(step.target)) return success({ ...s, acting: { who: step.target, action: step.action } }, step.target, step.items, step.reply);
      // un autre personnage : « Not me! » dit par lui, puis l'indice
      const tapped = a.who.find((w) => w !== 'actor') ?? a.who[0]!;
      return s.wrong >= 1 ? failure(s, step.speaker, step.hint) : failure(s, tapped, step.hint, step.notMe);
    }
    case 'seek': {
      if (a.type !== 'tapAnchor') break;
      if (a.anchor === step.hideAt) {
        const r = success({ ...s, hiding: { who: step.hider, at: step.hideAt, found: true } }, step.hider, step.items, step.found);
        return r;
      }
      // pas ici : la phrase propre d'abord, puis l'indice
      return s.wrong >= 1 ? failure(s, step.speaker, step.hint) : failure(s, step.speaker, step.hint, step.notHere);
    }
    case 'cups': {
      const c = s.cups;
      if (!c) break;
      const to = (cups: Partial<CupsState>, bubble?: Utter): RunResult => ({ state: { ...s, cups: { ...c, ...cups }, ...(bubble ? { bubble } : {}) }, say: bubble ? [bubble] : [] });
      const me = (line: Line): Utter => ({ who: step.speaker, line });
      if (a.type === 'shuffle' && (c.phase === 'show' || c.phase === 'placed')) return to({ phase: 'mix', lifted: [] }, me(ABRACADABRA));
      if (a.type === 'swap' && c.phase === 'mix') {
        const order = swapCups(c.order, step.swaps[c.swaps]!);
        const swaps = c.swaps + 1;
        if (swaps < step.swaps.length) return to({ order, swaps });
        return step.mode === 'watch' ? to({ order, swaps, phase: 'pick' }, me(step.askLine)) : to({ order, swaps, phase: 'guess' }, me(guessCup(firstGuess(order, c.star!))));
      }
      if (a.type === 'tapCup' && c.order.includes(a.cup)) {
        // toucher un panier lance aussi le tour : pas besoin de viser la baguette
        if (c.phase === 'show') return runAction(script, s, { type: 'shuffle' });
        if (c.phase === 'hide') return to({ phase: 'placed', star: a.cup, lifted: [a.cup] }, { who: 'narrator', line: underCup(a.cup) });
        if (c.phase !== 'pick' || c.lifted.includes(a.cup)) break;
        const lifted = [...c.lifted, a.cup];
        if (a.cup === c.star) return success({ ...s, cups: { ...c, lifted, phase: 'done' } }, step.speaker, step.items, foundCup(a.cup));
        // vide : le panier reste levé, les couleurs reviennent, et l'animal dit où chercher
        const f = failure({ ...s, cups: { ...c, lifted } }, step.speaker, hintCup(c.star!));
        return { ...f, say: [me(EMPTY_CUP), ...f.say] };
      }
      if (a.type === 'choose' && (c.phase === 'guess' || c.phase === 'guess2') && (a.option === 0 || a.option === 1)) {
        const right = (c.phase === 'guess2') === (a.option === 0);
        // dans tous les cas le panier se soulève : on voit ensemble si c'était vrai
        const next = { ...s, wrong: s.wrong + (right ? 0 : 1) };
        if (c.phase === 'guess2') return success({ ...next, cups: { ...c, lifted: [...c.lifted, c.star!], phase: 'done' } }, step.speaker, step.items, GUESSED_CUP);
        const ask = me(guessCup(c.star!));
        return { state: { ...next, cups: { ...c, lifted: [firstGuess(c.order, c.star!)], phase: 'guess2' }, bubble: ask }, say: [me(EMPTY_CUP), ask] };
      }
      break;
    }
    default:
      break;
  }
  return { state: s, say: [] };
}

/** Bonne réponse à mettre en évidence (aide après deux erreurs). */
export function revealTarget(script: QuestScript, s: RunState): { anchor?: string; props?: string[]; option?: number; actor?: Speaker; cup?: ColorId } | null {
  const step = script.steps[s.index];
  if (!step || s.wrong < 2 || s.feedback === 'ok') return null;
  if (step.kind === 'ask') return { option: step.options.findIndex((o) => o.correct) };
  if (step.kind === 'cups') return s.cups?.phase === 'pick' && s.cups.star ? { cup: s.cups.star } : null;
  if (step.kind === 'tapAnchor') return { anchor: step.anchor };
  if (step.kind === 'seek') return { anchor: step.hideAt };
  if (step.kind === 'tapActor') return { actor: step.target };
  if (step.kind === 'tapProps') {
    const left = step.targets.filter((t) => !s.tapped.includes(t));
    return { props: step.ordered ? left.slice(0, 1) : left };
  }
  return null;
}
