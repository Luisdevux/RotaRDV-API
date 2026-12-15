// src/services/RotaMetaService.js

import mongoose from 'mongoose';
import RotaMetaRepository from '../repositories/RotaMetaRepository.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import Empresa from '../models/Empresa.js';
import AuditService from './AuditService.js';
import PRESETS_ROTAS_METAS from '../utils/presets/rotasMetasBatistaPreset.js';
import {
    CustomError,
    HttpStatusCodes,
    ValidationHelper,
    DateHelper,
} from '../utils/helpers/index.js';

class RotaMetaService {
    constructor() {
        this.repository = new RotaMetaRepository();
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    async _exigirPermissaoGestao(usuarioLogado, empresaIdAlvo) {
        const role = usuarioLogado?.role;
        if (!['superAdmin', 'admin', 'gestor'].includes(role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'RotaMeta',
                customMessage: 'Apenas administradores e gestores podem gerenciar rotas e metas de consumo.',
            });
        }

        const targetId = empresaIdAlvo || usuarioLogado.empresa_id;
        if (!targetId) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'empresa_id',
                customMessage: 'empresa_id é obrigatório para gerenciar rotas e metas.',
            });
        }

        if (role === 'gestor' && String(targetId) !== String(usuarioLogado.empresa_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'empresa_id',
                customMessage: 'Gestores só podem gerenciar rotas da própria empresa.',
            });
        }

        if (role === 'admin') {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, targetId);
        }

        return targetId;
    }

    _prepararMetasComLitros(dados) {
        const kmPadrao = dados.km_padrao !== undefined && dados.km_padrao !== null ? Number(dados.km_padrao) : null;
        if (Array.isArray(dados.metas_por_eixo)) {
            dados.metas_por_eixo = dados.metas_por_eixo.map((m) => ({
                codigo_eixo: String(m.codigo_eixo).trim().toUpperCase(),
                meta_km_l: Number(m.meta_km_l),
                litros_meta: m.litros_meta !== undefined && m.litros_meta !== null
                    ? Number(m.litros_meta)
                    : (kmPadrao && m.meta_km_l > 0 ? Number((kmPadrao / m.meta_km_l).toFixed(2)) : null),
            }));
        }
        if (dados.vigencia_inicio && typeof dados.vigencia_inicio === 'string') {
            dados.vigencia_inicio = DateHelper.parseFlexibleDate(dados.vigencia_inicio) || new Date(dados.vigencia_inicio);
        }
        return dados;
    }

    async listar(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const q = req.validatedQuery || req.query || {};

        let empresaFilter;
        if (usuarioLogado?.role === 'motorista') {
            if (!usuarioLogado.empresa_id) {
                return {
                    docs: [],
                    totalDocs: 0,
                    limit: q.limit || 50,
                    totalPages: 1,
                    page: q.page || 1,
                    pagingCounter: 1,
                    hasPrevPage: false,
                    hasNextPage: false,
                    prevPage: null,
                    nextPage: null,
                };
            }
            const empDoc = await Empresa.findById(usuarioLogado.empresa_id)
                .select('_id matriz_id herdar_configuracoes_matriz')
                .lean();
            const ids = [String(usuarioLogado.empresa_id)];
            if (empDoc?.matriz_id && empDoc.herdar_configuracoes_matriz !== false) {
                ids.push(String(empDoc.matriz_id));
            }
            empresaFilter = ids.length === 1 ? ids[0] : ids;
        } else {
            empresaFilter = await ValidationHelper.resolverEmpresasEscopo(
                this.empresaRepository,
                usuarioLogado,
                { empresa_id: q.empresa_id, incluir_filiais: q.incluir_filiais }
            );
        }

        const filtros = {
            empresa_id: empresaFilter,
            status: q.status,
            regime_carga: q.regime_carga,
            codigo_eixo: q.codigo_eixo,
            busca: q.busca,
            versao_tabela: q.versao_tabela,
        };

        return await this.repository.listar(filtros, { page: q.page || 1, limit: q.limit || 50 });
    }

    async buscarPorID(id, req) {
        if (!mongoose.Types.ObjectId.isValid(id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'id',
                customMessage: 'ID de rota/meta inválido.',
            });
        }
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const rota = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'RotaMeta');
        if (usuarioLogado?.role !== 'superAdmin') {
            if (usuarioLogado?.role === 'admin') {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, rota.empresa_id);
            } else {
                const permitidas = [];
                if (usuarioLogado.empresa_id) {
                    permitidas.push(String(usuarioLogado.empresa_id));
                    const empDoc = await Empresa.findById(usuarioLogado.empresa_id)
                        .select('matriz_id herdar_configuracoes_matriz')
                        .lean();
                    if (empDoc?.matriz_id && empDoc.herdar_configuracoes_matriz !== false) {
                        permitidas.push(String(empDoc.matriz_id));
                    }
                }
                if (!permitidas.includes(String(rota.empresa_id))) {
                    throw new CustomError({
                        statusCode: HttpStatusCodes.FORBIDDEN.code,
                        errorType: 'permissionError',
                        field: 'RotaMeta',
                        customMessage: 'Sem permissão para acessar esta rota.',
                    });
                }
            }
        }
        return rota;
    }

    async criar(parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const empresaId = await this._exigirPermissaoGestao(usuarioLogado, parsedData.empresa_id);
        const payload = this._prepararMetasComLitros({ ...parsedData, empresa_id: empresaId });

        const criada = await this.repository.criar(payload);

        await AuditService.registrar({
            empresaId,
            ator: usuarioLogado,
            acao: 'ROTA_META_CRIADA',
            entidade: 'RotaMeta',
            entidadeId: String(criada._id),
            antes: null,
            depois: criada.toObject ? criada.toObject() : criada,
            req,
        });

        return criada;
    }

    async atualizar(id, parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const original = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'RotaMeta');
        await this._exigirPermissaoGestao(usuarioLogado, original.empresa_id);

        const payload = this._prepararMetasComLitros({ ...parsedData });
        delete payload.empresa_id;

        const antes = original.toObject ? original.toObject() : original;
        const atualizada = await this.repository.atualizar(id, payload);

        await AuditService.registrar({
            empresaId: original.empresa_id,
            ator: usuarioLogado,
            acao: 'ROTA_META_EDITADA',
            entidade: 'RotaMeta',
            entidadeId: String(id),
            antes,
            depois: atualizada?.toObject ? atualizada.toObject() : atualizada,
            req,
        });

        return atualizada;
    }

    async deletar(id, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const original = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'RotaMeta');
        await this._exigirPermissaoGestao(usuarioLogado, original.empresa_id);

        const antes = original.toObject ? original.toObject() : original;
        const removida = await this.repository.deletar(id);

        await AuditService.registrar({
            empresaId: original.empresa_id,
            ator: usuarioLogado,
            acao: 'ROTA_META_DELETADA',
            entidade: 'RotaMeta',
            entidadeId: String(id),
            antes,
            depois: null,
            req,
        });

        return removida;
    }

    async importarEmLote(parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const empresaId = await this._exigirPermissaoGestao(usuarioLogado, parsedData.empresa_id);

        if (parsedData.substituir_existentes) {
            await this.repository.model.updateMany(
                { empresa_id: empresaId, status: 'ativo' },
                { $set: { status: 'inativo' } }
            );
        }

        const docs = parsedData.rotas.map((r) =>
            this._prepararMetasComLitros({
                ...r,
                empresa_id: empresaId,
                versao_tabela: r.versao_tabela || parsedData.versao_tabela || 'v1',
                status: r.status || 'ativo',
            })
        );

        const inseridas = await this.repository.model.insertMany(docs);

        await AuditService.registrar({
            empresaId,
            ator: usuarioLogado,
            acao: 'ROTAS_METAS_IMPORTADAS',
            entidade: 'RotaMeta',
            entidadeId: String(empresaId),
            antes: null,
            depois: { quantidade: inseridas.length, substituir_existentes: Boolean(parsedData.substituir_existentes) },
            req,
        });

        return {
            importadas: inseridas.length,
            versao_tabela: parsedData.versao_tabela || docs[0]?.versao_tabela || 'v1',
            rotas: inseridas,
        };
    }

    listarPresets() {
        return Object.values(PRESETS_ROTAS_METAS).map((p) => ({
            codigo: p.codigo,
            nome: p.nome,
            descricao: p.descricao,
            versao_tabela: p.versao_tabela,
            total_rotas: p.rotas.length,
        }));
    }

    async importarPreset(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const defaultPreset = Object.keys(PRESETS_ROTAS_METAS)[0];
        const { preset = defaultPreset, empresa_id, substituir_existentes = false } = req.body || {};
        const presetData = PRESETS_ROTAS_METAS[preset];
        if (!presetData) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'preset',
                customMessage: 'Preset de tabela de rotas/metas não encontrado.',
            });
        }
        return await this.importarEmLote(
            {
                empresa_id: empresa_id || usuarioLogado.empresa_id,
                versao_tabela: presetData.versao_tabela,
                substituir_existentes: Boolean(substituir_existentes),
                rotas: presetData.rotas,
            },
            req
        );
    }
}

export default RotaMetaService;
