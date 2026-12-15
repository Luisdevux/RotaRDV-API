// src/routes/relatorioRoutes.js

import express from 'express';
import RelatorioEnvelopeService from '../services/RelatorioEnvelopeService.js';
import AuthMiddleware from '../middlewares/AuthMiddleware.js';
import { CommonResponse, HttpStatusCodes, asyncWrapper } from '../utils/helpers/index.js';

const router = express.Router();
const envelopeService = new RelatorioEnvelopeService();

router.get(
    '/relatorios/envelope',
    AuthMiddleware,
    asyncWrapper(async (req, res) => {
        const data = await envelopeService.gerarEnvelope(req);
        return CommonResponse.success(
            res,
            data,
            HttpStatusCodes.OK.code,
            'Relatório de envelope consolidado gerado com sucesso.'
        );
    })
);

export default router;
