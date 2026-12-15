// src/docs/schemas/relatorioSchema.js

const relatorioSchemas = {
    RelatorioEnvelopeResponse: {
        type: "object",
        properties: {
            empresa: { type: "object", nullable: true },
            periodo: {
                type: "object",
                properties: {
                    ciclo_referencia: { type: "string", nullable: true, example: "2026-03" },
                    data_inicio: { type: "string", format: "date-time", nullable: true },
                    data_fim: { type: "string", format: "date-time", nullable: true },
                    dia_inicio_ciclo: { type: "integer", example: 21 }
                }
            },
            cabecalho: {
                type: "object",
                properties: {
                    motorista: { type: "object", nullable: true },
                    veiculo: { type: "object", nullable: true },
                    km_anterior: { type: "number", nullable: true, example: 306737 },
                    local_ultimo_abastecimento: { type: "string", example: "C. do Jamari" },
                    casas_decimais_valor_litro: { type: "integer", example: 4 }
                }
            },
            frente_abastecimentos: {
                type: "array",
                description: "Tabela da frente do Envelope (Documento 38) com abastecimentos ordenados cronologicamente",
                items: {
                    type: "object",
                    properties: {
                        _id: { type: "string" },
                        viagem_id: { type: "string" },
                        data: { type: "string", format: "date-time" },
                        numero_nota: { type: "string", example: "829119" },
                        local: { type: "string", example: "VHA" },
                        km: { type: "number", example: 309566 },
                        litros: { type: "number", example: 450.25 },
                        valor_litro: { type: "number", example: 6.3899 },
                        valor_nota_fiscal: { type: "number", example: 2877.05 },
                        tipo_combustivel: { type: "string", example: "DIESEL_S10" },
                        tanque_cheio: { type: "boolean", example: true },
                        status_auditoria: { type: "string", example: "aprovada" }
                    }
                }
            },
            verso_viagens_realizadas: {
                type: "array",
                description: "Tabela do verso do Envelope (Documento 38) expandindo trechos/fretes realizados",
                items: {
                    type: "object",
                    properties: {
                        viagem_id: { type: "string" },
                        trecho_id: { type: "string", nullable: true },
                        data: { type: "string", format: "date-time" },
                        capacidade: { type: "number", nullable: true, example: 63000 },
                        unidade_carga: { type: "string", example: "L" },
                        origem: { type: "string", example: "Nova Mutum/MT - Terminal" },
                        destino: { type: "string", example: "PVH - Base Porto Velho" },
                        produto: { type: "string", example: "Diesel S10" },
                        numero_cte: { type: "string", example: "CT-e 12345" },
                        placa: { type: "string", example: "ABC1D23" },
                        motorista_nome: { type: "string" }
                    }
                }
            },
            observacoes: { type: "array", items: { type: "string" } },
            totais: {
                type: "object",
                properties: {
                    quantidade_abastecimentos: { type: "integer" },
                    quantidade_viagens: { type: "integer" },
                    total_litros_combustivel: { type: "number" },
                    total_litros_arla: { type: "number" },
                    total_valor_notas: { type: "number" }
                }
            }
        }
    }
};

export default relatorioSchemas;
