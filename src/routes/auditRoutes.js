// src/routes/auditRoutes.js

import express from 'express';
import AuditController from '../controllers/AuditController.js';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const auditController = new AuditController();

router.get('/audit-logs', AuthMiddleware, asyncWrapper(auditController.listar.bind(auditController)));

export default router;
