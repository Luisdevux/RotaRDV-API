// src/routes/rotaAuditoriaRoutes.js

import express from 'express';
import RotaAuditoriaController from '../controllers/RotaAuditoriaController.js';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import syncPayloadLimitMiddleware from '../middlewares/SyncPayloadLimitMiddleware.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const controller = new RotaAuditoriaController();

router
    .post('/viagens/:id/pontos-gps', AuthMiddleware, syncPayloadLimitMiddleware, asyncWrapper(controller.registrarPontos.bind(controller)))
    .get('/viagens/:id/rastreamento', AuthMiddleware, asyncWrapper(controller.obterAuditoria.bind(controller)));

export default router;
