// src/controllers/FechamentoRdvController.js

import FechamentoRdvService from '../services/FechamentoRdvService.js';
import {
    AssinarMotoristaRdvSchema,
    AssinarEmpresaRdvSchema,
    RetificarRdvSchema,
} from '../utils/validators/schemas/zod/JornadaSchema.js';
import ObjectIdSchema from '../utils/validators/schemas/zod/ObjectIdSchema.js';
import { CommonResponse } from '../utils/helpers/index.js';

class FechamentoRdvController {
    constructor() {
        this.service = new FechamentoRdvService();
    }

    async listar(req, res) {
        const data = await this.service.listar(req);
        return CommonResponse.success(res, data);
    }

    async obterCiclo(req, res) {
        const data = await this.service.obterCicloCompleto(req);
        return CommonResponse.success(res, data);
    }

    async assinarMotorista(req, res) {
        const parsedData = AssinarMotoristaRdvSchema.parse(req.body);
        const data = await this.service.assinarMotorista(parsedData, req);
        return CommonResponse.created(res, data);
    }

    async assinarEmpresa(req, res) {
        const { id } = req.params;
        ObjectIdSchema.parse(id);
        const parsedData = AssinarEmpresaRdvSchema.parse(req.body);
        const data = await this.service.assinarEmpresa(id, parsedData, req);
        return CommonResponse.success(res, data);
    }

    async retificar(req, res) {
        const { id } = req.params;
        ObjectIdSchema.parse(id);
        const parsedData = RetificarRdvSchema.parse(req.body);
        const data = await this.service.retificar(id, parsedData, req);
        return CommonResponse.success(res, data);
    }

    async verificarIntegridade(req, res) {
        const { id } = req.params;
        ObjectIdSchema.parse(id);
        const data = await this.service.verificarIntegridade(id, req);
        return CommonResponse.success(res, data);
    }
}

export default FechamentoRdvController;
