import { useState } from 'react';
import { ENGAGEMENTS, ENGAGEMENT_HELP, ENGAGEMENT_LABELS, GOOD_RANGES, homeRange, lengthSummary, rangeDis } from '../../utils/engagement';
import type { Engagement, WeaponLength } from '../../utils/engagement';

/** The engagement range a sheet or NPC-card attack is made at (the battle map measures it itself). Starts at the
 * weapon's best range. */
export function useEngagementRange(len: WeaponLength) {
  const [at, setAt] = useState<Engagement>(homeRange(len));
  return { at, setAt, dis: rangeDis(len, at) };
}

/** Picks the range; shows whether the weapon has disadvantage there. */
export default function EngagementPicker({ len, at, onChange, compact = false }: { len: WeaponLength; at: Engagement; onChange: (r: Engagement) => void; compact?: boolean }) {
  const lvl = rangeDis(len, at);
  return (
    <span className="inline-flex items-center gap-1 flex-wrap text-[11px]" title={lengthSummary(len)}>
      {!compact && <span className="text-muted-foreground">Range</span>}
      <select value={at} onChange={e => onChange(e.target.value as Engagement)} aria-label="Engagement range"
        className="h-6 rounded-md border border-border bg-background px-1 text-[11px] text-foreground">
        {ENGAGEMENTS.map(r => (
          <option key={r} value={r}>{ENGAGEMENT_LABELS[r]}{compact ? '' : ` (${ENGAGEMENT_HELP[r]})`}{GOOD_RANGES[len].includes(r) ? ' ✓' : ''}</option>
        ))}
      </select>
      {lvl > 0 && <span className="text-amber-400 font-semibold">{lvl >= 2 ? 'double ' : ''}disadvantage</span>}
    </span>
  );
}
