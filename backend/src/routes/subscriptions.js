import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';
import { randomUUID } from '../utils/crypto.js';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

const router = Router();
const adminOnly = allowRoles('tenant_admin');

router.get('/current', authenticate, requireTenant, adminOnly, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT s.id,s.status,s.billing_interval AS billingInterval,s.amount,s.currency,
              s.trial_starts_at AS trialStartsAt,s.trial_ends_at AS trialEndsAt,
              s.starts_at AS startsAt,s.ends_at AS endsAt,
              p.name AS planName,p.slug AS planSlug,p.features,p.max_users AS maxUsers,p.max_branches AS maxBranches
       FROM subscriptions s LEFT JOIN subscription_plans p ON p.id=s.plan_id
       WHERE s.tenant_id=? AND s.status IN ('trial','active')
       ORDER BY s.created_at DESC LIMIT 1`, [req.user.tenantId]
    );
    const [tenantRows] = await pool.execute(
      `SELECT status AS workspaceStatus,subscription_status AS subscriptionStatus,
              trial_started_at AS trialStartedAt,trial_ends_at AS trialEndsAt,trial_duration_days AS trialDurationDays
       FROM tenants WHERE id=? LIMIT 1`, [req.user.tenantId]
    );
    res.setHeader('Cache-Control','no-store');
    res.json({ subscription: rows[0] || null, workspace: tenantRows[0] || null, gracePeriodDays: 0 });
  } catch (error) { next(error); }
});

router.get('/plans', authenticate, requireTenant, adminOnly, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id,name,slug,description,monthly_price AS monthlyPrice,annual_price AS annualPrice,
              currency,max_users AS maxUsers,max_branches AS maxBranches,features
       FROM subscription_plans WHERE is_active=TRUE ORDER BY monthly_price ASC,name ASC`
    );
    res.json({ plans: rows });
  } catch (error) { next(error); }
});

router.get('/payments', authenticate, requireTenant, adminOnly, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id,reference,provider,amount,currency,status,paid_at AS paidAt,created_at AS createdAt
       FROM subscription_payments WHERE tenant_id=? ORDER BY created_at DESC LIMIT 100`, [req.user.tenantId]
    );
    res.json({ payments: rows });
  } catch (error) { next(error); }
});


// Paystack helpers. The secret key is read only by the backend and is never returned to clients.
function paystackHeaders() {
  if (!env.PAYSTACK_SECRET_KEY) {
    const error = new Error('Paystack is not configured. Add PAYSTACK_SECRET_KEY to the backend environment.');
    error.status = 503;
    throw error;
  }
  return { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' };
}
async function paystackRequest(path, options = {}) {
  const response = await fetch(`https://api.paystack.co${path}`, {
    ...options, headers: { ...paystackHeaders(), ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.status !== true) {
    const error = new Error(payload.message || 'Paystack request failed.');
    error.status = 502;
    throw error;
  }
  return payload.data;
}
function safeSignatureEqual(expected, supplied) {
  if (!supplied || typeof supplied !== 'string') return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(supplied, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
function subscriptionPeriodEnd(from, interval) {
  const date = new Date(from);
  if (interval === 'annual') date.setUTCFullYear(date.getUTCFullYear() + 1);
  else date.setUTCMonth(date.getUTCMonth() + 1);
  return date;
}
async function applyVerifiedPaystackPayment(reference, verified) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [paymentRows] = await connection.execute(
      `SELECT id,tenant_id AS tenantId,subscription_id AS subscriptionId,amount,currency,status,metadata
       FROM subscription_payments WHERE reference=? AND provider='paystack' LIMIT 1 FOR UPDATE`, [reference]
    );
    const payment = paymentRows[0];
    if (!payment) { await connection.rollback(); return { applied:false, reason:'Payment reference not found.' }; }
    if (payment.status === 'successful') { await connection.commit(); return { applied:true, alreadyProcessed:true }; }
    // Paystack may add a processing fee to the amount charged to the customer.
    // `requested_amount` is the original amount initialized by VisitorsMS;
    // `amount` is the total charged, and `fees` is the Paystack fee (all in kobo).
    // Accept the transaction only when the original requested amount matches
    // our stored plan price AND total = requested amount + Paystack-reported fee.
    const expectedBaseAmount = Number(payment.amount);
    const requestedAmount = Number(verified.requested_amount);
    const receivedAmount = Number(verified.amount);
    const reportedFees = Number(verified.fees ?? 0);
    const hasRequestedAmount = Number.isSafeInteger(requestedAmount) && requestedAmount >= 0;
    const hasValidFeeBreakdown = Number.isSafeInteger(reportedFees) && reportedFees >= 0;
    const amountMatches = hasRequestedAmount && hasValidFeeBreakdown
      ? requestedAmount === expectedBaseAmount && receivedAmount === requestedAmount + reportedFees
      : receivedAmount === expectedBaseAmount;

    const referenceMatches = verified.reference === reference;
    const currencyMatches = String(verified.currency || '').toUpperCase() === String(payment.currency).toUpperCase();

    // A verified terminal non-success result must be persisted locally. Previously
    // every non-success response rolled back, leaving declined payments pending
    // forever and causing the Verify payment button to remain visible.
    // A terminal non-success result must be recorded even when Paystack's
    // `amount` differs from the plan price. Paystack checkout can include a
    // customer-paid surcharge (for example ₦101.53 for a ₦100.00 plan), and
    // failed/abandoned transactions must never activate a subscription.
    // Reference and currency still must match. Amount validation remains
    // mandatory for successful payments below.
    if (referenceMatches && currencyMatches &&
        ['failed', 'abandoned'].includes(String(verified.status || '').toLowerCase())) {
      const terminalStatus = String(verified.status).toLowerCase();
      let paymentMetadata = payment.metadata || {};
      if (typeof paymentMetadata === 'string') {
        try { paymentMetadata = JSON.parse(paymentMetadata); } catch { paymentMetadata = {}; }
      }
      paymentMetadata = {
        ...(paymentMetadata && typeof paymentMetadata === 'object' ? paymentMetadata : {}),
        paystackVerification: {
          status: terminalStatus,
          verifiedAt: new Date().toISOString(),
          transactionId: verified.id == null ? null : String(verified.id)
        }
      };
      await connection.execute(
        `UPDATE subscription_payments
         SET status=?,provider_reference=?,paystack_transaction_id=?,paystack_amount=?,
             paystack_requested_amount=?,paystack_fees=?,reconciled_at=UTC_TIMESTAMP(),metadata=?
         WHERE id=? AND status='pending'`,
        [terminalStatus,String(verified.id || ''),verified.id == null ? null : String(verified.id),
         Number.isSafeInteger(receivedAmount) && receivedAmount >= 0 ? receivedAmount : null,
         hasRequestedAmount ? requestedAmount : null,hasValidFeeBreakdown ? reportedFees : null,
         JSON.stringify(paymentMetadata),payment.id]
      );
      await connection.commit();
      return {
        applied:false,
        paymentStatus:terminalStatus,
        reason:terminalStatus === 'failed'
          ? 'Paystack confirmed that this payment failed. Your subscription was not changed.'
          : 'Paystack confirmed that this payment was abandoned. Your subscription was not changed.'
      };
    }

    if (verified.status !== 'success' || !referenceMatches || !amountMatches || !currencyMatches) {
      // Log non-secret comparison fields only. Never log keys, card data,
      // customer email, or authentication tokens.
      console.warn('[VisitorsMS Paystack verification mismatch]', JSON.stringify({
        paymentId: payment.id,
        referenceExpected: reference,
        referenceReceived: verified.reference ?? null,
        statusReceived: verified.status ?? null,
        amountExpectedKobo: expectedBaseAmount,
        requestedAmountKobo: Number.isFinite(requestedAmount) ? requestedAmount : null,
        amountReceivedKobo: Number.isFinite(receivedAmount) ? receivedAmount : null,
        feesReceivedKobo: Number.isFinite(reportedFees) ? reportedFees : null,
        amountMatches,
        currencyExpected: String(payment.currency).toUpperCase(),
        currencyReceived: String(verified.currency || '').toUpperCase(),
        paystackTransactionId: verified.id ?? null
      }));
      await connection.rollback();
      return { applied:false, reason:'Paystack verification did not match the expected payment.' };
    }
    let metadata = payment.metadata || {};
    if (typeof metadata === 'string') { try { metadata = JSON.parse(metadata); } catch { metadata = {}; } }
    const changeRequestId = metadata.changeRequestId;
    if (!changeRequestId) { await connection.rollback(); return { applied:false, reason:'Payment is not linked to a subscription change.' }; }
    const [requestRows] = await connection.execute(
      `SELECT id,tenant_id AS tenantId,subscription_id AS subscriptionId,requested_plan_id AS requestedPlanId,
              requested_billing_interval AS requestedBillingInterval,status
       FROM subscription_change_requests WHERE id=? AND tenant_id=? LIMIT 1 FOR UPDATE`,
      [changeRequestId, payment.tenantId]
    );
    const change = requestRows[0];
    if (!change || change.subscriptionId !== payment.subscriptionId) {
      await connection.rollback(); return { applied:false, reason:'The subscription change is no longer payable.' };
    }
    if (change.status !== 'pending_payment') {
      // A second successful Paystack charge for an already-completed or
      // cancelled request must be recorded accurately, but must never activate
      // the subscription a second time. Flag it for manual refund reconciliation.
      let paymentMetadata = payment.metadata || {};
      if (typeof paymentMetadata === 'string') {
        try { paymentMetadata = JSON.parse(paymentMetadata); } catch { paymentMetadata = {}; }
      }
      paymentMetadata = {
        ...(paymentMetadata && typeof paymentMetadata === 'object' ? paymentMetadata : {}),
        fulfillmentStatus: 'refund_review_required',
        fulfillmentNote: 'Paystack confirmed this charge, but the linked subscription change was no longer payable. Do not activate the subscription again; review this charge for refund.'
      };
      await connection.execute(
        `UPDATE subscription_payments SET status='successful',paid_at=COALESCE(paid_at,UTC_TIMESTAMP()),
         provider_reference=?,metadata=? WHERE id=?`,
        [String(verified.id || ''),JSON.stringify(paymentMetadata),payment.id]
      );
      await connection.execute(
        `INSERT INTO subscription_history (id,tenant_id,subscription_id,action,previous_value,new_value,notes)
         VALUES (?,?,?,?,?,?,?)`,
        [randomUUID(),payment.tenantId,payment.subscriptionId,'duplicate_payment_refund_review',
         JSON.stringify({changeRequestId:change.id,status:change.status}),
         JSON.stringify({paymentReference:reference,paystackTransactionId:String(verified.id || ''),amountKobo:receivedAmount,feesKobo:reportedFees}),
         'Paystack confirmed an additional charge for a subscription change that was no longer payable. No second subscription activation was performed; manual refund review is required.']
      );
      await connection.commit();
      return { applied:false, duplicateCharge:true, reason:'Paystack confirmed this payment, but the subscription change was already completed or cancelled. The additional charge has been recorded for refund review; the subscription was not activated again.' };
    }
    const [planRows] = await connection.execute(
      `SELECT id,name,monthly_price AS monthlyPrice,annual_price AS annualPrice,currency
       FROM subscription_plans WHERE id=? AND is_active=TRUE LIMIT 1 FOR UPDATE`, [change.requestedPlanId]
    );
    const plan = planRows[0];
    if (!plan) { await connection.rollback(); return { applied:false, reason:'The selected subscription plan is no longer active.' }; }
    const expectedAmount = Number(change.requestedBillingInterval === 'annual' ? plan.annualPrice : plan.monthlyPrice);
    if (expectedAmount !== Number(payment.amount) || String(plan.currency).toUpperCase() !== String(payment.currency).toUpperCase()) {
      console.warn('[VisitorsMS Paystack plan-price mismatch]', JSON.stringify({
        paymentId: payment.id,
        reference,
        amountExpectedByCurrentPlanKobo: expectedAmount,
        amountStoredOnPaymentKobo: Number(payment.amount),
        planCurrency: String(plan.currency).toUpperCase(),
        paymentCurrency: String(payment.currency).toUpperCase(),
        requestedBillingInterval: change.requestedBillingInterval
      }));
      await connection.rollback(); return { applied:false, reason:'The plan price has changed since this payment was initialized.' };
    }
    const now = new Date();
    const endsAt = subscriptionPeriodEnd(now, change.requestedBillingInterval);
    await connection.execute(
      `UPDATE subscription_payments SET status='successful',paid_at=UTC_TIMESTAMP(),provider_reference=? WHERE id=?`,
      [String(verified.id || ''), payment.id]
    );
    await connection.execute(
      `UPDATE subscriptions SET plan_id=?,billing_interval=?,status='active',trial_starts_at=NULL,trial_ends_at=NULL,
       starts_at=UTC_TIMESTAMP(),ends_at=?,amount=?,currency=?,updated_at=UTC_TIMESTAMP()
       WHERE id=? AND tenant_id=?`,
      [plan.id,change.requestedBillingInterval,endsAt,expectedAmount,plan.currency,payment.subscriptionId,payment.tenantId]
    );
    await connection.execute(
      `UPDATE subscription_change_requests SET status='completed',effective_at=UTC_TIMESTAMP(),
       notes='Upgrade activated after successful Paystack verification.' WHERE id=?`,
      [change.id]
    );
    await connection.execute(
      `UPDATE tenants SET subscription_status='active',subscription_updated_at=UTC_TIMESTAMP() WHERE id=?`,
      [payment.tenantId]
    );
    await connection.execute(
      `INSERT INTO subscription_history (id,tenant_id,subscription_id,action,previous_value,new_value,notes)
       VALUES (?,?,?,?,?,?,?)`,
      [randomUUID(),payment.tenantId,payment.subscriptionId,'plan_upgraded',
       JSON.stringify({status:'trial'}),JSON.stringify({planId:plan.id,planName:plan.name,billingInterval:change.requestedBillingInterval,amount:expectedAmount,currency:plan.currency}),
       'Activated after Paystack payment verification.']
    );
    await connection.commit();
    return { applied:true, planName:plan.name, endsAt };
  } catch (error) {
    try { await connection.rollback(); } catch {}
    throw error;
  } finally { connection.release(); }
}

// Prepare a renewal payment after the current paid/trial period has ended.
// A scheduled downgrade is converted into a payable request only at its effective boundary.
router.post('/renewal/prepare', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [subscriptionRows] = await connection.execute(
      `SELECT id,plan_id AS planId,billing_interval AS billingInterval,status,
              ends_at AS endsAt,trial_ends_at AS trialEndsAt
       FROM subscriptions WHERE tenant_id=? AND status IN ('trial','active')
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [req.user.tenantId]
    );
    const current = subscriptionRows[0];
    if (!current) { await connection.rollback(); return res.status(409).json({error:'No renewable subscription was found.'}); }
    const boundary = current.status === 'trial' ? (current.trialEndsAt || current.endsAt) : current.endsAt;
    if (!boundary || new Date(boundary).getTime() > Date.now()) {
      await connection.rollback(); return res.status(409).json({error:'Renewal payment can only be prepared when the current subscription period has ended.'});
    }
    if (!current.planId || !['monthly','annual'].includes(current.billingInterval)) {
      await connection.rollback(); return res.status(409).json({error:'This legacy subscription has no billable plan. A Super Admin must assign a plan before renewal.'});
    }
    const [existingRows] = await connection.execute(
      `SELECT id,status,requested_plan_id AS requestedPlanId,requested_billing_interval AS requestedBillingInterval
       FROM subscription_change_requests WHERE tenant_id=? AND subscription_id=?
         AND status IN ('pending_payment','scheduled') ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [req.user.tenantId,current.id]
    );
    let change = existingRows[0];
    if (change && change.status === 'scheduled') {
      await connection.execute(
        `UPDATE subscription_change_requests SET status='pending_payment',
         notes='Renewal payment required. Scheduled plan selection retained; new period activates only after verified payment.'
         WHERE id=? AND status='scheduled'`, [change.id]
      );
      change.status = 'pending_payment';
    }
    if (!change) {
      const [planRows] = await connection.execute('SELECT id FROM subscription_plans WHERE id=? AND is_active=TRUE LIMIT 1',[current.planId]);
      if (!planRows[0]) { await connection.rollback(); return res.status(409).json({error:'The current plan is no longer active. Contact platform support to select a renewal plan.'}); }
      const id = randomUUID();
      await connection.execute(
        `INSERT INTO subscription_change_requests
         (id,tenant_id,subscription_id,current_plan_id,requested_plan_id,current_billing_interval,requested_billing_interval,change_type,status,effective_at,requested_by,notes)
         VALUES (?,?,?,?,?,?,?,'upgrade','pending_payment',UTC_TIMESTAMP(),?,'Renewal payment required; current plan retained.')`,
        [id,req.user.tenantId,current.id,current.planId,current.planId,current.billingInterval,current.billingInterval,req.user.id]
      );
      change = {id,status:'pending_payment',requestedPlanId:current.planId,requestedBillingInterval:current.billingInterval};
    }
    if (change.status !== 'pending_payment') {
      await connection.rollback(); return res.status(409).json({error:'An existing subscription change cannot currently be renewed.'});
    }
    await connection.commit();
    return res.status(201).json({message:'Renewal is ready for payment. The next billing period will activate only after Paystack verification.',changeRequestId:change.id});
  } catch(e) {
    try { await connection.rollback(); } catch {}
    next(e);
  } finally { connection.release(); }
});

// Initialize checkout for an existing pending upgrade. Client-supplied prices are never trusted.
router.post('/payments/initialize', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  try {
    const parsed = z.object({ changeRequestId:z.string().uuid() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({error:'A valid subscription change request is required.'});
    const [rows] = await pool.execute(
      `SELECT r.id AS changeRequestId,r.tenant_id AS tenantId,r.subscription_id AS subscriptionId,
              r.requested_plan_id AS planId,r.requested_billing_interval AS billingInterval,r.status,
              p.name AS planName,p.currency,
              CASE WHEN r.requested_billing_interval='annual' THEN p.annual_price ELSE p.monthly_price END AS amount
       FROM subscription_change_requests r
       JOIN subscription_plans p ON p.id=r.requested_plan_id
       WHERE r.id=? AND r.tenant_id=? AND r.status='pending_payment' AND p.is_active=TRUE LIMIT 1`,
      [parsed.data.changeRequestId,req.user.tenantId]
    );
    const change = rows[0];
    if (!change) return res.status(404).json({error:'A payable pending upgrade was not found.'});
    if (change.currency !== 'NGN' || Number(change.amount) <= 0) return res.status(409).json({error:'This plan does not have a valid payable NGN price.'});
    const [existing] = await pool.execute(
      `SELECT id,reference,amount,currency FROM subscription_payments WHERE tenant_id=? AND subscription_id=? AND status='pending'
       AND JSON_UNQUOTE(JSON_EXTRACT(metadata,'$.changeRequestId'))=? ORDER BY created_at DESC LIMIT 1`,
      [req.user.tenantId,change.subscriptionId,change.changeRequestId]
    );
    let reference = existing[0]?.reference;
    let paymentId = existing[0]?.id;
    if (existing[0] && (Number(existing[0].amount) !== Number(change.amount) || existing[0].currency !== change.currency)) {
      await pool.execute(`UPDATE subscription_payments SET status='failed' WHERE id=?`,[existing[0].id]);
      reference = null; paymentId = null;
    }
    if (!reference) {
      reference = `VMS-${randomUUID().replaceAll('-','')}`;
      paymentId = randomUUID();
      await pool.execute(
        `INSERT INTO subscription_payments (id,tenant_id,subscription_id,reference,provider,amount,currency,status,metadata)
         VALUES (?,?,?,?,'paystack',?,?,'pending',?)`,
        [paymentId,req.user.tenantId,change.subscriptionId,reference,Number(change.amount),change.currency,
         JSON.stringify({changeRequestId:change.changeRequestId,planId:change.planId,billingInterval:change.billingInterval})]
      );
    }
    try {
      const checkout = await paystackRequest('/transaction/initialize',{
        method:'POST',
        body:JSON.stringify({
          email:req.user.email,
          amount:String(change.amount),
          currency:change.currency,
          reference,
          callback_url:`${env.FRONTEND_URL.replace(/\/$/,'')}/admin/subscription?reference=${encodeURIComponent(reference)}`,
          metadata:{tenantId:req.user.tenantId,subscriptionId:change.subscriptionId,changeRequestId:change.changeRequestId,planId:change.planId,billingInterval:change.billingInterval,custom_fields:[{display_name:'Organisation',variable_name:'organisation',value:req.user.tenantName||'VisitorsMS customer'},{display_name:'Plan',variable_name:'plan',value:change.planName}]}
        })
      });
      res.status(201).json({authorizationUrl:checkout.authorization_url,reference,amount:Number(change.amount),currency:change.currency});
    } catch (error) {
      await pool.execute(`UPDATE subscription_payments SET status='failed' WHERE id=? AND status='pending'`,[paymentId]);
      throw error;
    }
  } catch(e) { next(e); }
});

// Verify from the server directly with Paystack. The browser redirect is not proof of payment.
router.post('/payments/verify', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  try {
    const parsed = z.object({reference:z.string().min(8).max(100)}).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({error:'A valid payment reference is required.'});
    const [rows] = await pool.execute(
      `SELECT reference FROM subscription_payments WHERE reference=? AND tenant_id=? AND provider='paystack' LIMIT 1`,
      [parsed.data.reference,req.user.tenantId]
    );
    if (!rows[0]) return res.status(404).json({error:'Payment reference was not found for this organisation.'});
    const verified = await paystackRequest(`/transaction/verify/${encodeURIComponent(parsed.data.reference)}`);
    const result = await applyVerifiedPaystackPayment(parsed.data.reference,verified);
    if (result.paymentStatus && ['failed','abandoned'].includes(result.paymentStatus)) {
      return res.json({message:result.reason,paymentStatus:result.paymentStatus,subscriptionChanged:false});
    }
    if (!result.applied) return res.status(409).json({error:result.reason || 'Payment could not be applied.'});
    res.json({message:result.alreadyProcessed?'This payment was already confirmed.':'Payment verified and subscription activated.',alreadyProcessed:Boolean(result.alreadyProcessed),planName:result.planName||null,endsAt:result.endsAt||null,paymentStatus:'successful'});
  } catch(e) { next(e); }
});

// Paystack sends this endpoint without a user session. Verify the signature against raw request bytes.
// The same endpoint handles charge.success and all refund lifecycle events.
router.post('/paystack/webhook', async (req,res,next) => {
  let eventId = null;
  try {
    if (!env.PAYSTACK_SECRET_KEY) return res.sendStatus(503);
    const signature = req.get('paystack-signature') || req.get('x-paystack-signature');
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
    const expected = createHmac('sha512',env.PAYSTACK_SECRET_KEY).update(rawBody).digest('hex');
    if (!safeSignatureEqual(expected,signature)) return res.sendStatus(401);

    const event = req.body || {};
    const data = event.data || {};
    const supported = new Set(['charge.success','refund.pending','refund.processing','refund.needs-attention','refund.failed','refund.processed']);
    if (!supported.has(event.event)) return res.sendStatus(200);

    // Paystack refund notifications do not expose a universal event ID. A hash of
    // the exact signed payload gives stable deduplication for retries/resends.
    eventId = `paystack:${createHash('sha256').update(rawBody).digest('hex')}`;
    try {
      await pool.execute(
        `INSERT INTO payment_webhook_events (id,event_id,event_type,reference,processing_status,payload)
         VALUES (?,?,?,?, 'received',?)`,
        [randomUUID(),eventId,event.event,data.reference || data.transaction_reference || null,JSON.stringify(event)]
      );
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return res.sendStatus(200);
      throw error;
    }

    try {
      if (event.event === 'charge.success') {
        if (!data.reference) throw new Error('Paystack charge.success webhook did not include a transaction reference.');
        const verified = await paystackRequest(`/transaction/verify/${encodeURIComponent(data.reference)}`);
        const result = await applyVerifiedPaystackPayment(data.reference,verified);
        await pool.execute(`UPDATE payment_webhook_events SET processing_status=?,processed_at=UTC_TIMESTAMP() WHERE event_id=?`,
          [result.applied ? 'processed' : 'failed',eventId]);
        return res.sendStatus(200);
      }

      const transactionReference = String(data.transaction_reference || data.reference || '').trim();
      if (!transactionReference) throw new Error('Paystack refund webhook did not include transaction_reference.');
      const eventStatus = String(data.status || event.event.replace('refund.','')).toLowerCase();
      const statusMap = {
        pending: 'processing', processing: 'processing',
        'needs-attention': 'needs_attention', 'needs_attention': 'needs_attention',
        failed: 'failed', processed: 'successful'
      };
      const nextStatus = statusMap[eventStatus];
      if (!nextStatus) throw new Error(`Unsupported Paystack refund status: ${eventStatus}`);

      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute(
          `SELECT id,tenant_id AS tenantId,subscription_id AS subscriptionId,refund_status AS refundStatus,
                  refund_reference AS refundReference,paystack_amount AS paystackAmount,currency
           FROM subscription_payments WHERE provider='paystack' AND reference=? LIMIT 1 FOR UPDATE`,
          [transactionReference]
        );
        const payment = rows[0];
        if (!payment) throw new Error('No VisitorsMS Paystack payment matches the refund transaction reference.');

        const refundAmount = Number(data.amount);
        const expectedAmount = Number(payment.paystackAmount);
        const refundCurrency = String(data.currency || '').toUpperCase();
        if (!Number.isSafeInteger(refundAmount) || refundAmount !== expectedAmount || refundCurrency !== String(payment.currency).toUpperCase()) {
          throw new Error('Paystack refund amount or currency does not match the recorded full refund. Manual review is required.');
        }
        const incomingRefundReference = String(data.refund_reference || data.id || '').trim();
        if (payment.refundReference && incomingRefundReference && String(payment.refundReference) !== incomingRefundReference) {
          throw new Error('Paystack refund reference does not match the refund already recorded for this payment.');
        }

        const currentRank = { not_requested:0, submitting:0, unknown:0, pending:1, processing:2, needs_attention:2, failed:3, successful:4 };
        const incomingRank = currentRank[nextStatus] ?? 0;
        const existingRank = currentRank[String(payment.refundStatus || 'not_requested')] ?? 0;
        // Never let a delayed pending/processing event roll back a terminal state.
        const effectiveStatus = incomingRank < existingRank ? String(payment.refundStatus) : nextStatus;
        const isSuccessful = effectiveStatus === 'successful';
        const isFailed = effectiveStatus === 'failed';
        const reconciliationStatus = isSuccessful ? 'refunded' : isFailed ? 'refund_failed' : 'refund_initiated';
        const refundReference = incomingRefundReference || payment.refundReference || null;

        await connection.execute(
          `UPDATE subscription_payments SET refund_status=?,refund_reference=COALESCE(?,refund_reference),
             refunded_amount=CASE WHEN ?='successful' THEN ? WHEN ?='failed' THEN NULL ELSE refunded_amount END,
             refunded_at=CASE WHEN ?='successful' THEN COALESCE(refunded_at,UTC_TIMESTAMP()) WHEN ?='failed' THEN NULL ELSE refunded_at END,
             reconciliation_status=? WHERE id=?`,
          [effectiveStatus,refundReference,effectiveStatus,refundAmount,effectiveStatus,effectiveStatus,effectiveStatus,reconciliationStatus,payment.id]
        );
        await connection.execute(
          `INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
           VALUES (?,NULL,'subscription_payment',?,?,?,NULL,NULL)`,
          [randomUUID(),payment.id,'paystack_refund_status_changed',JSON.stringify({transactionReference,event:event.event,receivedStatus:eventStatus,storedStatus:effectiveStatus,refundReference,amountKobo:refundAmount,currency:refundCurrency})]
        );
        await connection.execute(`UPDATE payment_webhook_events SET processing_status='processed',processed_at=UTC_TIMESTAMP() WHERE event_id=?`,[eventId]);
        await connection.commit();
      } catch (error) {
        try { await connection.rollback(); } catch {}
        throw error;
      } finally { connection.release(); }
    } catch (error) {
      await pool.execute(`UPDATE payment_webhook_events SET processing_status='failed' WHERE event_id=?`,[eventId]);
      // Acknowledge a signed but inconsistent refund event to avoid endless retries;
      // the failed event remains visible in payment_webhook_events for Super Admin review.
      if (String(event.event || '').startsWith('refund.')) {
        console.error('Paystack refund webhook requires manual review:', error.message);
        return res.sendStatus(200);
      }
      throw error;
    }
    return res.sendStatus(200);
  } catch(e) { next(e); }
});

router.get('/billing-profile', authenticate, requireTenant, adminOnly, async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT billing_contact_name AS billingContactName,billing_email AS billingEmail,
              billing_phone AS billingPhone,billing_address AS billingAddress,
              company_registration_number AS companyRegistrationNumber,
              tax_identification_number AS taxIdentificationNumber,
              email_payment_notifications AS emailPaymentNotifications
       FROM tenant_billing_profiles WHERE tenant_id=? LIMIT 1`, [req.user.tenantId]
    );
    res.json({ billingProfile: rows[0] || null });
  } catch (error) { next(error); }
});

const billingSchema = z.object({
  billingContactName: z.string().trim().max(160).optional().nullable(),
  billingEmail: z.string().trim().email().max(190).optional().nullable().or(z.literal('')),
  billingPhone: z.string().trim().max(30).optional().nullable(),
  billingAddress: z.string().trim().max(500).optional().nullable(),
  companyRegistrationNumber: z.string().trim().max(100).optional().nullable(),
  taxIdentificationNumber: z.string().trim().max(100).optional().nullable(),
  emailPaymentNotifications: z.boolean().optional()
});
router.put('/billing-profile', authenticate, requireTenant, adminOnly, async (req, res, next) => {
  try {
    const input = billingSchema.parse(req.body);
    const [existing] = await pool.execute('SELECT id FROM tenant_billing_profiles WHERE tenant_id=? LIMIT 1',[req.user.tenantId]);
    const values = [input.billingContactName || null,input.billingEmail || null,input.billingPhone || null,
      input.billingAddress || null,input.companyRegistrationNumber || null,input.taxIdentificationNumber || null,
      input.emailPaymentNotifications ?? true];
    if (existing[0]) {
      await pool.execute(`UPDATE tenant_billing_profiles SET billing_contact_name=?,billing_email=?,billing_phone=?,billing_address=?,company_registration_number=?,tax_identification_number=?,email_payment_notifications=? WHERE tenant_id=?`,[...values,req.user.tenantId]);
    } else {
      await pool.execute(`INSERT INTO tenant_billing_profiles (id,tenant_id,billing_contact_name,billing_email,billing_phone,billing_address,company_registration_number,tax_identification_number,email_payment_notifications) VALUES (?,?,?,?,?,?,?,?,?)`,[randomUUID(),req.user.tenantId,...values]);
    }
    res.json({ message:'Billing profile saved.' });
  } catch (error) { next(error); }
});

router.get('/change-requests', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT r.id,r.change_type AS changeType,r.status,r.current_billing_interval AS currentBillingInterval,
              r.requested_billing_interval AS requestedBillingInterval,r.effective_at AS effectiveAt,
              r.notes,r.created_at AS createdAt,cp.name AS currentPlanName,np.name AS requestedPlanName
       FROM subscription_change_requests r
       LEFT JOIN subscription_plans cp ON cp.id=r.current_plan_id
       JOIN subscription_plans np ON np.id=r.requested_plan_id
       WHERE r.tenant_id=? ORDER BY r.created_at DESC LIMIT 50`, [req.user.tenantId]
    );
    res.setHeader('Cache-Control','no-store');
    res.json({changeRequests:rows});
  } catch(e) { next(e); }
});

const changeSchema = z.object({
  planId: z.string().uuid(),
  billingInterval: z.enum(['monthly','annual'])
});

router.post('/change-requests', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  const parsed = changeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Choose a valid plan and monthly or annual billing interval.'});
  const connection = await pool.getConnection();
  try {
    const {planId,billingInterval} = parsed.data;
    await connection.beginTransaction();
    const [currentRows] = await connection.execute(
      `SELECT id,plan_id AS planId,billing_interval AS billingInterval,status,amount,currency,ends_at AS endsAt
       FROM subscriptions WHERE tenant_id=? AND status IN ('trial','active')
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [req.user.tenantId]
    );
    const current = currentRows[0];
    if (!current) { await connection.rollback(); return res.status(409).json({error:'No current subscription was found for this organisation.'}); }
    const [planRows] = await connection.execute(
      `SELECT id,name,monthly_price AS monthlyPrice,annual_price AS annualPrice,currency
       FROM subscription_plans WHERE id=? AND is_active=TRUE LIMIT 1`, [planId]
    );
    const plan = planRows[0];
    if (!plan) { await connection.rollback(); return res.status(404).json({error:'The selected plan is unavailable.'}); }
    if (current.planId === planId && current.billingInterval === billingInterval) {
      await connection.rollback(); return res.status(409).json({error:'This organisation is already subscribed to the selected plan and billing interval.'});
    }
    if (current.currency !== plan.currency) {
      await connection.rollback(); return res.status(409).json({error:'The selected plan uses a different currency. Contact platform support.'});
    }
    const [pendingRows] = await connection.execute(
      `SELECT id FROM subscription_change_requests WHERE tenant_id=? AND status IN ('pending_payment','scheduled') LIMIT 1 FOR UPDATE`,
      [req.user.tenantId]
    );
    if (pendingRows.length) {
      await connection.rollback(); return res.status(409).json({error:'There is already a pending subscription change. Cancel it before requesting another.'});
    }
    const requestedAmount = Number(billingInterval === 'annual' ? plan.annualPrice : plan.monthlyPrice);
    let currentPlanMonthlyPrice = Number(current.amount || 0);
    if (current.planId) {
      const [currentPlanRows] = await connection.execute(
        'SELECT monthly_price AS monthlyPrice FROM subscription_plans WHERE id=? LIMIT 1', [current.planId]
      );
      if (currentPlanRows[0]) currentPlanMonthlyPrice = Number(currentPlanRows[0].monthlyPrice);
    }
    const requestedPlanMonthlyPrice = Number(plan.monthlyPrice);
    // Compare plan tiers using their configured monthly prices. For the same plan,
    // moving to annual billing is treated as an upgrade (payment required), while
    // moving from annual to monthly is treated as a downgrade at renewal.
    const changeType = requestedPlanMonthlyPrice > currentPlanMonthlyPrice
      ? 'upgrade'
      : requestedPlanMonthlyPrice < currentPlanMonthlyPrice
        ? 'downgrade'
        : (billingInterval === 'annual' && current.billingInterval !== 'annual' ? 'upgrade' : 'downgrade');
    if (changeType === 'downgrade') {
      await connection.rollback();
      return res.status(403).json({
        error: 'Downgrades cannot be requested from the organisation dashboard. Contact platform support if you need a plan change.',
        code: 'SELF_SERVICE_DOWNGRADE_DISABLED'
      });
    }
    const id = randomUUID();
    const status = changeType === 'upgrade' ? 'pending_payment' : 'scheduled';
    const effectiveAt = changeType === 'downgrade' ? current.endsAt : null;
    await connection.execute(
      `INSERT INTO subscription_change_requests
       (id,tenant_id,subscription_id,current_plan_id,requested_plan_id,current_billing_interval,requested_billing_interval,change_type,status,effective_at,requested_by,notes)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id,req.user.tenantId,current.id,current.planId,planId,current.billingInterval,billingInterval,changeType,status,effectiveAt,req.user.id,
       changeType === 'upgrade' ? 'Awaiting verified payment; current subscription remains unchanged.' : 'Scheduled for the current subscription renewal date.']
    );
    await connection.commit();
    res.status(201).json({
      message: changeType === 'upgrade'
        ? 'Upgrade request recorded. Your current subscription remains unchanged until payment is verified.'
        : 'Downgrade scheduled for the current renewal date. You may cancel it before it takes effect.',
      changeRequest:{id,changeType,status,effectiveAt,requestedPlanName:plan.name,amount:requestedAmount,currency:plan.currency,billingInterval}
    });
  } catch(e) {
    try { await connection.rollback(); } catch {}
    next(e);
  } finally { connection.release(); }
});

router.patch('/change-requests/:id/cancel', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  try {
    const [result] = await pool.execute(
      `UPDATE subscription_change_requests SET status='cancelled',notes='Cancelled by organisation administrator.'
       WHERE id=? AND tenant_id=? AND status IN ('pending_payment','scheduled')`,
      [req.params.id,req.user.tenantId]
    );
    if (!result.affectedRows) return res.status(404).json({error:'Pending subscription change not found.'});
    res.json({message:'Subscription change request cancelled. Your current subscription is unchanged.'});
  } catch(e) { next(e); }
});


// Organisation administrators may request cancellation; access continues through the paid period.
router.get('/cancellation-requests', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id,status,reason,effective_at AS effectiveAt,requested_at AS requestedAt,
              reviewed_at AS reviewedAt,review_notes AS reviewNotes
       FROM subscription_cancellation_requests
       WHERE tenant_id=? ORDER BY requested_at DESC LIMIT 30`, [req.user.tenantId]
    );
    res.setHeader('Cache-Control','no-store');
    res.json({cancellationRequests:rows});
  } catch (e) { next(e); }
});

router.post('/cancellation-requests', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0,500) : '';
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [subs] = await connection.execute(
      `SELECT id,status,ends_at AS endsAt FROM subscriptions
       WHERE tenant_id=? AND status IN ('active','trial')
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [req.user.tenantId]
    );
    const sub = subs[0];
    if (!sub) { await connection.rollback(); return res.status(409).json({error:'No active subscription is available to cancel.'}); }
    if (!sub.endsAt) { await connection.rollback(); return res.status(409).json({error:'This subscription has no recorded end date. Contact platform support to request cancellation.'}); }
    const [pending] = await connection.execute(
      `SELECT id FROM subscription_cancellation_requests WHERE tenant_id=? AND status='pending' LIMIT 1 FOR UPDATE`, [req.user.tenantId]
    );
    if (pending.length) { await connection.rollback(); return res.status(409).json({error:'A cancellation request is already awaiting review.'}); }
    const [scheduled] = await connection.execute(
      `SELECT id FROM subscription_cancellation_requests WHERE tenant_id=? AND status='approved' AND effective_at>UTC_TIMESTAMP() LIMIT 1 FOR UPDATE`, [req.user.tenantId]
    );
    if (scheduled.length) { await connection.rollback(); return res.status(409).json({error:'A cancellation is already scheduled for this subscription.'}); }
    const id = randomUUID();
    await connection.execute(
      `INSERT INTO subscription_cancellation_requests
       (id,tenant_id,subscription_id,requested_by,status,reason,effective_at)
       VALUES (?,?,?,?,'pending',?,?)`,
      [id,req.user.tenantId,sub.id,req.user.id,reason || null,sub.endsAt]
    );
    await connection.commit();
    res.status(201).json({message:'Cancellation request submitted for platform review. Your subscription remains active until the approved effective date.',cancellationRequest:{id,status:'pending',effectiveAt:sub.endsAt}});
  } catch (e) {
    try { await connection.rollback(); } catch {}
    next(e);
  } finally { connection.release(); }
});

router.patch('/cancellation-requests/:id/cancel', authenticate, requireTenant, adminOnly, async (req,res,next) => {
  try {
    const [result] = await pool.execute(
      `UPDATE subscription_cancellation_requests SET status='withdrawn',updated_at=UTC_TIMESTAMP()
       WHERE id=? AND tenant_id=? AND status='pending'`, [req.params.id,req.user.tenantId]
    );
    if (!result.affectedRows) return res.status(404).json({error:'Pending cancellation request not found.'});
    res.json({message:'Cancellation request withdrawn. Your subscription remains unchanged.'});
  } catch (e) { next(e); }
});


export default router;
