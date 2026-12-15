// src/routes/jornadaRoutes.js

import express from 'express';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import JornadaController from '../controllers/JornadaController.js';
import { asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const controller = new JornadaController();

router
    .get('/jornadas', AuthMiddleware, asyncWrapper(controller.listar.bind(controller)))
    .post('/jornadas', AuthMiddleware, asyncWrapper(controller.salvar.bind(controller)))
    .patch('/jornadas/:id', AuthMiddleware, asyncWrapper(controller.atualizar.bind(controller)))
    .delete('/jornadas/:id', AuthMiddleware, asyncWrapper(controller.deletar.bind(controller)));

export default router;
