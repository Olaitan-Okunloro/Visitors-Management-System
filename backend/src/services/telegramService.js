import { randomBytes } from 'node:crypto';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { sha256, randomUUID } from '../utils/crypto.js';

const apiBase = () => `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}`;
let polling = false;
let offset = 0;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function telegramRequest(method, body) {
  const response = await fetch(`${apiBase()}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.description || `Telegram ${method} failed`);
  return data.result;
}

export async function sendTelegramMessage(chatId, text, extra = {}) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error('Telegram bot is not configured.');
  return telegramRequest('sendMessage', { chat_id: chatId, text, ...extra });
}

async function handleStart(message) {
  const chatId = String(message.chat?.id || '');
  const telegramUserId = String(message.from?.id || '');
  const username = message.from?.username || null;
  const payload = (message.text || '').trim().split(/\s+/)[1] || '';
  if (!payload.startsWith('link_') || !chatId || !telegramUserId) {
    await sendTelegramMessage(chatId, 'Welcome to VisitorsMS Approval Assistant. To link your account, start from the Telegram connection page in your VisitorsMS account.');
    return;
  }
  const rawToken = payload.slice(5);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [tokens] = await connection.execute(
      `SELECT id, tenant_id, user_id FROM telegram_link_tokens
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1 FOR UPDATE`,
      [sha256(rawToken)]
    );
    const linkToken = tokens[0];
    if (!linkToken) {
      await connection.rollback();
      await sendTelegramMessage(chatId, 'This account-linking link is invalid or expired. Please generate a new link from VisitorsMS.');
      return;
    }
    const [existingChat] = await connection.execute(
      'SELECT tenant_id, user_id FROM telegram_host_links WHERE telegram_chat_id = ? LIMIT 1 FOR UPDATE', [chatId]
    );
    if (existingChat[0] && (existingChat[0].tenant_id !== linkToken.tenant_id || existingChat[0].user_id !== linkToken.user_id)) {
      await connection.rollback();
      await sendTelegramMessage(chatId, 'This Telegram account is already linked to another VisitorsMS account. Contact your organisation administrator if you need help.');
      return;
    }
    await connection.execute(
      `INSERT INTO telegram_host_links (id, tenant_id, user_id, telegram_chat_id, telegram_user_id, telegram_username, linked_at)
       VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())
       ON DUPLICATE KEY UPDATE telegram_chat_id=VALUES(telegram_chat_id), telegram_user_id=VALUES(telegram_user_id), telegram_username=VALUES(telegram_username), linked_at=UTC_TIMESTAMP()`,
      [randomUUID(), linkToken.tenant_id, linkToken.user_id, chatId, telegramUserId, username]
    );
    await connection.execute('UPDATE telegram_link_tokens SET used_at = UTC_TIMESTAMP() WHERE id = ?', [linkToken.id]);
    await connection.commit();
    await sendTelegramMessage(chatId, 'Your Telegram account is now linked to VisitorsMS. You can receive visitor approval notifications here.');
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

export function startTelegramPolling() {
  if (!env.TELEGRAM_BOT_TOKEN || polling) return;
  polling = true;
  (async () => {
    console.log('VisitorsMS Telegram bot polling started.');
    while (polling) {
      try {
        const updates = await telegramRequest('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] });
        for (const update of updates) {
          offset = update.update_id + 1;
          if (update.message?.text?.startsWith('/start')) {
            try { await handleStart(update.message); }
            catch (error) { console.error('Telegram update could not be processed:', error.message); }
          }
          if (update.callback_query) {
            try { await handleApprovalCallback(update.callback_query); }
            catch (error) { console.error('Telegram approval callback could not be processed:', error.message); }
          }
        }
      } catch (error) {
        console.error('Telegram polling error:', error.message);
        await sleep(5000);
      }
    }
  })();
}

export async function createTelegramLink({ tenantId, userId }) {
  const rawToken = randomBytes(32).toString('hex');
  const id = randomUUID();
  await pool.execute(
    `UPDATE telegram_link_tokens SET used_at = UTC_TIMESTAMP() WHERE tenant_id = ? AND user_id = ? AND used_at IS NULL`,
    [tenantId, userId]
  );
  await pool.execute(
    `INSERT INTO telegram_link_tokens (id, tenant_id, user_id, token_hash, expires_at)
     VALUES (?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 15 MINUTE))`,
    [id, tenantId, userId, sha256(rawToken)]
  );
  return { url: `https://t.me/${env.TELEGRAM_BOT_USERNAME}?start=link_${rawToken}`, expiresInMinutes: 15 };
}

// Phase 2: send an approval request to the linked host after a visitor registration.
export async function notifyHostOfVisitorApplication({ tenantId, applicationId }) {
  const [rows] = await pool.execute(
    `SELECT va.id, va.tenant_id, va.host_user_id, va.reference, va.visitor_name,
            va.visitor_phone, va.purpose, va.destination, va.expected_arrival,
            thl.telegram_chat_id
     FROM visitor_applications va
     LEFT JOIN telegram_host_links thl
       ON thl.tenant_id = va.tenant_id AND thl.user_id = va.host_user_id
     WHERE va.id = ? AND va.tenant_id = ? LIMIT 1`,
    [applicationId, tenantId]
  );
  const application = rows[0];
  if (!application?.telegram_chat_id) return { status: 'not_linked' };

  const approveToken = randomBytes(24).toString('hex');
  const rejectToken = randomBytes(24).toString('hex');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const token of [approveToken, rejectToken]) {
      await connection.execute(
        `INSERT INTO telegram_approval_actions
         (id, tenant_id, application_id, host_user_id, token_hash, expires_at)
         VALUES (?, ?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 48 HOUR))`,
        [randomUUID(), tenantId, applicationId, application.host_user_id, sha256(token)]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }

  const arrival = application.expected_arrival
    ? new Date(application.expected_arrival).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })
    : 'Not specified';
  const message = [
    'VISITOR APPROVAL REQUEST',
    '',
    `Visitor: ${application.visitor_name}`,
    `Phone: ${application.visitor_phone}`,
    `Purpose: ${application.purpose}`,
    `Destination: ${application.destination || 'Not specified'}`,
    `Expected arrival: ${arrival}`,
    `Application reference: ${application.reference}`,
    '',
    'Please review this visit and choose an action below. This approval request expires in 48 hours.'
  ].join('\n');
  try {
    await sendTelegramMessage(application.telegram_chat_id, message, {
      reply_markup: { inline_keyboard: [[
        { text: 'Approve visit', callback_data: `vmsa:${approveToken}` },
        { text: 'Reject visit', callback_data: `vmsr:${rejectToken}` }
      ]] }
    });
    return { status: 'sent' };
  } catch (error) {
    console.error('Telegram host notification failed:', error.message);
    return { status: 'failed' };
  }
}

async function handleApprovalCallback(callbackQuery) {
  const callbackId = callbackQuery.id;
  const data = String(callbackQuery.data || '');
  const match = data.match(/^vms([ar]):([a-f0-9]{48})$/i);
  if (!match) {
    await telegramRequest('answerCallbackQuery', { callback_query_id: callbackId, text: 'This action is not recognised.', show_alert: true });
    return;
  }
  const decision = match[1].toLowerCase() === 'a' ? 'approved' : 'rejected';
  const rawToken = match[2];
  const chatId = String(callbackQuery.message?.chat?.id || '');
  const telegramUserId = String(callbackQuery.from?.id || '');
  const connection = await pool.getConnection();
  let resultText = 'This approval link is invalid or has expired.';
  let alert = true;
  try {
    await connection.beginTransaction();
    const [actionRows] = await connection.execute(
      `SELECT id, tenant_id, application_id, host_user_id
       FROM telegram_approval_actions
       WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP()
       LIMIT 1 FOR UPDATE`, [sha256(rawToken)]
    );
    const action = actionRows[0];
    if (action) {
      const [linkRows] = await connection.execute(
        `SELECT telegram_chat_id, telegram_user_id FROM telegram_host_links
         WHERE tenant_id = ? AND user_id = ? LIMIT 1 FOR UPDATE`,
        [action.tenant_id, action.host_user_id]
      );
      const link = linkRows[0];
      if (!link || link.telegram_chat_id !== chatId || link.telegram_user_id !== telegramUserId) {
        resultText = 'Only the linked host can process this approval.';
      } else {
        const [appRows] = await connection.execute(
          `SELECT id, reference, approval_status FROM visitor_applications
           WHERE id = ? AND tenant_id = ? AND host_user_id = ? LIMIT 1 FOR UPDATE`,
          [action.application_id, action.tenant_id, action.host_user_id]
        );
        const application = appRows[0];
        if (!application) resultText = 'The visitor application could not be found.';
        else if (!['pending', 'more_info'].includes(application.approval_status)) resultText = 'This application already has a final decision.';
        else {
          await connection.execute(
            `UPDATE visitor_applications
             SET approval_status = ?, decision_reason = ?, decided_by = ?, decided_at = UTC_TIMESTAMP(), updated_at = UTC_TIMESTAMP()
             WHERE id = ? AND tenant_id = ?`,
            [decision, decision === 'rejected' ? 'Rejected by host via Telegram' : 'Approved by host via Telegram', action.host_user_id, application.id, action.tenant_id]
          );
          if (decision === 'approved') {
            const [detailRows] = await connection.execute(
              `SELECT expected_arrival FROM visitor_applications WHERE id = ? AND tenant_id = ? LIMIT 1`,
              [application.id, action.tenant_id]
            );
            const { makePin, pinLookupHash } = await import('../utils/crypto.js');
            const bcrypt = (await import('bcryptjs')).default;
            const qrToken = randomBytes(32).toString('hex');
            const pin = makePin();
            const pinHash = await bcrypt.hash(pin, 12);
            const expiresAt = new Date(Math.max(Date.now(), new Date(detailRows[0].expected_arrival).getTime()) + env.ACCESS_PASS_TTL_HOURS * 3600_000);
            await connection.execute('UPDATE access_passes SET revoked_at = UTC_TIMESTAMP() WHERE application_id = ? AND revoked_at IS NULL', [application.id]);
            await connection.execute(
              `INSERT INTO access_passes (id, tenant_id, application_id, qr_token_hash, pin_hash, pin_lookup_hash, expires_at, issued_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
              [randomUUID(), action.tenant_id, application.id, sha256(qrToken), pinHash, pinLookupHash(pin), expiresAt]
            );
          }
          await connection.execute('UPDATE telegram_approval_actions SET used_at = UTC_TIMESTAMP() WHERE application_id = ? AND tenant_id = ? AND used_at IS NULL', [application.id, action.tenant_id]);
          await connection.execute(
            `INSERT INTO audit_logs (id, tenant_id, actor_user_id, entity_type, entity_id, action, metadata_json, created_at)
             VALUES (?, ?, ?, 'visitor_application', ?, ?, JSON_OBJECT('channel', 'telegram'), UTC_TIMESTAMP())`,
            [randomUUID(), action.tenant_id, action.host_user_id, application.id, `host.${decision}`]
          );
          resultText = decision === 'approved'
            ? `Visit ${application.reference} approved. The visitor can now retrieve their QR code and PIN through the VisitorsMS access-pass page.`
            : `Visit ${application.reference} rejected.`;
          alert = false;
        }
      }
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    console.error('Telegram approval action failed:', error.message);
    resultText = 'We could not process this action. Please try again or use VisitorsMS.';
  } finally { connection.release(); }

  await telegramRequest('answerCallbackQuery', { callback_query_id: callbackId, text: resultText, show_alert: alert });
  if (!alert && callbackQuery.message?.chat?.id) {
    const original = callbackQuery.message.text || 'Visitor approval request';
    await telegramRequest('editMessageText', {
      chat_id: callbackQuery.message.chat.id,
      message_id: callbackQuery.message.message_id,
      text: `${original}\n\n${resultText}`
    });
  }
}
