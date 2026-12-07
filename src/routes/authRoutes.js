// src/routes/authRoutes.js

import express from 'express';
import AuthController from '../controllers/AuthController.js';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import { asyncWrapper } from '../utils/helpers/index.js';
import { authRateLimit, strictRateLimit } from '../middlewares/RateLimitMiddleware.js';

const router = express.Router();

const authController = new AuthController();

router
    .post('/login', strictRateLimit, asyncWrapper(authController.login.bind(authController)))
    .post('/logout', asyncWrapper(authController.logout.bind(authController)))
    .post('/refresh', authRateLimit, asyncWrapper(authController.refresh.bind(authController)))
    .post('/recover', strictRateLimit, asyncWrapper(authController.recuperaSenha.bind(authController)))
    .patch('/password/reset', strictRateLimit, asyncWrapper(authController.atualizarSenhaToken.bind(authController)))
    .patch('/password/change', AuthMiddleware, strictRateLimit, asyncWrapper(authController.alterarSenhaAutenticado.bind(authController)))
    .post('/signup', strictRateLimit, asyncWrapper(authController.signup.bind(authController)))
    .get('/verificar-email', asyncWrapper(authController.verificarEmail.bind(authController)))
    .post('/google', strictRateLimit, asyncWrapper(authController.googleLogin.bind(authController)));

export default router;
