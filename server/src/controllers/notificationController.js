import { getSupabaseAdmin } from '../services/supabaseAdmin.js';

/**
 * In-app notifications endpoints.
 */
export function createNotificationController(getClient = getSupabaseAdmin) {
  return {
    async listNotifications(req, res, next) {
      try {
        const supabase = getClient();
        const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 20));

        const { data, error } = await supabase
          .from('notifications')
          .select('*')
          .eq('user_id', req.user.id)
          .order('created_at', { ascending: false })
          .limit(limit);

        if (error) return next(error);

        const list = data || [];
        const unreadCount = list.filter((n) => !n.is_read).length;

        return res.status(200).json({ notifications: list, unreadCount });
      } catch (err) {
        return next(err);
      }
    },

    async markAsRead(req, res, next) {
      try {
        const { id } = req.params;
        const supabase = getClient();

        const { data, error } = await supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', id)
          .eq('user_id', req.user.id)
          .select('*')
          .single();

        if (error || !data) {
          return res.status(404).json({ error: 'Notification not found' });
        }

        return res.status(200).json({ notification: data });
      } catch (err) {
        return next(err);
      }
    },

    async markAllRead(req, res, next) {
      try {
        const supabase = getClient();

        const { error } = await supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('user_id', req.user.id)
          .eq('is_read', false);

        if (error) return next(error);

        return res.status(200).json({ message: 'All notifications marked as read' });
      } catch (err) {
        return next(err);
      }
    },
  };
}
