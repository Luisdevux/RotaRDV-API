// src/services/AnalyticsService.js

import mongoose from 'mongoose';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import Veiculo from '../models/Veiculo.js';
import Viagem from '../models/Viagem.js';
import Despesa from '../models/Despesa.js';
import Usuario from '../models/Usuario.js';
import Empresa from '../models/Empresa.js';
import {
    CustomError,
    DateHelper,
    HttpStatusCodes,
    ValidationHelper
} from '../utils/helpers/index.js';

const CATEGORIAS = ['ABASTECIMENTO', 'ALIMENTACAO', 'MANUTENCAO', 'PEDAGIO', 'OUTROS'];

function toIdVariants(ids) {
    const out = [];
    const seen = new Set();
    for (const raw of ids) {
        if (!raw) continue;
        const s = String(raw);
        if (!seen.has(`s:${s}`)) {
            seen.add(`s:${s}`);
            out.push(s);
        }
        if (mongoose.Types.ObjectId.isValid(s) && String(new mongoose.Types.ObjectId(s)) === s) {
            if (!seen.has(`o:${s}`)) {
                seen.add(`o:${s}`);
                out.push(new mongoose.Types.ObjectId(s));
            }
        }
    }
    return out;
}

function calcDeltaPct(atual, anterior) {
    if (!anterior || anterior === 0) {
        return atual > 0 ? 100 : 0;
    }
    return Number((((atual - anterior) / anterior) * 100).toFixed(1));
}

function resolveDateRange({ periodo = '30d', data_inicio, data_fim }) {
    const now = new Date();
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);

    if (data_inicio || data_fim) {
        const start = DateHelper.parseFlexibleDate(data_inicio);
        const end = DateHelper.parseFlexibleDate(data_fim) || endOfToday;
        if (end && typeof data_fim === 'string' && !data_fim.includes('T') && !data_fim.includes(':')) {
            end.setHours(23, 59, 59, 999);
        }
        if (start) {
            start.setHours(0, 0, 0, 0);
        }
        let prevStart = null;
        let prevEnd = null;
        if (start && end) {
            const spanMs = Math.max(86400_000, end.getTime() - start.getTime());
            prevEnd = new Date(start.getTime() - 1);
            prevStart = new Date(prevEnd.getTime() - spanMs);
        }
        return { start, end, prevStart, prevEnd, periodo: 'custom' };
    }

    if (periodo === 'tudo') {
        return { start: null, end: null, prevStart: null, prevEnd: null, periodo: 'tudo' };
    }

    if (periodo === 'mes_atual') {
        const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
        const prevEnd = new Date(start.getTime() - 1);
        return { start, end: endOfToday, prevStart, prevEnd, periodo };
    }

    if (periodo === '12m') {
        const start = new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0);
        const prevStart = new Date(now.getFullYear() - 1, now.getMonth() - 11, 1, 0, 0, 0, 0);
        const prevEnd = new Date(start.getTime() - 1);
        return { start, end: endOfToday, prevStart, prevEnd, periodo };
    }

    const daysMap = { '7d': 7, '30d': 30, '90d': 90 };
    const days = daysMap[periodo] || 30;
    const start = new Date(now);
    start.setDate(start.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);

    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - (days - 1));
    prevStart.setHours(0, 0, 0, 0);

    return { start, end: endOfToday, prevStart, prevEnd, periodo: daysMap[periodo] ? periodo : '30d' };
}

class AnalyticsService {
    constructor() {
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    /**
     * Resolve o conjunto de empresas autorizadas para consulta analítica conforme role e flags.
     */
    async _resolverEscopoEmpresas(usuarioLogado, { empresa_id, incluir_filiais = false } = {}) {
        const role = usuarioLogado?.role;
        if (!['superAdmin', 'admin', 'gestor'].includes(role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Analytics',
                customMessage: 'Apenas administradores e gestores podem acessar métricas analíticas.',
            });
        }

        if (role === 'superAdmin') {
            if (empresa_id) {
                const emp = await ValidationHelper.ensureExists(await this.empresaRepository.buscarPorID(empresa_id), 'Empresa');
                if (incluir_filiais) {
                    const filiais = await Empresa.find({ matriz_id: emp._id }).select('_id nome_empresa').lean();
                    const ids = [String(emp._id), ...filiais.map((f) => String(f._id))];
                    return {
                        modo: filiais.length > 0 ? 'grupo' : 'empresa',
                        empresaIds: ids,
                        empresaPrincipalId: String(emp._id),
                        nomeExibicao: filiais.length > 0 ? `${emp.nome_empresa} (+${filiais.length} filiais)` : emp.nome_empresa,
                    };
                }
                return {
                    modo: 'empresa',
                    empresaIds: [String(emp._id)],
                    empresaPrincipalId: String(emp._id),
                    nomeExibicao: emp.nome_empresa,
                };
            }
            const totalEmpresas = await Empresa.countDocuments({});
            return {
                modo: 'global',
                empresaIds: null, // sem filtro de empresa = visão global SaaS
                empresaPrincipalId: null,
                empresasIncluidas: totalEmpresas,
                nomeExibicao: 'Visão Global da Plataforma',
            };
        }

        if (role === 'admin') {
            if (incluir_filiais) {
                const orConds = [{ admin_id: usuarioLogado._id }];
                if (usuarioLogado.empresa_id) {
                    orConds.push({ _id: usuarioLogado.empresa_id }, { matriz_id: usuarioLogado.empresa_id });
                }
                const empresasGrupo = await Empresa.find({ $or: orConds }).select('_id nome_empresa matriz_id').lean();
                const ids = Array.from(new Set(empresasGrupo.map((e) => String(e._id))));
                const matriz = empresasGrupo.find((e) => !e.matriz_id) || empresasGrupo[0];
                const filiaisCount = Math.max(0, ids.length - 1);
                return {
                    modo: ids.length > 1 ? 'grupo' : 'empresa',
                    empresaIds: ids,
                    empresaPrincipalId: matriz ? String(matriz._id) : (usuarioLogado.empresa_id ? String(usuarioLogado.empresa_id) : null),
                    nomeExibicao: matriz
                        ? (filiaisCount > 0 ? `${matriz.nome_empresa} (+${filiaisCount} filiais)` : matriz.nome_empresa)
                        : 'Grupo Empresarial',
                };
            }

            const targetId = empresa_id || usuarioLogado.empresa_id;
            if (!targetId) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.FORBIDDEN.code,
                    errorType: 'permissionError',
                    field: 'empresa_id',
                    customMessage: 'Nenhuma empresa vinculada ao administrador.',
                });
            }
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, targetId);
            const emp = await ValidationHelper.ensureExists(await this.empresaRepository.buscarPorID(targetId), 'Empresa');
            return {
                modo: 'empresa',
                empresaIds: [String(emp._id)],
                empresaPrincipalId: String(emp._id),
                nomeExibicao: emp.nome_empresa,
            };
        }

        // Gestor: restrito exclusivamente à sua própria empresa
        if (!usuarioLogado.empresa_id) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'empresa_id',
                customMessage: 'Gestor não vinculado a nenhuma empresa.',
            });
        }
        const emp = await ValidationHelper.ensureExists(await this.empresaRepository.buscarPorID(usuarioLogado.empresa_id), 'Empresa');
        return {
            modo: 'empresa',
            empresaIds: [String(emp._id)],
            empresaPrincipalId: String(emp._id),
            nomeExibicao: emp.nome_empresa,
        };
    }

    async obterDashboardAnalitico(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const query = req.validatedQuery || req.query || {};
        const incluirFiliais = query.incluir_filiais === true || query.incluir_filiais === 'true' || query.incluir_filiais === '1';

        const escopo = await this._resolverEscopoEmpresas(usuarioLogado, {
            empresa_id: query.empresa_id,
            incluir_filiais: incluirFiliais,
        });

        const range = resolveDateRange({
            periodo: query.periodo || '30d',
            data_inicio: query.data_inicio,
            data_fim: query.data_fim,
        });

        const empresaFilter = escopo.empresaIds
            ? { empresa_id: { $in: toIdVariants(escopo.empresaIds) } }
            : {};

        // 1. Contadores estruturais da frota e motoristas
        const [
            totalMotoristas,
            motoristasAtivos,
            motoristasSemVeiculo,
            totalVeiculos,
            veiculosAtivos,
            viagensMatchBase,
            veiculosList,
            motoristasList
        ] = await Promise.all([
            Usuario.countDocuments({ ...empresaFilter, role: 'motorista' }),
            Usuario.countDocuments({ ...empresaFilter, role: 'motorista', status: 'ativo' }),
            Usuario.countDocuments({ ...empresaFilter, role: 'motorista', status: 'ativo', $or: [{ veiculo_id: null }, { veiculo_id: { $exists: false } }] }),
            Veiculo.countDocuments(empresaFilter),
            Veiculo.countDocuments({ ...empresaFilter, status: 'ativo' }),
            Viagem.find({
                ...empresaFilter,
                ...(query.veiculo_id ? { veiculo_id: query.veiculo_id } : {}),
                ...(query.usuario_id ? { usuario_id: query.usuario_id } : {}),
            })
                .select('_id empresa_id usuario_id veiculo_id usuario_snapshot veiculo_snapshot origem destino data_inicio data_fim km_inicial km_final status')
                .lean(),
            Veiculo.find(empresaFilter).select('_id placa modelo status').lean(),
            Usuario.find({ ...empresaFilter, role: 'motorista' }).select('_id nome email status').lean(),
        ]);

        const veiculoById = new Map(veiculosList.map((v) => [String(v._id), v]));
        const motoristaById = new Map(motoristasList.map((m) => [String(m._id), m]));

        // Filtra viagens do período atual e do período anterior (para deltas %)
        const inRange = (dt, s, e) => {
            if (!s && !e) return true;
            const t = dt ? new Date(dt).getTime() : 0;
            if (s && t < s.getTime()) return false;
            if (e && t > e.getTime()) return false;
            return true;
        };

        const viagensAtuais = viagensMatchBase.filter((v) => inRange(v.data_inicio, range.start, range.end));
        const viagensAnteriores = range.prevStart && range.prevEnd
            ? viagensMatchBase.filter((v) => inRange(v.data_inicio, range.prevStart, range.prevEnd))
            : [];

        // Viagens em andamento globais (independente de quando iniciaram, para monitoramento operacional)
        const viagensEmAndamentoAtivas = viagensMatchBase.filter((v) => v.status === 'em_andamento');
        const viagensConcluidasPeriodo = viagensAtuais.filter((v) => v.status === 'concluída');
        const viagensCanceladasPeriodo = viagensAtuais.filter((v) => v.status === 'cancelada');

        const viagemById = new Map(viagensMatchBase.map((v) => [String(v._id), v]));
        const validViagemIdsAll = viagensMatchBase
            .filter((v) => v.status !== 'cancelada')
            .map((v) => String(v._id));

        // 2. Despesas do período atual (pela data da despesa!) + período anterior
        let despesasPeriodo = [];
        let despesasAnterioresTotal = 0;

        if (validViagemIdsAll.length > 0) {
            const despesaMatchAtual = {
                viagem_id: { $in: validViagemIdsAll },
                ...(range.start || range.end
                    ? {
                        data: {
                            ...(range.start ? { $gte: range.start } : {}),
                            ...(range.end ? { $lte: range.end } : {}),
                        }
                    }
                    : {}),
            };

            const [atuais, prevAgg] = await Promise.all([
                Despesa.find(despesaMatchAtual)
                    .select('_id viagem_id tipo valor_total data litros valor_litro tipo_combustivel foto_anexo')
                    .lean(),
                range.prevStart && range.prevEnd
                    ? Despesa.aggregate([
                        {
                            $match: {
                                viagem_id: { $in: validViagemIdsAll },
                                data: { $gte: range.prevStart, $lte: range.prevEnd },
                            },
                        },
                        { $group: { _id: null, total: { $sum: '$valor_total' } } },
                    ])
                    : Promise.resolve([]),
            ]);

            despesasPeriodo = atuais;
            despesasAnterioresTotal = prevAgg[0]?.total || 0;
        }

        // 3. Cálculos agregados em memória (rápido, determinístico e sem múltiplas viagens ao banco)
        let totalDespesas = 0;
        let totalLitros = 0;
        let totalLitrosArla = 0;
        let valorCombustivelSemArla = 0;
        let litrosCombustivelConcluidas = 0;
        let semComprovanteQtd = 0;
        let semComprovanteValor = 0;

        const catMap = new Map(CATEGORIAS.map((c) => [c, { tipo: c, total: 0, quantidade: 0 }]));
        const combustivelMap = new Map();
        const veiculoStats = new Map();
        const motoristaStats = new Map();
        const rotaStats = new Map();
        const evoMap = new Map();

        const useMonthlyBuckets =
            range.periodo === '12m' ||
            range.periodo === 'tudo' ||
            (range.start && range.end && (range.end.getTime() - range.start.getTime()) > 95 * 86400_000);

        const getBucketKeyAndLabel = (dateObj) => {
            const d = new Date(dateObj);
            const yyyy = d.getFullYear();
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            if (useMonthlyBuckets) {
                return { chave: `${yyyy}-${mm}`, label: `${mm}/${String(yyyy).slice(2)}` };
            }
            return { chave: `${yyyy}-${mm}-${dd}`, label: `${dd}/${mm}` };
        };

        const ensureVeiculoStat = (vId, fallbackSnap) => {
            const key = String(vId);
            let s = veiculoStats.get(key);
            if (!s) {
                const vDoc = veiculoById.get(key);
                s = {
                    veiculo_id: key,
                    placa: vDoc?.placa || fallbackSnap?.placa || 'N/D',
                    modelo: vDoc?.modelo || fallbackSnap?.modelo || 'Veículo',
                    status: vDoc?.status || 'ativo',
                    viagens_total: 0,
                    viagens_concluidas: 0,
                    km_rodado: 0,
                    total_despesas: 0,
                    custo_abastecimento: 0,
                    custo_manutencao: 0,
                    litros_combustivel: 0,
                    litros_combustivel_concluidas: 0,
                    litros_arla: 0,
                };
                veiculoStats.set(key, s);
            }
            return s;
        };

        const ensureMotoristaStat = (uId, fallbackSnap) => {
            const key = String(uId);
            let s = motoristaStats.get(key);
            if (!s) {
                const mDoc = motoristaById.get(key);
                s = {
                    usuario_id: key,
                    nome: mDoc?.nome || fallbackSnap?.nome || 'Motorista',
                    email: mDoc?.email || fallbackSnap?.email || '',
                    status: mDoc?.status || 'ativo',
                    viagens_total: 0,
                    viagens_concluidas: 0,
                    km_rodado: 0,
                    total_despesas: 0,
                    litros_combustivel_concluidas: 0,
                    sem_comprovante_qtd: 0,
                    sem_comprovante_valor: 0,
                };
                motoristaStats.set(key, s);
            }
            return s;
        };

        // Acumula KM e viagens por veículo, motorista e rota no período
        let totalKmRodado = 0;
        let totalKmAnterior = 0;
        const viagensConcluidasComKmIds = new Set();

        for (const v of viagensAnteriores) {
            if (v.status === 'concluída' && v.km_final !== null && v.km_final !== undefined && v.km_inicial !== null && v.km_inicial !== undefined && v.km_final > v.km_inicial) {
                totalKmAnterior += (v.km_final - v.km_inicial);
            }
        }

        const despesaPorViagem = new Map();
        for (const d of despesasPeriodo) {
            const vId = String(d.viagem_id);
            despesaPorViagem.set(vId, (despesaPorViagem.get(vId) || 0) + (Number(d.valor_total) || 0));
        }

        for (const v of viagensAtuais) {
            if (v.status === 'cancelada') continue;
            const km = v.status === 'concluída' && v.km_final !== null && v.km_final !== undefined && v.km_inicial !== null && v.km_inicial !== undefined && v.km_final > v.km_inicial
                ? (v.km_final - v.km_inicial)
                : 0;
            if (km > 0) {
                totalKmRodado += km;
                viagensConcluidasComKmIds.add(String(v._id));
            }

            if (v.veiculo_id) {
                const vs = ensureVeiculoStat(v.veiculo_id, v.veiculo_snapshot);
                vs.viagens_total += 1;
                if (v.status === 'concluída') vs.viagens_concluidas += 1;
                vs.km_rodado += km;
            }
            if (v.usuario_id) {
                const ms = ensureMotoristaStat(v.usuario_id, v.usuario_snapshot);
                ms.viagens_total += 1;
                if (v.status === 'concluída') ms.viagens_concluidas += 1;
                ms.km_rodado += km;
            }

            const origLabel = `${v.origem?.cidade || 'Origem'}/${v.origem?.estado || '--'}`;
            const destLabel = `${v.destino?.cidade || 'Destino'}/${v.destino?.estado || '--'}`;
            const rotaKey = `${origLabel} → ${destLabel}`;
            let rs = rotaStats.get(rotaKey);
            if (!rs) {
                rs = { rota: rotaKey, origem: origLabel, destino: destLabel, viagens: 0, km_total: 0, km_count: 0, custo_total: 0 };
                rotaStats.set(rotaKey, rs);
            }
            rs.viagens += 1;
            if (km > 0) {
                rs.km_total += km;
                rs.km_count += 1;
            }
            rs.custo_total += despesaPorViagem.get(String(v._id)) || 0;
        }

        // Também marca viagens concluídas fora da janela de abertura mas com despesas no período
        for (const v of viagensMatchBase) {
            if (v.status === 'concluída' && v.km_final !== null && v.km_final !== undefined && v.km_inicial !== null && v.km_inicial !== undefined && v.km_final > v.km_inicial) {
                viagensConcluidasComKmIds.add(String(v._id));
            }
        }

        // Processa cada despesa do período
        for (const d of despesasPeriodo) {
            const valor = Number(d.valor_total) || 0;
            totalDespesas += valor;

            const hasReceipt = Boolean(d.foto_anexo && String(d.foto_anexo).trim().length > 0);
            if (!hasReceipt) {
                semComprovanteQtd += 1;
                semComprovanteValor += valor;
            }

            const tipo = CATEGORIAS.includes(d.tipo) ? d.tipo : 'OUTROS';
            const cat = catMap.get(tipo);
            cat.total += valor;
            cat.quantidade += 1;

            // Série temporal
            const { chave, label } = getBucketKeyAndLabel(d.data || new Date());
            let bucket = evoMap.get(chave);
            if (!bucket) {
                bucket = {
                    chave,
                    label,
                    total: 0,
                    ABASTECIMENTO: 0,
                    ALIMENTACAO: 0,
                    MANUTENCAO: 0,
                    PEDAGIO: 0,
                    OUTROS: 0,
                    litros: 0,
                    quantidade: 0,
                };
                evoMap.set(chave, bucket);
            }
            bucket.total += valor;
            bucket[tipo] += valor;
            bucket.quantidade += 1;

            const viagem = viagemById.get(String(d.viagem_id));
            const isConcluidaComKm = viagem ? viagensConcluidasComKmIds.has(String(viagem._id)) : false;

            const litros = d.tipo === 'ABASTECIMENTO' ? (Number(d.litros) || 0) : 0;
            const isArla = d.tipo === 'ABASTECIMENTO' && d.tipo_combustivel === 'ARLA_32';

            if (d.tipo === 'ABASTECIMENTO') {
                if (isArla) {
                    totalLitrosArla += litros;
                } else {
                    totalLitros += litros;
                    valorCombustivelSemArla += valor;
                    bucket.litros += litros;
                    if (isConcluidaComKm) {
                        litrosCombustivelConcluidas += litros;
                    }
                }

                const combKey = d.tipo_combustivel || 'OUTRO';
                let cStat = combustivelMap.get(combKey);
                if (!cStat) {
                    cStat = { tipo_combustivel: combKey, total_valor: 0, total_litros: 0, quantidade: 0 };
                    combustivelMap.set(combKey, cStat);
                }
                cStat.total_valor += valor;
                cStat.total_litros += litros;
                cStat.quantidade += 1;
            }

            if (viagem?.veiculo_id) {
                const vs = ensureVeiculoStat(viagem.veiculo_id, viagem.veiculo_snapshot);
                vs.total_despesas += valor;
                if (tipo === 'ABASTECIMENTO') {
                    vs.custo_abastecimento += valor;
                    if (isArla) {
                        vs.litros_arla += litros;
                    } else {
                        vs.litros_combustivel += litros;
                        if (isConcluidaComKm) vs.litros_combustivel_concluidas += litros;
                    }
                }
                if (tipo === 'MANUTENCAO') {
                    vs.custo_manutencao += valor;
                }
            }

            if (viagem?.usuario_id) {
                const ms = ensureMotoristaStat(viagem.usuario_id, viagem.usuario_snapshot);
                ms.total_despesas += valor;
                if (!hasReceipt) {
                    ms.sem_comprovante_qtd += 1;
                    ms.sem_comprovante_valor += valor;
                }
                if (tipo === 'ABASTECIMENTO' && !isArla && isConcluidaComKm) {
                    ms.litros_combustivel_concluidas += litros;
                }
            }
        }

        // Preenche buckets vazios para períodos curtos (7d / 30d) para gráfico contínuo
        if (!useMonthlyBuckets && range.start && range.end && (range.end.getTime() - range.start.getTime()) <= 45 * 86400_000) {
            const cursor = new Date(range.start);
            while (cursor.getTime() <= range.end.getTime()) {
                const { chave, label } = getBucketKeyAndLabel(cursor);
                if (!evoMap.has(chave)) {
                    evoMap.set(chave, {
                        chave,
                        label,
                        total: 0,
                        ABASTECIMENTO: 0,
                        ALIMENTACAO: 0,
                        MANUTENCAO: 0,
                        PEDAGIO: 0,
                        OUTROS: 0,
                        litros: 0,
                        quantidade: 0,
                    });
                }
                cursor.setDate(cursor.getDate() + 1);
            }
        }

        const totalLancamentos = despesasPeriodo.length;
        const custoMedioKm = totalKmRodado > 0 ? Number((totalDespesas / totalKmRodado).toFixed(2)) : 0;
        const custoMedioKmAnterior = totalKmAnterior > 0 ? Number((despesasAnterioresTotal / totalKmAnterior).toFixed(2)) : 0;
        const mediaConsumoFrota = litrosCombustivelConcluidas > 0 && totalKmRodado > 0
            ? Number((totalKmRodado / litrosCombustivelConcluidas).toFixed(2))
            : 0;
        const precoMedioLitro = totalLitros > 0 ? Number((valorCombustivelSemArla / totalLitros).toFixed(2)) : 0;
        const compliancePct = totalLancamentos > 0
            ? Number((((totalLancamentos - semComprovanteQtd) / totalLancamentos) * 100).toFixed(1))
            : 100;

        const despesasPorCategoria = Array.from(catMap.values()).map((c) => ({
            tipo: c.tipo,
            total: Number(c.total.toFixed(2)),
            quantidade: c.quantidade,
            ticket_medio: c.quantidade > 0 ? Number((c.total / c.quantidade).toFixed(2)) : 0,
            percentual: totalDespesas > 0 ? Number(((c.total / totalDespesas) * 100).toFixed(1)) : 0,
        }));

        const evolucao = Array.from(evoMap.values())
            .sort((a, b) => a.chave.localeCompare(b.chave))
            .map((b) => ({
                ...b,
                total: Number(b.total.toFixed(2)),
                ABASTECIMENTO: Number(b.ABASTECIMENTO.toFixed(2)),
                ALIMENTACAO: Number(b.ALIMENTACAO.toFixed(2)),
                MANUTENCAO: Number(b.MANUTENCAO.toFixed(2)),
                PEDAGIO: Number(b.PEDAGIO.toFixed(2)),
                OUTROS: Number(b.OUTROS.toFixed(2)),
                litros: Number(b.litros.toFixed(1)),
            }));

        const rankingVeiculos = Array.from(veiculoStats.values())
            .map((v) => ({
                veiculo_id: v.veiculo_id,
                placa: v.placa,
                modelo: v.modelo,
                status: v.status,
                viagens_total: v.viagens_total,
                viagens_concluidas: v.viagens_concluidas,
                km_rodado: v.km_rodado,
                total_despesas: Number(v.total_despesas.toFixed(2)),
                custo_abastecimento: Number(v.custo_abastecimento.toFixed(2)),
                custo_manutencao: Number(v.custo_manutencao.toFixed(2)),
                litros_combustivel: Number(v.litros_combustivel.toFixed(1)),
                litros_arla: Number(v.litros_arla.toFixed(1)),
                media_consumo: v.litros_combustivel_concluidas > 0 && v.km_rodado > 0
                    ? Number((v.km_rodado / v.litros_combustivel_concluidas).toFixed(2))
                    : 0,
                custo_por_km: v.km_rodado > 0 ? Number((v.total_despesas / v.km_rodado).toFixed(2)) : 0,
            }))
            .sort((a, b) => b.total_despesas - a.total_despesas)
            .slice(0, 15);

        const rankingMotoristas = Array.from(motoristaStats.values())
            .map((m) => ({
                usuario_id: m.usuario_id,
                nome: m.nome,
                email: m.email,
                status: m.status,
                viagens_total: m.viagens_total,
                viagens_concluidas: m.viagens_concluidas,
                km_rodado: m.km_rodado,
                total_despesas: Number(m.total_despesas.toFixed(2)),
                media_por_viagem: m.viagens_total > 0 ? Number((m.total_despesas / m.viagens_total).toFixed(2)) : 0,
                media_consumo: m.litros_combustivel_concluidas > 0 && m.km_rodado > 0
                    ? Number((m.km_rodado / m.litros_combustivel_concluidas).toFixed(2))
                    : 0,
                sem_comprovante_qtd: m.sem_comprovante_qtd,
                sem_comprovante_valor: Number(m.sem_comprovante_valor.toFixed(2)),
            }))
            .sort((a, b) => b.total_despesas - a.total_despesas)
            .slice(0, 15);

        const topRotas = Array.from(rotaStats.values())
            .map((r) => ({
                rota: r.rota,
                origem: r.origem,
                destino: r.destino,
                viagens: r.viagens,
                km_medio: r.km_count > 0 ? Math.round(r.km_total / r.km_count) : 0,
                custo_total: Number(r.custo_total.toFixed(2)),
                custo_medio: r.viagens > 0 ? Number((r.custo_total / r.viagens).toFixed(2)) : 0,
            }))
            .sort((a, b) => b.custo_total - a.custo_total || b.viagens - a.viagens)
            .slice(0, 10);

        const combustiveis = Array.from(combustivelMap.values())
            .map((c) => ({
                tipo_combustivel: c.tipo_combustivel,
                total_valor: Number(c.total_valor.toFixed(2)),
                total_litros: Number(c.total_litros.toFixed(1)),
                preco_medio_litro: c.total_litros > 0 ? Number((c.total_valor / c.total_litros).toFixed(2)) : 0,
                quantidade: c.quantidade,
            }))
            .sort((a, b) => b.total_valor - a.total_valor);

        // 4. Alertas Operacionais & Auditoria
        const alertas = [];
        const seteDiasAtras = Date.now() - 7 * 86400_000;
        const viagensLongas = viagensEmAndamentoAtivas.filter((v) => v.data_inicio && new Date(v.data_inicio).getTime() < seteDiasAtras);

        if (semComprovanteQtd > 0) {
            alertas.push({
                tipo: 'sem_comprovante',
                severidade: compliancePct < 75 ? 'critical' : 'warning',
                titulo: `${semComprovanteQtd} despesa(s) sem comprovante fiscal`,
                descricao: `Total de R$ ${semComprovanteValor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} sem foto de nota anexada no período.`,
                link: '/despesas?sem_comprovante=true',
                quantidade: semComprovanteQtd,
                valor: Number(semComprovanteValor.toFixed(2)),
            });
        }

        if (viagensLongas.length > 0) {
            alertas.push({
                tipo: 'viagem_longa',
                severidade: 'warning',
                titulo: `${viagensLongas.length} viagem(ns) em andamento há mais de 7 dias`,
                descricao: 'Verifique se há viagens esquecidas em aberto pendentes de encerramento de odômetro.',
                link: '/viagens?status=em_andamento',
                quantidade: viagensLongas.length,
                valor: 0,
            });
        }

        if (motoristasSemVeiculo > 0) {
            alertas.push({
                tipo: 'motorista_sem_veiculo',
                severidade: 'info',
                titulo: `${motoristasSemVeiculo} motorista(s) ativo(s) sem caminhão vinculado`,
                descricao: 'Motoristas sem veículo atribuído não conseguem iniciar viagens rapidamente pelo app.',
                link: '/motoristas',
                quantidade: motoristasSemVeiculo,
                valor: 0,
            });
        }

        const veiculosAltoManutencao = rankingVeiculos.filter((v) => v.total_despesas > 0 && (v.custo_manutencao / v.total_despesas) >= 0.35 && v.custo_manutencao >= 1000);
        if (veiculosAltoManutencao.length > 0) {
            alertas.push({
                tipo: 'manutencao_alta',
                severidade: 'warning',
                titulo: `${veiculosAltoManutencao.length} veículo(s) com manutenção acima de 35% do custo`,
                descricao: `Destaque: ${veiculosAltoManutencao.slice(0, 3).map((v) => v.placa).join(', ')}.`,
                link: '/relatorios',
                quantidade: veiculosAltoManutencao.length,
                valor: Number(veiculosAltoManutencao.reduce((acc, v) => acc + v.custo_manutencao, 0).toFixed(2)),
            });
        }

        return {
            escopo: {
                modo: escopo.modo,
                empresa_id: escopo.empresaPrincipalId,
                empresas_incluidas: escopo.empresaIds ? escopo.empresaIds.length : (escopo.empresasIncluidas || 0),
                nome_exibicao: escopo.nomeExibicao,
                periodo: range.periodo,
                data_inicio: range.start ? range.start.toISOString() : null,
                data_fim: range.end ? range.end.toISOString() : null,
            },
            kpis: {
                total_despesas: Number(totalDespesas.toFixed(2)),
                delta_despesas_pct: range.prevStart ? calcDeltaPct(totalDespesas, despesasAnterioresTotal) : null,
                total_km_rodado: totalKmRodado,
                delta_km_pct: range.prevStart ? calcDeltaPct(totalKmRodado, totalKmAnterior) : null,
                custo_medio_km: custoMedioKm,
                delta_custo_km_pct: range.prevStart && custoMedioKmAnterior > 0 ? calcDeltaPct(custoMedioKm, custoMedioKmAnterior) : null,
                media_consumo_frota: mediaConsumoFrota,
                total_litros: Number(totalLitros.toFixed(1)),
                total_litros_arla: Number(totalLitrosArla.toFixed(1)),
                preco_medio_litro: precoMedioLitro,
                total_lancamentos: totalLancamentos,
                ticket_medio_despesa: totalLancamentos > 0 ? Number((totalDespesas / totalLancamentos).toFixed(2)) : 0,
                viagens_em_andamento: viagensEmAndamentoAtivas.length,
                viagens_concluidas: viagensConcluidasPeriodo.length,
                viagens_canceladas: viagensCanceladasPeriodo.length,
                total_motoristas: totalMotoristas,
                motoristas_ativos: motoristasAtivos,
                total_veiculos: totalVeiculos,
                veiculos_ativos: veiculosAtivos,
                compliance_comprovantes_pct: compliancePct,
                despesas_sem_comprovante_qtd: semComprovanteQtd,
                despesas_sem_comprovante_valor: Number(semComprovanteValor.toFixed(2)),
            },
            despesas_por_categoria: despesasPorCategoria,
            evolucao,
            ranking_veiculos: rankingVeiculos,
            ranking_motoristas: rankingMotoristas,
            top_rotas: topRotas,
            combustiveis,
            alertas,
        };
    }

    async obterVisaoSaas(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        if (usuarioLogado?.role !== 'superAdmin') {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Analytics SaaS',
                customMessage: 'Apenas Super Administradores podem acessar a visão global da plataforma.',
            });
        }

        const [
            empresas,
            usuariosPorRole,
            totalVeiculos,
            viagensPorEmpresa,
            despesasGlobal
        ] = await Promise.all([
            Empresa.find({}).select('_id nome_empresa cnpj status matriz_id endereco.cidade endereco.estado createdAt').lean(),
            Usuario.aggregate([
                { $group: { _id: '$role', total: { $sum: 1 }, ativos: { $sum: { $cond: [{ $eq: ['$status', 'ativo'] }, 1, 0] } } } }
            ]),
            Veiculo.countDocuments({}),
            Viagem.aggregate([
                { $match: { status: { $ne: 'cancelada' } } },
                {
                    $group: {
                        _id: { $toString: '$empresa_id' },
                        viagens: { $sum: 1 },
                        em_andamento: { $sum: { $cond: [{ $eq: ['$status', 'em_andamento'] }, 1, 0] } },
                        km_rodado: {
                            $sum: {
                                $cond: [
                                    { $and: [{ $eq: ['$status', 'concluída'] }, { $gt: ['$km_final', '$km_inicial'] }] },
                                    { $subtract: ['$km_final', '$km_inicial'] },
                                    0
                                ]
                            }
                        }
                    }
                }
            ]),
            Despesa.aggregate([
                {
                    $lookup: {
                        from: 'viagens',
                        localField: 'viagem_id',
                        foreignField: '_id',
                        as: 'v'
                    }
                },
                { $unwind: { path: '$v', preserveNullAndEmptyArrays: false } },
                { $match: { 'v.status': { $ne: 'cancelada' } } },
                {
                    $group: {
                        _id: { $toString: '$v.empresa_id' },
                        total_despesas: { $sum: '$valor_total' },
                        lancamentos: { $sum: 1 }
                    }
                }
            ]),
        ]);

        const viagensMap = new Map(viagensPorEmpresa.map((v) => [v._id, v]));
        const despesasMap = new Map(despesasGlobal.map((d) => [d._id, d]));

        const rankingEmpresas = empresas
            .map((e) => {
                const id = String(e._id);
                const vs = viagensMap.get(id);
                const ds = despesasMap.get(id);
                return {
                    empresa_id: id,
                    nome_empresa: e.nome_empresa,
                    cnpj: e.cnpj,
                    status: e.status,
                    tipo: e.matriz_id ? 'filial' : 'matriz',
                    cidade: e.endereco?.cidade || '',
                    estado: e.endereco?.estado || '',
                    viagens: vs?.viagens || 0,
                    viagens_em_andamento: vs?.em_andamento || 0,
                    km_rodado: vs?.km_rodado || 0,
                    total_despesas: Number((ds?.total_despesas || 0).toFixed(2)),
                    lancamentos: ds?.lancamentos || 0,
                };
            })
            .sort((a, b) => b.total_despesas - a.total_despesas || b.viagens - a.viagens);

        return {
            resumo: {
                total_empresas: empresas.length,
                empresas_ativas: empresas.filter((e) => e.status === 'ativo').length,
                matrizes: empresas.filter((e) => !e.matriz_id).length,
                filiais: empresas.filter((e) => Boolean(e.matriz_id)).length,
                total_veiculos: totalVeiculos,
                usuarios_por_role: usuariosPorRole.reduce((acc, item) => {
                    acc[item._id] = { total: item.total, ativos: item.ativos };
                    return acc;
                }, {}),
                total_despesas_plataforma: Number(rankingEmpresas.reduce((acc, e) => acc + e.total_despesas, 0).toFixed(2)),
                total_viagens_plataforma: rankingEmpresas.reduce((acc, e) => acc + e.viagens, 0),
            },
            ranking_empresas: rankingEmpresas,
        };
    }
}

export default AnalyticsService;
