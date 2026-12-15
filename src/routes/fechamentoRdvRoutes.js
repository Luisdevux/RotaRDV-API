// src/routes/fechamentoRdvRoutes.js

import express from 'express';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import FechamentoRdvController from '../controllers/FechamentoRdvController.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const controller = new FechamentoRdvController();

router
    .get('/rdv-fechamentos', AuthMiddleware, asyncWrapper(controller.listar.bind(controller)))
    .get('/rdv-fechamentos/ciclo', AuthMiddleware, asyncWrapper(controller.obterCiclo.bind(controller)))
    .post('/rdv-fechamentos/assinar-motorista', AuthMiddleware, asyncWrapper(controller.assinarMotorista.bind(controller)))
    .post('/rdv-fechamentos/:id/assinar-empresa', AuthMiddleware, asyncWrapper(controller.assinarEmpresa.bind(controller)))
    .post('/rdv-fechamentos/:id/retificar', AuthMiddleware, asyncWrapper(controller.retificar.bind(controller)))
    .get('/rdv-fechamentos/:id/verificar-integridade', AuthMiddleware, asyncWrapper(controller.verificarIntegridade.bind(controller)));

export default router;
