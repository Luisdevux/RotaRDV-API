// src/controllers/RotaAuditoriaController.js

import { z } from 'zod';
import RotaAuditoriaService from '../services/RotaAuditoriaService.js';
import { CommonResponse, HttpStatusCodes } from '../utils/helpers/index.js';

const PontoLoteItemSchema = z.object({
    _id: z.string().uuid().optional(),
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
    precisao: z.coerce.number().min(0).optional().nullable(),
    velocidade_kmh: z.coerce.number().min(0).optional().nullable(),
    altitude: z.coerce.number().optional().nullable(),
    heading: z.coerce.number().min(0).max(360).optional().nullable(),
    capturado_em: z.union([z.string().min(8), z.date()]),
});

const RegistrarPontosLoteSchema = z.object({
    pontos: z.array(PontoLoteItemSchema).min(1, 'Informe ao menos um ponto GPS.').max(1000, 'Envie no máximo 1000 pontos GPS por requisição.'),
});

class RotaAuditoriaController {
    constructor() {
        this.service = new RotaAuditoriaService();
    }

    async registrarPontos(req, res) {
        const { id } = req.params;
        const { pontos } = await RegistrarPontosLoteSchema.parseAsync(req.body || {});
        const data = await this.service.registrarPontosLote(id, pontos, req);
        return CommonResponse.success(
            res,
            data,
            HttpStatusCodes.CREATED.code,
            'Pontos GPS registrados com sucesso!'
        );
    }

    async obterAuditoria(req, res) {
        const { id } = req.params;
        const data = await this.service.obterAuditoriaRota(id, req);
        return CommonResponse.success(
            res,
            data,
            HttpStatusCodes.OK.code,
            'Auditoria de rota carregada com sucesso!'
        );
    }
}

export default RotaAuditoriaController;
