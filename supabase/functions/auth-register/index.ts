import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return errorResponse('Method not allowed', 405);
  }

  try {
    const body = await req.json();
    const role = String(body.role || 'customer').trim();

    if (role === 'admin') {
      return errorResponse('Administrator accounts cannot be self-registered', 403);
    }
    if (!['customer', 'farmer', 'delivery'].includes(role)) {
      return errorResponse('Role must be customer, farmer, or delivery', 400);
    }

    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const fullName = String(body.full_name || '').trim();
    const phone = String(body.phone || '').trim();

    if (!email || !email.includes('@')) return errorResponse('Valid email is required', 400);
    if (password.length < 8) return errorResponse('Password must be at least 8 characters', 400);
    if (fullName.length < 2) return errorResponse('Full name is required', 400);
    if (phone.length < 9) return errorResponse('Valid phone number is required', 400);
    if (role === 'farmer' && !String(body.farm_name || '').trim()) {
      return errorResponse('Farm name is required for farmer accounts', 400);
    }
    if (role === 'delivery' && !String(body.vehicle_type || '').trim()) {
      return errorResponse('Vehicle type is required for delivery accounts', 400);
    }

    const supabase = getAdminClient();
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName, phone, role },
    });

    if (createErr || !created?.user) {
      const msg = createErr?.message || 'Registration failed';
      return errorResponse(msg, msg.toLowerCase().includes('already') ? 409 : 400);
    }

    const userId = created.user.id;
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .update({
        full_name: fullName,
        phone,
        kebele_id: body.kebele_id || null,
        farm_name: role === 'farmer' ? String(body.farm_name).trim() : null,
        farm_location: role === 'farmer' && body.farm_location ? String(body.farm_location).trim() : null,
        vehicle_type: role === 'delivery' ? String(body.vehicle_type).trim() : null,
      })
      .eq('id', userId)
      .select('*')
      .single();

    if (profErr) return errorResponse(profErr.message, 500);

    return jsonResponse(
      {
        message:
          profile.approval_status === 'pending'
            ? 'Registration successful. Your account is pending administrator approval.'
            : 'Registration successful. You can now log in.',
        user: {
          id: userId,
          email: created.user.email,
          role: profile.role,
          approval_status: profile.approval_status,
        },
      },
      201
    );
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Server error', 500);
  }
});
