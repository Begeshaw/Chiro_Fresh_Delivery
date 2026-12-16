import { callEdgeFunction, supabase } from '../config/supabaseClient.js';
import { validateVerificationFile } from '../utils/imageCompression.js';

export async function getAdminReports() {
  try {
    return await callEdgeFunction('admin-ops', { method: 'GET' });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    const [{ data: users }, { data: products }, { data: orders }, { data: items }, { data: payments }] =
      await Promise.all([
        supabase.from('profiles').select('id, role, approval_status'),
        supabase.from('products').select('id, is_active, stock_qty'),
        supabase.from('orders').select('id, status, total_amount, created_at, kebele:kebeles(name)'),
        supabase.from('order_items').select('order_id, product_name, quantity, line_total'),
        supabase.from('payments').select('id, provider, status, amount'),
      ]);

    const userCounts = { total: 0, customers: 0, farmers: 0, delivery: 0, pendingApprovals: 0 };
    for (const u of users || []) {
      userCounts.total += 1;
      if (u.role === 'customer') userCounts.customers += 1;
      if (u.role === 'farmer') userCounts.farmers += 1;
      if (u.role === 'delivery') userCounts.delivery += 1;
      if (u.approval_status === 'pending') userCounts.pendingApprovals += 1;
    }

    const statusCounts = {};
    const kebeleMap = new Map();
    const salesByDayMap = new Map();
    const deliveredIds = new Set();
    let totalDeliveredSales = 0;

    for (const o of orders || []) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
      const kName = o.kebele?.name || 'Unknown';
      kebeleMap.set(kName, (kebeleMap.get(kName) || 0) + 1);
      if (o.status === 'delivered') {
        deliveredIds.add(o.id);
        const amt = Number(o.total_amount || 0);
        totalDeliveredSales = Math.round((totalDeliveredSales + amt) * 100) / 100;
        const day = (o.created_at || '').slice(0, 10);
        salesByDayMap.set(day, Math.round(((salesByDayMap.get(day) || 0) + amt) * 100) / 100);
      }
    }

    const prodMap = new Map();
    for (const it of items || []) {
      if (!deliveredIds.has(it.order_id)) continue;
      const prev = prodMap.get(it.product_name) || { name: it.product_name, quantity: 0, revenue: 0 };
      prev.quantity += Number(it.quantity || 0);
      prev.revenue = Math.round((prev.revenue + Number(it.line_total || 0)) * 100) / 100;
      prodMap.set(it.product_name, prev);
    }

    return {
      userCounts,
      totalProducts: (products || []).length,
      activeProducts: (products || []).filter((p) => p.is_active && p.stock_qty > 0).length,
      totalOrders: (orders || []).length,
      totalDeliveredSales,
      statusCounts,
      topProducts: Array.from(prodMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6),
      demandByKebele: Array.from(kebeleMap.entries()).map(([kebele, count]) => ({ kebele, count })),
      salesByDay: Array.from(salesByDayMap.entries())
        .map(([date, sales]) => ({ date, sales }))
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-7),
      paymentsCount: (payments || []).length,
    };
  }
}

export async function adminUpdateUserStatus(userId, approvalStatus) {
  try {
    return await callEdgeFunction('admin-ops', {
      method: 'POST',
      body: { action: 'update_user_status', user_id: userId, approval_status: approvalStatus },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    const { data, error } = await supabase
      .from('profiles')
      .update({ approval_status: approvalStatus })
      .eq('id', userId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { user: data };
  }
}

export async function adminReviewVerification(verificationId, decision, rejectionReason = '') {
  return callEdgeFunction('admin-ops', {
    method: 'POST',
    body: {
      action: 'review_verification',
      verification_id: verificationId,
      decision,
      rejection_reason: rejectionReason,
    },
  });
}

export async function adminCreateSettlement(payload) {
  return callEdgeFunction('admin-ops', {
    method: 'POST',
    body: { action: 'create_settlement', ...payload },
  });
}

export async function adminMarkSettlementPaid(settlementId, referenceNote = '') {
  return callEdgeFunction('admin-ops', {
    method: 'POST',
    body: { action: 'pay_settlement', settlement_id: settlementId, reference_note: referenceNote },
  });
}

// Direct Admin RLS-authorized queries
export async function adminListUsers({ role = '', approvalStatus = '' } = {}) {
  let q = supabase.from('profiles').select('*').order('created_at', { ascending: false });
  if (role) q = q.eq('role', role);
  if (approvalStatus) q = q.eq('approval_status', approvalStatus);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminListAllOrders(statusFilter = '') {
  let q = supabase
    .from('orders')
    .select('*, kebele:kebeles(name), farmer:profiles!orders_farmer_id_fkey(full_name, farm_name), customer:profiles!orders_customer_id_fkey(full_name, phone)')
    .order('created_at', { ascending: false })
    .limit(60);
  if (statusFilter) q = q.eq('status', statusFilter);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminListReadyOrders() {
  const { data, error } = await supabase
    .from('orders')
    .select('*, kebele:kebeles(name), farmer:profiles!orders_farmer_id_fkey(full_name, farm_name)')
    .in('status', ['confirmed', 'preparing'])
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []).filter((o) => o.payment_method === 'cod' || o.payment_status === 'paid');
}

export async function adminListAllProducts() {
  const { data, error } = await supabase
    .from('products')
    .select('*, category:categories(name), farmer:profiles!products_farmer_id_fkey(full_name, farm_name)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminToggleProductActive(productId, isActive) {
  const { error } = await supabase.from('products').update({ is_active: isActive }).eq('id', productId);
  if (error) throw new Error(error.message);
}

export async function adminListCategories() {
  const { data, error } = await supabase.from('categories').select('*').order('name');
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminCreateCategory(payload) {
  const { error } = await supabase.from('categories').insert(payload);
  if (error) throw new Error(error.message);
}

export async function adminListKebeles() {
  const { data, error } = await supabase.from('kebeles').select('*').order('name');
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminCreateKebele(payload) {
  const { error } = await supabase.from('kebeles').insert(payload);
  if (error) throw new Error(error.message);
}

export async function adminToggleKebele(id, isActive) {
  const { error } = await supabase.from('kebeles').update({ is_active: isActive }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function adminListSettlements() {
  const { data, error } = await supabase
    .from('settlements')
    .select('*, farmer:profiles!settlements_farmer_id_fkey(full_name, farm_name)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminListPayments() {
  const { data, error } = await supabase
    .from('payments')
    .select('*, order:orders(order_number, payment_method)')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminListFeedback() {
  const { data, error } = await supabase
    .from('public_feedback')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function adminListVerifications() {
  const { data, error } = await supabase
    .from('farmer_verifications')
    .select('*, farmer:profiles!farmer_verifications_farmer_id_fkey(full_name, farm_name, phone)')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function getSignedVerificationDocUrl(docPath) {
  if (!docPath) return null;
  const { data, error } = await supabase.storage
    .from('verification-docs')
    .createSignedUrl(docPath, 120);
  if (error) return null;
  return data?.signedUrl || null;
}

// Farmer verification & settlements self-reads
export async function farmerListMyVerifications(farmerId) {
  const { data, error } = await supabase
    .from('farmer_verifications')
    .select('*')
    .eq('farmer_id', farmerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function farmerSubmitVerification(farmerId, { nationalIdOrLicense, farmSize, notes, file }) {
  let docPath = null;
  if (file) {
    const validFile = validateVerificationFile(file);
    const ext = validFile.name.split('.').pop() || 'jpg';
    docPath = `${farmerId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('verification-docs')
      .upload(docPath, validFile, { contentType: validFile.type });
    if (upErr) throw new Error(upErr.message);
  }

  const { data, error } = await supabase
    .from('farmer_verifications')
    .insert({
      farmer_id: farmerId,
      national_id_or_license: nationalIdOrLicense,
      farm_size_hectares: farmSize ? Number(farmSize) : null,
      document_path: docPath,
      notes: notes || null,
      status: 'pending',
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function farmerGetSettlementsSummary(farmerId) {
  const [{ data: delivered }, { data: settlements }] = await Promise.all([
    supabase.from('orders').select('subtotal').eq('farmer_id', farmerId).eq('status', 'delivered'),
    supabase.from('settlements').select('*').eq('farmer_id', farmerId).order('created_at', { ascending: false }),
  ]);

  const totalGrossSales = (delivered || []).reduce((s, o) => s + Number(o.subtotal || 0), 0);
  const totalSettled = (settlements || [])
    .filter((s) => s.status === 'paid')
    .reduce((s, x) => s + Number(x.net_amount || 0), 0);
  return {
    summary: { deliveredOrdersCount: (delivered || []).length, totalGrossSales, totalSettled },
    settlements: settlements || [],
  };
}
