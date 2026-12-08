import { createContext, useContext } from 'react';
import type { CampaignShipsApi } from '../hooks/useCampaignShips';

/** Present when a ship sheet is open as a campaign copy: the Combat tab can then pick another campaign ship as its target. */
export interface ShipCampaignCtx { api: CampaignShipsApi; selfId: string; campaignId: string }
export const ShipCampaignContext = createContext<ShipCampaignCtx | null>(null);
export const useShipCampaign = () => useContext(ShipCampaignContext);
