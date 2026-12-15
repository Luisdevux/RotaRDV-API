// src/routes/analyticsRoutes.js

import express from 'express';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import AnalyticsController from '../controllers/AnalyticsController.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const analyticsController = new AnalyticsController();

router
    .get('/analytics/dashboard', AuthMiddleware, asyncWrapper(analyticsController.dashboard.bind(analyticsController)))
    .get('/analytics/saas', AuthMiddleware, asyncWrapper(analyticsController.saas.bind(analyticsController)))
    .get('/analytics/media-ranking', AuthMiddleware, asyncWrapper(analyticsController.mediaRanking.bind(analyticsController)))
    .get('/analytics/media-mensal', AuthMiddleware, asyncWrapper(analyticsController.mediaMensal.bind(analyticsController)));

export default router;
