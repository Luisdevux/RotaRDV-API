// src/docs/paths/analytics.js

import commonResponses from "../schemas/swaggerCommonResponses.js";

const analyticsPaths = {
    "/analytics/dashboard": {
        get: {
            tags: ["Analytics"],
            summary: "Dashboard executivo de indicadores operacionais e financeiros",
            description: "Retorna KPIs consolidados, ranking de veículos/motoristas, consumo por fluido, evolução temporal, top rotas e alertas operacionais. Suporta visão consolidada multi-filial via incluir_filiais=true.",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "empresa_id", in: "query", schema: { type: "string" }, description: "ID da transportadora (Admin/SuperAdmin)" },
                { name: "incluir_filiais", in: "query", schema: { type: "boolean", default: false }, description: "Quando true, consolida matriz e todas as filiais do grupo" },
                { name: "periodo", in: "query", schema: { type: "string", enum: ["7d", "30d", "90d", "365d", "custom"], default: "30d" } },
                { name: "data_inicio", in: "query", schema: { type: "string", format: "date" } },
                { name: "data_fim", in: "query", schema: { type: "string", format: "date" } },
                { name: "veiculo_id", in: "query", schema: { type: "string" } },
                { name: "usuario_id", in: "query", schema: { type: "string" } }
            ],
            responses: {
                200: commonResponses[200]("#/components/schemas/AnalyticsDashboardResponse"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                500: commonResponses[500]()
            }
        }
    },
    "/analytics/media-ranking": {
        get: {
            tags: ["Analytics"],
            summary: "Ranking de eficiência e economia de combustível (MEDIA.pdf)",
            description: "Consolida o desempenho Real × Meta dos motoristas no ciclo ou período informado (isolando Arla 32 da média do motor), com Índice %, Saldo em Litros, Saldo em R$ e % de Economia.",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "empresa_id", in: "query", schema: { type: "string" } },
                { name: "incluir_filiais", in: "query", schema: { type: "boolean", default: false } },
                { name: "ciclo", in: "query", schema: { type: "string", example: "2026-12" }, description: "Ciclo YYYY-MM conforme dia_inicio_ciclo da empresa" },
                { name: "data_inicio", in: "query", schema: { type: "string", format: "date" } },
                { name: "data_fim", in: "query", schema: { type: "string", format: "date" } },
                { name: "configuracao_eixos", in: "query", schema: { type: "string", example: "9_EIXOS" } },
                { name: "regime_carga", in: "query", schema: { type: "string", enum: ["C/C", "V/C", "V/V", "CITY", "OUTRO"] } },
                { name: "veiculo_id", in: "query", schema: { type: "string" } },
                { name: "usuario_id", in: "query", schema: { type: "string" } }
            ],
            responses: {
                200: commonResponses[200]("#/components/schemas/MediaRankingResponse"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                500: commonResponses[500]()
            }
        }
    },
    "/analytics/media-mensal": {
        get: {
            tags: ["Analytics"],
            summary: "Planilha mensal detalhada viagem-a-viagem de um motorista",
            description: "Retorna todas as viagens do motorista no ciclo com KM, Litros (sem Arla 32), Média Real, Meta congelada, Índice %, Saldo de Litros e Economia/Prejuízo em R$. Motoristas consultam apenas a própria planilha.",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "usuario_id", in: "query", schema: { type: "string" }, description: "ID do motorista (obrigatório para gestores/admins; ignorado para motoristas que recebem apenas o próprio histórico)" },
                { name: "ciclo", in: "query", schema: { type: "string", example: "2026-12" } },
                { name: "data_inicio", in: "query", schema: { type: "string", format: "date" } },
                { name: "data_fim", in: "query", schema: { type: "string", format: "date" } }
            ],
            responses: {
                200: commonResponses[200]("#/components/schemas/MediaMensalMotoristaResponse"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                500: commonResponses[500]()
            }
        }
    }
};

export default analyticsPaths;
