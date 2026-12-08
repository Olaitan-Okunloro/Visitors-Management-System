import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { authenticate, requireTenant, allowRoles } from '../middleware/auth.js';

const router = Router();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const querySchema = z.object({
  from: dateSchema,
  to: dateSchema,
  approvalStatus: z.enum(['all','pending','approved','rejected','more_info']).default('all'),
  visitStatus: z.enum(['all','not_arrived','checked_in','checked_out']).default('all'),
  search: z.string().trim().max(100).optional().default('')
});

router.get('/', authenticate, requireTenant, allowRoles('tenant_admin','receptionist','security'), async (req, res, next) => {
  try {
    const q = querySchema.parse(req.query);
    if (q.from > q.to) return res.status(400).json({ error: 'The start date must not be after the end date.' });
    const tenantId = req.user.tenantId;
    const params = [tenantId, q.from, q.to];
    const statusSql = q.approvalStatus === 'all' ? '' : ' AND va.approval_status = ?';
    if (q.approvalStatus !== 'all') params.push(q.approvalStatus);
    const visitSql = q.visitStatus === 'all' ? '' : ' AND va.visit_status = ?';
    if (q.visitStatus !== 'all') params.push(q.visitStatus);
    const searchSql = q.search ? ` AND (va.visitor_name LIKE ? OR va.reference LIKE ? OR va.visitor_phone LIKE ? OR u.full_name LIKE ?)` : '';
    if (q.search) params.push(...Array(4).fill(`%${q.search}%`));
    const baseWhere = `va.tenant_id = ? AND va.created_at >= ? AND va.created_at < DATE_ADD(?, INTERVAL 1 DAY)${statusSql}${visitSql}${searchSql}`;

    const [[summaryRows]] = await pool.query(
      `SELECT COUNT(*) AS totalApplications,
        COALESCE(SUM(va.approval_status='approved'),0) AS approved,
        COALESCE(SUM(va.approval_status='pending'),0) AS pending,
        COALESCE(SUM(va.approval_status='rejected'),0) AS rejected,
        COALESCE(SUM(va.approval_status='more_info'),0) AS moreInfo,
        
        COALESCE(SUM(va.visit_status='checked_out'),0) AS checkedOut,
        COALESCE(SUM(va.visit_status='not_arrived'),0) AS notArrived
       FROM visitor_applications va WHERE ${baseWhere}`, params
    );
    const [[insideRows]] = await pool.execute(`SELECT COUNT(*) AS currentlyInside FROM visitor_applications WHERE tenant_id=? AND visit_status='checked_in'`, [tenantId]);
    const eventParams = [tenantId, q.from, q.to];
    const [[eventRows]] = await pool.query(
      `SELECT COALESCE(SUM(event_type='check_in'),0) AS checkIns, COALESCE(SUM(event_type='check_out'),0) AS checkOuts,
              COUNT(*) AS totalMovements
       FROM visit_events WHERE tenant_id=? AND event_at >= ? AND event_at < DATE_ADD(?, INTERVAL 1 DAY)`, eventParams
    );
    const [daily] = await pool.execute(
      `SELECT DATE(created_at) AS day, COUNT(*) AS applications,
        SUM(approval_status='approved') AS approved,
        SUM(approval_status='rejected') AS rejected
       FROM visitor_applications WHERE tenant_id=? AND created_at >= ? AND created_at < DATE_ADD(?, INTERVAL 1 DAY)
       GROUP BY DATE(created_at) ORDER BY day ASC`, [tenantId,q.from,q.to]
    );
    const [applications] = await pool.execute(
      `SELECT va.id, va.reference, va.visitor_name AS visitorName, va.visitor_phone AS visitorPhone,
        va.purpose, va.destination, va.expected_arrival AS expectedArrival,
        va.approval_status AS approvalStatus, va.decision_reason AS decisionReason,
        va.decided_at AS decidedAt, va.visit_status AS visitStatus, va.created_at AS createdAt,
        host.full_name AS hostName, decider.full_name AS decidedBy,
        (SELECT MIN(ve.event_at) FROM visit_events ve WHERE ve.tenant_id=va.tenant_id AND ve.application_id=va.id AND ve.event_type='check_in') AS checkedInAt,
        (SELECT MAX(ve.event_at) FROM visit_events ve WHERE ve.tenant_id=va.tenant_id AND ve.application_id=va.id AND ve.event_type='check_out') AS checkedOutAt
       FROM visitor_applications va
       JOIN users host ON host.id=va.host_user_id
       LEFT JOIN users decider ON decider.id=va.decided_by
       WHERE ${baseWhere}
       ORDER BY va.created_at DESC LIMIT 1000`, params
    );
    res.setHeader('Cache-Control','no-store');
    res.json({ range:{from:q.from,to:q.to}, summary:{...summaryRows,...eventRows,...insideRows}, daily, applications });
  } catch (error) { next(error); }
});
export default router;
