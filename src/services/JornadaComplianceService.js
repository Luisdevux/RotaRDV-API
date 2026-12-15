// src/services/JornadaComplianceService.js
// Motor parametrizado de conformidade da Lei do Motorista (Leis 12.619/2012 e 13.103/2015 — CLT arts. 235-A a 235-H).
// Todos os limites são lidos dinamicamente de Empresa.configuracoes.rdv (zero hardcode).

import { getDefaultEmpresaConfiguracoes } from '../utils/helpers/index.js';

function parseHHmm(str) {
    if (!str || typeof str !== 'string') return null;
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(str.trim());
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
}

function diffMinutes(inicioStr, fimStr) {
    const ini = parseHHmm(inicioStr);
    const fim = parseHHmm(fimStr);
    if (ini === null || fim === null) return 0;
    if (fim >= ini) return fim - ini;
    // Virada de meia-noite (ex: 22:00 -> 01:30 = 210 min)
    return 1440 - ini + fim;
}

function formatMinutos(min) {
    const total = Math.max(0, Math.round(min || 0));
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}`;
}

function daysDiff(dateStrA, dateStrB) {
    if (!dateStrA || !dateStrB) return null;
    const a = new Date(`${dateStrA}T12:00:00Z`).getTime();
    const b = new Date(`${dateStrB}T12:00:00Z`).getTime();
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    return Math.round((b - a) / 86400_000);
}

class JornadaComplianceService {
    /**
     * Avalia uma lista ordenada de jornadas diárias segundo os parâmetros de Empresa.configuracoes.rdv.
     */
    static avaliarCiclo(jornadas = [], configEmpresa = null) {
        const defaults = getDefaultEmpresaConfiguracoes().rdv;
        const rdv = { ...defaults, ...(configEmpresa?.rdv || {}) };

        const ordenadas = [...jornadas].sort((a, b) =>
            String(a.data_referencia || '').localeCompare(String(b.data_referencia || ''))
        );

        let diasTrabalhados = 0;
        let diasFolga = 0;
        let diasOutros = 0;
        let totalMinutosJornada = 0;
        let totalMinutosRefeicao = 0;
        let totalMinutosEspera = 0;
        let totalMinutosEventos = 0;
        let kmRodadoTotal = 0;
        let totalOcorrencias = 0;
        let sequenciaSemFolga = 0;

        let diaAnterior = null;
        const diasAvaliados = [];
        const todosAlertas = [];

        for (const dia of ordenadas) {
            const alertasDia = [];
            const tipoDia = dia.tipo_dia || 'TRABALHO';

            if (tipoDia === 'TRABALHO') {
                diasTrabalhados += 1;
                sequenciaSemFolga += 1;
            } else if (tipoDia === 'FOLGA') {
                diasFolga += 1;
                sequenciaSemFolga = 0;
                if (!dia.cidade_folga || !String(dia.cidade_folga).trim()) {
                    alertasDia.push({
                        codigo: 'FOLGA_SEM_CIDADE',
                        severidade: 'info',
                        data_referencia: dia.data_referencia,
                        mensagem: 'Dia de folga sem cidade informada (exigido no quadro de controle RDV).',
                    });
                }
            } else {
                diasOutros += 1;
                sequenciaSemFolga = 0;
            }

            if (sequenciaSemFolga > rdv.max_dias_sem_folga) {
                alertasDia.push({
                    codigo: 'EXCESSO_DIAS_SEM_FOLGA',
                    severidade: 'critical',
                    data_referencia: dia.data_referencia,
                    mensagem: `${sequenciaSemFolga} dias consecutivos trabalhados sem folga (limite configurado: ${rdv.max_dias_sem_folga} dias).`,
                });
            }

            // Cálculo de tempos do dia
            const minRefeicao = diffMinutes(dia.refeicao?.hora_inicio, dia.refeicao?.hora_termino);
            const minEspera = (dia.tempo_espera || []).reduce(
                (acc, item) => acc + diffMinutes(item.hora_inicio, item.hora_termino),
                0
            );
            const minEventos = (dia.eventos || []).reduce(
                (acc, ev) => acc + diffMinutes(ev.hora_inicio, ev.hora_termino),
                0
            );
            const minIntervaloDirecao = (dia.eventos || [])
                .filter((ev) => ev.categoria === 'INTERVALO_DIRECAO')
                .reduce((acc, ev) => acc + diffMinutes(ev.hora_inicio, ev.hora_termino), 0);

            const minBrutoDia = diffMinutes(dia.inicio_jornada?.hora, dia.pernoite?.hora_inicio);
            const minJornadaLiquida = Math.max(0, minBrutoDia - minRefeicao - minEspera);

            const kmInicio = dia.inicio_jornada?.km !== null && dia.inicio_jornada?.km !== undefined
                ? Number(dia.inicio_jornada.km)
                : null;
            const kmFim = dia.pernoite?.km !== null && dia.pernoite?.km !== undefined
                ? Number(dia.pernoite.km)
                : null;
            let kmDia = 0;
            if (kmInicio !== null && kmFim !== null) {
                if (kmFim < kmInicio) {
                    alertasDia.push({
                        codigo: 'KM_REGRESSIVO_DIA',
                        severidade: 'critical',
                        data_referencia: dia.data_referencia,
                        mensagem: `KM de pernoite (${kmFim}) menor que KM de saída (${kmInicio}).`,
                    });
                } else {
                    kmDia = kmFim - kmInicio;
                }
            }

            if (tipoDia === 'TRABALHO') {
                // Regra 1: Refeição mínima (ex: 60 min CLT)
                if (minRefeicao > 0 && minRefeicao < rdv.refeicao_minima_minutos) {
                    alertasDia.push({
                        codigo: 'REFEICAO_CURTA',
                        severidade: 'warning',
                        data_referencia: dia.data_referencia,
                        mensagem: `Intervalo de refeição de ${minRefeicao} min abaixo do mínimo configurado (${rdv.refeicao_minima_minutos} min).`,
                    });
                } else if (minRefeicao === 0 && minBrutoDia > 360) {
                    alertasDia.push({
                        codigo: 'REFEICAO_NAO_REGISTRADA',
                        severidade: 'warning',
                        data_referencia: dia.data_referencia,
                        mensagem: `Jornada superior a 6h (${formatMinutos(minBrutoDia)}) sem intervalo de refeição registrado.`,
                    });
                }

                // Regra 2: Interjornada mínima entre dias consecutivos (ex: 11h = 660 min)
                if (diaAnterior && diaAnterior.tipo_dia === 'TRABALHO' && daysDiff(diaAnterior.data_referencia, dia.data_referencia) === 1) {
                    const fimAnt = parseHHmm(diaAnterior.pernoite?.hora_inicio);
                    const iniAtual = parseHHmm(dia.inicio_jornada?.hora);
                    if (fimAnt !== null && iniAtual !== null) {
                        const descansoMin = (1440 - fimAnt) + iniAtual;
                        if (descansoMin < rdv.interjornada_minima_minutos) {
                            alertasDia.push({
                                codigo: 'INTERJORNADA_INSUFICIENTE',
                                severidade: 'critical',
                                data_referencia: dia.data_referencia,
                                mensagem: `Descanso entre jornadas de ${formatMinutos(descansoMin)} inferior ao mínimo de ${formatMinutos(rdv.interjornada_minima_minutos)}.`,
                            });
                        }
                    }

                    const kmFimAnt = diaAnterior.pernoite?.km !== null && diaAnterior.pernoite?.km !== undefined
                        ? Number(diaAnterior.pernoite.km)
                        : null;
                    if (kmFimAnt !== null && kmInicio !== null && kmInicio < kmFimAnt) {
                        alertasDia.push({
                            codigo: 'KM_REGRESSIVO_ENTRE_DIAS',
                            severidade: 'warning',
                            data_referencia: dia.data_referencia,
                            mensagem: `KM de início (${kmInicio}) menor que o KM de pernoite do dia anterior (${kmFimAnt}).`,
                        });
                    }
                }

                // Regra 3: Direção contínua / pausas obrigatórias (ex: 5h30 com 30 min de pausa)
                const minPausas = minRefeicao + minIntervaloDirecao;
                if (minJornadaLiquida > rdv.max_direcao_continua_minutos && minPausas < rdv.intervalo_direcao_minutos) {
                    alertasDia.push({
                        codigo: 'INTERVALO_DIRECAO_INSUFICIENTE',
                        severidade: 'warning',
                        data_referencia: dia.data_referencia,
                        mensagem: `Jornada de ${formatMinutos(minJornadaLiquida)} com apenas ${minPausas} min de pausa (exigido ao menos ${rdv.intervalo_direcao_minutos} min a cada ${formatMinutos(rdv.max_direcao_continua_minutos)}).`,
                    });
                }
            }

            totalMinutosJornada += minJornadaLiquida;
            totalMinutosRefeicao += minRefeicao;
            totalMinutosEspera += minEspera;
            totalMinutosEventos += minEventos;
            kmRodadoTotal += kmDia;
            totalOcorrencias += (dia.ocorrencias || []).length;
            todosAlertas.push(...alertasDia);

            diasAvaliados.push({
                ...dia,
                metricas_dia: {
                    minutos_jornada_liquida: minJornadaLiquida,
                    minutos_refeicao: minRefeicao,
                    minutos_espera: minEspera,
                    minutos_eventos: minEventos,
                    km_dia: kmDia,
                },
                alertas: alertasDia,
            });

            diaAnterior = dia;
        }

        return {
            parametros_aplicados: rdv,
            resumo: {
                dias_trabalhados: diasTrabalhados,
                dias_folga: diasFolga,
                dias_outros: diasOutros,
                total_minutos_jornada: totalMinutosJornada,
                total_minutos_refeicao: totalMinutosRefeicao,
                total_minutos_espera: totalMinutosEspera,
                total_minutos_eventos: totalMinutosEventos,
                km_rodado_total: kmRodadoTotal,
                total_ocorrencias: totalOcorrencias,
                total_alertas_clt: todosAlertas.length,
            },
            alertas: todosAlertas,
            dias: diasAvaliados,
        };
    }
}

export default JornadaComplianceService;
