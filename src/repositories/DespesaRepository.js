// src/repositories/DespesaRepository.js

import Despesa from '../models/Despesa.js';
import '../models/DespesaAbastecimento.js';
import '../models/DespesaAlimentacao.js';
import '../models/DespesaManutencao.js';
import '../models/DespesaPedagio.js';
import DespesaFilterBuild from './filters/DespesaFilterBuild.js';
import { CustomError, HttpStatusCodes, messages } from '../utils/helpers/index.js';

class DespesaRepository {
    constructor({ despesaModel = Despesa } = {}) {
        this.modelDespesa = despesaModel;
    }

    async criar(dados) {
        const despesa = new this.modelDespesa(dados);
        return await despesa.save();
    }

    async buscarPorID(id) {
        const despesa = await this.modelDespesa.findById(id);
        if (!despesa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.NOT_FOUND.code,
                errorType: 'resourceNotFound',
                field: 'Despesa',
                details: [],
                customMessage: messages.error.resourceNotFound('Despesa')
            });
        }
        return despesa;
    }

    async listar(req = {}, filtrosOverride = {}) {
        const id = req.params?.id;
        if (id) {
            return await this.buscarPorID(id);
        }

        const query = req.validatedQuery || req.query || {};
        const {
            tipo,
            tipo_combustivel,
            status_auditoria,
            numero_nota,
            sem_comprovante,
            busca,
            valor_min,
            valor_max,
            data_inicio,
            data_fim,
            page = 1,
            limite = 10,
            todos = false
        } = query;
        const viagem_id = filtrosOverride.viagem_id !== undefined ? filtrosOverride.viagem_id : query.viagem_id;

        const filtro = new DespesaFilterBuild()
            .comViagemId(viagem_id)
            .comTipo(tipo)
            .comTipoCombustivel(tipo_combustivel)
            .comStatusAuditoria(status_auditoria)
            .comNumeroNota(numero_nota)
            .comSemComprovante(sem_comprovante)
            .comValorEntre(valor_min, valor_max)
            .comBusca(busca, filtrosOverride._buscaViagemIds)
            .comDataEntre(data_inicio, data_fim)
            .build();

        // Se solicitado todos ou limite 0 (para relatórios em PDF e exportação)
        if (todos || parseInt(limite, 10) === 0) {
            const docs = await this.modelDespesa.find(filtro).sort({ data: -1, createdAt: -1 }).lean();
            return {
                docs,
                totalDocs: docs.length,
                limit: docs.length,
                totalPages: 1,
                page: 1,
                pagingCounter: 1,
                hasPrevPage: false,
                hasNextPage: false,
                prevPage: null,
                nextPage: null
            };
        }

        const limitOptions = Math.min(parseInt(limite, 10), 1000);

        const options = {
            page: parseInt(page, 10),
            limit: limitOptions,
            sort: { data: -1, createdAt: -1 }
        };

        const resultado = await this.modelDespesa.paginate(filtro, options);
        resultado.docs = resultado.docs.map(doc => (typeof doc.toObject === 'function' ? doc.toObject() : doc));
        return resultado;
    }

    async buscarMaiorKmAbastecimento(viagemId, dataLimite = null, excludeId = null) {
        const filtro = {
            viagem_id: String(viagemId),
            tipo: 'ABASTECIMENTO',
            km_atual: { $gt: 0 },
        };
        if (excludeId) {
            filtro._id = { $ne: String(excludeId) };
        }
        if (dataLimite instanceof Date && !isNaN(dataLimite.getTime())) {
            filtro.data = { $lte: dataLimite };
        }
        const ultimo = await this.modelDespesa
            .findOne(filtro)
            .sort({ data: -1, km_atual: -1 })
            .select('km_atual')
            .lean();
        return ultimo?.km_atual ?? null;
    }

    async atualizar(id, parsedData) {
        const despesa = await this.modelDespesa.findByIdAndUpdate(id, parsedData, { returnDocument: 'after' });
        if (!despesa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.NOT_FOUND.code,
                errorType: 'resourceNotFound',
                field: 'Despesa',
                details: [],
                customMessage: messages.error.resourceNotFound('Despesa')
            });
        }
        return despesa;
    }

    async deletar(id) {
        const despesa = await this.modelDespesa.findByIdAndDelete(id);
        if (!despesa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.NOT_FOUND.code,
                errorType: 'resourceNotFound',
                field: 'Despesa',
                details: [],
                customMessage: messages.error.resourceNotFound('Despesa')
            });
        }
        return despesa;
    }
}

export default DespesaRepository;
