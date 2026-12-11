import { getSupabaseAdmin, isSupabaseConfigured } from '../services/supabaseAdmin.js';

/**
 * Fallback sample kebeles returned only when Supabase is not yet configured in local setup.
 */
const FALLBACK_SAMPLE_KEBELES = [
  { id: '11111111-1111-4111-8111-111111111101', name: 'Kebele 01 (Chiro Center)', name_om: 'Ganda 01 (Wiirtuu Ciroo)', name_am: 'ቀበሌ 01 (ጭሮ መሃል)', delivery_fee: 25 },
  { id: '11111111-1111-4111-8111-111111111102', name: 'Kebele 02 (Oda Bultum Area)', name_om: 'Ganda 02 (Naannoo Odaa Bultum)', name_am: 'ቀበሌ 02 (ኦዳ ቡልቱም አካባቢ)', delivery_fee: 30 },
  { id: '11111111-1111-4111-8111-111111111103', name: 'Kebele 03 (Meda Kelay)', name_om: 'Ganda 03 (Meedaa Keelay)', name_am: 'ቀበሌ 03 (ሜዳ ቀላይ)', delivery_fee: 35 },
  { id: '11111111-1111-4111-8111-111111111104', name: 'Kebele 04 (Arada)', name_om: 'Ganda 04 (Aradaa)', name_am: 'ቀበሌ 04 (አራዳ)', delivery_fee: 25 },
  { id: '11111111-1111-4111-8111-111111111105', name: 'Kebele 05 (Burqa Tirtira)', name_om: 'Ganda 05 (Burqaa Tirtiraa)', name_am: 'ቀበሌ 05 (ቡርቃ ትርቲራ)', delivery_fee: 40 },
];

/**
 * Public list of active Chiro City kebeles and their delivery fees.
 */
export function createKebeleController(getClient = getSupabaseAdmin, checkConfigured = isSupabaseConfigured) {
  return {
    async listActiveKebeles(req, res, next) {
      try {
        if (!checkConfigured()) {
          return res.status(200).json({ kebeles: FALLBACK_SAMPLE_KEBELES, source: 'sample' });
        }

        const supabase = getClient();
        const { data, error } = await supabase
          .from('kebeles')
          .select('id, name, name_om, name_am, delivery_fee, is_active')
          .eq('is_active', true)
          .order('name', { ascending: true });

        if (error) {
          return next(error);
        }

        return res.status(200).json({ kebeles: data || [], source: 'database' });
      } catch (err) {
        return next(err);
      }
    },
  };
}
