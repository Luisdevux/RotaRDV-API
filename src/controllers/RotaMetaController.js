// src/controllers/RotaMetaController.js

import RotaMetaService from '../services/RotaMetaService.js';
import {
    RotaMetaSchema,
    RotaMetaUpdateSchema,
    RotaMetaImportSchema,
    RotaMetaQuerySchema,
} from '../utils/validators/schemas/zod/RotaMetaSchema.js';
import ObjectIdSchema from '../utils/validators/schemas/zod/ObjectIdSchema.js';
import { CommonResponse } from '../utils/helpers/index.js';

class RotaMetaController {
    constructor() {
        this.service = new RotaMetaService();
    }

    async listar(req, res) {
        req.validatedQuery = RotaMetaQuerySchema.parse(req.query || {});
        const data = await this.service.listar(req);
        return CommonResponse.success(res, data);
    }

    async buscarPorID(req, res) {
        const { id } = req.params;
        ObjectIdSchema.parse(id);
        const data = await this.service.buscarPorID(id, req);
        return CommonResponse.success(res, data);
    }

    async criar(req, res) {
        const parsedData = RotaMetaSchema.parse(req.body);
        const data = await this.service.criar(parsedData, req);
        return CommonResponse.created(res, data);
    }

    async atualizar(req, res) {
        const { id } = req.params;
        ObjectIdSchema.parse(id);
        const parsedData = RotaMetaUpdateSchema.parse(req.body);
        const data = await this.service.atualizar(id, parsedData, req);
        return CommonResponse.success(res, data);
    }

    async deletar(req, res) {
        const { id } = req.params;
        ObjectIdSchema.parse(id);
        await this.service.deletar(id, req);
        return CommonResponse.success(res, null, 200, 'Rota/Meta removida com sucesso.');
    }

    async importar(req, res) {
        const parsedData = RotaMetaImportSchema.parse(req.body);
        const data = await this.service.importarEmLote(parsedData, req);
        return CommonResponse.created(res, data);
    }

    async listarPresets(_req, res) {
        const data = this.service.listarPresets();
        return CommonResponse.success(res, data);
    }

    async importarPreset(req, res) {
        const data = await this.service.importarPreset(req);
        return CommonResponse.created(res, data);
    }
}

export default RotaMetaController;
