import { Router } from 'express';
import { authenticate, requireTenant } from '../middleware/auth.js';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { sha256, randomUUID, makeReference, randomToken, makePin, pinLookupHash } from '../utils/crypto.js';
import { visitorPhotoUpload } from '../middleware/visitorPhotoUpload.js';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { notifyHostOfVisitorApplication } from '../services/telegramService.js';
const router = Router();
const photoRoot = path.resolve(process.cwd(), 'storage', 'visitor-photos');
const registrationSchema = z.object({
  invitationToken: z.string().min(20), fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().min(7).max(30), email: z.string().email().optional().or(z.literal('')),
  address: z.string().trim().max(255).optional().or(z.literal('')),
  identificationType: z.string().trim().max(60).optional().or(z.literal('')),
  vehicles: z.array(z.object({ plate: z.string().trim().min(2).max(30), make: z.string().trim().max(80).optional(), model: z.string().trim().max(80).optional(), colour: z.string().trim().max(50).optional() })).max(10).optional()
});

router.get('/photos/:key', authenticate, requireTenant, async (req, res, next) => {
  try {
    const key = String(req.params.key || '');
    if (!/^[a-f0-9-]{36}\.(jpg|jpeg|png|webp)$/i.test(key)) {
      return res.status(404).json({ error: 'Visitor photo not found.' });
    }
    const [rows] = await pool.execute(
      `SELECT vp.id FROM visitor_profiles vp
       WHERE vp.tenant_id = ? AND vp.photo_storage_key = ? LIMIT 1`,
      [req.user.tenantId, key]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Visitor photo not found.' });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(path.join(photoRoot, key), error => {
      if (error && !res.headersSent) next(error);
    });
  } catch (error) { next(error); }
});

router.post('/profile-lookup',async(req,res,next)=>{try{const input=z.object({invitationToken:z.string().min(20),phone:z.string().trim().min(7).max(30)}).parse(req.body);const [invites]=await pool.execute(`SELECT tenant_id,visitor_phone FROM invitations WHERE token_hash=? AND status='sent' AND expires_at>UTC_TIMESTAMP() LIMIT 1`,[sha256(input.invitationToken)]);const invite=invites[0];if(!invite||invite.visitor_phone!==input.phone)return res.status(404).json({error:'No reusable profile could be verified for this invitation and phone number.'});const [rows]=await pool.execute(`SELECT id,full_name AS fullName,phone,email,address,identification_type AS identificationType,verification_status AS verificationStatus,photo_storage_key IS NOT NULL AS hasPhoto FROM visitor_profiles WHERE tenant_id=? AND phone=? LIMIT 1`,[invite.tenant_id,input.phone]);if(!rows[0])return res.status(404).json({error:'No saved visitor profile exists in this organisation. Complete first-time registration.'});if(rows[0].verificationStatus!=='verified')return res.status(403).json({error:'A profile exists but has not been verified by this organisation yet.'});res.json({profile:rows[0],message:'Verified organisation-specific profile found.'});}catch(e){next(e);}});
router.post('/registrations', visitorPhotoUpload.single('photo'), async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    let rawVehicles = [];
    try { rawVehicles = req.body.vehicles ? JSON.parse(req.body.vehicles) : []; }
    catch { return res.status(400).json({ error: 'Vehicle details are invalid.' }); }
    const input = registrationSchema.parse({ ...req.body, vehicles: rawVehicles });
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT * FROM invitations WHERE token_hash = ? AND status = 'sent' AND expires_at > UTC_TIMESTAMP() LIMIT 1 FOR UPDATE`,
      [sha256(input.invitationToken)]
    );
    const invitation = rows[0];
    if (!invitation) { await connection.rollback(); if (req.file) fs.unlink(req.file.path,()=>{}); return res.status(404).json({ error: 'Invitation is invalid, expired or already used.' }); }
    if (invitation.visitor_phone !== input.phone) { await connection.rollback(); if (req.file) fs.unlink(req.file.path,()=>{}); return res.status(400).json({ error: 'The phone number must match the number on the invitation.' }); }
    if (!req.file) { await connection.rollback(); return res.status(400).json({ error: 'Please upload a clear visitor photograph.' }); }
    const [tenantRows] = await connection.execute('SELECT max_vehicles_per_visit FROM tenants WHERE id = ? LIMIT 1', [invitation.tenant_id]);
    const maxVehicles = tenantRows[0]?.max_vehicles_per_visit ?? 1;
    const vehicles = input.vehicles ?? [];
    if (vehicles.length > maxVehicles) { await connection.rollback(); fs.unlink(req.file.path,()=>{}); return res.status(400).json({ error: `This organisation allows a maximum of ${maxVehicles} vehicle(s) per visit.` }); }
    const [profileRows] = await connection.execute(`SELECT id FROM visitor_profiles WHERE tenant_id=? AND phone=? LIMIT 1 FOR UPDATE`, [invitation.tenant_id, input.phone]);
    let profileId;
    if (profileRows[0]) {
      profileId = profileRows[0].id;
      await connection.execute(
        `UPDATE visitor_profiles SET full_name=?, email=COALESCE(?,email), address=COALESCE(?,address),
         identification_type=COALESCE(?,identification_type), photo_storage_key=?, verification_status='pending' WHERE id=? AND tenant_id=?`,
        [input.fullName, input.email || null, input.address || null, input.identificationType || null, req.file.filename, profileId, invitation.tenant_id]
      );
    } else {
      profileId = randomUUID();
      await connection.execute(
        `INSERT INTO visitor_profiles(id,tenant_id,full_name,phone,email,address,identification_type,photo_storage_key,verification_status,created_at)
         VALUES(?,?,?,?,?,?,?,?, 'pending',UTC_TIMESTAMP())`,
        [profileId, invitation.tenant_id, input.fullName, input.phone, input.email || null, input.address || null, input.identificationType || null, req.file.filename]
      );
    }
    const applicationId = randomUUID();
    const reference = makeReference();
    await connection.execute(
      `INSERT INTO visitor_applications (id, tenant_id, invitation_id, visitor_profile_id, host_user_id, reference, visitor_name, visitor_phone, visitor_email, visitor_photo_url, purpose, destination, expected_arrival, approval_status, visit_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'not_arrived', UTC_TIMESTAMP())`,
      [applicationId, invitation.tenant_id, invitation.id, profileId, invitation.host_user_id, reference, input.fullName, input.phone, input.email || null, null, invitation.purpose, invitation.destination, invitation.expected_arrival]
    );
    for (const vehicle of vehicles) {
      await connection.execute(
        `INSERT INTO visitor_vehicles (id, tenant_id, application_id, plate, make, model, colour, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
        [randomUUID(), invitation.tenant_id, applicationId, vehicle.plate.toUpperCase(), vehicle.make || null, vehicle.model || null, vehicle.colour || null]
      );
    }
    await connection.execute("UPDATE invitations SET status = 'registered', registration_completed_at = UTC_TIMESTAMP() WHERE id = ?", [invitation.id]);
    await connection.execute(
      `INSERT INTO audit_logs (id, tenant_id, actor_user_id, entity_type, entity_id, action, metadata_json, created_at) VALUES (?, ?, NULL, 'visitor_application', ?, 'visitor.registration_submitted', JSON_OBJECT('reference', ?), UTC_TIMESTAMP())`,
      [randomUUID(), invitation.tenant_id, applicationId, reference]
    );
    await connection.commit();
    let telegramNotification = { status: 'not_sent' };
    try { telegramNotification = await notifyHostOfVisitorApplication({ tenantId: invitation.tenant_id, applicationId }); }
    catch (telegramError) { console.error('Telegram host notification could not be created:', telegramError.message); telegramNotification = { status: 'failed' }; }
    res.status(201).json({ message: 'Registration submitted. Wait for your host to approve the visit before travelling.', telegramNotification, application: { id: applicationId, reference, approvalStatus: 'pending', visitStatus: 'not_arrived' } });
  } catch (error) {
    await connection.rollback();
    if (req.file?.path) fs.unlink(req.file.path,()=>{});
    next(error);
  } finally { connection.release(); }
});
router.post('/access-pass', async (req, res, next) => {
  const connection = await pool.getConnection();
  try {
    const input = z.object({ reference: z.string().trim().min(5).max(40), phone: z.string().trim().min(7).max(30) }).parse(req.body);
    const digits = value => String(value || '').replace(/\D/g, '');
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT va.id, va.tenant_id, va.reference, va.visitor_name AS visitorName,
              va.visitor_phone AS visitorPhone, va.destination, va.purpose,
              va.expected_arrival AS expectedArrival, va.approval_status AS approvalStatus,
              va.visit_status AS visitStatus, u.full_name AS hostName,
              t.name AS organisationName
       FROM visitor_applications va
       JOIN tenants t ON t.id = va.tenant_id
       JOIN users u ON u.id = va.host_user_id
       WHERE UPPER(va.reference) = UPPER(?) AND REPLACE(REPLACE(REPLACE(va.visitor_phone, ' ', ''), '-', ''), '+', '') = REPLACE(REPLACE(REPLACE(?, ' ', ''), '-', ''), '+', '')
       LIMIT 1 FOR UPDATE`,
      [input.reference, input.phone]
    );
    const application = rows[0];
    if (!application || digits(application.visitorPhone) !== digits(input.phone)) {
      await connection.rollback();
      return res.status(404).json({ error: 'No matching application was found. Check the reference and phone number used during registration.' });
    }
    if (application.approvalStatus !== 'approved') {
      await connection.rollback();
      return res.status(403).json({ error: application.approvalStatus === 'rejected' ? 'This visit was not approved by the host.' : 'Your host has not approved this visit yet.' });
    }
    if (application.visitStatus === 'checked_out') {
      await connection.rollback();
      return res.status(410).json({ error: 'This visit has been checked out. A new invitation is required for another visit.' });
    }
    // QR and PIN are stored only as hashes. Reissue fresh credentials here instead of
    // attempting to recover a PIN or QR token that the database deliberately cannot reveal.
    const qrToken = randomToken(32);
    const pin = makePin();
    const pinHash = await bcrypt.hash(pin, 12);
    const expiresAt = new Date(Math.max(Date.now(), new Date(application.expectedArrival).getTime()) + env.ACCESS_PASS_TTL_HOURS * 3600_000);
    await connection.execute('UPDATE access_passes SET revoked_at = UTC_TIMESTAMP() WHERE application_id = ? AND revoked_at IS NULL', [application.id]);
    await connection.execute(
      `INSERT INTO access_passes (id, tenant_id, application_id, qr_token_hash, pin_hash, pin_lookup_hash, expires_at, issued_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
      [randomUUID(), application.tenant_id, application.id, sha256(qrToken), pinHash, pinLookupHash(pin), expiresAt]
    );
    await connection.execute(
      `INSERT INTO audit_logs (id, tenant_id, actor_user_id, entity_type, entity_id, action, metadata_json, created_at)
       VALUES (?, ?, NULL, 'visitor_application', ?, 'visitor.access_pass_reissued', JSON_OBJECT('channel', 'visitor_self_service'), UTC_TIMESTAMP())`,
      [randomUUID(), application.tenant_id, application.id]
    );
    await connection.commit();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ application: {
      reference: application.reference, visitorName: application.visitorName,
      visitorPhone: application.visitorPhone, destination: application.destination,
      purpose: application.purpose, expectedArrival: application.expectedArrival,
      hostName: application.hostName, organisationName: application.organisationName,
      approvalStatus: application.approvalStatus, visitStatus: application.visitStatus
    }, accessPass: { qrPayload: `VMS1:${qrToken}`, accessPin: pin, expiresAt } });
  } catch (error) {
    await connection.rollback();
    next(error);
  } finally { connection.release(); }
});

router.post('/application-status', async (req, res, next) => {
  try {
    const schema = z.object({ reference: z.string().min(5), phone: z.string().min(7) });
    const input = schema.parse(req.body);
    const [rows] = await pool.execute(
      `SELECT va.reference, va.visitor_name, va.visitor_phone, va.purpose, va.destination, va.expected_arrival, va.approval_status, va.visit_status, t.name AS organisation_name
       FROM visitor_applications va JOIN tenants t ON t.id = va.tenant_id
       WHERE va.reference = ? AND va.visitor_phone = ? LIMIT 1`, [input.reference, input.phone]
    );
    if (!rows[0]) return res.status(404).json({ error: 'No application matched those details.' });
    const { visitor_phone, ...application } = rows[0];
    res.json({ application });
  } catch (error) { next(error); }
});
export default router;
