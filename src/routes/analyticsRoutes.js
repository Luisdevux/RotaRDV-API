// src/routes/analyticsRoutes.js

import express from 'express';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import AnalyticsController from '../controllers/AnalyticsController.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const analyticsController = new AnalyticsController();

router
    .get('/analytics/dashboard', AuthMiddleware, asyncWrapper(analyticsController.dashboard.bind(analyticsController)))
    .get('/analytics/saas', AuthMiddleware, asyncWrapper(analyticsController.saas.bind(analyticsController)));

export default router;
