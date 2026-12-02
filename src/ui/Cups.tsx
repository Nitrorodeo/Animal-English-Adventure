/**
 * Écran des deux jeux de 2026-12-01 : les paniers magiques (posés sur un tapis volant, au-dessus de la bulle) et
 * les « ? » de la chasse au trésor. Les règles sont dans engine/runner ; ici, on montre et on écoute le doigt.
 */
import { markAt } from '../content/activities/magic';
import type { Swap } from '../content/cups';
import { COLORS } from '../content/props';
import type { ColorId, PlaceDef } from '../content/types';
import { cupsAlike, starShown, UNOPENED, type CupsState } from '../engine/runner';

/** Milieu d'un panier (en % du décor), de gauche à droite. */
export const cupX = (rank: number, n: number) => 50 + (rank - (n - 1) / 2) * (n > 3 ? 13 : 15);

/** paille des paniers redevenus tous pareils */
const STRAW = '#c48a4a';

function Basket({ color }: { color: ColorId | null }) {
  const fill = color ? COLORS[color].hex : STRAW;
  return (
    <svg className="basket" viewBox="0 0 100 84" aria-hidden>
      <path d="M30 8 Q50 -1 70 8 L82 70 Q50 79 18 70 Z" fill={fill} stroke="#3b2a1a" strokeWidth="3" strokeLinejoin="round" />
      <path d="M28 20 Q50 12 72 20 M25 36 Q50 29 75 36 M22 52 Q50 46 78 52 M40 5 L35 72 M50 3 L50 74 M60 5 L65 72" fill="none" stroke="#0003" strokeWidth="2.5" />
      <path d="M36 13 L30 60" stroke="#fff8" strokeWidth="5" strokeLinecap="round" />
      <path d="M14 70 Q50 81 86 70 Q88 76 84 79 Q50 88 16 79 Q12 76 14 70 Z" fill={fill} stroke="#3b2a1a" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

function Star() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden>
      <path d="M20 2 L25.3 13.7 L38 15 L28.5 23.6 L31.2 36.2 L20 29.8 L8.8 36.2 L11.5 23.6 L2 15 L14.7 13.7 Z" fill="#ffd54f" stroke="#b7791f" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="15.5" cy="19" r="1.7" fill="#3b2a1a" />
      <circle cx="24.5" cy="19" r="1.7" fill="#3b2a1a" />
      <path d="M15.5 23.5 Q20 27.5 24.5 23.5" fill="none" stroke="#3b2a1a" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

interface CupsProps {
  cups: CupsState;
  /** échanges de la manche, pour faire passer un panier devant et l'autre derrière */
  swaps: readonly Swap[];
  /** l'enfant peut toucher un panier */
  active: boolean;
  reveal?: ColorId;
  onTap: (cup: ColorId) => void;
}

export function Cups({ cups, swaps, active, reveal, onTap }: CupsProps) {
  const n = cups.order.length;
  const alike = cupsAlike(cups);
  const moving = cups.swaps > 0 && (cups.phase === 'mix' || cups.phase === 'pick' || cups.phase === 'guess') ? swaps[cups.swaps - 1] : undefined;
  // toujours dans le même ordre à l'écran : c'est la place (left) qui change, et le panier glisse
  const ids = [...cups.order].sort();
  return (
    <div className="cups" style={{ ['--cup-ms' as string]: `${Math.round(cups.ms * 0.9)}ms` }}>
      <span className="cups-carpet" style={{ width: `${n * 14 + 8}%` }} aria-hidden />
      {cups.phase === 'hide' && <span className="cups-star free"><Star /></span>}
      {ids.map((c) => {
        const rank = cups.order.indexOf(c);
        const pass = moving?.[0] === rank ? 'front' : moving?.[1] === rank ? 'behind' : '';
        const up = cups.lifted.includes(c);
        return (
          <button key={c} className={`cup${up ? ' up' : ''}${active && !(up && cups.phase === 'pick') ? ' live' : ''}${reveal === c ? ' reveal' : ''}`} style={{ left: `${cupX(rank, n)}%`, zIndex: pass === 'front' ? 3 : pass === 'behind' ? 1 : 2 }} aria-label={alike ? 'basket' : `${COLORS[c].en} basket`} disabled={!active} onClick={() => onTap(c)}>
            {starShown(cups, c) && <span className="cups-star"><Star /></span>}
            <span key={pass ? cups.swaps : 'still'} className={`cup-body ${pass}`}>
              <Basket color={alike ? null : c} />
            </span>
          </button>
        );
      })}
    </div>
  );
}

interface MarksProps {
  place: PlaceDef;
  marks: Readonly<Record<string, string>>;
  active: boolean;
  reveal?: string;
  onTap: (anchor: string) => void;
}

export function Marks({ place, marks, active, reveal, onTap }: MarksProps) {
  return (
    <>
      {place.anchors.map((a) => {
        const m = marks[a.id];
        if (!m) return null;
        const p = markAt(a);
        const shut = m === UNOPENED;
        return (
          <button key={`${a.id}${shut}`} className={`mark${shut ? '' : ' open'}${reveal === a.id ? ' reveal' : ''}`} style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={a.word} disabled={!active || !shut} onClick={() => onTap(a.id)}>
            {shut ? '?' : m}
          </button>
        );
      })}
    </>
  );
}
