import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';
import { randomUUID } from '../utils/crypto.js';
import { env } from '../config/env.js';

const router = Router();
router.use(authenticate,(req,res,next)=>{
  if (!req.user?.isPlatformAdmin || req.user?.role !== 'super_admin') return res.status(403).json({error:'Only a Super Admin can manage subscription plans and platform subscriptions.'});
  next();
});

router.get('/subscription-plans',async(req,res,next)=>{
  try {
    const [plans]=await pool.execute(`SELECT id,name,slug,description,monthly_price AS monthlyPrice,annual_price AS annualPrice,currency,max_users AS maxUsers,max_branches AS maxBranches,features,is_active AS isActive,created_at AS createdAt,updated_at AS updatedAt FROM subscription_plans ORDER BY created_at DESC`);
    res.json({plans});
  } catch(e){next(e);}
});

const planSchema=z.object({
  name:z.string().trim().min(2).max(100),slug:z.string().trim().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  description:z.string().max(5000).optional().nullable(),monthlyPrice:z.number().int().nonnegative(),annualPrice:z.number().int().nonnegative(),
  currency:z.string().length(3).default('NGN'),maxUsers:z.number().int().positive().nullable().optional(),
  maxBranches:z.number().int().positive().nullable().optional(),features:z.record(z.string(),z.unknown()).default({}),isActive:z.boolean().default(true)
});
router.post('/subscription-plans',async(req,res,next)=>{
  try{
    const p=planSchema.parse(req.body);const id=randomUUID();
    await pool.execute(`INSERT INTO subscription_plans (id,name,slug,description,monthly_price,annual_price,currency,max_users,max_branches,features,is_active) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [id,p.name,p.slug,p.description||null,p.monthlyPrice,p.annualPrice,p.currency.toUpperCase(),p.maxUsers??null,p.maxBranches??null,JSON.stringify(p.features),p.isActive]);
    res.status(201).json({message:'Subscription plan created.',id});
  }catch(e){next(e);}
});
router.put('/subscription-plans/:id',async(req,res,next)=>{
  try{
    const parsed=planSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({error:'Plan details are invalid.',details:parsed.error.issues.map(issue=>({field:issue.path.join('.'),message:issue.message}))});
    const p=parsed.data;
    const [result]=await pool.execute(`UPDATE subscription_plans SET name=?,slug=?,description=?,monthly_price=?,annual_price=?,currency=?,max_users=?,max_branches=?,features=?,is_active=? WHERE id=?`,
      [p.name,p.slug,p.description||null,p.monthlyPrice,p.annualPrice,p.currency.toUpperCase(),p.maxUsers??null,p.maxBranches??null,JSON.stringify(p.features),p.isActive,req.params.id]);
    // MySQL reports affectedRows=0 when the plan exists but the submitted
    // values are identical to the stored values. Confirm existence separately
    // so an unchanged edit is not incorrectly reported as "not found".
    if(!result.affectedRows) {
      const [existing] = await pool.execute(
        'SELECT id FROM subscription_plans WHERE id=? LIMIT 1',
        [req.params.id]
      );
      if (!existing.length) return res.status(404).json({error:'Subscription plan not found.'});
    }
    res.json({message:'Subscription plan updated.'});
  }catch(e){next(e);}
});
router.patch('/subscription-plans/:id/status',async(req,res,next)=>{
  const isActive=req.body?.isActive;
  if(typeof isActive!=='boolean')return res.status(400).json({error:'isActive must be true or false.'});
  try{
    const [result]=await pool.execute('UPDATE subscription_plans SET is_active=? WHERE id=?',[isActive,req.params.id]);
    if(!result.affectedRows)return res.status(404).json({error:'Subscription plan not found.'});
    res.json({message:`Subscription plan ${isActive?'activated':'deactivated'}.`});
  }catch(e){next(e);}
});

router.get('/subscription-cancellation-requests',async(req,res,next)=>{
  try {
    const [requests] = await pool.execute(
      `SELECT r.id,r.tenant_id AS tenantId,t.name AS organisationName,t.slug,
              r.subscription_id AS subscriptionId,r.status,r.reason,r.effective_at AS effectiveAt,
              r.requested_at AS requestedAt,r.reviewed_at AS reviewedAt,r.review_notes AS reviewNotes,
              u.full_name AS requestedBy
       FROM subscription_cancellation_requests r
       JOIN tenants t ON t.id=r.tenant_id
       LEFT JOIN users u ON u.id=r.requested_by
       ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,r.requested_at DESC LIMIT 300`
    );
    res.json({cancellationRequests:requests});
  } catch(e) { next(e); }
});

router.patch('/subscription-cancellation-requests/:id/decision',async(req,res,next)=>{
  const decision = req.body?.decision;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0,500) : null;
  if (!['approved','rejected'].includes(decision)) return res.status(400).json({error:'Decision must be approved or rejected.'});
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT r.id,r.tenant_id AS tenantId,r.subscription_id AS subscriptionId,r.status,
              s.ends_at AS endsAt,s.status AS subscriptionStatus
       FROM subscription_cancellation_requests r
       JOIN subscriptions s ON s.id=r.subscription_id
       WHERE r.id=? LIMIT 1 FOR UPDATE`, [req.params.id]
    );
    const row = rows[0];
    if (!row) { await connection.rollback(); return res.status(404).json({error:'Cancellation request not found.'}); }
    if (row.status !== 'pending') { await connection.rollback(); return res.status(409).json({error:'This cancellation request has already been reviewed or withdrawn.'}); }
    if (decision === 'approved' && !row.endsAt) { await connection.rollback(); return res.status(409).json({error:'The subscription has no recorded end date. Cannot schedule cancellation safely.'}); }
    await connection.execute(
      `UPDATE subscription_cancellation_requests
       SET status=?,reviewed_by=?,reviewed_at=UTC_TIMESTAMP(),review_notes=?,effective_at=CASE WHEN ?='approved' THEN ? ELSE NULL END
       WHERE id=? AND status='pending'`,
      [decision,req.user.id,notes,decision,row.endsAt,req.params.id]
    );
    await connection.execute(
      `INSERT INTO subscription_history (id,tenant_id,subscription_id,actor_user_id,action,previous_value,new_value,notes)
       VALUES (?,?,?,?,?,?,?,?)`,
      [randomUUID(),row.tenantId,row.subscriptionId,req.user.id,'cancellation_'+decision,
       JSON.stringify({cancellationRequestStatus:'pending'}),JSON.stringify({cancellationRequestStatus:decision,effectiveAt:decision==='approved'?row.endsAt:null}),notes || 'Super Admin reviewed cancellation request.']
    );
    await connection.commit();
    res.json({message:decision==='approved'?'Cancellation approved and scheduled for the end of the current paid period.':'Cancellation request rejected.',status:decision,effectiveAt:decision==='approved'?row.endsAt:null});
  } catch(e) { try { await connection.rollback(); } catch {} next(e); }
  finally { connection.release(); }
});

router.get('/subscriptions',async(req,res,next)=>{
  try{
    const [rows]=await pool.execute(`SELECT s.id,s.tenant_id AS tenantId,t.name AS organisationName,t.slug,s.plan_id AS planId,p.name AS planName,s.billing_interval AS billingInterval,s.status,s.amount,s.currency,s.trial_starts_at AS trialStartsAt,s.trial_ends_at AS trialEndsAt,s.starts_at AS startsAt,s.ends_at AS endsAt,s.created_at AS createdAt FROM subscriptions s JOIN tenants t ON t.id=s.tenant_id LEFT JOIN subscription_plans p ON p.id=s.plan_id ORDER BY s.created_at DESC LIMIT 500`);
    res.json({subscriptions:rows});
  }catch(e){next(e);}
});
router.get('/subscription-payments',async(req,res,next)=>{
  try{
    const [rows]=await pool.execute(`SELECT sp.id,sp.tenant_id AS tenantId,t.name AS organisationName,sp.subscription_id AS subscriptionId,sp.reference,sp.provider,sp.amount,sp.currency,sp.status,sp.paid_at AS paidAt,sp.created_at AS createdAt FROM subscription_payments sp JOIN tenants t ON t.id=sp.tenant_id ORDER BY sp.created_at DESC LIMIT 500`);
    res.json({payments:rows});
  }catch(e){next(e);}
});


// Paystack helpers used only by Super Admin payment reconciliation.
async function paystackAdminRequest(path, options = {}) {
  if (!env.PAYSTACK_SECRET_KEY) {
    const error = new Error('Paystack is not configured on the backend.');
    error.status = 503;
    throw error;
  }
  const response = await fetch(`https://api.paystack.co${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.status !== true) {
    const error = new Error(payload.message || 'Paystack request failed.');
    error.status = 502;
    throw error;
  }
  return payload.data;
}

// Reconciliation queue: local failed/pending records can be compared with Paystack.
router.get('/subscription-payment-reconciliation', async (req,res,next) => {
  try {
    const [payments] = await pool.execute(
      `SELECT sp.id,sp.tenant_id AS tenantId,t.name AS organisationName,sp.subscription_id AS subscriptionId,
              sp.reference,sp.provider,sp.amount,sp.currency,sp.status,sp.paid_at AS paidAt,
              sp.provider_reference AS providerReference,sp.reconciliation_status AS reconciliationStatus,
              sp.paystack_transaction_id AS paystackTransactionId,sp.paystack_amount AS paystackAmount,
              sp.paystack_requested_amount AS paystackRequestedAmount,sp.paystack_fees AS paystackFees,
              sp.refund_status AS refundStatus,sp.refund_reference AS refundReference,
              sp.refunded_amount AS refundedAmount,sp.refunded_at AS refundedAt,
              sp.reconciled_at AS reconciledAt,sp.created_at AS createdAt,
              scr.status AS changeRequestStatus,scr.change_type AS changeType
       FROM subscription_payments sp
       JOIN tenants t ON t.id=sp.tenant_id
       LEFT JOIN subscription_change_requests scr
         ON scr.id=JSON_UNQUOTE(JSON_EXTRACT(sp.metadata,'$.changeRequestId'))
       WHERE sp.provider='paystack'
         AND (sp.status IN ('pending','failed') OR sp.reconciliation_status IN ('refund_required','refund_initiated','refunded'))
       ORDER BY sp.created_at DESC LIMIT 500`
    );
    res.setHeader('Cache-Control','no-store');
    res.json({payments});
  } catch(e) { next(e); }
});

// Verify with Paystack and correct the local record without ever activating a plan.
// This endpoint is specifically for already-completed/cancelled requests and duplicate-charge review.
router.post('/subscription-payments/:id/reconcile', async (req,res,next) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT sp.id,sp.tenant_id AS tenantId,sp.subscription_id AS subscriptionId,sp.reference,
              sp.amount,sp.currency,sp.status,sp.metadata,
              scr.id AS changeRequestId,scr.status AS changeRequestStatus
       FROM subscription_payments sp
       LEFT JOIN subscription_change_requests scr
         ON scr.id=JSON_UNQUOTE(JSON_EXTRACT(sp.metadata,'$.changeRequestId'))
       WHERE sp.id=? AND sp.provider='paystack' LIMIT 1 FOR UPDATE`, [req.params.id]
    );
    const payment = rows[0];
    if (!payment) { await connection.rollback(); return res.status(404).json({error:'Paystack payment record not found.'}); }
    if (payment.status === 'successful') {
      await connection.rollback();
      return res.status(409).json({error:'This payment is already recorded as successful. No reconciliation change is needed.'});
    }
    if (!payment.changeRequestId || !['completed','cancelled','failed'].includes(payment.changeRequestStatus)) {
      await connection.rollback();
      return res.status(409).json({error:'This payment is not eligible for duplicate-charge reconciliation. Do not use this action to activate a pending subscription.'});
    }
    await connection.commit();

    const verified = await paystackAdminRequest(`/transaction/verify/${encodeURIComponent(payment.reference)}`);
    const expectedKobo = Number(payment.amount);
    const requestedKobo = Number(verified.requested_amount);
    const totalKobo = Number(verified.amount);
    const feesKobo = Number(verified.fees ?? 0);
    const valid = verified.status === 'success' && verified.reference === payment.reference &&
      String(verified.currency || '').toUpperCase() === String(payment.currency).toUpperCase() &&
      Number.isSafeInteger(requestedKobo) && requestedKobo === expectedKobo &&
      Number.isSafeInteger(totalKobo) && Number.isSafeInteger(feesKobo) && feesKobo >= 0 &&
      totalKobo === requestedKobo + feesKobo;
    if (!valid) {
      return res.status(409).json({error:'Paystack did not confirm a matching successful transaction. The local payment record was not changed.', verification:{status:verified.status || null,referenceMatches:verified.reference===payment.reference,requestedAmountKobo:Number.isFinite(requestedKobo)?requestedKobo:null,totalAmountKobo:Number.isFinite(totalKobo)?totalKobo:null,feesKobo:Number.isFinite(feesKobo)?feesKobo:null,currency:verified.currency || null}});
    }

    const conn2 = await pool.getConnection();
    try {
      await conn2.beginTransaction();
      const [locked] = await conn2.execute('SELECT id,status,metadata FROM subscription_payments WHERE id=? LIMIT 1 FOR UPDATE',[payment.id]);
      if (!locked[0] || locked[0].status === 'successful') {
        await conn2.rollback();
        return res.status(409).json({error:'Payment was reconciled by another request. Refresh the reconciliation list.'});
      }
      let metadata = locked[0].metadata || {};
      if (typeof metadata === 'string') { try { metadata=JSON.parse(metadata); } catch { metadata={}; } }
      metadata = {...(metadata && typeof metadata==='object' ? metadata : {}),fulfillmentStatus:'refund_review_required',fulfillmentNote:'Paystack verified this charge as successful, but its linked subscription change was already completed/cancelled/failed. No second subscription activation was performed. Review for refund.'};
      await conn2.execute(
        `UPDATE subscription_payments SET status='successful',paid_at=COALESCE(paid_at,UTC_TIMESTAMP()),
         provider_reference=?,reconciliation_status='refund_required',paystack_transaction_id=?,
         paystack_amount=?,paystack_requested_amount=?,paystack_fees=?,reconciled_at=UTC_TIMESTAMP(),metadata=?
         WHERE id=?`,
        [String(verified.id || ''),String(verified.id || ''),totalKobo,requestedKobo,feesKobo,JSON.stringify(metadata),payment.id]
      );
      await conn2.execute(
        `INSERT INTO subscription_history (id,tenant_id,subscription_id,action,previous_value,new_value,notes)
         VALUES (?,?,?,?,?,?,?)`,
        [randomUUID(),payment.tenantId,payment.subscriptionId,'duplicate_payment_reconciled',
         JSON.stringify({localStatus:payment.status}),JSON.stringify({localStatus:'successful',reconciliationStatus:'refund_required',reference:payment.reference,paystackTransactionId:String(verified.id || ''),requestedAmountKobo:requestedKobo,totalAmountKobo:totalKobo,feesKobo}),
         'Super Admin reconciled a Paystack-successful duplicate charge. No subscription activation was performed; refund review required.']
      );
      await conn2.execute(
        `INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
         VALUES (?,?,?,?,?,?,?,?)`,
        [randomUUID(),req.user.id,'subscription_payment',payment.id,'paystack_payment_reconciled',JSON.stringify({reference:payment.reference,paystackTransactionId:String(verified.id || ''),requestedAmountKobo:requestedKobo,totalAmountKobo:totalKobo,feesKobo}),req.ip || null,String(req.get('user-agent') || '').slice(0,500)]
      );
      await conn2.commit();
      return res.json({message:'Paystack success reconciled. The payment is marked successful and flagged for refund review; no subscription was activated.',payment:{id:payment.id,reference:payment.reference,status:'successful',reconciliationStatus:'refund_required',refundStatus:'not_requested',requestedAmountKobo:requestedKobo,totalAmountKobo:totalKobo,feesKobo}});
    } catch(e) { try { await conn2.rollback(); } catch {} throw e; }
    finally { conn2.release(); }
  } catch(e) { try { await connection.rollback(); } catch {} next(e); }
  finally { connection.release(); }
});

// Explicit full refund request. Reserve the payment before contacting Paystack so
// concurrent requests cannot create multiple refunds for the same charge.
router.post('/subscription-payments/:id/refund', async (req,res,next) => {
  const connection = await pool.getConnection();
  let payment;
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT id,tenant_id AS tenantId,reference,status,currency,reconciliation_status AS reconciliationStatus,
              refund_status AS refundStatus,paystack_amount AS paystackAmount
       FROM subscription_payments WHERE id=? AND provider='paystack' LIMIT 1 FOR UPDATE`, [req.params.id]
    );
    payment=rows[0];
    if (!payment) { await connection.rollback(); return res.status(404).json({error:'Paystack payment record not found.'}); }
    if (payment.status!=='successful' || payment.reconciliationStatus!=='refund_required' || payment.refundStatus!=='not_requested') {
      await connection.rollback(); return res.status(409).json({error:'Only a verified duplicate payment awaiting refund can be refunded. This payment may already have a refund request or require manual review.'});
    }
    const [reserved] = await connection.execute(
      `UPDATE subscription_payments SET refund_status='submitting' WHERE id=? AND refund_status='not_requested'`,
      [payment.id]
    );
    if (reserved.affectedRows!==1) {
      await connection.rollback();
      return res.status(409).json({error:'A refund request has already been started for this payment. Check Paystack before taking further action.'});
    }
    await connection.commit();
  } catch(e) { try { await connection.rollback(); } catch {} next(e); return; }
  finally { connection.release(); }

  // Once the request leaves this server, a network failure may not tell us
  // whether Paystack accepted it. Mark it unknown and block automatic retries.
  let refund;
  try {
    refund = await paystackAdminRequest('/refund',{method:'POST',body:JSON.stringify({transaction:payment.reference,customer_note:'Duplicate VisitorsMS subscription payment. Refund requested by platform administrator.',merchant_note:'Duplicate successful subscription charge; subscription was not activated twice.'})});
  } catch(e) {
    try {
      await pool.execute(
        `UPDATE subscription_payments SET refund_status='unknown',reconciliation_status='refund_initiated' WHERE id=? AND refund_status='submitting'`,
        [payment.id]
      );
    } catch {}
    return res.status(502).json({error:'Paystack refund outcome could not be confirmed. Do not retry this request yet. Check the transaction in Paystack first.',refundStatus:'unknown'});
  }

  try {
    const status = ['processed','success','successful'].includes(String(refund.status || '').toLowerCase()) ? 'successful' : 'processing';
    const refundRef = String(refund.id || refund.reference || '');
    const conn2=await pool.getConnection();
    try {
      await conn2.beginTransaction();
      const [updated] = await conn2.execute(
        `UPDATE subscription_payments SET refund_status=?,refund_reference=?,refunded_amount=?,refunded_at=CASE WHEN ?='successful' THEN UTC_TIMESTAMP() ELSE refunded_at END,
         reconciliation_status=CASE WHEN ?='successful' THEN 'refunded' ELSE 'refund_initiated' END WHERE id=? AND refund_status='submitting'`,
        [status,refundRef,Number(refund.amount || payment.paystackAmount || 0),status,status,payment.id]
      );
      if (updated.affectedRows!==1) throw new Error('Refund state changed unexpectedly; manual reconciliation is required.');
      await conn2.execute(
        `INSERT INTO platform_audit_logs (id,actor_user_id,entity_type,entity_id,action,metadata_json,ip_address,user_agent)
         VALUES (?,?,?,?,?,?,?,?)`,
        [randomUUID(),req.user.id,'subscription_payment',payment.id,'paystack_refund_requested',JSON.stringify({reference:payment.reference,refundReference:refundRef,refundStatus:status,amountKobo:Number(refund.amount || payment.paystackAmount || 0)}),req.ip || null,String(req.get('user-agent') || '').slice(0,500)]
      );
      await conn2.commit();
    } catch(e) { try { await conn2.rollback(); } catch {} throw e; }
    finally { conn2.release(); }
    return res.status(202).json({message:'Refund request submitted to Paystack. The final refund status must be confirmed separately.',refundStatus:status,refundReference:refundRef});
  } catch(e) { next(e); }
});

export default router;
