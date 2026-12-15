// src/services/AuditService.js

import mongoose from 'mongoose';
import AuditLog from '../models/AuditLog.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import logger from '../utils/logger.js';
import {
    CustomError,
    DateHelper,
    HttpStatusCodes,
    ValidationHelper,
} from '../utils/helpers/index.js';

function extrairIp(req) {
    if (!req) return '';
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
        return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || '';
}

function sanitizarSnapshot(obj) {
    if (obj === null || obj === undefined) return null;
    try {
        const plain = typeof obj.toObject === 'function' ? obj.toObject({ getters: false }) : obj;
        const clone = JSON.parse(JSON.stringify(plain));
        if (clone && typeof clone === 'object') {
            delete clone.senha;
            delete clone.refreshtoken;
            delete clone.accesstoken;
            delete clone.tokenUnico;
            delete clone.codigo_recupera_senha;
            delete clone.token_verificacao_email;
        }
        return clone;
    } catch {
        return null;
    }
}

class AuditService {
    constructor() {
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    /**
     * Registra uma entrada imutável na trilha de auditoria sem interromper a operação principal em caso de erro isolado.
     */
    static async registrar({
        empresaId = null,
        ator = null,
        acao,
        entidade,
        entidadeId,
        antes = null,
        depois = null,
        motivo = '',
        req = null,
    }) {
        try {
            if (!ator?._id && !req?.user_id) return null;
            return await AuditLog.create({
                empresa_id: empresaId || ator?.empresa_id || null,
                ator_id: ator?._id || req.user_id,
                ator_nome: ator?.nome || '',
                ator_role: ator?.role || 'sistema',
                acao,
                entidade,
                entidade_id: String(entidadeId),
                antes: sanitizarSnapshot(antes),
                depois: sanitizarSnapshot(depois),
                motivo: motivo || '',
                ip: extrairIp(req),
                user_agent: String(req?.headers?.['user-agent'] || '').slice(0, 300),
            });
        } catch (err) {
            logger.error('Falha ao gravar AuditLog', {
                acao,
                entidade,
                entidadeId,
                error: err.message,
            });
            return null;
        }
    }

    async listar(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const role = usuarioLogado?.role;

        if (!['superAdmin', 'admin', 'gestor'].includes(role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'AuditLog',
                customMessage: 'Apenas administradores e gestores podem consultar a trilha de auditoria.',
            });
        }

        const q = req.query || {};
        if (q.empresa_id && !mongoose.Types.ObjectId.isValid(q.empresa_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'empresa_id',
                customMessage: 'empresa_id inválido.',
            });
        }
        if (q.ator_id && !mongoose.Types.ObjectId.isValid(q.ator_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'ator_id',
                customMessage: 'ator_id inválido.',
            });
        }
        const empresasIds = await ValidationHelper.resolverEmpresasEscopo(
            this.empresaRepository,
            usuarioLogado,
            {
                empresa_id: q.empresa_id || null,
                incluir_filiais: q.incluir_filiais,
            }
        );

        const filtro = {};
        if (empresasIds !== null) {
            filtro.empresa_id = { $in: empresasIds };
        }
        if (q.entidade) filtro.entidade = String(q.entidade).trim();
        if (q.entidade_id) filtro.entidade_id = String(q.entidade_id).trim();
        if (q.acao) filtro.acao = String(q.acao).trim();
        if (q.ator_id) filtro.ator_id = String(q.ator_id).trim();

        if (q.busca && String(q.busca).trim()) {
            const escaped = String(q.busca).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = { $regex: escaped, $options: 'i' };
            filtro.$or = [
                { ator_nome: regex },
                { acao: regex },
                { entidade: regex },
                { entidade_id: regex },
                { motivo: regex },
            ];
        }

        if (q.data_inicio || q.data_fim) {
            filtro.createdAt = {};
            const inicio = DateHelper.parseFlexibleDate(q.data_inicio);
            const fim = DateHelper.parseFlexibleDate(q.data_fim);
            if (inicio) filtro.createdAt.$gte = inicio;
            if (fim) {
                if (typeof q.data_fim === 'string' && !q.data_fim.includes('T') && !q.data_fim.includes(':')) {
                    fim.setHours(23, 59, 59, 999);
                }
                filtro.createdAt.$lte = fim;
            }
            if (Object.keys(filtro.createdAt).length === 0) delete filtro.createdAt;
        }

        const page = Math.max(1, parseInt(q.page, 10) || 1);
        const limit = Math.min(200, Math.max(1, parseInt(q.limite, 10) || 25));

        const resultado = await AuditLog.paginate(filtro, {
            page,
            limit,
            sort: { createdAt: -1 },
            lean: true,
        });

        return resultado;
    }
}

export default AuditService;
