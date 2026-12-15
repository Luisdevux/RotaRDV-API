// src/controllers/RelatorioController.js

import RelatorioEnvelopeService from '../services/RelatorioEnvelopeService.js';
import { CommonResponse, HttpStatusCodes } from '../utils/helpers/index.js';

class RelatorioController {
    constructor() {
        this.service = new RelatorioEnvelopeService();
    }

    async gerarEnvelope(req, res) {
        const data = await this.service.gerarEnvelope(req);
        return CommonResponse.success(
            res,
            data,
            HttpStatusCodes.OK.code,
            'Relatório consolidado de viagens e abastecimentos gerado com sucesso.'
        );
    }
}

export default RelatorioController;
