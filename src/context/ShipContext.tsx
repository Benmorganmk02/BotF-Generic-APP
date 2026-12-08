import { createContext, useContext, ReactNode } from 'react';
import type { Ship } from '../types/ship';

interface Ctx {
  ship: Ship;
  setShip: (updater: Ship | ((prev: Ship) => Ship)) => void;
}
const ShipContext = createContext<Ctx | null>(null);

export function ShipProvider({ ship, setShip, children }: { ship: Ship; setShip: Ctx['setShip']; children: ReactNode }) {
  return <ShipContext.Provider value={{ ship, setShip }}>{children}</ShipContext.Provider>;
}

export function useShip() {
  const ctx = useContext(ShipContext);
  if (!ctx) throw new Error('useShip must be used within ShipProvider');
  return ctx;
}
