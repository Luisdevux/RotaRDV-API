// src/docs/schemas/analyticsSchema.js

const analyticsSchemas = {
    AnalyticsDashboardResponse: {
        type: "object",
        properties: {
            periodo: {
                type: "object",
                properties: {
                    label: { type: "string", example: "30d" },
                    data_inicio: { type: "string", format: "date-time" },
                    data_fim: { type: "string", format: "date-time" }
                }
            },
            kpis: {
                type: "object",
                properties: {
                    total_despesas: { type: "number", example: 45230.8 },
                    total_km: { type: "number", example: 28400 },
                    media_consumo: { type: "number", example: 2.15 },
                    custo_por_km: { type: "number", example: 1.59 },
                    viagens_ativas: { type: "integer", example: 6 },
                    viagens_concluidas: { type: "integer", example: 32 },
                    sem_comprovante_qtd: { type: "integer", example: 2 }
                }
            },
            ranking_veiculos: { type: "array", items: { type: "object" } },
            ranking_motoristas: { type: "array", items: { type: "object" } },
            combustiveis: { type: "array", items: { type: "object" } },
            top_rotas: { type: "array", items: { type: "object" } },
            alertas: { type: "array", items: { type: "object" } }
        }
    },

    MediaRankingResponse: {
        type: "object",
        properties: {
            periodo: {
                type: "object",
                properties: {
                    ciclo_referencia: { type: "string", example: "2026-12" },
                    dia_inicio_ciclo: { type: "integer", example: 21 },
                    data_inicio: { type: "string", format: "date-time" },
                    data_fim: { type: "string", format: "date-time" }
                }
            },
            resumo_frota: {
                type: "object",
                properties: {
                    total_motoristas: { type: "integer", example: 18 },
                    total_viagens: { type: "integer", example: 74 },
                    viagens_sem_meta: { type: "integer", example: 2 },
                    km_rodado: { type: "number", example: 94200 },
                    litros_combustivel: { type: "number", example: 47100 },
                    valor_combustivel: { type: "number", example: 306150 },
                    preco_medio_litro: { type: "number", example: 6.5 },
                    media_real: { type: "number", example: 2.0 },
                    meta_ponderada_km_l: { type: "number", example: 1.9 },
                    litros_meta: { type: "number", example: 49578.95 },
                    indice_pct: { type: "number", example: 105.3 },
                    saldo_litros: { type: "number", example: 2478.95 },
                    saldo_reais: { type: "number", example: 16113.18 },
                    economia_pct: { type: "number", example: 5.3 }
                }
            },
            ranking: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        posicao: { type: "integer", nullable: true, example: 1 },
                        usuario_id: { type: "string" },
                        nome: { type: "string", example: "Carlos Silva" },
                        matricula: { type: "string", example: "MAT-018" },
                        veiculos: { type: "array", items: { type: "string" }, example: ["68 (ABC1D23)"] },
                        viagens: { type: "integer", example: 5 },
                        km_rodado: { type: "number", example: 5200 },
                        litros_combustivel: { type: "number", example: 2500 },
                        litros_arla: { type: "number", example: 120 },
                        media_real: { type: "number", nullable: true, example: 2.08 },
                        meta_ponderada_km_l: { type: "number", nullable: true, example: 1.9 },
                        indice_pct: { type: "number", nullable: true, example: 109.5 },
                        saldo_litros: { type: "number", nullable: true, example: 236.84 },
                        saldo_reais: { type: "number", nullable: true, example: 1539.46 },
                        economia_pct: { type: "number", nullable: true, example: 9.5 }
                    }
                }
            }
        }
    },

    MediaMensalMotoristaResponse: {
        type: "object",
        properties: {
            periodo: { type: "object" },
            motorista: {
                type: "object",
                properties: {
                    _id: { type: "string" },
                    nome: { type: "string" },
                    matricula: { type: "string" },
                    rg: { type: "string" },
                    cpf: { type: "string" }
                }
            },
            resumo: { type: "object" },
            viagens: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        viagem_id: { type: "string" },
                        origem: { type: "string", example: "Porto Velho/RO" },
                        unidade_produtora: { type: "string", example: "Terminal Carga Norte" },
                        destino: { type: "string", example: "Vilhena/RO" },
                        regime_carga: { type: "string", example: "C/C" },
                        km_rodado: { type: "number", example: 1500 },
                        litros_combustivel: { type: "number", example: 750 },
                        litros_arla: { type: "number", example: 40 },
                        media_real: { type: "number", nullable: true, example: 2.0 },
                        meta_km_l: { type: "number", nullable: true, example: 1.85 },
                        indice_pct: { type: "number", nullable: true, example: 108.1 },
                        saldo_litros: { type: "number", nullable: true, example: 60.81 },
                        saldo_reais: { type: "number", nullable: true, example: 395.27 }
                    }
                }
            }
        }
    }
};

export default analyticsSchemas;
