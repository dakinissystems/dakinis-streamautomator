import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getLiveStatusForUser } from '../modules/integrations/application/liveStatusService.js';
import logger from '../utils/logger.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const status = await getLiveStatusForUser(req.user.id);
    res.json(status);
  } catch (err) {
    logger.error('Live status error', { error: err.message, userId: req.user?.id });
    res.status(500).json({ error: 'Failed to read live status' });
  }
});

export default router;
