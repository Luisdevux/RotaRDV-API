// src/routes/rotaMetaRoutes.js

import express from 'express';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import RotaMetaController from '../controllers/RotaMetaController.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const controller = new RotaMetaController();

router
    .get('/rotas-metas', AuthMiddleware, asyncWrapper(controller.listar.bind(controller)))
    .get('/rotas-metas/presets', AuthMiddleware, asyncWrapper(controller.listarPresets.bind(controller)))
    .post('/rotas-metas/importar', AuthMiddleware, asyncWrapper(controller.importar.bind(controller)))
    .post('/rotas-metas/importar-preset', AuthMiddleware, asyncWrapper(controller.importarPreset.bind(controller)))
    .get('/rotas-metas/:id', AuthMiddleware, asyncWrapper(controller.buscarPorID.bind(controller)))
    .post('/rotas-metas', AuthMiddleware, asyncWrapper(controller.criar.bind(controller)))
    .patch('/rotas-metas/:id', AuthMiddleware, asyncWrapper(controller.atualizar.bind(controller)))
    .delete('/rotas-metas/:id', AuthMiddleware, asyncWrapper(controller.deletar.bind(controller)));

export default router;
