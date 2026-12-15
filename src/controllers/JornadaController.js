// src/controllers/JornadaController.js

import JornadaService from '../services/JornadaService.js';
import {
    JornadaDiariaUpsertSchema,
    JornadaUpdateSchema,
} from '../utils/validators/schemas/zod/JornadaSchema.js';
import { CommonResponse } from '../utils/helpers/index.js';

class JornadaController {
    constructor() {
        this.service = new JornadaService();
    }

    async listar(req, res) {
        const data = await this.service.listar(req);
        return CommonResponse.success(res, data);
    }

    async salvar(req, res) {
        const parsedData = JornadaDiariaUpsertSchema.parse(req.body);
        const data = await this.service.salvarOuAtualizar(parsedData, req);
        return CommonResponse.created(res, data);
    }

    async atualizar(req, res) {
        const { id } = req.params;
        const parsedData = JornadaUpdateSchema.parse(req.body);
        const data = await this.service.atualizarPorId(id, parsedData, req);
        return CommonResponse.success(res, data);
    }

    async deletar(req, res) {
        const { id } = req.params;
        await this.service.deletar(id, req);
        return CommonResponse.success(res, null, 200, 'Apontamento de jornada removido com sucesso.');
    }
}

export default JornadaController;
