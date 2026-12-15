// src/services/RotaAuditoriaService.js

import crypto from 'crypto';
import PontoGps from '../models/PontoGps.js';
import Despesa from '../models/Despesa.js';
import ViagemRepository from '../repositories/ViagemRepository.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import {
    CustomError,
    HttpStatusCodes,
    ValidationHelper,
    DateHelper,
    resolverConfiguracoesEmpresa,
} from '../utils/helpers/index.js';

const RAIO_TERRA_KM = 6371.0088;

function envNumber(name, fallback, { min = -Infinity, max = Infinity } = {}) {
    const raw = process.env[name];
    if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
}

export function getGpsAuditoriaEnvConfig() {
    return {
        velocidadeTeleporteKmh: envNumber('GPS_TELEPORTE_VELOCIDADE_MAX_KMH', 180, { min: 100, max: 400 }),
        raioParadaKm: envNumber('GPS_RAIO_PARADA_METROS', 150, { min: 20, max: 2000 }) / 1000,
        raioDespesaForaRotaKm: envNumber('GPS_RAIO_DESPESA_FORA_ROTA_KM', 5.0, { min: 0.2, max: 100 }),
        maxPontosMapa: Math.round(envNumber('GPS_MAX_PONTOS_MAPA', 1500, { min: 100, max: 10000 })),
    };
}

function toRad(deg) {
    return (deg * Math.PI) / 180;
}

/**
 * Calcula distância geodésica em quilômetros entre duas coordenadas WGS84 (fórmula de Haversine).
 */
export function calcularDistanciaHaversineKm(lat1, lon1, lat2, lon2) {
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return RAIO_TERRA_KM * c;
}

function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function round1(n) {
    return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
}

/**
 * Motor puro de auditoria automática de rotas a partir da trilha GPS, odômetro, meta oficial e despesas geolocalizadas.
 */
export function analisarTrilhaGps({ pontos = [], viagem = {}, despesas = [], configRastreamento = {} }) {
    const envCfg = getGpsAuditoriaEnvConfig();
    const precisaoMax = Number(configRastreamento.precisao_maxima_metros) || 100;
    const toleranciaDesvioPct = Number(configRastreamento.tolerancia_desvio_km_percentual) || 15;
    const velocidadeAlerta = Number(configRastreamento.velocidade_alerta_kmh) || 85;
    const tempoMinParadaMin = Number(configRastreamento.tempo_minimo_parada_minutos) || 15;

    // 1. Sanitização, ordenação cronológica e filtragem de ruído GPS
    const pontosValidos = pontos
        .map((p) => ({
            _id: String(p._id || ''),
            latitude: Number(p.latitude),
            longitude: Number(p.longitude),
            precisao: p.precisao !== undefined && p.precisao !== null ? Number(p.precisao) : null,
            velocidade_kmh: p.velocidade_kmh !== undefined && p.velocidade_kmh !== null ? Number(p.velocidade_kmh) : null,
            altitude: p.altitude !== undefined && p.altitude !== null ? Number(p.altitude) : null,
            heading: p.heading !== undefined && p.heading !== null ? Number(p.heading) : null,
            capturado_em: p.capturado_em instanceof Date ? p.capturado_em : new Date(p.capturado_em),
        }))
        .filter((p) => (
            Number.isFinite(p.latitude) &&
            Number.isFinite(p.longitude) &&
            p.latitude >= -90 && p.latitude <= 90 &&
            p.longitude >= -180 && p.longitude <= 180 &&
            !Number.isNaN(p.capturado_em.getTime())
        ))
        .sort((a, b) => a.capturado_em.getTime() - b.capturado_em.getTime());

    const pontosPrecisos = pontosValidos.filter((p) => p.precisao === null || p.precisao <= precisaoMax);
    const trilha = pontosPrecisos.length >= 2 ? pontosPrecisos : pontosValidos;

    const kmOdometro = viagem.km_final !== null && viagem.km_final !== undefined && viagem.km_inicial !== undefined
        ? Math.max(0, Number(viagem.km_final) - Number(viagem.km_inicial))
        : null;
    const kmMeta = viagem.meta_snapshot?.km_padrao > 0 ? Number(viagem.meta_snapshot.km_padrao) : null;

    if (trilha.length === 0) {
        return {
            status_auditoria_rota: 'SEM_DADOS',
            total_pontos_brutos: pontosValidos.length,
            total_pontos_validos: 0,
            distancia_gps_km: 0,
            distancia_odometro_km: kmOdometro !== null ? round2(kmOdometro) : null,
            distancia_meta_km: kmMeta !== null ? round2(kmMeta) : null,
            divergencia_odometro_gps_km: null,
            divergencia_odometro_gps_percentual: null,
            divergencia_meta_gps_km: null,
            divergencia_meta_gps_percentual: null,
            velocidade_maxima_kmh: 0,
            velocidade_media_kmh: 0,
            duracao_rastreamento_minutos: 0,
            excessos_velocidade: [],
            paradas_detectadas: [],
            despesas_geolocalizadas: [],
            alertas: [{
                codigo: 'SEM_TELEMETRIA_GPS',
                severidade: 'info',
                mensagem: 'Nenhum ponto GPS foi sincronizado para esta viagem.',
            }],
            pontos: [],
            parametros_auditoria: {
                precisao_maxima_metros: precisaoMax,
                tolerancia_desvio_km_percentual: toleranciaDesvioPct,
                velocidade_alerta_kmh: velocidadeAlerta,
                tempo_minimo_parada_minutos: tempoMinParadaMin,
            },
        };
    }

    // 2. Cálculo de distância Haversine, velocidade e detecção de saltos suspeitos
    let distanciaTotalKm = 0;
    let tempoMovimentoHoras = 0;
    let velocidadeMax = 0;
    let saltosSuspeitos = 0;
    const excessosVelocidade = [];

    for (let i = 0; i < trilha.length; i += 1) {
        const atual = trilha[i];
        let velReferencia = atual.velocidade_kmh;

        if (i > 0) {
            const anterior = trilha[i - 1];
            const distSegKm = calcularDistanciaHaversineKm(
                anterior.latitude,
                anterior.longitude,
                atual.latitude,
                atual.longitude
            );
            const deltaSec = (atual.capturado_em.getTime() - anterior.capturado_em.getTime()) / 1000;
            const deltaHoras = deltaSec / 3600;
            const velCalculada = deltaHoras > 0 ? distSegKm / deltaHoras : 0;

            if (deltaSec > 0 && velCalculada > envCfg.velocidadeTeleporteKmh && distSegKm > 2) {
                saltosSuspeitos += 1;
            } else {
                distanciaTotalKm += distSegKm;
                if (deltaHoras > 0 && distSegKm >= 0.05) {
                    tempoMovimentoHoras += deltaHoras;
                }
                if (velReferencia === null && deltaSec >= 30 && distSegKm >= 0.3) {
                    velReferencia = velCalculada;
                }
            }
        }

        if (velReferencia !== null && Number.isFinite(velReferencia)) {
            if (velReferencia > velocidadeMax) velocidadeMax = velReferencia;
            if (velReferencia > velocidadeAlerta && velReferencia <= envCfg.velocidadeTeleporteKmh) {
                excessosVelocidade.push({
                    capturado_em: atual.capturado_em.toISOString(),
                    latitude: atual.latitude,
                    longitude: atual.longitude,
                    velocidade_kmh: round1(velReferencia),
                    limite_kmh: velocidadeAlerta,
                });
            }
        }
    }

    // 3. Detecção de paradas prolongadas (clusters dentro de 150m por >= tempoMinParadaMin)
    const paradasDetectadas = [];
    let anchorIdx = 0;
    for (let i = 1; i <= trilha.length; i += 1) {
        const foraDoRaio = i === trilha.length ||
            calcularDistanciaHaversineKm(
                trilha[anchorIdx].latitude,
                trilha[anchorIdx].longitude,
                trilha[i].latitude,
                trilha[i].longitude
            ) > envCfg.raioParadaKm;

        if (foraDoRaio) {
            const fimIdx = i - 1;
            if (fimIdx > anchorIdx) {
                const duracaoMin = (trilha[fimIdx].capturado_em.getTime() - trilha[anchorIdx].capturado_em.getTime()) / 60000;
                if (duracaoMin >= tempoMinParadaMin) {
                    paradasDetectadas.push({
                        inicio: trilha[anchorIdx].capturado_em.toISOString(),
                        fim: trilha[fimIdx].capturado_em.toISOString(),
                        duracao_minutos: Math.round(duracaoMin),
                        latitude: trilha[anchorIdx].latitude,
                        longitude: trilha[anchorIdx].longitude,
                    });
                }
            }
            anchorIdx = i;
        }
    }

    // 4. Cruzamento de despesas geolocalizadas contra a trilha GPS
    const despesasGeolocalizadas = [];
    const alertas = [];

    for (const d of despesas) {
        const loc = d.localizacao;
        if (!loc || !Number.isFinite(Number(loc.latitude)) || !Number.isFinite(Number(loc.longitude))) {
            continue;
        }
        const dLat = Number(loc.latitude);
        const dLng = Number(loc.longitude);
        let menorDistKm = Infinity;
        for (const p of trilha) {
            const dist = calcularDistanciaHaversineKm(dLat, dLng, p.latitude, p.longitude);
            if (dist < menorDistKm) menorDistKm = dist;
        }
        const foraDaRota = Number.isFinite(menorDistKm) && menorDistKm > envCfg.raioDespesaForaRotaKm;
        despesasGeolocalizadas.push({
            _id: String(d._id),
            tipo: d.tipo,
            local: d.local || '',
            valor_total: Number(d.valor_total || 0),
            data: d.data,
            latitude: dLat,
            longitude: dLng,
            distancia_trilha_km: Number.isFinite(menorDistKm) ? round2(menorDistKm) : null,
            fora_da_rota: foraDaRota,
        });
        if (foraDaRota) {
            alertas.push({
                codigo: 'DESPESA_FORA_DA_ROTA',
                severidade: 'warning',
                mensagem: `Despesa ${d.tipo} (${d.local || 'sem local'}) registrada a ${round2(menorDistKm)} km da trilha GPS da viagem.`,
            });
        }
    }

    // 5. Divergências de distância (Odômetro x GPS e Meta x GPS)
    const distGps = round2(distanciaTotalKm);
    let divOdomKm = null;
    let divOdomPct = null;
    if (kmOdometro !== null && kmOdometro > 0 && distGps > 0) {
        divOdomKm = round2(kmOdometro - distGps);
        divOdomPct = round1((Math.abs(divOdomKm) / kmOdometro) * 100);
        if (kmOdometro >= 10 && divOdomPct > toleranciaDesvioPct) {
            alertas.push({
                codigo: 'DIVERGENCIA_ODOMETRO_GPS',
                severidade: divOdomPct >= toleranciaDesvioPct * 2 ? 'critical' : 'warning',
                mensagem: `Divergência de ${divOdomPct}% (${divOdomKm > 0 ? '+' : ''}${divOdomKm} km) entre o odômetro (${round2(kmOdometro)} km) e a trilha GPS (${distGps} km).`,
            });
        }
    }

    let divMetaKm = null;
    let divMetaPct = null;
    if (kmMeta !== null && kmMeta > 0 && distGps > 0) {
        divMetaKm = round2(distGps - kmMeta);
        divMetaPct = round1((Math.abs(divMetaKm) / kmMeta) * 100);
        if (divMetaPct > toleranciaDesvioPct) {
            alertas.push({
                codigo: 'DESVIO_KM_META',
                severidade: divMetaPct >= toleranciaDesvioPct * 2 ? 'critical' : 'warning',
                mensagem: `Trilha GPS (${distGps} km) desviou ${divMetaPct}% do KM padrão da rota oficial (${kmMeta} km).`,
            });
        }
    }

    if (excessosVelocidade.length > 0) {
        alertas.push({
            codigo: 'EXCESSO_VELOCIDADE',
            severidade: excessosVelocidade.length >= 5 || velocidadeMax >= velocidadeAlerta + 20 ? 'critical' : 'warning',
            mensagem: `${excessosVelocidade.length} registro(s) acima do limite configurado de ${velocidadeAlerta} km/h (pico de ${round1(velocidadeMax)} km/h).`,
        });
    }

    if (saltosSuspeitos > 0) {
        alertas.push({
            codigo: 'SALTO_GPS_SUSPEITO',
            severidade: 'info',
            mensagem: `${saltosSuspeitos} salto(s) anômalo(s) de sinal GPS (> ${envCfg.velocidadeTeleporteKmh} km/h) foram descartados automaticamente do cálculo.`,
        });
    }

    const temCritico = alertas.some((a) => a.severidade === 'critical');
    const temWarning = alertas.some((a) => a.severidade === 'warning');
    const statusAuditoriaRota = temCritico ? 'CRITICO' : (temWarning ? 'ATENCAO' : 'CONFORME');

    const duracaoTotalMin = Math.round(
        (trilha[trilha.length - 1].capturado_em.getTime() - trilha[0].capturado_em.getTime()) / 60000
    );
    const velocidadeMedia = tempoMovimentoHoras > 0 ? round1(distanciaTotalKm / tempoMovimentoHoras) : 0;

    // 6. Downsampling uniforme para envio leve ao mapa mantendo início, fim e pontos críticos
    let pontosMapa = trilha;
    if (trilha.length > envCfg.maxPontosMapa) {
        const step = Math.ceil(trilha.length / envCfg.maxPontosMapa);
        pontosMapa = trilha.filter((_, idx) => idx === 0 || idx === trilha.length - 1 || idx % step === 0);
    }

    return {
        status_auditoria_rota: statusAuditoriaRota,
        total_pontos_brutos: pontosValidos.length,
        total_pontos_validos: trilha.length,
        distancia_gps_km: distGps,
        distancia_odometro_km: kmOdometro !== null ? round2(kmOdometro) : null,
        distancia_meta_km: kmMeta !== null ? round2(kmMeta) : null,
        divergencia_odometro_gps_km: divOdomKm,
        divergencia_odometro_gps_percentual: divOdomPct,
        divergencia_meta_gps_km: divMetaKm,
        divergencia_meta_gps_percentual: divMetaPct,
        velocidade_maxima_kmh: round1(velocidadeMax),
        velocidade_media_kmh: velocidadeMedia,
        duracao_rastreamento_minutos: duracaoTotalMin,
        excessos_velocidade: excessosVelocidade.slice(0, 100),
        paradas_detectadas: paradasDetectadas,
        despesas_geolocalizadas: despesasGeolocalizadas,
        alertas,
        pontos: pontosMapa.map((p) => ({
            _id: p._id,
            latitude: p.latitude,
            longitude: p.longitude,
            precisao: p.precisao,
            velocidade_kmh: p.velocidade_kmh !== null ? round1(p.velocidade_kmh) : null,
            altitude: p.altitude,
            heading: p.heading,
            capturado_em: p.capturado_em.toISOString(),
        })),
        parametros_auditoria: {
            precisao_maxima_metros: precisaoMax,
            tolerancia_desvio_km_percentual: toleranciaDesvioPct,
            velocidade_alerta_kmh: velocidadeAlerta,
            tempo_minimo_parada_minutos: tempoMinParadaMin,
        },
    };
}

class RotaAuditoriaService {
    constructor() {
        this.viagemRepository = new ViagemRepository();
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    async _validarAcessoViagem(usuarioLogado, viagem) {
        if (usuarioLogado?.role === 'superAdmin') return;

        const isOwner = String(viagem.usuario_id?._id || viagem.usuario_id) === String(usuarioLogado?._id);
        if (isOwner) return;

        if (usuarioLogado?.role === 'gestor' && viagem.empresa_id && String(usuarioLogado.empresa_id) === String(viagem.empresa_id)) {
            return;
        }

        if (usuarioLogado?.role === 'admin' && viagem.empresa_id) {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, viagem.empresa_id);
            return;
        }

        throw new CustomError({
            statusCode: HttpStatusCodes.FORBIDDEN.code,
            errorType: 'permissionError',
            field: 'viagem_id',
            customMessage: 'Você não tem permissão para acessar os dados de rastreamento desta viagem.',
        });
    }

    async registrarPontosLote(viagemId, pontos, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const viagem = ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(viagemId), 'Viagem');

        await this._validarAcessoViagem(usuarioLogado, viagem);

        if (!Array.isArray(pontos) || pontos.length === 0) {
            return { pontosInseridos: 0 };
        }

        const now = new Date();
        const viagemUsuarioId = viagem.usuario_id?._id || viagem.usuario_id;
        const bulkOps = pontos.map((p) => {
            const id = String(p._id || crypto.randomUUID());
            const capturadoEm = DateHelper.parseFlexibleDate(p.capturado_em) || new Date(p.capturado_em);
            return {
                updateOne: {
                    filter: { _id: id },
                    update: {
                        $setOnInsert: {
                            _id: id,
                            viagem_id: String(viagem._id),
                            usuario_id: viagemUsuarioId,
                            empresa_id: viagem.empresa_id || usuarioLogado.empresa_id || null,
                            latitude: Number(p.latitude),
                            longitude: Number(p.longitude),
                            precisao: p.precisao !== undefined && p.precisao !== null ? Math.max(0, Number(p.precisao)) : null,
                            velocidade_kmh: p.velocidade_kmh !== undefined && p.velocidade_kmh !== null ? Math.max(0, Number(p.velocidade_kmh)) : null,
                            altitude: p.altitude !== undefined && p.altitude !== null ? Number(p.altitude) : null,
                            heading: p.heading !== undefined && p.heading !== null ? Math.min(360, Math.max(0, Number(p.heading))) : null,
                            capturado_em: Number.isNaN(capturadoEm.getTime()) ? now : capturadoEm,
                            createdAt: now,
                            updatedAt: now,
                        },
                    },
                    upsert: true,
                },
            };
        });

        const res = await PontoGps.collection.bulkWrite(bulkOps, { ordered: false });
        return {
            pontosInseridos: (res.upsertedCount || 0) + (res.modifiedCount || 0),
            totalRecebidos: pontos.length,
        };
    }

    async obterAuditoriaRota(viagemId, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const viagem = ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(viagemId), 'Viagem');

        await this._validarAcessoViagem(usuarioLogado, viagem);

        const [pontos, despesas, configEmpresa] = await Promise.all([
            PontoGps.find({ viagem_id: String(viagem._id) }).sort({ capturado_em: 1 }).lean(),
            Despesa.find({ viagem_id: String(viagem._id) })
                .select('_id tipo local valor_total data localizacao chave_nfe origem_leitura')
                .lean(),
            resolverConfiguracoesEmpresa(viagem.empresa_id, this.empresaRepository.modelEmpresa),
        ]);

        const analise = analisarTrilhaGps({
            pontos,
            viagem,
            despesas,
            configRastreamento: configEmpresa?.rastreamento || {},
        });

        return {
            viagem: {
                _id: String(viagem._id),
                status: viagem.status,
                origem: viagem.origem,
                destino: viagem.destino,
                km_inicial: viagem.km_inicial,
                km_final: viagem.km_final,
                data_inicio: viagem.data_inicio,
                data_fim: viagem.data_fim,
                usuario_snapshot: viagem.usuario_snapshot,
                veiculo_snapshot: viagem.veiculo_snapshot,
                meta_snapshot: viagem.meta_snapshot || null,
            },
            ...analise,
        };
    }
}

export default RotaAuditoriaService;
