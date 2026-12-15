// src/docs/paths/relatorio.js

import commonResponses from "../schemas/swaggerCommonResponses.js";

const relatorioPaths = {
    "/relatorios/envelope": {
        get: {
            tags: ["Relatórios"],
            summary: "Consolida o Relatório de Envelope de Abastecimentos (Frente) + Viagens Realizadas (Verso — Doc 38)",
            description: "Agrega abastecimentos (separando combustível de Arla 32, preservando nº da nota e preço unitário com até 4 casas decimais) e expande múltiplos trechos/fretes realizados no ciclo ou período informado.",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "empresa_id", in: "query", schema: { type: "string" } },
                { name: "incluir_filiais", in: "query", schema: { type: "boolean", default: false } },
                { name: "usuario_id", in: "query", schema: { type: "string" } },
                { name: "veiculo_id", in: "query", schema: { type: "string" } },
                { name: "ciclo", in: "query", schema: { type: "string", example: "2026-03" } },
                { name: "data_inicio", in: "query", schema: { type: "string", format: "date" } },
                { name: "data_fim", in: "query", schema: { type: "string", format: "date" } }
            ],
            responses: {
                200: commonResponses[200]("#/components/schemas/RelatorioEnvelopeResponse"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                500: commonResponses[500]()
            }
        }
    }
};

export default relatorioPaths;
