import { supabase } from '../config/supabaseClient.js';
import { validateAndCompressProductImage } from '../utils/imageCompression.js';

export async function listActiveKebeles() {
  const { data, error } = await supabase
    .from('kebeles')
    .select('*')
    .eq('is_active', true)
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function listActiveCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('name', { ascending: true });
  if (error) throw new Error(error.message);
  return data || [];
}

async function attachFarmers(products) {
  if (!products.length) return products;
  const farmerIds = [...new Set(products.map((p) => p.farmer_id))];
  const { data: farmers } = await supabase
    .from('public_farmer_profiles')
    .select('*')
    .in('id', farmerIds);

  const map = new Map((farmers || []).map((f) => [f.id, f]));
  return products.map((p) => ({ ...p, farmer: map.get(p.farmer_id) || null }));
}

export async function listPublicProducts({ query = '', categoryId = '', sort = 'freshness', page = 1, limit = 12 } = {}) {
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let q = supabase
    .from('products')
    .select('*, category:categories(id, name, name_om, name_am, slug)', { count: 'exact' })
    .eq('is_active', true)
    .gt('stock_qty', 0);

  if (query.trim()) {
    const safe = query.trim().replace(/[%_]/g, '');
    q = q.or(`name.ilike.%${safe}%,description.ilike.%${safe}%`);
  }
  if (categoryId) {
    q = q.eq('category_id', categoryId);
  }
  if (sort === 'price_asc') {
    q = q.order('price', { ascending: true });
  } else if (sort === 'price_desc') {
    q = q.order('price', { ascending: false });
  } else {
    q = q.order('harvest_date', { ascending: false }).order('created_at', { ascending: false });
  }

  const { data, count, error } = await q.range(from, to);
  if (error) throw new Error(error.message);

  const enriched = await attachFarmers(data || []);
  const total = count || 0;
  return {
    products: enriched,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getPublicProduct(productId) {
  const { data, error } = await supabase
    .from('products')
    .select('*, category:categories(id, name, name_om, name_am, slug)')
    .eq('id', productId)
    .eq('is_active', true)
    .gt('stock_qty', 0)
    .single();
  if (error || !data) throw new Error('Product not found');
  const [enriched] = await attachFarmers([data]);
  return enriched;
}

export async function getMarketPriceBoard() {
  const { data, error } = await supabase
    .from('products')
    .select('name, unit, price, category:categories(name, name_om, name_am)')
    .eq('is_active', true)
    .gt('stock_qty', 0);
  if (error) throw new Error(error.message);

  const groups = new Map();
  for (const p of data || []) {
    const cleanName = p.name.replace(/\s*\[Sample\]\s*$/i, '').trim();
    const key = `${cleanName.toLowerCase()}::${p.unit}`;
    const price = Number(p.price);
    if (!groups.has(key)) {
      groups.set(key, {
        product_name: cleanName,
        unit: p.unit,
        category: p.category,
        min_price: price,
        max_price: price,
        total_price: price,
        listings_count: 1,
      });
    } else {
      const g = groups.get(key);
      g.min_price = Math.min(g.min_price, price);
      g.max_price = Math.max(g.max_price, price);
      g.total_price += price;
      g.listings_count += 1;
    }
  }

  return Array.from(groups.values())
    .map((g) => ({
      ...g,
      min_price: Math.round(g.min_price * 100) / 100,
      avg_price: Math.round((g.total_price / g.listings_count) * 100) / 100,
      max_price: Math.round(g.max_price * 100) / 100,
    }))
    .sort((a, b) => a.product_name.localeCompare(b.product_name));
}

export async function listPublicFeedback(limit = 6) {
  const { data, error } = await supabase
    .from('public_feedback')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return [];
  return data || [];
}

// Farmer CRUD
export async function listFarmerProducts(farmerId) {
  const { data, error } = await supabase
    .from('products')
    .select('*, category:categories(id, name, name_om, name_am)')
    .eq('farmer_id', farmerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function uploadProductImage(farmerId, file) {
  const compressed = await validateAndCompressProductImage(file);
  const ext = compressed.type === 'image/png' ? 'png' : compressed.type === 'image/webp' ? 'webp' : 'jpg';
  const filePath = `${farmerId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

  const { error: upErr } = await supabase.storage
    .from('product-images')
    .upload(filePath, compressed, { contentType: compressed.type, upsert: false });
  if (upErr) throw new Error(upErr.message);

  const { data } = supabase.storage.from('product-images').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function saveFarmerProduct(farmerId, payload, editingId = null) {
  if (editingId) {
    const { data, error } = await supabase
      .from('products')
      .update(payload)
      .eq('id', editingId)
      .eq('farmer_id', farmerId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data;
  }
  const { data, error } = await supabase
    .from('products')
    .insert({ ...payload, farmer_id: farmerId })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteFarmerProduct(farmerId, productId) {
  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', productId)
    .eq('farmer_id', farmerId);

  if (error) {
    if (error.code === '23503' || /foreign key constraint/i.test(error.message)) {
      const { error: archErr } = await supabase
        .from('products')
        .update({ is_active: false, stock_qty: 0 })
        .eq('id', productId)
        .eq('farmer_id', farmerId);
      if (archErr) throw new Error(archErr.message);
      return { archived: true };
    }
    throw new Error(error.message);
  }
  return { archived: false };
}
