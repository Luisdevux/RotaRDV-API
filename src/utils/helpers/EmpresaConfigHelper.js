// src/utils/helpers/EmpresaConfigHelper.js

function envInt(name, fallback, min, max) {
    const raw = process.env[name];
    if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

function envBool(name, fallback) {
    const raw = process.env[name];
    if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
    const norm = String(raw).trim().toLowerCase();
    if (['true', '1', 'yes', 'sim'].includes(norm)) return true;
    if (['false', '0', 'no', 'nao'].includes(norm)) return false;
    return fallback;
}

/**
 * Defaults legais e operacionais multi-tenant (Lei 13.103/2015 / CLT arts. 235-A a 235-H).
 * Todas as regras são parametrizáveis via variáveis de ambiente (fallback global) e por empresa em Empresa.configuracoes.
 */
export function getDefaultEmpresaConfiguracoes() {
    return {
        timezone: process.env.DEFAULT_TIMEZONE || 'America/Porto_Velho',
        rdv: {
            dia_inicio_ciclo: envInt('RDV_DEFAULT_DIA_INICIO_CICLO', 21, 1, 28),
            refeicao_minima_minutos: 60,
            interjornada_minima_minutos: 660,
            max_direcao_continua_minutos: 330,
            intervalo_direcao_minutos: 30,
            intervalo_curto_apos_minutos: 120,
            intervalo_curto_minutos: 15,
            max_dias_sem_folga: 7,
            velocidade_pista_seca_kmh: 80,
            velocidade_pista_molhada_kmh: 60,
            telefone_emergencia: '',
            setor_emissor: 'Coordenação de SSMA / Operações',
            revisao_documento: 'Rev. 01',
        },
        combustivel: {
            tolerancia_bomba_reais: 0.10,
            casas_decimais_valor_litro: 4,
            exigir_numero_nota_abastecimento: false,
            exigir_comprovante_abastecimento: false,
            permitir_motorista_trocar_veiculo: true,
            configuracoes_eixos: [
                { codigo: '7_EIXOS', label: '7 Eixos', eixos: 7 },
                { codigo: '9_EIXOS', label: '9 Eixos', eixos: 9 },
            ],
            metas_gerais_por_regime: [],
        },
        rastreamento: {
            ativo: envBool('GPS_DEFAULT_ATIVO', true),
            intervalo_segundos: envInt('GPS_DEFAULT_INTERVALO_SEGUNDOS', 60, 15, 600),
            distancia_minima_metros: envInt('GPS_DEFAULT_DISTANCIA_MINIMA_METROS', 250, 50, 5000),
            precisao_maxima_metros: envInt('GPS_DEFAULT_PRECISAO_MAXIMA_METROS', 100, 10, 500),
            tolerancia_desvio_km_percentual: envInt('GPS_DEFAULT_TOLERANCIA_DESVIO_KM_PCT', 15, 1, 100),
            velocidade_alerta_kmh: envInt('GPS_DEFAULT_VELOCIDADE_ALERTA_KMH', 85, 30, 140),
            tempo_minimo_parada_minutos: envInt('GPS_DEFAULT_TEMPO_MINIMO_PARADA_MIN', 15, 5, 180),
        },
    };
}

function isPlainObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date);
}

/**
 * Mescla profunda segura preservando arrays definidos explicitamente e ignorando undefined.
 */
export function mergeDeepConfig(base, override) {
    if (!isPlainObject(override)) return base;
    const result = { ...base };
    for (const [key, value] of Object.entries(override)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) {
            result[key] = value;
        } else if (isPlainObject(value) && isPlainObject(base?.[key])) {
            result[key] = mergeDeepConfig(base[key], value);
        } else {
            result[key] = value;
        }
    }
    return result;
}

/**
 * Resolve as configurações efetivas de uma empresa, aplicando herança da matriz
 * quando `herdar_configuracoes_matriz === true` e preenchendo defaults legais.
 */
export async function resolverConfiguracoesEmpresa(empresaOrId, empresaModel = null) {
    const defaults = getDefaultEmpresaConfiguracoes();
    if (!empresaOrId) return defaults;

    let empresaDoc = empresaOrId;
    if (typeof empresaOrId === 'string' || !('nome_empresa' in empresaOrId)) {
        if (!empresaModel) return defaults;
        empresaDoc = await empresaModel.findById(empresaOrId).lean();
    } else if (typeof empresaOrId.toObject === 'function') {
        empresaDoc = empresaOrId.toObject({ getters: false });
    }

    if (!empresaDoc) return defaults;

    let merged = defaults;

    if (empresaDoc.herdar_configuracoes_matriz && empresaDoc.matriz_id && empresaModel) {
        const matrizId = empresaDoc.matriz_id?._id || empresaDoc.matriz_id;
        const matriz = await empresaModel.findById(matrizId).select('configuracoes').lean();
        if (matriz?.configuracoes) {
            merged = mergeDeepConfig(merged, matriz.configuracoes);
        }
        return merged;
    }

    if (empresaDoc.configuracoes) {
        merged = mergeDeepConfig(merged, empresaDoc.configuracoes);
    }

    return merged;
}

function pad2(n) {
    return String(n).padStart(2, '0');
}

function lastDayOfMonth(year, month1Based) {
    return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

/**
 * Dado uma data ("YYYY-MM-DD" ou Date) e `diaInicioCiclo` (1..28),
 * retorna o ciclo mensal correspondente (ex.: diaInicioCiclo=21 -> 2025-11-29 pertence a "2025-12", de 2025-11-21 a 2025-12-20).
 */
export function calcularCicloReferencia(dataInput, diaInicioCiclo = 21) {
    const diaInicio = Math.min(28, Math.max(1, Number(diaInicioCiclo) || 21));
    let ano;
    let mes;
    let dia;

    if (typeof dataInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dataInput)) {
        const [y, m, d] = dataInput.slice(0, 10).split('-').map(Number);
        ano = y;
        mes = m;
        dia = d;
    } else {
        const dt = dataInput instanceof Date ? dataInput : new Date(dataInput);
        ano = dt.getUTCFullYear();
        mes = dt.getUTCMonth() + 1;
        dia = dt.getUTCDate();
    }

    if (diaInicio === 1) {
        const ciclo = `${ano}-${pad2(mes)}`;
        return {
            ciclo_referencia: ciclo,
            data_inicio_ciclo: `${ano}-${pad2(mes)}-01`,
            data_fim_ciclo: `${ano}-${pad2(mes)}-${pad2(lastDayOfMonth(ano, mes))}`,
        };
    }

    let cicloAno = ano;
    let cicloMes = mes;
    if (dia >= diaInicio) {
        cicloMes += 1;
        if (cicloMes > 12) {
            cicloMes = 1;
            cicloAno += 1;
        }
    }

    const cicloRef = `${cicloAno}-${pad2(cicloMes)}`;
    const intervalo = obterIntervaloCiclo(cicloRef, diaInicio);
    return {
        ciclo_referencia: cicloRef,
        ...intervalo,
    };
}

/**
 * Dado um ciclo ("YYYY-MM") e `diaInicioCiclo` (1..28), retorna `data_inicio_ciclo` e `data_fim_ciclo`.
 */
export function obterIntervaloCiclo(cicloReferencia, diaInicioCiclo = 21) {
    const diaInicio = Math.min(28, Math.max(1, Number(diaInicioCiclo) || 21));
    const [ano, mes] = String(cicloReferencia).split('-').map(Number);

    if (diaInicio === 1) {
        return {
            data_inicio_ciclo: `${ano}-${pad2(mes)}-01`,
            data_fim_ciclo: `${ano}-${pad2(mes)}-${pad2(lastDayOfMonth(ano, mes))}`,
        };
    }

    let mesAnterior = mes - 1;
    let anoAnterior = ano;
    if (mesAnterior < 1) {
        mesAnterior = 12;
        anoAnterior -= 1;
    }

    return {
        data_inicio_ciclo: `${anoAnterior}-${pad2(mesAnterior)}-${pad2(diaInicio)}`,
        data_fim_ciclo: `${ano}-${pad2(mes)}-${pad2(diaInicio - 1)}`,
    };
}
