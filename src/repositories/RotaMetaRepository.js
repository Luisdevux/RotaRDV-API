// src/repositories/RotaMetaRepository.js

import RotaMeta from '../models/RotaMeta.js';
import { escapeRegex } from '../utils/helpers/index.js';

class RotaMetaRepository {
    constructor({ model = RotaMeta } = {}) {
        this.model = model;
    }

    async listar(filtros = {}, { page = 1, limit = 50 } = {}) {
        const query = {};
        if (filtros.empresa_id) {
            query.empresa_id = Array.isArray(filtros.empresa_id)
                ? { $in: filtros.empresa_id }
                : filtros.empresa_id;
        }
        if (filtros.status) {
            query.status = filtros.status;
        }
        if (filtros.regime_carga) {
            query.regime_carga = filtros.regime_carga;
        }
        if (filtros.versao_tabela) {
            query.versao_tabela = new RegExp(escapeRegex(filtros.versao_tabela), 'i');
        }
        if (filtros.codigo_eixo) {
            query['metas_por_eixo.codigo_eixo'] = String(filtros.codigo_eixo).trim().toUpperCase();
        }
        if (filtros.busca) {
            const rx = new RegExp(escapeRegex(filtros.busca), 'i');
            query.$or = [
                { origem_cidade: rx },
                { origem_local: rx },
                { unidade_produtora: rx },
                { destino_cidade: rx },
                { destino_local: rx },
                { observacoes: rx },
            ];
        }

        return await this.model.paginate(query, {
            page,
            limit,
            sort: { status: 1, origem_cidade: 1, unidade_produtora: 1, destino_cidade: 1 },
            lean: true,
        });
    }

    async buscarPorID(id) {
        return await this.model.findById(id);
    }

    async listarAtivasPorEmpresa(empresaIds) {
        if (!empresaIds || (Array.isArray(empresaIds) && empresaIds.length === 0)) {
            return [];
        }
        const filtroEmpresa = Array.isArray(empresaIds) ? { $in: empresaIds } : empresaIds;
        return await this.model.find({ empresa_id: filtroEmpresa, status: 'ativo' }).lean();
    }

    async criar(dados) {
        const doc = new this.model(dados);
        return await doc.save();
    }

    async atualizar(id, dados) {
        return await this.model.findByIdAndUpdate(id, dados, { new: true, runValidators: true });
    }

    async deletar(id) {
        return await this.model.findByIdAndDelete(id);
    }
}

export default RotaMetaRepository;
