// src/services/MediaMetaService.js

import mongoose from 'mongoose';
import RotaMeta from '../models/RotaMeta.js';
import Viagem from '../models/Viagem.js';
import Despesa from '../models/Despesa.js';
import Usuario from '../models/Usuario.js';
import Empresa from '../models/Empresa.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import {
    CustomError,
    DateHelper,
    HttpStatusCodes,
    ValidationHelper,
    resolverConfiguracoesEmpresa,
    obterIntervaloCiclo,
    calcularCicloReferencia,
} from '../utils/helpers/index.js';

function normalizarTexto(str) {
    if (!str) return '';
    return String(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ');
}

function toIdVariants(ids) {
    const out = [];
    const seen = new Set();
    for (const raw of ids || []) {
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

function round(val, decimals = 2) {
    if (val === null || val === undefined || !Number.isFinite(val)) return null;
    const factor = 10 ** decimals;
    return Math.round(val * factor) / factor;
}

class MediaMetaService {
    constructor() {
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    /**
     * Deriva o código de eixos do veículo (ex: '9_EIXOS', '7_EIXOS').
     */
    static extrairCodigoEixo(veiculo) {
        if (!veiculo) return '';
        if (veiculo.configuracao_eixos && String(veiculo.configuracao_eixos).trim()) {
            return String(veiculo.configuracao_eixos).trim().toUpperCase();
        }
        if (veiculo.quantidade_eixos && Number(veiculo.quantidade_eixos) > 0) {
            return `${Number(veiculo.quantidade_eixos)}_EIXOS`;
        }
        return '';
    }

    /**
     * Fórmulas padronizadas de cálculo de eficiência e consumo de combustível, à prova de divisão por zero.
     */
    static calcularPerformance({ kmRodado = 0, litrosCombustivel = 0, valorCombustivel = 0, metaKmL = null }) {
        const km = Math.max(0, Number(kmRodado) || 0);
        const litros = Math.max(0, Number(litrosCombustivel) || 0);
        const valor = Math.max(0, Number(valorCombustivel) || 0);
        const meta = metaKmL && Number(metaKmL) > 0 ? Number(metaKmL) : null;

        const mediaReal = km > 0 && litros > 0 ? km / litros : null;
        const precoMedioLitro = litros > 0 && valor > 0 ? valor / litros : null;
        const indicePct = meta && mediaReal !== null ? (mediaReal / meta) * 100 : null;
        const litrosMeta = meta && km > 0 ? km / meta : null;
        const saldoLitros = litrosMeta !== null && litros > 0 ? litrosMeta - litros : null;
        const saldoReais = saldoLitros !== null && precoMedioLitro !== null ? saldoLitros * precoMedioLitro : null;
        const economiaPct = saldoLitros !== null && litros > 0 ? (saldoLitros / litros) * 100 : null;

        return {
            km_rodado: round(km, 1) || 0,
            litros_combustivel: round(litros, 2) || 0,
            valor_combustivel: round(valor, 2) || 0,
            preco_medio_litro: round(precoMedioLitro, 4),
            media_real: round(mediaReal, 2),
            meta_km_l: round(meta, 2),
            indice_pct: round(indicePct, 1),
            litros_meta: round(litrosMeta, 2),
            saldo_litros: round(saldoLitros, 2),
            saldo_reais: round(saldoReais, 2),
            economia_pct: round(economiaPct, 1),
        };
    }

    /**
     * Resolve automaticamente a meta aplicável para uma viagem (RotaMeta oficial -> fallback regras gerais da empresa).
     */
    static async resolverMetaParaViagem({ empresaId, veiculo, viagem, configEmpresa = null }) {
        if (!viagem) return null;

        const codigoEixo = MediaMetaService.extrairCodigoEixo(veiculo || viagem.veiculo_snapshot);
        const regimeCarga = (viagem.regime_carga || '').trim().toUpperCase();
        const resolvedConfig = configEmpresa || (empresaId ? await resolverConfiguracoesEmpresa(empresaId, Empresa) : null);

        const escolherMetaEixo = (rota) => {
            if (!rota || !Array.isArray(rota.metas_por_eixo) || rota.metas_por_eixo.length === 0) return null;
            if (codigoEixo) {
                const exato = rota.metas_por_eixo.find(
                    (m) => String(m.codigo_eixo || '').trim().toUpperCase() === codigoEixo
                );
                if (exato) return exato;
            }
            if (rota.metas_por_eixo.length === 1) {
                return rota.metas_por_eixo[0];
            }
            return null;
        };

        // Resolve escopo multi-tenant (empresa + matriz herdada) para impedir uso de RotaMeta de outro tenant
        let empresasBusca = [];
        if (empresaId && mongoose.Types.ObjectId.isValid(empresaId)) {
            const empresaDoc = await Empresa.findById(empresaId).select('_id matriz_id herdar_configuracoes_matriz').lean();
            empresasBusca = [empresaId];
            if (empresaDoc?.matriz_id && empresaDoc.herdar_configuracoes_matriz !== false) {
                empresasBusca.push(empresaDoc.matriz_id);
            }
        }

        // 1. Se a viagem já referencia explicitamente uma RotaMeta (estritamente dentro do escopo da empresa/matriz)
        if (viagem.rota_meta_id && mongoose.Types.ObjectId.isValid(viagem.rota_meta_id)) {
            const filtroRotaExplicita = { _id: viagem.rota_meta_id, status: 'ativo' };
            if (empresasBusca.length > 0) {
                filtroRotaExplicita.empresa_id = { $in: empresasBusca };
            }
            const rotaExplicita = await RotaMeta.findOne(filtroRotaExplicita).lean();
            if (rotaExplicita) {
                const metaEixo = escolherMetaEixo(rotaExplicita);
                if (metaEixo) {
                    const litrosMeta = metaEixo.litros_meta ??
                        (rotaExplicita.km_padrao && metaEixo.meta_km_l > 0
                            ? round(rotaExplicita.km_padrao / metaEixo.meta_km_l, 2)
                            : null);
                    return {
                        rota_meta_id: rotaExplicita._id,
                        meta_snapshot: {
                            meta_km_l: Number(metaEixo.meta_km_l),
                            km_padrao: rotaExplicita.km_padrao ?? null,
                            litros_meta: litrosMeta,
                            origem_meta: 'ROTA_OFICIAL',
                            versao_tabela: rotaExplicita.versao_tabela || 'v1',
                            codigo_eixo: metaEixo.codigo_eixo,
                            regime_carga: rotaExplicita.regime_carga || regimeCarga || '',
                        },
                    };
                }
            }
        }

        // 2. Busca por correspondência inteligente em RotaMeta (empresa + herança da matriz se configurada)
        if (empresasBusca.length > 0) {
            const rotasAtivas = await RotaMeta.find({
                empresa_id: { $in: empresasBusca },
                status: 'ativo',
            }).lean();

            const origCidade = normalizarTexto(viagem.origem?.cidade);
            const origEstado = normalizarTexto(viagem.origem?.estado);
            const destCidade = normalizarTexto(viagem.destino?.cidade);
            const destEstado = normalizarTexto(viagem.destino?.estado);
            const upViagem = normalizarTexto(viagem.ponto_intermediario?.nome);

            let melhorRota = null;
            let melhorMetaEixo = null;
            let melhorScore = -1;

            for (const rota of rotasAtivas) {
                if (normalizarTexto(rota.origem_cidade) !== origCidade) continue;
                if (normalizarTexto(rota.destino_cidade) !== destCidade) continue;
                if (rota.origem_estado && origEstado && normalizarTexto(rota.origem_estado) !== origEstado) continue;
                if (rota.destino_estado && destEstado && normalizarTexto(rota.destino_estado) !== destEstado) continue;

                const upRota = normalizarTexto(rota.unidade_produtora);
                if (upRota && upViagem && upRota !== upViagem) continue;
                if (upRota && !upViagem) continue;

                const regimeRota = (rota.regime_carga || '').trim().toUpperCase();
                if (regimeRota && regimeCarga && regimeRota !== regimeCarga) continue;

                const metaEixo = escolherMetaEixo(rota);
                if (!metaEixo) continue;

                let score = 10;
                if (String(rota.empresa_id) === String(empresaId)) score += 50; // preferência pela própria filial
                if (upRota && upRota === upViagem) score += 20;
                if (regimeRota && regimeRota === regimeCarga) score += 15;
                if (codigoEixo && metaEixo.codigo_eixo === codigoEixo) score += 10;

                if (score > melhorScore) {
                    melhorScore = score;
                    melhorRota = rota;
                    melhorMetaEixo = metaEixo;
                }
            }

            if (melhorRota && melhorMetaEixo) {
                const litrosMeta = melhorMetaEixo.litros_meta ??
                    (melhorRota.km_padrao && melhorMetaEixo.meta_km_l > 0
                        ? round(melhorRota.km_padrao / melhorMetaEixo.meta_km_l, 2)
                        : null);
                return {
                    rota_meta_id: melhorRota._id,
                    meta_snapshot: {
                        meta_km_l: Number(melhorMetaEixo.meta_km_l),
                        km_padrao: melhorRota.km_padrao ?? null,
                        litros_meta: litrosMeta,
                        origem_meta: 'ROTA_OFICIAL',
                        versao_tabela: melhorRota.versao_tabela || 'v1',
                        codigo_eixo: melhorMetaEixo.codigo_eixo,
                        regime_carga: melhorRota.regime_carga || regimeCarga || '',
                    },
                };
            }
        }

        // 3. Fallback: metas_gerais_por_regime em Empresa.configuracoes.combustivel
        const metasGerais = resolvedConfig?.combustivel?.metas_gerais_por_regime || [];
        if (Array.isArray(metasGerais) && metasGerais.length > 0) {
            const matchExato = metasGerais.find((m) =>
                (!codigoEixo || String(m.codigo_eixo || '').toUpperCase() === codigoEixo) &&
                (!regimeCarga || String(m.regime_carga || '').toUpperCase() === regimeCarga)
            );
            const matchPorEixo = !matchExato && codigoEixo
                ? metasGerais.find((m) => String(m.codigo_eixo || '').toUpperCase() === codigoEixo)
                : null;
            const matchPorRegime = !matchExato && !matchPorEixo && regimeCarga
                ? metasGerais.find((m) => String(m.regime_carga || '').toUpperCase() === regimeCarga)
                : null;

            const escolhido = matchExato || matchPorEixo || matchPorRegime;
            if (escolhido && Number(escolhido.meta_km_l) > 0) {
                return {
                    rota_meta_id: null,
                    meta_snapshot: {
                        meta_km_l: Number(escolhido.meta_km_l),
                        km_padrao: null,
                        litros_meta: null,
                        origem_meta: 'REGRA_GERAL',
                        versao_tabela: 'config_empresa',
                        codigo_eixo: escolhido.codigo_eixo || codigoEixo || '',
                        regime_carga: escolhido.regime_carga || regimeCarga || '',
                    },
                };
            }
        }

        return null;
    }

    async _resolverIntervalo({ empresaId, ciclo, data_inicio, data_fim }) {
        if (ciclo && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(ciclo).trim())) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'ciclo',
                customMessage: 'Formato de ciclo inválido. Utilize YYYY-MM (ex: 2026-04).',
            });
        }
        const config = empresaId ? await resolverConfiguracoesEmpresa(empresaId, Empresa) : null;
        const diaInicioCiclo = config?.rdv?.dia_inicio_ciclo || 21;

        if (data_inicio || data_fim) {
            const inicio = DateHelper.parseFlexibleDate(data_inicio);
            const fim = DateHelper.parseFlexibleDate(data_fim) || new Date();
            if (inicio) inicio.setHours(0, 0, 0, 0);
            if (fim && typeof data_fim === 'string' && !data_fim.includes('T') && !data_fim.includes(':')) {
                fim.setHours(23, 59, 59, 999);
            }
            return {
                ciclo_referencia: ciclo || null,
                dia_inicio_ciclo: diaInicioCiclo,
                inicio,
                fim,
            };
        }

        const cicloAlvo = ciclo || calcularCicloReferencia(new Date(), diaInicioCiclo).ciclo_referencia;
        const intervalo = obterIntervaloCiclo(cicloAlvo, diaInicioCiclo);
        return {
            ciclo_referencia: cicloAlvo,
            dia_inicio_ciclo: diaInicioCiclo,
            inicio: new Date(`${intervalo.data_inicio_ciclo}T00:00:00.000Z`),
            fim: new Date(`${intervalo.data_fim_ciclo}T23:59:59.999Z`),
        };
    }

    async _carregarDespesasCombustivelPorViagem(viagemIds) {
        const mapa = new Map();
        if (!viagemIds || viagemIds.length === 0) return mapa;

        const despesas = await Despesa.find({
            viagem_id: { $in: toIdVariants(viagemIds) },
            tipo: 'ABASTECIMENTO',
        })
            .select('viagem_id litros valor_total valor_litro tipo_combustivel km_atual data')
            .lean();

        for (const d of despesas) {
            const key = String(d.viagem_id);
            let acc = mapa.get(key);
            if (!acc) {
                acc = {
                    litros_combustivel: 0,
                    valor_combustivel: 0,
                    litros_arla: 0,
                    valor_arla: 0,
                    abastecimentos: 0,
                    max_km_combustivel: 0,
                };
                mapa.set(key, acc);
            }
            const litros = Number(d.litros) || 0;
            const valor = Number(d.valor_total) || 0;
            if (d.tipo_combustivel === 'ARLA_32') {
                acc.litros_arla += litros;
                acc.valor_arla += valor;
            } else {
                acc.litros_combustivel += litros;
                acc.valor_combustivel += valor;
                acc.abastecimentos += 1;
                if (d.km_atual && Number(d.km_atual) > acc.max_km_combustivel) {
                    acc.max_km_combustivel = Number(d.km_atual);
                }
            }
        }
        return mapa;
    }

    /**
     * Ranking mensal/por ciclo de eficiência energética e consumo de combustível.
     */
    async obterMediaRanking(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const role = usuarioLogado?.role;
        if (!['superAdmin', 'admin', 'gestor'].includes(role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Ranking de Média',
                customMessage: 'Apenas administradores e gestores podem acessar o ranking de média da frota.',
            });
        }

        const q = req.query || {};
        if (q.usuario_id && !mongoose.Types.ObjectId.isValid(q.usuario_id)) {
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
        const incluirFiliais = q.incluir_filiais === true || q.incluir_filiais === 'true' || q.incluir_filiais === '1';

        const empresaIds = await ValidationHelper.resolverEmpresasEscopo(
            this.empresaRepository,
            usuarioLogado,
            { empresa_id: q.empresa_id, incluir_filiais: incluirFiliais }
        );
        const empresaRefId = Array.isArray(empresaIds) ? empresaIds[0] : (q.empresa_id || usuarioLogado.empresa_id);

        const periodo = await this._resolverIntervalo({
            empresaId: empresaRefId,
            ciclo: q.ciclo,
            data_inicio: q.data_inicio,
            data_fim: q.data_fim,
        });

        const filtroViagem = {
            status: { $ne: 'cancelada' },
        };
        if (empresaIds) {
            filtroViagem.empresa_id = { $in: toIdVariants(empresaIds) };
        }
        if (q.usuario_id && mongoose.Types.ObjectId.isValid(q.usuario_id)) {
            filtroViagem.usuario_id = q.usuario_id;
        }
        if (q.veiculo_id && mongoose.Types.ObjectId.isValid(q.veiculo_id)) {
            filtroViagem.veiculo_id = q.veiculo_id;
        }
        if (q.regime_carga) {
            filtroViagem.regime_carga = String(q.regime_carga).trim().toUpperCase();
        }
        if (q.configuracao_eixos) {
            const eixo = String(q.configuracao_eixos).trim().toUpperCase();
            filtroViagem.$or = [
                { 'veiculo_snapshot.configuracao_eixos': eixo },
                { 'meta_snapshot.codigo_eixo': eixo },
            ];
        }
        if (periodo.inicio || periodo.fim) {
            filtroViagem.data_inicio = {};
            if (periodo.inicio) filtroViagem.data_inicio.$gte = periodo.inicio;
            if (periodo.fim) filtroViagem.data_inicio.$lte = periodo.fim;
        }

        const viagens = await Viagem.find(filtroViagem)
            .sort({ data_inicio: -1 })
            .lean();

        const despesasMap = await this._carregarDespesasCombustivelPorViagem(viagens.map((v) => v._id));
        const configCache = new Map();
        const getConfig = async (empId) => {
            if (!empId) return null;
            const k = String(empId);
            if (!configCache.has(k)) {
                configCache.set(k, await resolverConfiguracoesEmpresa(empId, Empresa));
            }
            return configCache.get(k);
        };

        const porMotorista = new Map();
        let frotaKm = 0;
        let frotaLitros = 0;
        let frotaValor = 0;
        let frotaLitrosMeta = 0;
        let frotaKmComMeta = 0;
        let frotaLitrosComMeta = 0;
        let viagensSemMeta = 0;

        for (const v of viagens) {
            const desp = despesasMap.get(String(v._id)) || {
                litros_combustivel: 0,
                valor_combustivel: 0,
                litros_arla: 0,
                max_km_combustivel: 0,
            };

            const kmRodado = (v.km_final && v.km_inicial && v.km_final > v.km_inicial)
                ? (v.km_final - v.km_inicial)
                : (desp.max_km_combustivel > (v.km_inicial || 0) ? desp.max_km_combustivel - v.km_inicial : 0);

            if (kmRodado <= 0 && desp.litros_combustivel <= 0) continue;

            // Usa meta_snapshot congelado na viagem ou tenta resolver dinamicamente para viagens antigas
            let metaKmL = v.meta_snapshot?.meta_km_l || null;
            if (!metaKmL && v.empresa_id) {
                const cfg = await getConfig(v.empresa_id);
                const resolved = await MediaMetaService.resolverMetaParaViagem({
                    empresaId: v.empresa_id,
                    veiculo: v.veiculo_snapshot,
                    viagem: v,
                    configEmpresa: cfg,
                });
                metaKmL = resolved?.meta_snapshot?.meta_km_l || null;
            }

            if (!metaKmL) {
                viagensSemMeta += 1;
            }

            const perf = MediaMetaService.calcularPerformance({
                kmRodado,
                litrosCombustivel: desp.litros_combustivel,
                valorCombustivel: desp.valor_combustivel,
                metaKmL,
            });

            frotaKm += kmRodado;
            frotaLitros += desp.litros_combustivel;
            frotaValor += desp.valor_combustivel;
            if (perf.litros_meta !== null) {
                frotaLitrosMeta += perf.litros_meta;
                frotaKmComMeta += kmRodado;
                frotaLitrosComMeta += desp.litros_combustivel;
            }

            const mKey = String(v.usuario_id);
            let acc = porMotorista.get(mKey);
            if (!acc) {
                acc = {
                    usuario_id: mKey,
                    nome: v.usuario_snapshot?.nome || 'Motorista',
                    matricula: v.usuario_snapshot?.matricula || '',
                    viagens: 0,
                    viagens_com_meta: 0,
                    km_rodado: 0,
                    litros_combustivel: 0,
                    valor_combustivel: 0,
                    litros_arla: 0,
                    litros_meta_total: 0,
                    km_com_meta: 0,
                    litros_com_meta: 0,
                    veiculos_set: new Set(),
                };
                porMotorista.set(mKey, acc);
            }

            acc.viagens += 1;
            acc.km_rodado += kmRodado;
            acc.litros_combustivel += desp.litros_combustivel;
            acc.valor_combustivel += desp.valor_combustivel;
            acc.litros_arla += desp.litros_arla;
            if (v.veiculo_snapshot?.placa) {
                acc.veiculos_set.add(
                    v.veiculo_snapshot.numero_frota
                        ? `${v.veiculo_snapshot.numero_frota} (${v.veiculo_snapshot.placa})`
                        : v.veiculo_snapshot.placa
                );
            }
            if (perf.litros_meta !== null) {
                acc.viagens_com_meta += 1;
                acc.litros_meta_total += perf.litros_meta;
                acc.km_com_meta += kmRodado;
                acc.litros_com_meta += desp.litros_combustivel;
            }
        }

        // Enriquece nomes atuais dos motoristas caso snapshot esteja antigo
        const motoristaIds = Array.from(porMotorista.keys()).filter((id) => mongoose.Types.ObjectId.isValid(id));
        if (motoristaIds.length > 0) {
            const usuarios = await Usuario.find({ _id: { $in: motoristaIds } })
                .select('_id nome matricula')
                .lean();
            for (const u of usuarios) {
                const entry = porMotorista.get(String(u._id));
                if (entry) {
                    entry.nome = u.nome || entry.nome;
                    entry.matricula = u.matricula || entry.matricula;
                }
            }
        }

        const rankingBruto = Array.from(porMotorista.values()).map((m) => {
            const mediaReal = m.km_rodado > 0 && m.litros_combustivel > 0 ? m.km_rodado / m.litros_combustivel : null;
            const metaPonderada = m.litros_meta_total > 0 && m.km_com_meta > 0
                ? m.km_com_meta / m.litros_meta_total
                : null;
            const mediaRealComMeta = m.km_com_meta > 0 && m.litros_com_meta > 0
                ? m.km_com_meta / m.litros_com_meta
                : null;
            const precoMedio = m.litros_combustivel > 0 ? m.valor_combustivel / m.litros_combustivel : null;
            const indicePct = metaPonderada && mediaRealComMeta !== null
                ? (mediaRealComMeta / metaPonderada) * 100
                : null;
            const saldoLitros = m.litros_meta_total > 0 && m.litros_com_meta > 0
                ? m.litros_meta_total - m.litros_com_meta
                : null;
            const saldoReais = saldoLitros !== null && precoMedio !== null ? saldoLitros * precoMedio : null;
            const economiaPct = saldoLitros !== null && m.litros_com_meta > 0
                ? (saldoLitros / m.litros_com_meta) * 100
                : null;

            return {
                usuario_id: m.usuario_id,
                nome: m.nome,
                matricula: m.matricula,
                veiculos: Array.from(m.veiculos_set),
                viagens: m.viagens,
                viagens_com_meta: m.viagens_com_meta,
                km_rodado: round(m.km_rodado, 1) || 0,
                litros_combustivel: round(m.litros_combustivel, 2) || 0,
                litros_arla: round(m.litros_arla, 2) || 0,
                valor_combustivel: round(m.valor_combustivel, 2) || 0,
                preco_medio_litro: round(precoMedio, 4),
                media_real: round(mediaReal, 2),
                meta_ponderada_km_l: round(metaPonderada, 2),
                litros_meta: m.litros_meta_total > 0 ? round(m.litros_meta_total, 2) : null,
                indice_pct: round(indicePct, 1),
                saldo_litros: round(saldoLitros, 2),
                saldo_reais: round(saldoReais, 2),
                economia_pct: round(economiaPct, 1),
            };
        });

        rankingBruto.sort((a, b) => {
            const aHas = a.indice_pct !== null;
            const bHas = b.indice_pct !== null;
            if (aHas && !bHas) return -1;
            if (!aHas && bHas) return 1;
            if (aHas && bHas && b.indice_pct !== a.indice_pct) {
                return b.indice_pct - a.indice_pct;
            }
            if ((b.saldo_litros || 0) !== (a.saldo_litros || 0)) {
                return (b.saldo_litros || 0) - (a.saldo_litros || 0);
            }
            return b.km_rodado - a.km_rodado;
        });

        let pos = 0;
        const ranking = rankingBruto.map((item) => {
            if (item.indice_pct !== null) {
                pos += 1;
                return { posicao: pos, ...item };
            }
            return { posicao: null, ...item };
        });

        const frotaMediaReal = frotaKm > 0 && frotaLitros > 0 ? frotaKm / frotaLitros : null;
        const frotaMetaPonderada = frotaLitrosMeta > 0 && frotaKmComMeta > 0 ? frotaKmComMeta / frotaLitrosMeta : null;
        const frotaMediaComMeta = frotaKmComMeta > 0 && frotaLitrosComMeta > 0 ? frotaKmComMeta / frotaLitrosComMeta : null;
        const frotaPrecoMedio = frotaLitros > 0 ? frotaValor / frotaLitros : null;
        const frotaSaldoLitros = frotaLitrosMeta > 0 && frotaLitrosComMeta > 0
            ? frotaLitrosMeta - frotaLitrosComMeta
            : null;
        const frotaSaldoReais = frotaSaldoLitros !== null && frotaPrecoMedio !== null
            ? frotaSaldoLitros * frotaPrecoMedio
            : null;
        const frotaIndice = frotaMetaPonderada && frotaMediaComMeta !== null
            ? (frotaMediaComMeta / frotaMetaPonderada) * 100
            : null;
        const frotaEconomiaPct = frotaSaldoLitros !== null && frotaLitrosComMeta > 0
            ? (frotaSaldoLitros / frotaLitrosComMeta) * 100
            : null;

        return {
            periodo: {
                ciclo_referencia: periodo.ciclo_referencia,
                dia_inicio_ciclo: periodo.dia_inicio_ciclo,
                data_inicio: periodo.inicio ? periodo.inicio.toISOString() : null,
                data_fim: periodo.fim ? periodo.fim.toISOString() : null,
            },
            resumo_frota: {
                total_motoristas: ranking.length,
                total_viagens: viagens.length,
                viagens_sem_meta: viagensSemMeta,
                km_rodado: round(frotaKm, 1) || 0,
                litros_combustivel: round(frotaLitros, 2) || 0,
                valor_combustivel: round(frotaValor, 2) || 0,
                preco_medio_litro: round(frotaPrecoMedio, 4),
                media_real: round(frotaMediaReal, 2),
                meta_ponderada_km_l: round(frotaMetaPonderada, 2),
                litros_meta: frotaLitrosMeta > 0 ? round(frotaLitrosMeta, 2) : null,
                indice_pct: round(frotaIndice, 1),
                saldo_litros: round(frotaSaldoLitros, 2),
                saldo_reais: round(frotaSaldoReais, 2),
                economia_pct: round(frotaEconomiaPct, 1),
            },
            ranking,
        };
    }

    /**
     * Planilha mensal detalhada de média por viagem para um motorista específico.
     */
    async obterMediaMensalMotorista(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const q = req.query || {};
        const role = usuarioLogado?.role;

        let targetUsuarioId = q.usuario_id;
        if (role === 'motorista') {
            targetUsuarioId = String(usuarioLogado._id);
        } else if (!targetUsuarioId) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'usuario_id',
                customMessage: 'Informe o usuario_id do motorista para gerar a planilha mensal de média.',
            });
        } else if (!mongoose.Types.ObjectId.isValid(targetUsuarioId)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'usuario_id',
                customMessage: 'usuario_id inválido.',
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
                customMessage: 'Você só pode consultar motoristas da sua própria empresa.',
            });
        }
        if (role === 'admin' && motorista.empresa_id) {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, motorista.empresa_id);
        }

        const periodo = await this._resolverIntervalo({
            empresaId: motorista.empresa_id,
            ciclo: q.ciclo,
            data_inicio: q.data_inicio,
            data_fim: q.data_fim,
        });

        const filtroViagem = {
            usuario_id: motorista._id,
            status: { $ne: 'cancelada' },
        };
        if (periodo.inicio || periodo.fim) {
            filtroViagem.data_inicio = {};
            if (periodo.inicio) filtroViagem.data_inicio.$gte = periodo.inicio;
            if (periodo.fim) filtroViagem.data_inicio.$lte = periodo.fim;
        }

        const viagens = await Viagem.find(filtroViagem).sort({ data_inicio: 1 }).lean();
        const despesasMap = await this._carregarDespesasCombustivelPorViagem(viagens.map((v) => v._id));
        const configEmpresa = motorista.empresa_id
            ? await resolverConfiguracoesEmpresa(motorista.empresa_id, Empresa)
            : null;

        let totalKm = 0;
        let totalLitros = 0;
        let totalArla = 0;
        let totalValor = 0;
        let totalLitrosMeta = 0;
        let kmComMeta = 0;
        let litrosComMeta = 0;

        const linhas = [];
        for (const v of viagens) {
            const desp = despesasMap.get(String(v._id)) || {
                litros_combustivel: 0,
                valor_combustivel: 0,
                litros_arla: 0,
                max_km_combustivel: 0,
            };
            const kmRodado = (v.km_final && v.km_inicial && v.km_final > v.km_inicial)
                ? (v.km_final - v.km_inicial)
                : (desp.max_km_combustivel > (v.km_inicial || 0) ? desp.max_km_combustivel - v.km_inicial : 0);

            let metaSnap = v.meta_snapshot?.meta_km_l ? v.meta_snapshot : null;
            if (!metaSnap && v.empresa_id) {
                const resolved = await MediaMetaService.resolverMetaParaViagem({
                    empresaId: v.empresa_id,
                    veiculo: v.veiculo_snapshot,
                    viagem: v,
                    configEmpresa,
                });
                metaSnap = resolved?.meta_snapshot || null;
            }

            const perf = MediaMetaService.calcularPerformance({
                kmRodado,
                litrosCombustivel: desp.litros_combustivel,
                valorCombustivel: desp.valor_combustivel,
                metaKmL: metaSnap?.meta_km_l || null,
            });

            totalKm += kmRodado;
            totalLitros += desp.litros_combustivel;
            totalArla += desp.litros_arla;
            totalValor += desp.valor_combustivel;
            if (perf.litros_meta !== null) {
                totalLitrosMeta += perf.litros_meta;
                kmComMeta += kmRodado;
                litrosComMeta += desp.litros_combustivel;
            }

            linhas.push({
                viagem_id: String(v._id),
                data_inicio: v.data_inicio,
                data_fim: v.data_fim,
                status: v.status,
                frota: v.veiculo_snapshot?.numero_frota || '',
                placa: v.veiculo_snapshot?.placa || '',
                modelo: v.veiculo_snapshot?.modelo || '',
                configuracao_eixos: v.veiculo_snapshot?.configuracao_eixos || metaSnap?.codigo_eixo || '',
                origem: `${v.origem?.cidade || ''}/${v.origem?.estado || ''}`,
                origem_local: v.origem?.local_nome || '',
                unidade_produtora: v.ponto_intermediario?.nome || '',
                destino: `${v.destino?.cidade || ''}/${v.destino?.estado || ''}`,
                destino_local: v.destino?.local_nome || '',
                regime_carga: v.regime_carga || metaSnap?.regime_carga || '',
                km_inicial: v.km_inicial,
                km_final: v.km_final ?? null,
                km_padrao: metaSnap?.km_padrao ?? null,
                origem_meta: metaSnap?.origem_meta || null,
                versao_tabela: metaSnap?.versao_tabela || null,
                litros_arla: round(desp.litros_arla, 2) || 0,
                ...perf,
            });
        }

        const mediaReal = totalKm > 0 && totalLitros > 0 ? totalKm / totalLitros : null;
        const metaPonderada = totalLitrosMeta > 0 && kmComMeta > 0 ? kmComMeta / totalLitrosMeta : null;
        const mediaComMeta = kmComMeta > 0 && litrosComMeta > 0 ? kmComMeta / litrosComMeta : null;
        const precoMedio = totalLitros > 0 ? totalValor / totalLitros : null;
        const saldoLitros = totalLitrosMeta > 0 && litrosComMeta > 0 ? totalLitrosMeta - litrosComMeta : null;
        const saldoReais = saldoLitros !== null && precoMedio !== null ? saldoLitros * precoMedio : null;
        const indicePct = metaPonderada && mediaComMeta !== null ? (mediaComMeta / metaPonderada) * 100 : null;
        const economiaPct = saldoLitros !== null && litrosComMeta > 0 ? (saldoLitros / litrosComMeta) * 100 : null;

        return {
            periodo: {
                ciclo_referencia: periodo.ciclo_referencia,
                dia_inicio_ciclo: periodo.dia_inicio_ciclo,
                data_inicio: periodo.inicio ? periodo.inicio.toISOString() : null,
                data_fim: periodo.fim ? periodo.fim.toISOString() : null,
            },
            motorista: {
                _id: String(motorista._id),
                nome: motorista.nome,
                matricula: motorista.matricula || '',
                rg: motorista.rg || '',
                cpf: motorista.cpf || '',
            },
            resumo: {
                total_viagens: linhas.length,
                km_rodado: round(totalKm, 1) || 0,
                litros_combustivel: round(totalLitros, 2) || 0,
                litros_arla: round(totalArla, 2) || 0,
                valor_combustivel: round(totalValor, 2) || 0,
                preco_medio_litro: round(precoMedio, 4),
                media_real: round(mediaReal, 2),
                meta_ponderada_km_l: round(metaPonderada, 2),
                litros_meta: totalLitrosMeta > 0 ? round(totalLitrosMeta, 2) : null,
                indice_pct: round(indicePct, 1),
                saldo_litros: round(saldoLitros, 2),
                saldo_reais: round(saldoReais, 2),
                economia_pct: round(economiaPct, 1),
            },
            viagens: linhas,
        };
    }
}

export default MediaMetaService;
