import { describe, expect, it } from 'vitest';
import manifest from '../content/voiceManifest.json';
import { clipOf, parseClip } from './clips';
import { clipPlaybackRate } from './speech';
import { paceOf, VOICE_OF_ROLE, VOICE_PACE, type VoiceRole } from './voiceKey';

/**
 * Un débit normal et articulé, phrase par phrase (2026-12-01 : « quand on clique […] sur un des bébés, c'est trop
 * rapide, on comprend rien, je veux un débit normal, compréhensible et articulé »). Avant, la correction était la
 * même pour toute une voix : les phrases les plus courtes sortaient deux fois plus vite que les autres.
 * Les débits sont mesurés à l'enregistrement par tools/tts/generate_voices.py.
 */
const ROLES: VoiceRole[] = ['narrator', 'father', 'mother', 'girl', 'boy'];
const CLIPS = Object.entries(manifest.clips as Record<string, string>);

describe('débit de chaque phrase', () => {
  it('« fichier#72 » se lit à 72 %', () => {
    expect(parseClip('audio/voice/x.mp3#72')).toEqual({ src: 'audio/voice/x.mp3', pace: 0.72 });
    expect(parseClip('audio/voice/x.mp3')).toEqual({ src: 'audio/voice/x.mp3', pace: null });
    expect(clipOf('Une phrase jamais enregistrée', 'father', [])).toBeUndefined();
  });

  it('chaque phrase enregistrée a été mesurée ; aucune n’est accélérée, aucune n’est trop étirée', () => {
    const bad = CLIPS.filter(([, v]) => {
      const { pace } = parseClip(v);
      return pace === null || pace > 1 || pace < 0.55;
    });
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('presque rien n’est ralenti de plus d’un tiers à la lecture : ce qui allait bien trop vite a été redit', () => {
    const hard = CLIPS.filter(([, v]) => parseClip(v).pace! < 0.65);
    expect(hard.length / CLIPS.length).toBeLessThan(0.03);
  });

  it('une phrase sans mesure garde la correction de sa voix, jamais une accélération', () => {
    for (const r of ROLES) {
      expect(VOICE_PACE[VOICE_OF_ROLE[r]], r).toBeDefined();
      expect(paceOf(r), r).toBeLessThanOrEqual(1);
    }
  });

  it('le réglage du parent agit toujours par-dessus', () => {
    expect(clipPlaybackRate(0.8, false, 0.7)).toBeCloseTo(0.7);
    expect(clipPlaybackRate(1, false, 0.7)).toBeCloseTo(0.875);
  });
});
