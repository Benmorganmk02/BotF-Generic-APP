import type { Ship } from '../types/ship';
import { normalizeShip } from './shipData';

const STORAGE_KEY = 'rpg_ships';

export function getLocalShips(): Ship[] {
  try { const r = localStorage.getItem(STORAGE_KEY); return r ? (JSON.parse(r) as Ship[]).map(normalizeShip) : []; } catch { return []; }
}
export function saveLocalShip(s: Ship) {
  const ships = getLocalShips();
  const i = ships.findIndex(x => x.id === s.id);
  if (i >= 0) ships[i] = s; else ships.push(s);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(ships));
}
export function deleteLocalShip(id: string) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(getLocalShips().filter(s => s.id !== id)));
}
export function getLocalShip(id: string): Ship | null {
  return getLocalShips().find(s => s.id === id) ?? null;
}
