// src/controllers/AnalyticsController.js

import { z } from 'zod';
import mongoose from 'mongoose';
import AnalyticsService from '../services/AnalyticsService.js';
import MediaMetaService from '../services/MediaMetaService.js';
import { CommonResponse } from '../utils/helpers/index.js';

const AnalyticsQuerySchema = z.object({
    empresa_id: z
        .string()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), { message: 'empresa_id inválido.' }),
    incluir_filiais: z
        .preprocess((v) => v === 'true' || v === true || v === '1' || v === 1, z.boolean())
        .optional()
        .default(false),
    periodo: z.enum(['7d', '30d', '90d', '12m', 'mes_atual', 'tudo']).optional().default('30d'),
    data_inicio: z.string().optional(),
    data_fim: z.string().optional(),
    veiculo_id: z
        .string()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), { message: 'veiculo_id inválido.' }),
    usuario_id: z
        .string()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), { message: 'usuario_id inválido.' }),
});

class AnalyticsController {
    constructor() {
        this.service = new AnalyticsService();
        this.mediaMetaService = new MediaMetaService();
    }

    async dashboard(req, res) {
        req.validatedQuery = AnalyticsQuerySchema.parse(req.query || {});
        const data = await this.service.obterDashboardAnalitico(req);
        return CommonResponse.success(res, data);
    }

    async saas(req, res) {
        const data = await this.service.obterVisaoSaas(req);
        return CommonResponse.success(res, data);
    }

    async mediaRanking(req, res) {
        const data = await this.mediaMetaService.obterMediaRanking(req);
        return CommonResponse.success(res, data);
    }

    async mediaMensal(req, res) {
        const data = await this.mediaMetaService.obterMediaMensalMotorista(req);
        return CommonResponse.success(res, data);
    }
}

export default AnalyticsController;
