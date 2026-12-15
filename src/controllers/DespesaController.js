// src/controllers/DespesaController.js

import {
  CommonResponse,
  HttpStatusCodes,
} from '../utils/helpers/index.js';
import DespesaService from '../services/DespesaService.js';
import {
  DespesaSchema,
  DespesaUpdateSchema,
  DespesaAuditoriaSchema,
  DespesaAuditoriaLoteSchema,
} from '../utils/validators/schemas/zod/DespesaSchema.js';
import { DespesaQuerySchema, DespesaIdSchema } from '../utils/validators/schemas/zod/querys/DespesaQuerySchema.js';

class DespesaController {
  constructor() {
    this.service = new DespesaService();
  }

  async criar(req, res) {
    const body = req.body || {};
    const parsedData = DespesaSchema.parse(body);

    const data = await this.service.criar(parsedData, req);
    return CommonResponse.created(res, data, 'Despesa registrada com sucesso.');
  }

  async listar(req, res) {
    const { id } = req.params;
    if (id) {
      DespesaIdSchema.parse(id);
    }

    // Valida as queries
    const queryParams = DespesaQuerySchema.parse(req.query);
    // Anexa os parâmetros validados ao request para o repositório usar
    req.validatedQuery = queryParams;

    const data = await this.service.listar(req);

    if (id) {
      return CommonResponse.success(
        res,
        data,
        HttpStatusCodes.OK.code,
        'Despesa encontrada com sucesso.'
      );
    }

    const totalDocs = data?.totalDocs ?? data?.docs?.length ?? 0;
    if (totalDocs === 0) {
      return CommonResponse.success(
        res,
        data,
        HttpStatusCodes.OK.code,
        'Nenhuma despesa encontrada.'
      );
    }

    return CommonResponse.success(
      res,
      data,
      HttpStatusCodes.OK.code,
      `${totalDocs} despesa(s) encontrada(s).`
    );
  }

  async atualizar(req, res) {
    const { id } = req.params;
    DespesaIdSchema.parse(id);

    const parsedData = DespesaUpdateSchema.parse(req.body || {});
    const data = await this.service.atualizar(id, parsedData, req);
    return CommonResponse.success(
      res,
      data,
      HttpStatusCodes.OK.code,
      'Despesa atualizada com sucesso.'
    );
  }

  async auditar(req, res) {
    const { id } = req.params;
    DespesaIdSchema.parse(id);

    const parsedData = DespesaAuditoriaSchema.parse(req.body || {});
    const data = await this.service.auditar(id, parsedData, req);
    return CommonResponse.success(
      res,
      data,
      HttpStatusCodes.OK.code,
      `Auditoria da despesa atualizada para "${parsedData.status_auditoria}".`
    );
  }

  async auditarLote(req, res) {
    const parsedData = DespesaAuditoriaLoteSchema.parse(req.body || {});
    const data = await this.service.auditarLote(parsedData, req);
    return CommonResponse.success(
      res,
      data,
      HttpStatusCodes.OK.code,
      `${data.atualizadas} despesa(s) atualizada(s) em lote.`
    );
  }

  async deletar(req, res) {
    const { id } = req.params;
    DespesaIdSchema.parse(id);

    await this.service.deletar(id, req);
    return CommonResponse.success(
      res,
      null,
      HttpStatusCodes.OK.code,
      'Despesa deletada com sucesso.',
    );
  }

  async fotoUpload(req, res) {
    const { id } = req.params;
    DespesaIdSchema.parse(id);

    const file = req.files?.comprovante || req.files?.foto || req.files?.file;
    const result = await this.service.fotoUpload(id, file, req);

    return CommonResponse.success(
      res,
      result,
      HttpStatusCodes.OK.code,
      'Comprovante anexado com sucesso.'
    );
  }

  async fotoDelete(req, res) {
    const { id } = req.params;
    DespesaIdSchema.parse(id);

    await this.service.fotoDelete(id, req);

    return CommonResponse.success(
      res,
      null,
      HttpStatusCodes.OK.code,
      'Comprovante removido com sucesso.'
    );
  }
}

export default DespesaController;
