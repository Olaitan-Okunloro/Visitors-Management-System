import { Router } from 'express';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';
import { pool } from '../config/db.js';
import { createTelegramLink, sendTelegramMessage } from '../services/telegramService.js';
const router = Router();
const hostRoles = ['tenant_admin', 'resident', 'employee', 'receptionist', 'security'];

router.get('/status', authenticate, requireTenant, allowRoles(...hostRoles), async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT telegram_username, linked_at FROM telegram_host_links WHERE tenant_id = ? AND user_id = ? LIMIT 1',
      [req.user.tenantId, req.user.id]
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ linked: Boolean(rows[0]), username: rows[0]?.telegram_username || null, linkedAt: rows[0]?.linked_at || null });
  } catch (error) { next(error); }
});

router.post('/link', authenticate, requireTenant, allowRoles(...hostRoles), async (req, res, next) => {
  try {
    const { url, expiresInMinutes } = await createTelegramLink({ tenantId: req.user.tenantId, userId: req.user.id });
    res.status(201).json({ message: 'Open the Telegram link and press Start to connect your account.', url, expiresInMinutes });
  } catch (error) { next(error); }
});


router.delete('/link', authenticate, requireTenant, allowRoles(...hostRoles), async (req, res, next) => {
  try {
    const [result] = await pool.execute(
      'DELETE FROM telegram_host_links WHERE tenant_id = ? AND user_id = ?',
      [req.user.tenantId, req.user.id]
    );
    await pool.execute(
      'UPDATE telegram_link_tokens SET used_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND user_id = ? AND used_at IS NULL',
      [req.user.tenantId, req.user.id]
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({ message: result.affectedRows ? 'Telegram account disconnected.' : 'No Telegram account was linked.', linked: false });
  } catch (error) { next(error); }
});

router.post('/test-message', authenticate, requireTenant, allowRoles(...hostRoles), async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      'SELECT telegram_chat_id FROM telegram_host_links WHERE tenant_id = ? AND user_id = ? LIMIT 1',
      [req.user.tenantId, req.user.id]
    );
    if (!rows[0]) return res.status(409).json({ error: 'Link your Telegram account before requesting a test message.' });
    await sendTelegramMessage(rows[0].telegram_chat_id, 'VisitorsMS test message: your Telegram account is connected successfully. You can now receive visitor approval notifications.');
    res.json({ message: 'Test Telegram message sent.' });
  } catch (error) { next(error); }
});

export default router;
