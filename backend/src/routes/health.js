import { Router } from 'express';
import { pingDatabase } from '../config/db.js';
const router = Router();
router.get('/', async (req, res, next) => {
  try { await pingDatabase(); res.json({ status: 'ok', service: 'VisitorsMS API', database: 'connected', timestamp: new Date().toISOString() }); }
  catch (error) { next(error); }
});
export default router;
