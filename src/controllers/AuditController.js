// src/controllers/AuditController.js

import AuditService from '../services/AuditService.js';
import { CommonResponse, HttpStatusCodes } from '../utils/helpers/index.js';

class AuditController {
    constructor() {
        this.service = new AuditService();
    }

    async listar(req, res) {
        const data = await this.service.listar(req);
        const totalDocs = data?.totalDocs ?? 0;
        return CommonResponse.success(
            res,
            data,
            HttpStatusCodes.OK.code,
            totalDocs === 0
                ? 'Nenhum registro de auditoria encontrado.'
                : `${totalDocs} registro(s) de auditoria encontrado(s).`
        );
    }
}

export default AuditController;
