// src/routes/relatorioRoutes.js

import express from 'express';
import RelatorioController from '../controllers/RelatorioController.js';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const controller = new RelatorioController();

router.get(
    '/relatorios/envelope',
    AuthMiddleware,
    asyncWrapper(controller.gerarEnvelope.bind(controller))
);

export default router;
