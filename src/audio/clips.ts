/**
 * Table des enregistrements (1,5 Mo, ≈ 20 000 phrases). Chargée à part par speech.ts (`import()`), pour que
 * l'écran titre s'affiche sans attendre ce fichier (audit du 2026-11-25 : programme de 2,7 Mo d'un seul bloc).
 */
import manifest from '../content/voiceManifest.json';
import { clipKey, DEFAULT_PLAYER_NAME, normalizeNames, VOICE_OF_ROLE, type VoiceRole } from './voiceKey';

const CLIPS: Readonly<Record<string, string>> = manifest.clips;

/** Un enregistrement : son fichier, et sa vitesse de lecture (1 = telle quelle), mesurée phrase par phrase. */
export interface Clip {
  src: string;
  pace: number | null;
}

/** « audio/voice/x.mp3#72 » → fichier, et 0,72 : cette phrase est lue à 72 % (tools/tts/generate_voices.py, raw_pace). */
export function parseClip(value: string): Clip {
  const [src, pct] = value.split('#');
  return { src: src!, pace: pct ? Number(pct) / 100 : null };
}

/** Enregistrement d'une phrase anglaise, ou undefined s'il n'existe pas. */
export function clipOf(text: string, role: VoiceRole | undefined, names: readonly string[]): Clip | undefined {
  const v = clipFor(text, role, names);
  return v === undefined ? undefined : parseClip(v);
}

/** Chemin (et débit) de l'enregistrement d'une phrase anglaise, ou undefined s'il n'existe pas. */
export function clipFor(text: string, role: VoiceRole | undefined, names: readonly string[], clips: Readonly<Record<string, string>> = CLIPS): string | undefined {
  const normalized = normalizeNames(text.trim(), [DEFAULT_PLAYER_NAME, ...names]);
  return clips[clipKey(VOICE_OF_ROLE[role ?? 'narrator'], normalized)];
}
