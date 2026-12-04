import { useChar } from '../../context/CharacterContext';
import type { Firearm } from '../../types/character';
import { gunFireModes, gunFireMode, fireModeLabel, getRoundsLeft, type FireMode } from '../../utils/gunData';
import { burstBullets, burstNote } from '../../utils/burstFire';

/** What each fire mode does, in short (Full-auto is not built yet: it keeps the old one-shared-roll rule). */
const MODE_HINT: Record<FireMode, string> = {
  semi: 'Each shot is its own attack and uses one round. Familiarity sets the shots per round; each extra target takes one shot\'s time and -2 dice at it (Proficiency lowers that).',
  burst: '',
  single: 'Single-action: cock the hammer for each shot. Retargeting is free while you cock it; each extra target takes -2 dice and 1 disadvantage (Proficiency lowers both).',
  full: 'Choose how many bullets; every 2 bullets are an attack at one target (2 targets from Familiarity 2). Later attacks lose more and more dice (Proficiency lowers it); past the bullets Familiarity allows, every 2 add 1 disadvantage.',
};

/** The fire mode switch on an automatic gun (sheet weapon card, NPC card, battle map Attack tab). Saves the choice on
 * the gun. Shows nothing for a gun that is not automatic. */
export default function FireModePicker({ gun, compact = false }: { gun: Firearm; compact?: boolean }) {
  const { setCharacter } = useChar();
  const modes = gunFireModes(gun);
  const mode = gunFireMode(gun);
  if (!mode) return null;
  const set = (m: FireMode) => setCharacter(p => ({ ...p, firearms: (p.firearms ?? []).map(g => (g.id === gun.id ? { ...g, fireMode: m } : g)) }));
  const hint = mode === 'burst' ? `${burstNote(Math.max(1, burstBullets(getRoundsLeft(gun))))}. Uses up to 3 rounds, all at one target. Familiarity sets the bursts per round, like semi-auto shots.` : MODE_HINT[mode];
  return (
    <div className={compact ? 'flex items-center gap-1 flex-wrap' : 'space-y-0.5'}>
      <div className="flex items-center gap-1.5 flex-wrap">
        {!compact && <span className="text-xs text-muted-foreground shrink-0">Fire mode:</span>}
        {modes.length > 1 ? (
          <div className="inline-flex rounded-md border border-border overflow-hidden" role="radiogroup" aria-label={`${gun.name} fire mode`}>
            {modes.map(m => (
              <button key={m} role="radio" aria-checked={m === mode} onClick={() => set(m)}
                className={`px-2 py-0.5 text-[10px] font-semibold transition-colors ${m === mode ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-muted-foreground hover:bg-muted'}`}>{fireModeLabel(m)}</button>
            ))}
          </div>
        ) : <span className="text-[11px] font-semibold text-foreground">{fireModeLabel(mode)}</span>}
      </div>
      {!compact && hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
