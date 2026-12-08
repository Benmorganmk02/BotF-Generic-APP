import { supabase } from '@/lib/supabaseClient';

/** Ships are saved to the cloud in their own table (supabase/ships.sql); the sheet also keeps a copy on the device. */
export const SHIPS_SETUP_HINT = 'Run supabase/ships.sql in the Supabase SQL editor to save ships to your account. They are kept on this device until then.';

export interface CloudShip { cloudId: string; name: string; data: string }

const missingTable = (message: string) => /ships|schema cache|does not exist|relation/i.test(message);

export async function getShips(): Promise<{ ships: CloudShip[] }> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Not authenticated');
  const { data, error } = await supabase.from('ships').select('*').eq('owner', userData.user.id);
  if (error) throw new Error(missingTable(error.message) ? SHIPS_SETUP_HINT : error.message);
  return { ships: (data ?? []).map(r => ({ cloudId: r.id as string, name: (r.ship_name as string) ?? 'Unnamed', data: (r.ship_data as string) ?? '{}' })) };
}

export async function saveShip(input: { cloudId?: string; name: string; data: string }): Promise<{ cloudId: string }> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Not authenticated');
  const fields = { ship_name: input.name, ship_data: input.data, updated_at: new Date().toISOString() };
  if (input.cloudId) {
    const { error } = await supabase.from('ships').update(fields).eq('id', input.cloudId);
    if (error) throw new Error(missingTable(error.message) ? SHIPS_SETUP_HINT : error.message);
    return { cloudId: input.cloudId };
  }
  const { data, error } = await supabase.from('ships').insert({ ...fields, owner: userData.user.id }).select('id').single();
  if (error) throw new Error(missingTable(error.message) ? SHIPS_SETUP_HINT : error.message);
  return { cloudId: (data as { id: string }).id };
}

export async function deleteShip(input: { cloudId: string }): Promise<void> {
  const { error } = await supabase.from('ships').delete().eq('id', input.cloudId);
  if (error) throw new Error(missingTable(error.message) ? SHIPS_SETUP_HINT : error.message);
}
