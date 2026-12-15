// src/routes/index.js

import express from 'express';
import logRoutes from '../middlewares/LogRoutesMiddleware.js';
import dotenv from 'dotenv';
import swaggerJSDoc from 'swagger-jsdoc';
import swaggerUI from 'swagger-ui-express';
import getSwaggerOptions from '../docs/config/head.js';
import mongoose from 'mongoose';

// Importação das rotas
import authRoutes from './authRoutes.js';
import usuarioRoutes from './usuarioRoutes.js';
import veiculoRoutes from './veiculoRoutes.js';
import viagemRoutes from './viagemRoutes.js';
import rotaAuditoriaRoutes from './rotaAuditoriaRoutes.js';
import despesaRoutes from './despesaRoutes.js';
import empresaRoutes from './empresaRoutes.js';
import syncRoutes from './syncRoutes.js';
import analyticsRoutes from './analyticsRoutes.js';
import auditRoutes from './auditRoutes.js';
import relatorioRoutes from './relatorioRoutes.js';
import rotaMetaRoutes from './rotaMetaRoutes.js';
import jornadaRoutes from './jornadaRoutes.js';
import fechamentoRdvRoutes from './fechamentoRdvRoutes.js';

dotenv.config();

const routes = (app) => {
    // Middleware de log, se ativado explicitamente (evita string "false" truthy)
    if (process.env.DEBUGLOG === 'true' || process.env.DEBUGLOG === '1') {
        app.use(logRoutes);
    }

    app.get('/', (req, res) => {
        res.redirect('/docs');
    });

    app.use(swaggerUI.serve);
    app.get('/docs', async (req, res, next) => {
        const opts = await getSwaggerOptions();
        const swaggerDocs = swaggerJSDoc(opts);
        swaggerUI.setup(swaggerDocs)(req, res, next);
    });

    // Health check endpoint
    app.get('/health', (req, res) => {
        const isConnected = mongoose.connection.readyState === 1;

        res.status(isConnected ? 200 : 503).json({
            status: isConnected ? 'healthy' : 'unhealthy',
            database: isConnected ? 'connected' : 'disconnected',
            timestamp: new Date().toISOString(),
            uptime: process.uptime()
        });
    });

    // Registra todas as rotas
    app.use(
        express.json({ limit: '1mb' }),
        authRoutes,
        usuarioRoutes,
        empresaRoutes,
        veiculoRoutes,
        viagemRoutes,
        rotaAuditoriaRoutes,
        despesaRoutes,
        syncRoutes,
        analyticsRoutes,
        auditRoutes,
        relatorioRoutes,
        rotaMetaRoutes,
        jornadaRoutes,
        fechamentoRdvRoutes
    );
};

export default routes;
