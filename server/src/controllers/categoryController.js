import { getSupabaseAdmin, isSupabaseConfigured } from '../services/supabaseAdmin.js';

const FALLBACK_CATEGORIES = [
  { id: '22222222-2222-4222-8222-222222222201', name: 'Vegetables', name_om: 'Kuduraalee', name_am: 'አትክልቶች', slug: 'vegetables' },
  { id: '22222222-2222-4222-8222-222222222202', name: 'Fruits', name_om: 'Fuduraalee', name_am: 'ፍራፍሬዎች', slug: 'fruits' },
  { id: '22222222-2222-4222-8222-222222222203', name: 'Grains & Pulses', name_om: 'Midhaan fi Shumburaa', name_am: 'እህል እና ጥራጥሬ', slug: 'grains-pulses' },
  { id: '22222222-2222-4222-8222-222222222204', name: 'Herbs & Spices', name_om: "Baala Urgooftuu fi Mi'eessituu", name_am: 'ቅመማ ቅመም', slug: 'herbs-spices' },
  { id: '22222222-2222-4222-8222-222222222205', name: 'Dairy & Eggs', name_om: 'Aannan fi Hanqaaquu', name_am: 'ወተት እና እንቁላል', slug: 'dairy-eggs' },
];

/**
 * Public active categories controller.
 */
export function createCategoryController(
  getClient = getSupabaseAdmin,
  checkConfigured = isSupabaseConfigured
) {
  return {
    async listActiveCategories(req, res, next) {
      try {
        if (!checkConfigured()) {
          return res.status(200).json({ categories: FALLBACK_CATEGORIES, source: 'sample' });
        }

        const supabase = getClient();
        const { data, error } = await supabase
          .from('categories')
          .select('id, name, name_om, name_am, slug, is_active')
          .eq('is_active', true)
          .order('name', { ascending: true });

        if (error) {
          return next(error);
        }

        return res.status(200).json({ categories: data || [], source: 'database' });
      } catch (err) {
        return next(err);
      }
    },
  };
}
