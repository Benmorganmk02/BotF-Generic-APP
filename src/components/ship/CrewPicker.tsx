import { getLocalCharacters } from '../../utils/storage';
import type { CrewRef } from '../../types/ship';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Connect one of your characters to a place on the ship (captain, pilot, the crew of a module). The character stays where it is;
 * the ship reads it when it rolls. */
export default function CrewPicker({ value, onChange, label, noneLabel = 'Nobody', className = '' }: {
  value?: CrewRef; onChange: (v: CrewRef | undefined) => void; label: string; noneLabel?: string; className?: string;
}) {
  const chars = getLocalCharacters();
  const missing = !!value && !chars.some(c => c.id === value.characterId);
  return (
    <Select value={value?.characterId ?? '__none__'} onValueChange={id => {
      if (id === '__none__') { onChange(undefined); return; }
      const c = chars.find(x => x.id === id);
      if (c) onChange({ characterId: c.id, name: c.name || 'Unnamed' });
    }}>
      <SelectTrigger aria-label={label} className={className}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="__none__">{noneLabel}</SelectItem>
        {missing && value && <SelectItem value={value.characterId}>{value.name} (not on this device)</SelectItem>}
        {chars.map(c => <SelectItem key={c.id} value={c.id}>{c.name || 'Unnamed'}{c.player ? ` (${c.player})` : ''}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
