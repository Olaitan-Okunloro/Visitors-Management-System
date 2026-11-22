import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';
import { randomToken, sha256, randomUUID } from '../utils/crypto.js';
const router = Router();
const createSchema = z.object({ fullName: z.string().trim().min(2).max(160), email: z.string().trim().email().max(190), phone: z.string().trim().max(30).optional().or(z.literal('')), role: z.enum(['resident','employee','receptionist','security']), relationship: z.string().trim().max(120).optional(), location: z.string().trim().max(120).optional() });
const roleLabels = { resident:'Resident', employee:'Employee', receptionist:'Reception', security:'Security' };
router.get('/', authenticate, requireTenant, allowRoles('tenant_admin'), async (req,res,next)=>{
 try { const [rows]=await pool.execute(`SELECT u.id,u.full_name AS fullName,u.email,u.phone,tm.role,tm.status,u.status AS accountStatus,tm.created_at AS createdAt FROM tenant_memberships tm JOIN users u ON u.id=tm.user_id WHERE tm.tenant_id=? AND tm.role<>'tenant_admin' ORDER BY tm.created_at DESC LIMIT 500`,[req.user.tenantId]);
 res.json({people:rows.map(r=>({...r,category:roleLabels[r.role]||r.role,status:r.status==='active'&&r.accountStatus==='active'?'Active':r.status==='suspended'?'Suspended':'Invited',access:r.role==='resident'?'Host approver':r.role==='employee'?'Employee host':r.role==='security'?'QR & PIN verification':'Visitor check-in desk'}))}); } catch(e){next(e);} });
router.post('/', authenticate, requireTenant, allowRoles('tenant_admin'), async(req,res,next)=>{
 const c=await pool.getConnection(); try { const input=createSchema.parse(req.body); const email=input.email.toLowerCase(); await c.beginTransaction();
 const [existing]=await c.execute('SELECT id FROM users WHERE email=? LIMIT 1',[email]); if(existing[0]){await c.rollback();return res.status(409).json({error:'An account with this email already exists. Use a different email or contact the platform administrator.'});}
 const userId=randomUUID(), membershipId=randomUUID(), tokenId=randomUUID(), token=randomToken(32); const placeholder=await bcrypt.hash(randomToken(48),12);
 await c.execute(`INSERT INTO users (id,full_name,email,phone,password_hash,status,is_platform_admin,created_at) VALUES (?,?,?,?,?,'inactive',FALSE,UTC_TIMESTAMP())`,[userId,input.fullName,email,input.phone||null,placeholder]);
 await c.execute(`INSERT INTO tenant_memberships (id,tenant_id,user_id,role,status,created_at) VALUES (?,?,?,?,'invited',UTC_TIMESTAMP())`,[membershipId,req.user.tenantId,userId,input.role]);
 await c.execute(`INSERT INTO account_activation_tokens (id,user_id,tenant_id,token_hash,expires_at) VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 48 HOUR))`,[tokenId,userId,req.user.tenantId,sha256(token)]);
 await c.execute(`INSERT INTO audit_logs (id,tenant_id,actor_user_id,entity_type,entity_id,action,metadata_json) VALUES (?,?,?,'user',?,'user.invited',JSON_OBJECT('role',?,'email',?))`,[randomUUID(),req.user.tenantId,req.user.id,userId,input.role,email]);
 await c.commit(); const base=process.env.FRONTEND_URL||'http://localhost:5173'; const link=new URL('/activate',base);link.searchParams.set('token',token);
 res.status(201).json({message:'User invited. Share the activation link securely; it expires in 48 hours.',person:{id:userId,fullName:input.fullName,email,phone:input.phone||'',role:input.role,category:roleLabels[input.role],status:'Invited'},activationUrl:link.toString(),expiresInHours:48});
 } catch(e){await c.rollback();next(e);} finally{c.release();}
});
router.post('/resend/:userId',authenticate,requireTenant,allowRoles('tenant_admin'),async(req,res,next)=>{const c=await pool.getConnection();try{await c.beginTransaction();const [rows]=await c.execute(`SELECT u.id,u.full_name,u.email,tm.status FROM users u JOIN tenant_memberships tm ON tm.user_id=u.id AND tm.tenant_id=? WHERE u.id=? LIMIT 1`,[req.user.tenantId,req.params.userId]);if(!rows[0]){await c.rollback();return res.status(404).json({error:'Organisation user not found.'});}if(rows[0].status==='active'){await c.rollback();return res.status(409).json({error:'This user is already active.'});}await c.execute('UPDATE account_activation_tokens SET used_at=UTC_TIMESTAMP() WHERE user_id=? AND tenant_id=? AND used_at IS NULL',[req.params.userId,req.user.tenantId]);const token=randomToken(32);await c.execute(`INSERT INTO account_activation_tokens (id,user_id,tenant_id,token_hash,expires_at) VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 48 HOUR))`,[randomUUID(),req.params.userId,req.user.tenantId,sha256(token)]);await c.commit();const link=new URL('/activate',process.env.FRONTEND_URL||'http://localhost:5173');link.searchParams.set('token',token);res.json({activationUrl:link.toString(),expiresInHours:48,message:'A new activation link has been generated.'});}catch(e){await c.rollback();next(e);}finally{c.release();}});
export default router;
