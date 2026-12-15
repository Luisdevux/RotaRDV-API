// src/services/FechamentoRdvService.js

import crypto from 'crypto';
import mongoose from 'mongoose';
import AuthHelper from '../utils/AuthHelper.js';
import JornadaDiaria from '../models/JornadaDiaria.js';
import FechamentoRdv from '../models/FechamentoRdv.js';
import Empresa from '../models/Empresa.js';
import Viagem from '../models/Viagem.js';
import Despesa from '../models/Despesa.js';
import Veiculo from '../models/Veiculo.js';
import Usuario from '../models/Usuario.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import UploadRepository from '../repositories/UploadRepository.js';
import JornadaComplianceService from './JornadaComplianceService.js';
import AuditService from './AuditService.js';
import {
    CustomError,
    HttpStatusCodes,
    ValidationHelper,
    resolverConfiguracoesEmpresa,
    obterIntervaloCiclo,
    calcularCicloReferencia,
} from '../utils/helpers/index.js';

/**
 * Serialização determinística (chaves ordenadas recursivamente) para garantia de SHA-256 reprodutível.
 */
function canonicalStringify(value) {
    if (value === null || value === undefined) return 'null';
    if (value instanceof Date) return JSON.stringify(value.toISOString());
    if (Array.isArray(value)) {
        return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
    }
    if (typeof value === 'object') {
        const keys = Object.keys(value).sort();
        const entries = keys
            .filter((k) => value[k] !== undefined)
            .map((k) => `${JSON.stringify(k)}:${canonicalStringify(value[k])}`);
        return `{${entries.join(',')}}`;
    }
    return JSON.stringify(value);
}

function buildCanonicalRdvPayload({ empresaId, usuarioId, cicloReferencia, dias, resumoJornada, resumoCombustivel }) {
    const diasNormalizados = [...dias]
        .sort((a, b) => String(a.data_referencia).localeCompare(String(b.data_referencia)))
        .map((d) => ({
            _id: String(d._id),
            data_referencia: d.data_referencia,
            tipo_dia: d.tipo_dia || 'TRABALHO',
            cidade_folga: d.cidade_folga || '',
            inicio_jornada: {
                local: d.inicio_jornada?.local || '',
                hora: d.inicio_jornada?.hora || '',
                km: d.inicio_jornada?.km ?? null,
            },
            refeicao: {
                hora_inicio: d.refeicao?.hora_inicio || '',
                hora_termino: d.refeicao?.hora_termino || '',
            },
            pernoite: {
                local: d.pernoite?.local || '',
                hora_inicio: d.pernoite?.hora_inicio || '',
                km: d.pernoite?.km ?? null,
            },
            tempo_espera: (d.tempo_espera || []).map((t) => ({
                hora_inicio: t.hora_inicio || '',
                hora_termino: t.hora_termino || '',
                local: t.local || '',
                observacao: t.observacao || '',
            })),
            eventos: (d.eventos || []).map((ev) => ({
                local: ev.local || '',
                hora_inicio: ev.hora_inicio || '',
                hora_termino: ev.hora_termino || '',
                categoria: ev.categoria || '',
                motivo: ev.motivo || '',
            })),
            ocorrencias: (d.ocorrencias || []).map((oc) => ({
                local: oc.local || '',
                descricao: oc.descricao || '',
                autorizado_por: oc.autorizado_por || '',
            })),
            observacoes: d.observacoes || '',
        }));

    return {
        versao_schema: 'ROTARDV_RDV_LEGAL_V1',
        empresa_id: String(empresaId),
        usuario_id: String(usuarioId),
        ciclo_referencia: cicloReferencia,
        resumo_jornada: resumoJornada,
        resumo_combustivel: resumoCombustivel,
        dias: diasNormalizados,
    };
}

class FechamentoRdvService {
    constructor() {
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
        this.uploadRepository = new UploadRepository();
    }

    async _salvarAssinaturaPng(base64Input, prefixo = 'assinaturas-rdv') {
        const raw = String(base64Input || '').trim();
        const cleaned = raw.replace(/^data:image\/png;base64,/i, '');
        let buffer;
        try {
            buffer = Buffer.from(cleaned, 'base64');
        } catch {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'assinatura_base64',
                customMessage: 'Assinatura em base64 inválida.',
            });
        }

        if (buffer.length < 24 || buffer.length > 2 * 1024 * 1024) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'assinatura_base64',
                customMessage: 'Imagem de assinatura vazia ou acima do limite de 2MB.',
            });
        }

        // Verifica assinatura mágica de PNG (89 50 4E 47)
        const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
        if (!isPng) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'assinatura_base64',
                customMessage: 'A assinatura deve ser enviada no formato PNG válido.',
            });
        }

        const canUploadS3 = Boolean(
            process.env.NODE_ENV !== 'test' &&
            process.env.STORAGE_ENDPOINT &&
            process.env.STORAGE_BUCKET &&
            process.env.STORAGE_ACCESS_KEY
        );

        if (canUploadS3) {
            try {
                const fileName = `${prefixo}/${crypto.randomUUID()}.png`;
                return await this.uploadRepository.uploadFile(buffer, fileName, 'image/png');
            } catch (err) {
                console.warn(`[FechamentoRdvService] Fallback dataURL (S3 indisponível): ${err.message}`);
            }
        }

        return `data:image/png;base64,${buffer.toString('base64')}`;
    }

    async _calcularResumoCombustivelCiclo(usuarioId, dataInicio, dataFim) {
        const viagens = await Viagem.find({
            usuario_id: usuarioId,
            status: { $ne: 'cancelada' },
        })
            .select('_id')
            .lean();

        const viagemIds = viagens.map((v) => String(v._id));
        if (viagemIds.length === 0) {
            return { total_abastecimentos: 0, total_litros: 0, total_litros_arla: 0, total_valor: 0 };
        }

        const despesas = await Despesa.find({
            viagem_id: { $in: viagemIds },
            tipo: 'ABASTECIMENTO',
            data: { $gte: dataInicio, $lte: dataFim },
        })
            .select('litros valor_total tipo_combustivel')
            .lean();

        let totalLitros = 0;
        let totalArla = 0;
        let totalValor = 0;
        for (const d of despesas) {
            totalValor += Number(d.valor_total) || 0;
            if (d.tipo_combustivel === 'ARLA_32') {
                totalArla += Number(d.litros) || 0;
            } else {
                totalLitros += Number(d.litros) || 0;
            }
        }

        return {
            total_abastecimentos: despesas.length,
            total_litros: Number(totalLitros.toFixed(2)),
            total_litros_arla: Number(totalArla.toFixed(2)),
            total_valor: Number(totalValor.toFixed(2)),
        };
    }

    /**
     * Carrega a visão completa de um ciclo RDV (frente Horários + verso Eventos + Ocorrências + Alertas CLT + Fechamento).
     */
    async obterCicloCompleto(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const q = req.query || {};
        const role = usuarioLogado?.role;

        const targetUsuarioId = role === 'motorista'
            ? String(usuarioLogado._id)
            : (q.usuario_id || String(usuarioLogado._id));

        if (!mongoose.Types.ObjectId.isValid(targetUsuarioId)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'usuario_id',
                customMessage: 'usuario_id inválido.',
            });
        }

        if (q.ciclo && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(q.ciclo).trim())) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'ciclo',
                customMessage: 'Formato de ciclo inválido. Utilize YYYY-MM.',
            });
        }

        const motorista = await ValidationHelper.ensureExists(
            await this.usuarioRepository.buscarPorID(targetUsuarioId),
            'Motorista'
        );

        if (role === 'gestor' && String(motorista.empresa_id) !== String(usuarioLogado.empresa_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'usuario_id',
                customMessage: 'Sem permissão para acessar o RDV de motoristas de outra empresa.',
            });
        }
        if (role === 'admin' && motorista.empresa_id) {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, motorista.empresa_id);
        }

        const empresaId = motorista.empresa_id || usuarioLogado.empresa_id;
        const empresaDoc = empresaId ? await Empresa.findById(empresaId).lean() : null;
        const configEmpresa = empresaId ? await resolverConfiguracoesEmpresa(empresaId, Empresa) : null;
        const diaInicioCiclo = configEmpresa?.rdv?.dia_inicio_ciclo || 21;

        const cicloReferencia = q.ciclo && /^\d{4}-\d{2}$/.test(String(q.ciclo))
            ? String(q.ciclo)
            : calcularCicloReferencia(new Date(), diaInicioCiclo).ciclo_referencia;

        const intervalo = obterIntervaloCiclo(cicloReferencia, diaInicioCiclo);
        const dataInicioCiclo = new Date(`${intervalo.data_inicio_ciclo}T00:00:00.000Z`);
        const dataFimCiclo = new Date(`${intervalo.data_fim_ciclo}T23:59:59.999Z`);

        const [dias, fechamento, resumoCombustivel, veiculoDoc] = await Promise.all([
            JornadaDiaria.find({
                usuario_id: motorista._id,
                ciclo_referencia: cicloReferencia,
            })
                .sort({ data_referencia: 1 })
                .lean(),
            FechamentoRdv.findOne({
                empresa_id: empresaId,
                usuario_id: motorista._id,
                ciclo_referencia: cicloReferencia,
            })
                .select('-snapshot_canonico_json')
                .lean(),
            this._calcularResumoCombustivelCiclo(motorista._id, dataInicioCiclo, dataFimCiclo),
            motorista.veiculo_id && mongoose.Types.ObjectId.isValid(motorista.veiculo_id)
                ? Veiculo.findById(motorista.veiculo_id).lean()
                : Promise.resolve(null),
        ]);

        const avaliacao = JornadaComplianceService.avaliarCiclo(dias, configEmpresa);

        // Consolida tabela do verso (Registro de Eventos Diários) e Ocorrências
        const versoEventos = [];
        const ocorrencias = [];
        for (const d of avaliacao.dias) {
            for (const ev of d.eventos || []) {
                versoEventos.push({
                    data_referencia: d.data_referencia,
                    ...ev,
                });
            }
            for (const oc of d.ocorrencias || []) {
                ocorrencias.push({
                    data_referencia: d.data_referencia,
                    ...oc,
                });
            }
        }

        return {
            empresa: empresaDoc
                ? {
                    _id: String(empresaDoc._id),
                    nome_empresa: empresaDoc.nome_empresa,
                    cnpj: empresaDoc.cnpj,
                    inscricao_estadual: empresaDoc.inscricao_estadual || '',
                    telefone: empresaDoc.telefone || '',
                    endereco: empresaDoc.endereco || {},
                    foto_logo: empresaDoc.foto_logo || '',
                }
                : null,
            parametros_rdv: avaliacao.parametros_aplicados,
            periodo: {
                ciclo_referencia: cicloReferencia,
                dia_inicio_ciclo: diaInicioCiclo,
                data_inicio_ciclo: dataInicioCiclo.toISOString(),
                data_fim_ciclo: dataFimCiclo.toISOString(),
            },
            motorista: {
                _id: String(motorista._id),
                nome: motorista.nome,
                email: motorista.email,
                cpf: motorista.cpf || '',
                rg: motorista.rg || '',
                cnh: motorista.cnh || '',
                matricula: motorista.matricula || '',
            },
            veiculo: veiculoDoc
                ? {
                    _id: String(veiculoDoc._id),
                    placa: veiculoDoc.placa,
                    modelo: veiculoDoc.modelo,
                    numero_frota: veiculoDoc.numero_frota || '',
                    capacidade_carga_m3: veiculoDoc.capacidade_carga_m3 ?? null,
                }
                : null,
            frente_dias: avaliacao.dias,
            verso_eventos: versoEventos,
            ocorrencias,
            alertas_clt: avaliacao.alertas,
            resumo_jornada: avaliacao.resumo,
            resumo_combustivel: resumoCombustivel,
            fechamento,
        };
    }

    async listar(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const q = req.query || {};
        const role = usuarioLogado?.role;
        const incluirFiliais = q.incluir_filiais === true || q.incluir_filiais === 'true' || q.incluir_filiais === '1';

        const filtro = {};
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
            }
            if (q.usuario_id) {
                filtro.usuario_id = q.usuario_id;
            }
        }
        if (q.ciclo) filtro.ciclo_referencia = String(q.ciclo).trim();
        if (q.status) filtro.status = String(q.status).trim();

        const page = Math.max(1, Number(q.page) || 1);
        const limit = Math.min(100, Math.max(1, Number(q.limit) || 25));

        return await FechamentoRdv.paginate(filtro, {
            page,
            limit,
            sort: { ciclo_referencia: -1, updatedAt: -1 },
            select: '-snapshot_canonico_json',
            lean: true,
        });
    }

    /**
     * Assinatura do Motorista: valida PNG + confirmação autenticada, gera SHA-256 canônico e bloqueia o ciclo contra rasuras.
     */
    async assinarMotorista(parsedData, req) {
        const usuarioLogado = await Usuario.findById(req.user_id).select('+senha');
        if (!usuarioLogado?.empresa_id) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'businessRuleError',
                field: 'empresa_id',
                customMessage: 'Usuário não vinculado a nenhuma transportadora.',
            });
        }

        // Confirmação autenticada opcional por senha (quando fornecida ou conta local envia senha)
        let metodoConfirmacao = 'sessao_autenticada';
        if (parsedData.senha_confirmacao) {
            if (!usuarioLogado.senha) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'validationError',
                    field: 'senha_confirmacao',
                    customMessage: 'Conta autenticada via Google não utiliza confirmação por senha local.',
                });
            }
            const confere = await AuthHelper.comparePassword(parsedData.senha_confirmacao, usuarioLogado.senha);
            if (!confere) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.UNAUTHORIZED.code,
                    errorType: 'authenticationError',
                    field: 'senha_confirmacao',
                    customMessage: 'Senha de confirmação incorreta.',
                });
            }
            metodoConfirmacao = 'senha_autenticada';
        }

        const empresaId = usuarioLogado.empresa_id;
        const configEmpresa = await resolverConfiguracoesEmpresa(empresaId, Empresa);
        const diaInicioCiclo = configEmpresa?.rdv?.dia_inicio_ciclo || 21;
        const intervalo = obterIntervaloCiclo(parsedData.ciclo_referencia, diaInicioCiclo);
        const dataInicioCiclo = new Date(`${intervalo.data_inicio_ciclo}T00:00:00.000Z`);
        const dataFimCiclo = new Date(`${intervalo.data_fim_ciclo}T23:59:59.999Z`);

        const existente = await FechamentoRdv.findOne({
            empresa_id: empresaId,
            usuario_id: usuarioLogado._id,
            ciclo_referencia: parsedData.ciclo_referencia,
        });

        if (existente && ['assinado_motorista', 'fechado'].includes(existente.status)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.CONFLICT.code,
                errorType: 'businessRuleError',
                field: 'status',
                customMessage: `O ciclo RDV ${parsedData.ciclo_referencia} já foi assinado.`,
            });
        }

        const dias = await JornadaDiaria.find({
            usuario_id: usuarioLogado._id,
            ciclo_referencia: parsedData.ciclo_referencia,
        })
            .sort({ data_referencia: 1 })
            .lean();

        if (dias.length === 0) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'businessRuleError',
                field: 'ciclo_referencia',
                customMessage: 'Não há apontamentos diários registrados neste ciclo para assinar.',
            });
        }

        const avaliacao = JornadaComplianceService.avaliarCiclo(dias, configEmpresa);
        const resumoCombustivel = await this._calcularResumoCombustivelCiclo(
            usuarioLogado._id,
            dataInicioCiclo,
            dataFimCiclo
        );

        const canonicalObj = buildCanonicalRdvPayload({
            empresaId,
            usuarioId: usuarioLogado._id,
            cicloReferencia: parsedData.ciclo_referencia,
            dias,
            resumoJornada: avaliacao.resumo,
            resumoCombustivel,
        });
        const snapshotCanonicoJson = canonicalStringify(canonicalObj);
        const hashSha256 = crypto.createHash('sha256').update(snapshotCanonicoJson, 'utf8').digest('hex');

        const imagemUrl = await this._salvarAssinaturaPng(parsedData.assinatura_base64, 'assinaturas-motorista');

        let veiculoSnap = { placa: '', modelo: '', numero_frota: '', capacidade_carga_m3: null };
        if (usuarioLogado.veiculo_id && mongoose.Types.ObjectId.isValid(usuarioLogado.veiculo_id)) {
            const v = await Veiculo.findById(usuarioLogado.veiculo_id).lean();
            if (v) {
                veiculoSnap = {
                    placa: v.placa || '',
                    modelo: v.modelo || '',
                    numero_frota: v.numero_frota || '',
                    capacidade_carga_m3: v.capacidade_carga_m3 ?? null,
                };
            }
        }

        const ip = req?.ip || req?.headers?.['x-forwarded-for'] || '';
        const userAgent = req?.headers?.['user-agent'] || '';

        const payloadFechamento = {
            empresa_id: empresaId,
            usuario_id: usuarioLogado._id,
            usuario_snapshot: {
                nome: usuarioLogado.nome || '',
                rg: usuarioLogado.rg || '',
                cpf: usuarioLogado.cpf || '',
                cnh: usuarioLogado.cnh || '',
                matricula: usuarioLogado.matricula || '',
                email: usuarioLogado.email || '',
            },
            veiculo_snapshot: veiculoSnap,
            ciclo_referencia: parsedData.ciclo_referencia,
            data_inicio_ciclo: dataInicioCiclo,
            data_fim_ciclo: dataFimCiclo,
            status: 'assinado_motorista',
            resumo_jornada: avaliacao.resumo,
            resumo_combustivel: resumoCombustivel,
            hash_sha256: hashSha256,
            snapshot_canonico_json: snapshotCanonicoJson,
            assinatura_motorista: {
                imagem_url: imagemUrl,
                confirmado_em: new Date(),
                ip: String(ip),
                user_agent: String(userAgent),
                nome_snapshot: usuarioLogado.nome || '',
                rg_snapshot: usuarioLogado.rg || '',
                cpf_snapshot: usuarioLogado.cpf || '',
                termo_aceite: true,
                metodo_confirmacao: metodoConfirmacao,
            },
            // Limpa eventual assinatura anterior da empresa ao re-assinar ciclo retificado
            assinatura_empresa: {
                imagem_url: '',
                usuario_id: null,
                nome_snapshot: '',
                role_snapshot: '',
                confirmado_em: null,
                ip: '',
                user_agent: '',
            },
        };

        let fechamento;
        if (existente) {
            Object.assign(existente, payloadFechamento);
            fechamento = await existente.save();
        } else {
            fechamento = await FechamentoRdv.create(payloadFechamento);
        }

        // Trava todos os dias do ciclo com o ID do fechamento (bloqueio anti-rasura)
        await JornadaDiaria.updateMany(
            { usuario_id: usuarioLogado._id, ciclo_referencia: parsedData.ciclo_referencia },
            { $set: { fechamento_rdv_id: fechamento._id } }
        );

        await AuditService.registrar({
            empresaId,
            ator: usuarioLogado,
            acao: 'RDV_ASSINADO_MOTORISTA',
            entidade: 'FechamentoRdv',
            entidadeId: String(fechamento._id),
            antes: null,
            depois: { ciclo_referencia: parsedData.ciclo_referencia, hash_sha256: hashSha256, metodo: metodoConfirmacao },
            req,
        });

        return fechamento;
    }

    /**
     * Assinatura da Empresa/Digitador: conclui e fecha oficialmente o RDV do ciclo.
     */
    async assinarEmpresa(id, parsedData, req) {
        if (!mongoose.Types.ObjectId.isValid(id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'id',
                customMessage: 'ID de fechamento RDV inválido.',
            });
        }
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const role = usuarioLogado?.role;
        if (!['superAdmin', 'admin', 'gestor'].includes(role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'FechamentoRdv',
                customMessage: 'Apenas gestores e administradores podem assinar o RDV pela empresa.',
            });
        }

        const fechamento = await ValidationHelper.ensureExists(await FechamentoRdv.findById(id), 'FechamentoRdv');

        if (role === 'gestor' && String(fechamento.empresa_id) !== String(usuarioLogado.empresa_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'empresa_id',
                customMessage: 'Sem permissão para assinar RDV de outra empresa.',
            });
        }
        if (role === 'admin') {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, fechamento.empresa_id);
        }

        if (fechamento.status !== 'assinado_motorista') {
            throw new CustomError({
                statusCode: HttpStatusCodes.CONFLICT.code,
                errorType: 'businessRuleError',
                field: 'status',
                customMessage: `O RDV precisa estar assinado pelo motorista antes da assinatura da empresa (status atual: ${fechamento.status}).`,
            });
        }

        const imagemUrl = await this._salvarAssinaturaPng(parsedData.assinatura_base64, 'assinaturas-empresa');
        const ip = req?.ip || req?.headers?.['x-forwarded-for'] || '';
        const userAgent = req?.headers?.['user-agent'] || '';

        fechamento.status = 'fechado';
        fechamento.assinatura_empresa = {
            imagem_url: imagemUrl,
            usuario_id: usuarioLogado._id,
            nome_snapshot: usuarioLogado.nome || '',
            role_snapshot: role,
            confirmado_em: new Date(),
            ip: String(ip),
            user_agent: String(userAgent),
        };
        await fechamento.save();

        await AuditService.registrar({
            empresaId: fechamento.empresa_id,
            ator: usuarioLogado,
            acao: 'RDV_FECHADO_EMPRESA',
            entidade: 'FechamentoRdv',
            entidadeId: String(fechamento._id),
            antes: { status: 'assinado_motorista' },
            depois: { status: 'fechado', hash_sha256: fechamento.hash_sha256 },
            req,
        });

        return fechamento;
    }

    /**
     * Retificação formal versionada: destrava ciclo fechado mediante motivo obrigatório e preserva histórico do hash anterior.
     */
    async retificar(id, parsedData, req) {
        if (!mongoose.Types.ObjectId.isValid(id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'id',
                customMessage: 'ID de fechamento RDV inválido.',
            });
        }
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const role = usuarioLogado?.role;
        if (!['superAdmin', 'admin'].includes(role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'FechamentoRdv',
                customMessage: 'Apenas administradores podem abrir retificação formal de um RDV assinado.',
            });
        }

        const fechamento = await ValidationHelper.ensureExists(await FechamentoRdv.findById(id), 'FechamentoRdv');
        if (role === 'admin') {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, fechamento.empresa_id);
        }

        if (!['assinado_motorista', 'fechado'].includes(fechamento.status)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.CONFLICT.code,
                errorType: 'businessRuleError',
                field: 'status',
                customMessage: `Somente fechamentos assinados ou fechados podem ser retificados (status atual: ${fechamento.status}).`,
            });
        }

        const hashAnterior = fechamento.hash_sha256;
        fechamento.versao_retificacao = (fechamento.versao_retificacao || 0) + 1;
        fechamento.motivo_retificacao = parsedData.motivo_retificacao;
        fechamento.historico_retificacoes.push({
            versao: fechamento.versao_retificacao,
            motivo: parsedData.motivo_retificacao,
            retificado_por: usuarioLogado._id,
            retificado_por_nome: usuarioLogado.nome || '',
            retificado_em: new Date(),
            hash_anterior: hashAnterior,
        });
        fechamento.status = 'retificado';
        await fechamento.save();

        await AuditService.registrar({
            empresaId: fechamento.empresa_id,
            ator: usuarioLogado,
            acao: 'RDV_RETIFICADO',
            entidade: 'FechamentoRdv',
            entidadeId: String(fechamento._id),
            antes: { hash_sha256: hashAnterior },
            depois: { versao_retificacao: fechamento.versao_retificacao, status: 'retificado' },
            motivo: parsedData.motivo_retificacao,
            req,
        });

        return fechamento;
    }

    /**
     * Verifica criptograficamente a integridade SHA-256 do snapshot congelado e compara contra os registros atuais do banco.
     */
    async verificarIntegridade(id, req) {
        if (!mongoose.Types.ObjectId.isValid(id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'id',
                customMessage: 'ID de fechamento RDV inválido.',
            });
        }
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const fechamento = await ValidationHelper.ensureExists(await FechamentoRdv.findById(id).lean(), 'FechamentoRdv');

        const role = usuarioLogado?.role;
        const isOwner = String(fechamento.usuario_id) === String(usuarioLogado._id);
        if (!isOwner && role !== 'superAdmin') {
            if (role === 'admin') {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, fechamento.empresa_id);
            } else if (role === 'gestor') {
                if (String(fechamento.empresa_id) !== String(usuarioLogado.empresa_id)) {
                    throw new CustomError({
                        statusCode: HttpStatusCodes.FORBIDDEN.code,
                        errorType: 'permissionError',
                        field: 'FechamentoRdv',
                        customMessage: 'Sem permissão para auditar RDV de outra empresa.',
                    });
                }
            } else {
                throw new CustomError({
                    statusCode: HttpStatusCodes.FORBIDDEN.code,
                    errorType: 'permissionError',
                    field: 'FechamentoRdv',
                    customMessage: 'Sem permissão para verificar este RDV.',
                });
            }
        }

        const hashSnapshotCalculado = crypto
            .createHash('sha256')
            .update(fechamento.snapshot_canonico_json || '', 'utf8')
            .digest('hex');

        // Recalcula também a partir das jornadas atuais no banco para detectar qualquer adulteração direta no DB
        const diasAtuais = await JornadaDiaria.find({
            usuario_id: fechamento.usuario_id,
            ciclo_referencia: fechamento.ciclo_referencia,
        })
            .sort({ data_referencia: 1 })
            .lean();

        const configEmpresa = await resolverConfiguracoesEmpresa(fechamento.empresa_id, Empresa);
        const avaliacaoAtual = JornadaComplianceService.avaliarCiclo(diasAtuais, configEmpresa);
        const canonicalAtual = canonicalStringify(
            buildCanonicalRdvPayload({
                empresaId: fechamento.empresa_id,
                usuarioId: fechamento.usuario_id,
                cicloReferencia: fechamento.ciclo_referencia,
                dias: diasAtuais,
                resumoJornada: avaliacaoAtual.resumo,
                resumoCombustivel: fechamento.resumo_combustivel,
            })
        );
        const hashBancoAtual = crypto.createHash('sha256').update(canonicalAtual, 'utf8').digest('hex');

        const snapshotIntegro = Boolean(fechamento.hash_sha256) && fechamento.hash_sha256 === hashSnapshotCalculado;
        const bancoIntegro = Boolean(fechamento.hash_sha256) && fechamento.hash_sha256 === hashBancoAtual;

        return {
            fechamento_id: String(fechamento._id),
            ciclo_referencia: fechamento.ciclo_referencia,
            status: fechamento.status,
            versao_retificacao: fechamento.versao_retificacao || 0,
            integro: snapshotIntegro && bancoIntegro,
            snapshot_integro: snapshotIntegro,
            banco_integro: bancoIntegro,
            hash_armazenado: fechamento.hash_sha256,
            hash_snapshot_calculado: hashSnapshotCalculado,
            hash_banco_atual: hashBancoAtual,
            assinado_motorista_em: fechamento.assinatura_motorista?.confirmado_em || null,
            assinado_empresa_em: fechamento.assinatura_empresa?.confirmado_em || null,
        };
    }
}

export default FechamentoRdvService;
