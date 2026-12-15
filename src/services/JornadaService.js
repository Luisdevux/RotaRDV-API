// src/services/JornadaService.js

import crypto from 'crypto';
import mongoose from 'mongoose';
import JornadaDiaria from '../models/JornadaDiaria.js';
import FechamentoRdv from '../models/FechamentoRdv.js';
import Empresa from '../models/Empresa.js';
import Veiculo from '../models/Veiculo.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import JornadaComplianceService from './JornadaComplianceService.js';
import AuditService from './AuditService.js';
import {
    CustomError,
    HttpStatusCodes,
    ValidationHelper,
    resolverConfiguracoesEmpresa,
    calcularCicloReferencia,
} from '../utils/helpers/index.js';

class JornadaService {
    constructor() {
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    async _validarBloqueioAntiRasura({ usuarioId, empresaId, cicloReferencia, jornadaExistente = null }) {
        if (jornadaExistente?.fechamento_rdv_id) {
            const fechamento = await FechamentoRdv.findById(jornadaExistente.fechamento_rdv_id).lean();
            if (fechamento && ['assinado_motorista', 'fechado'].includes(fechamento.status)) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.CONFLICT.code,
                    errorType: 'businessRuleError',
                    field: 'fechamento_rdv_id',
                    customMessage: `O ciclo RDV ${fechamento.ciclo_referencia} já está ${fechamento.status === 'fechado' ? 'fechado' : 'assinado pelo motorista'} e bloqueado contra alterações. Solicite retificação formal se necessário.`,
                });
            }
        }

        if (usuarioId && cicloReferencia) {
            const filtro = {
                usuario_id: usuarioId,
                ciclo_referencia: cicloReferencia,
                status: { $in: ['assinado_motorista', 'fechado'] },
            };
            if (empresaId) filtro.empresa_id = empresaId;
            const fechamentoBloqueado = await FechamentoRdv.findOne(filtro).lean();
            if (fechamentoBloqueado) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.CONFLICT.code,
                    errorType: 'businessRuleError',
                    field: 'ciclo_referencia',
                    customMessage: `O ciclo RDV ${cicloReferencia} já está fechado/assinado e bloqueado contra rasuras.`,
                });
            }
        }
    }

    async listar(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const q = req.query || {};
        const role = usuarioLogado?.role;
        const incluirFiliais = q.incluir_filiais === true || q.incluir_filiais === 'true' || q.incluir_filiais === '1';

        const filtro = {};
        let empresaRefId = usuarioLogado?.empresa_id;

        if (role === 'motorista') {
            filtro.usuario_id = usuarioLogado._id;
        } else {
            if (q.empresa_id && !mongoose.Types.ObjectId.isValid(q.empresa_id)) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'validationError',
                    field: 'empresa_id',
                    customMessage: 'empresa_id inválido.',
                });
            }
            if (q.usuario_id && !mongoose.Types.ObjectId.isValid(q.usuario_id)) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'validationError',
                    field: 'usuario_id',
                    customMessage: 'usuario_id inválido.',
                });
            }
            const empresasEscopo = await ValidationHelper.resolverEmpresasEscopo(
                this.empresaRepository,
                usuarioLogado,
                { empresa_id: q.empresa_id, incluir_filiais: incluirFiliais }
            );
            if (empresasEscopo) {
                filtro.empresa_id = { $in: empresasEscopo };
                empresaRefId = empresasEscopo[0];
            }
            if (q.usuario_id) {
                filtro.usuario_id = q.usuario_id;
            }
        }

        if (q.ciclo) {
            const cicloStr = String(q.ciclo).trim();
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(cicloStr)) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'validationError',
                    field: 'ciclo',
                    customMessage: 'Formato de ciclo inválido. Utilize YYYY-MM.',
                });
            }
            filtro.ciclo_referencia = cicloStr;
        }
        if (q.data_inicio || q.data_fim) {
            filtro.data_referencia = {};
            if (q.data_inicio) filtro.data_referencia.$gte = String(q.data_inicio).slice(0, 10);
            if (q.data_fim) filtro.data_referencia.$lte = String(q.data_fim).slice(0, 10);
        }
        if (q.tipo_dia) {
            filtro.tipo_dia = String(q.tipo_dia).toUpperCase();
        }

        const page = Math.max(1, Number(q.page) || 1);
        const limit = Math.min(200, Math.max(1, Number(q.limit) || 60));

        const result = await JornadaDiaria.paginate(filtro, {
            page,
            limit,
            sort: { data_referencia: 1 },
            lean: true,
        });

        const config = empresaRefId ? await resolverConfiguracoesEmpresa(empresaRefId, Empresa) : null;
        const avaliacao = JornadaComplianceService.avaliarCiclo(result.docs, config);

        return {
            ...result,
            docs: avaliacao.dias,
            resumo_compliance: avaliacao.resumo,
            alertas_clt: avaliacao.alertas,
            parametros_rdv: avaliacao.parametros_aplicados,
        };
    }

    async salvarOuAtualizar(parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const role = usuarioLogado?.role;

        let targetUsuarioId = usuarioLogado._id;
        if (parsedData.usuario_id && String(parsedData.usuario_id) !== String(usuarioLogado._id)) {
            if (!['superAdmin', 'admin', 'gestor'].includes(role)) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.FORBIDDEN.code,
                    errorType: 'permissionError',
                    field: 'usuario_id',
                    customMessage: 'Motoristas só podem lançar sua própria jornada diária.',
                });
            }
            targetUsuarioId = parsedData.usuario_id;
        }

        const motorista = await ValidationHelper.ensureExists(
            await this.usuarioRepository.buscarPorID(targetUsuarioId),
            'Motorista'
        );

        if (role === 'gestor' && String(motorista.empresa_id) !== String(usuarioLogado.empresa_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'empresa_id',
                customMessage: 'Gestores só podem lançar jornadas de motoristas da própria empresa.',
            });
        }
        if (role === 'admin' && motorista.empresa_id) {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, motorista.empresa_id);
        }

        const empresaId = motorista.empresa_id || usuarioLogado.empresa_id || null;
        const configEmpresa = empresaId ? await resolverConfiguracoesEmpresa(empresaId, Empresa) : null;
        const diaInicioCiclo = configEmpresa?.rdv?.dia_inicio_ciclo || 21;
        const { ciclo_referencia: cicloReferencia } = calcularCicloReferencia(
            parsedData.data_referencia,
            diaInicioCiclo
        );

        const existente = await JornadaDiaria.findOne({
            usuario_id: motorista._id,
            data_referencia: parsedData.data_referencia,
        });

        await this._validarBloqueioAntiRasura({
            usuarioId: motorista._id,
            empresaId,
            cicloReferencia,
            jornadaExistente: existente,
        });

        const veiculoId = parsedData.veiculo_id || existente?.veiculo_id || motorista.veiculo_id || null;
        let veiculoSnap = existente?.veiculo_snapshot || {
            placa: '',
            modelo: '',
            numero_frota: '',
            configuracao_eixos: '',
            capacidade_carga_m3: null,
        };
        if (veiculoId && mongoose.Types.ObjectId.isValid(veiculoId)) {
            const vDoc = await Veiculo.findById(veiculoId).lean();
            if (vDoc) {
                veiculoSnap = {
                    placa: vDoc.placa || '',
                    modelo: vDoc.modelo || '',
                    numero_frota: vDoc.numero_frota || '',
                    configuracao_eixos: vDoc.configuracao_eixos || '',
                    capacidade_carga_m3: vDoc.capacidade_carga_m3 ?? null,
                };
            }
        }

        const payload = {
            empresa_id: empresaId,
            usuario_id: motorista._id,
            veiculo_id: veiculoId,
            veiculo_snapshot: veiculoSnap,
            viagem_id: parsedData.viagem_id ?? existente?.viagem_id ?? null,
            data_referencia: parsedData.data_referencia,
            ciclo_referencia: cicloReferencia,
            tipo_dia: parsedData.tipo_dia || 'TRABALHO',
            cidade_folga: parsedData.cidade_folga || '',
            inicio_jornada: parsedData.inicio_jornada,
            refeicao: parsedData.refeicao,
            pernoite: parsedData.pernoite,
            tempo_espera: parsedData.tempo_espera !== undefined
                ? parsedData.tempo_espera.map((t) => ({
                    ...t,
                    _id: t._id || crypto.randomUUID(),
                }))
                : (existente?.tempo_espera || []),
            eventos: parsedData.eventos !== undefined
                ? parsedData.eventos.map((ev) => ({
                    ...ev,
                    _id: ev._id || crypto.randomUUID(),
                }))
                : (existente?.eventos || []),
            ocorrencias: parsedData.ocorrencias !== undefined
                ? parsedData.ocorrencias.map((oc) => ({
                    ...oc,
                    _id: oc._id || crypto.randomUUID(),
                    data_hora: oc.data_hora ? new Date(oc.data_hora) : new Date(),
                }))
                : (existente?.ocorrencias || []),
            observacoes: parsedData.observacoes !== undefined ? parsedData.observacoes : (existente?.observacoes || ''),
        };

        let saved;
        const antes = existente ? existente.toObject() : null;
        if (existente) {
            Object.assign(existente, payload);
            saved = await existente.save();
        } else {
            const doc = new JornadaDiaria({
                _id: parsedData._id || crypto.randomUUID(),
                ...payload,
            });
            saved = await doc.save();
        }

        if (['superAdmin', 'admin', 'gestor'].includes(role)) {
            await AuditService.registrar({
                empresaId,
                ator: usuarioLogado,
                acao: existente ? 'JORNADA_EDITADA' : 'JORNADA_CRIADA',
                entidade: 'JornadaDiaria',
                entidadeId: String(saved._id),
                antes,
                depois: saved.toObject(),
                req,
            });
        }

        return saved;
    }

    async atualizarPorId(id, parsedData, req) {
        const existente = await ValidationHelper.ensureExists(await JornadaDiaria.findById(id), 'JornadaDiaria');
        // Mantém data_referencia e usuario_id originais para evitar sobrescrever outro dia acidentalmente
        const merged = {
            ...existente.toObject(),
            ...parsedData,
            _id: existente._id,
            usuario_id: String(existente.usuario_id),
            data_referencia: existente.data_referencia,
        };
        return await this.salvarOuAtualizar(merged, req);
    }

    async deletar(id, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const existente = await ValidationHelper.ensureExists(await JornadaDiaria.findById(id), 'JornadaDiaria');

        const isOwner = String(existente.usuario_id) === String(usuarioLogado._id);
        const role = usuarioLogado?.role;
        if (!isOwner && !['superAdmin', 'admin', 'gestor'].includes(role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'JornadaDiaria',
                customMessage: 'Sem permissão para remover este apontamento de jornada.',
            });
        }
        if (role === 'admin' && existente.empresa_id) {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, existente.empresa_id);
        }
        if (role === 'gestor' && String(existente.empresa_id) !== String(usuarioLogado.empresa_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'JornadaDiaria',
                customMessage: 'Sem permissão para remover jornada de outra empresa.',
            });
        }

        await this._validarBloqueioAntiRasura({
            usuarioId: existente.usuario_id,
            empresaId: existente.empresa_id,
            cicloReferencia: existente.ciclo_referencia,
            jornadaExistente: existente,
        });

        await JornadaDiaria.findByIdAndDelete(id);
        await AuditService.registrar({
            empresaId: existente.empresa_id,
            ator: usuarioLogado,
            acao: 'JORNADA_DELETADA',
            entidade: 'JornadaDiaria',
            entidadeId: String(id),
            antes: existente.toObject(),
            depois: null,
            req,
        });

        return true;
    }
}

export default JornadaService;
