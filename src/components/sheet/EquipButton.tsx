import { useChar } from '../../context/CharacterContext';
import { equippedMeleeId } from '../../utils/opportunity';

/** Equips a melee weapon: the one in hand decides the character's reach and its opportunity attacks on the battle map. */
export default function EquipButton({ id }: { id: string }) {
  const { character: c, setCharacter } = useChar();
  const on = equippedMeleeId(c) === id;
  return (
    <button type="button" onClick={() => setCharacter(p => ({ ...p, equippedMelee: id }))} disabled={on}
      className={`h-6 rounded-md border px-1.5 text-[11px] font-semibold ${on ? 'border-primary bg-primary/15 text-primary cursor-default' : 'border-border text-muted-foreground hover:text-foreground'}`}
      title={on ? 'In hand: its ranges decide opportunity attacks on the battle map' : 'Take this weapon in hand (its ranges decide opportunity attacks on the battle map)'}>
      {on ? 'Equipped' : 'Equip'}
    </button>
  );
}
