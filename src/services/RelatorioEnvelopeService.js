// src/services/RelatorioEnvelopeService.js

import mongoose from 'mongoose';
import Viagem from '../models/Viagem.js';
import Despesa from '../models/Despesa.js';
import Empresa from '../models/Empresa.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import VeiculoRepository from '../repositories/VeiculoRepository.js';
import {
    CustomError,
    DateHelper,
    HttpStatusCodes,
    ValidationHelper,
    calcularCicloReferencia,
    obterIntervaloCiclo,
    resolverConfiguracoesEmpresa,
} from '../utils/helpers/index.js';

/**
 * Consolida o relatório de Envelope de Abastecimentos (Frente) + Viagens Realizadas (Verso)
 * conforme estrutura operacional do Documento 38, agregado automaticamente por ciclo ou período.
 */
class RelatorioEnvelopeService {
    constructor() {
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
        this.veiculoRepository = new VeiculoRepository();
    }

    async gerarEnvelope(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const q = req.query || {};
        const role = usuarioLogado?.role;

        let targetUsuarioId = q.usuario_id || null;
        if (role === 'motorista') {
            targetUsuarioId = String(usuarioLogado._id);
        } else if (targetUsuarioId && !mongoose.Types.ObjectId.isValid(targetUsuarioId)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'usuario_id',
                customMessage: 'usuario_id inválido.',
            });
        }

        if (q.veiculo_id && !mongoose.Types.ObjectId.isValid(q.veiculo_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'veiculo_id',
                customMessage: 'veiculo_id inválido.',
            });
        }
        if (q.empresa_id && !mongoose.Types.ObjectId.isValid(q.empresa_id)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'empresa_id',
                customMessage: 'empresa_id inválido.',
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

        // Para motorista sem empresa vinculada, filtra apenas pelas suas próprias viagens sem forçar $in: []
        const empresasIds = role === 'motorista'
            ? (usuarioLogado.empresa_id ? [String(usuarioLogado.empresa_id)] : null)
            : await ValidationHelper.resolverEmpresasEscopo(
                this.empresaRepository,
                usuarioLogado,
                { empresa_id: q.empresa_id || null, incluir_filiais: q.incluir_filiais }
            );

        // Resolve empresa principal para cabeçalho e ciclo
        const empresaRefId = q.empresa_id || (empresasIds && empresasIds.length > 0 ? empresasIds[0] : usuarioLogado.empresa_id);
        const empresaDoc = empresaRefId ? await Empresa.findById(empresaRefId).lean() : null;
        const config = await resolverConfiguracoesEmpresa(empresaDoc, Empresa);
        const diaInicioCiclo = config?.rdv?.dia_inicio_ciclo || 21;

        let dataInicio;
        let dataFim;
        let cicloRef = null;

        if (q.ciclo) {
            cicloRef = String(q.ciclo).trim();
            const intervalo = obterIntervaloCiclo(cicloRef, diaInicioCiclo);
            dataInicio = new Date(`${intervalo.data_inicio_ciclo}T00:00:00.000Z`);
            dataFim = new Date(`${intervalo.data_fim_ciclo}T23:59:59.999Z`);
        } else if (q.data_inicio || q.data_fim) {
            dataInicio = q.data_inicio ? DateHelper.parseFlexibleDate(q.data_inicio) : null;
            dataFim = q.data_fim ? DateHelper.parseFlexibleDate(q.data_fim) : null;
            if (dataFim && typeof q.data_fim === 'string' && !q.data_fim.includes('T') && !q.data_fim.includes(':')) {
                dataFim.setHours(23, 59, 59, 999);
            }
        } else {
            const cicloAtual = calcularCicloReferencia(new Date(), diaInicioCiclo);
            cicloRef = cicloAtual.ciclo_referencia;
            dataInicio = new Date(`${cicloAtual.data_inicio_ciclo}T00:00:00.000Z`);
            dataFim = new Date(`${cicloAtual.data_fim_ciclo}T23:59:59.999Z`);
        }

        const filtroViagens = { status: { $ne: 'cancelada' } };
        if (empresasIds !== null) {
            filtroViagens.empresa_id = { $in: empresasIds };
        }
        if (targetUsuarioId) {
            filtroViagens.usuario_id = targetUsuarioId;
        }
        if (q.veiculo_id) {
            filtroViagens.veiculo_id = q.veiculo_id;
        }
        if (dataInicio || dataFim) {
            filtroViagens.data_inicio = {};
            if (dataInicio) filtroViagens.data_inicio.$gte = dataInicio;
            if (dataFim) filtroViagens.data_inicio.$lte = dataFim;
        }

        const viagens = await Viagem.find(filtroViagens).sort({ data_inicio: 1 }).lean();
        const viagemIds = viagens.map((v) => String(v._id));

        const filtroAbast = {
            viagem_id: { $in: viagemIds },
            tipo: 'ABASTECIMENTO',
        };
        const abastecimentosDocs = viagemIds.length > 0
            ? await Despesa.find(filtroAbast).sort({ data: 1, km_atual: 1 }).lean()
            : [];

        const mapaViagens = new Map(viagens.map((v) => [String(v._id), v]));

        // Busca KM anterior e local anterior (da última viagem anterior ao período para o veículo ou motorista)
        const kmAnterior = viagens.length > 0 ? viagens[0].km_inicial : null;
        let localUltimoAbastecimento = viagens.length > 0 ? (viagens[0].local_km_anterior || '') : '';
        if (!localUltimoAbastecimento && q.veiculo_id) {
            try {
                const veic = await this.veiculoRepository.modelVeiculo.findById(q.veiculo_id).lean();
                if (veic?.ultimo_local_abastecimento) {
                    localUltimoAbastecimento = veic.ultimo_local_abastecimento;
                }
            } catch {
                localUltimoAbastecimento = '';
            }
        }

        // Frente: Abastecimentos
        let totalLitrosCombustivel = 0;
        let totalLitrosArla = 0;
        let totalValorNotas = 0;
        const abastecimentos = abastecimentosDocs.map((d) => {
            const v = mapaViagens.get(String(d.viagem_id));
            const isArla = d.tipo_combustivel === 'ARLA_32';
            const litros = Number(d.litros || 0);
            const valorLitro = Number(d.valor_litro || 0);
            const valorTotal = Number(d.valor_total || 0);
            if (isArla) totalLitrosArla += litros;
            else totalLitrosCombustivel += litros;
            totalValorNotas += valorTotal;

            return {
                _id: d._id,
                viagem_id: d.viagem_id,
                data: d.data,
                numero_nota: d.numero_nota || '',
                local: d.local || '',
                km: d.km_atual || 0,
                litros,
                valor_litro: valorLitro,
                valor_nota_fiscal: valorTotal,
                tipo_combustivel: d.tipo_combustivel || '',
                tanque_cheio: d.tanque_cheio !== false,
                placa: v?.veiculo_snapshot?.placa || '',
                numero_frota: v?.veiculo_snapshot?.numero_frota || '',
                motorista_nome: v?.usuario_snapshot?.nome || '',
                status_auditoria: d.status_auditoria || 'pendente',
                foto_anexo: d.foto_anexo || '',
            };
        });

        // Verso: Viagens Realizadas (expande trechos quando preenchidos, senão usa a própria viagem)
        const viagensRealizadas = [];
        for (const v of viagens) {
            if (Array.isArray(v.trechos) && v.trechos.length > 0) {
                for (const t of v.trechos) {
                    viagensRealizadas.push({
                        viagem_id: v._id,
                        trecho_id: t._id,
                        data: t.data || v.data_inicio,
                        capacidade: t.capacidade_utilizada ?? v.capacidade_utilizada ?? null,
                        unidade_carga: t.unidade_carga || v.unidade_carga || '',
                        origem: [t.origem_cidade || v.origem?.cidade, t.origem_nome].filter(Boolean).join(' - '),
                        destino: [t.destino_cidade || v.destino?.cidade, t.destino_nome].filter(Boolean).join(' - '),
                        produto: t.produto || '',
                        numero_cte: t.numero_cte || '',
                        placa: v.veiculo_snapshot?.placa || '',
                        motorista_nome: v.usuario_snapshot?.nome || '',
                        observacao: t.observacao || '',
                    });
                }
            } else {
                const origemStr = [v.origem?.cidade, v.origem?.local_nome].filter(Boolean).join(' - ');
                const destinoStr = [
                    v.ponto_intermediario?.nome ? `(${v.ponto_intermediario.nome})` : '',
                    v.destino?.cidade,
                    v.destino?.local_nome,
                ].filter(Boolean).join(' ').trim();

                viagensRealizadas.push({
                    viagem_id: v._id,
                    trecho_id: null,
                    data: v.data_inicio,
                    capacidade: v.capacidade_utilizada ?? null,
                    unidade_carga: v.unidade_carga || '',
                    origem: origemStr,
                    destino: destinoStr,
                    produto: '',
                    numero_cte: '',
                    placa: v.veiculo_snapshot?.placa || '',
                    motorista_nome: v.usuario_snapshot?.nome || '',
                    regime_carga: v.regime_carga || '',
                    observacao: v.descricao || '',
                });
            }
        }

        const observacoes = viagens
            .map((v) => (v.descricao || '').trim())
            .filter(Boolean);

        let motoristaInfo = null;
        if (targetUsuarioId) {
            try {
                const u = await this.usuarioRepository.modelUsuario.findById(targetUsuarioId).select('nome email cpf rg cnh matricula').lean();
                motoristaInfo = u || null;
            } catch {
                motoristaInfo = null;
            }
        } else if (viagens.length > 0) {
            motoristaInfo = viagens[0].usuario_snapshot || null;
        }

        let veiculoInfo = null;
        if (q.veiculo_id) {
            try {
                const veic = await this.veiculoRepository.modelVeiculo.findById(q.veiculo_id).lean();
                veiculoInfo = veic || null;
            } catch {
                veiculoInfo = null;
            }
        } else if (viagens.length > 0) {
            veiculoInfo = viagens[0].veiculo_snapshot || null;
        }

        return {
            empresa: empresaDoc
                ? {
                    _id: empresaDoc._id,
                    nome_empresa: empresaDoc.nome_empresa,
                    cnpj: empresaDoc.cnpj,
                    inscricao_estadual: empresaDoc.inscricao_estadual || '',
                    telefone: empresaDoc.telefone || '',
                    endereco: empresaDoc.endereco || {},
                    foto_logo: empresaDoc.foto_logo || '',
                }
                : null,
            periodo: {
                ciclo_referencia: cicloRef,
                data_inicio: dataInicio ? dataInicio.toISOString() : null,
                data_fim: dataFim ? dataFim.toISOString() : null,
                dia_inicio_ciclo: diaInicioCiclo,
            },
            cabecalho: {
                motorista: motoristaInfo,
                veiculo: veiculoInfo,
                km_anterior: kmAnterior,
                local_ultimo_abastecimento: localUltimoAbastecimento,
                casas_decimais_valor_litro: config?.combustivel?.casas_decimais_valor_litro || 4,
            },
            frente_abastecimentos: abastecimentos,
            verso_viagens_realizadas: viagensRealizadas,
            observacoes,
            totais: {
                quantidade_abastecimentos: abastecimentos.length,
                quantidade_viagens: viagensRealizadas.length,
                total_litros_combustivel: Number(totalLitrosCombustivel.toFixed(2)),
                total_litros_arla: Number(totalLitrosArla.toFixed(2)),
                total_valor_notas: Number(totalValorNotas.toFixed(2)),
            },
        };
    }
}

export default RelatorioEnvelopeService;
