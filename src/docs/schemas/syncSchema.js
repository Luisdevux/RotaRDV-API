// src/docs/schemas/syncSchema.js

const syncSchemas = {
    SyncPushPayload: {
        type: "object",
        properties: {
            viagens: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        _id: { type: "string", format: "uuid" },
                        is_deleted: { type: "boolean" }
                    },
                    additionalProperties: true
                }
            },
            despesas: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        _id: { type: "string", format: "uuid" },
                        viagem_id: { type: "string", format: "uuid" },
                        pago_pelo_motorista: { type: "boolean" },
                        numero_nota: { type: "string" },
                        chave_nfe: { type: "string", description: "Chave de acesso NF-e/NFC-e (44 dígitos, Módulo 11)" },
                        cnpj_fornecedor: { type: "string" },
                        origem_leitura: { type: "string", enum: ["MANUAL", "QR_CODE", "OCR"] },
                        localizacao: {
                            type: "object",
                            properties: {
                                latitude: { type: "number" },
                                longitude: { type: "number" },
                                precisao: { type: "number", nullable: true }
                            }
                        },
                        is_deleted: { type: "boolean" }
                    },
                    additionalProperties: true
                }
            },
            jornadas: {
                type: "array",
                description: "Apontamentos diários do Diário de Bordo (Controle de Jornada CLT). Ciclos já assinados/fechados são devolvidos em rejeitados.",
                items: { $ref: "#/components/schemas/JornadaDiariaUpsert" }
            },
            pontos_gps: {
                type: "array",
                description: "Pontos de geolocalização em segundo plano para auditoria automática de rotas.",
                items: { $ref: "#/components/schemas/PontoGpsInput" }
            }
        }
    },
    SyncPullResponse: {
        type: "object",
        properties: {
            message: { type: "string", example: "Sincronização Pull concluída com sucesso!" },
            data: {
                type: "object",
                properties: {
                    viagens: { type: "array", items: { $ref: "#/components/schemas/ViagemListagem" } },
                    despesas: { type: "array", items: { $ref: "#/components/schemas/DespesaRequest" } },
                    jornadas: { type: "array", items: { type: "object" } },
                    server_time: { type: "string", format: "date-time", description: "Timestamp autoritativo do servidor no início do Pull." },
                    pagination: {
                        type: "object",
                        properties: {
                            limit: { type: "integer", example: 100 },
                            has_more: { type: "boolean", example: false },
                            next_cursor: { type: "string", nullable: true },
                            is_first_page: { type: "boolean", example: true }
                        }
                    },
                    veiculo: { type: "object", nullable: true, description: "Retornado apenas na 1ª página" },
                    veiculos_disponiveis: { type: "array", items: { $ref: "#/components/schemas/VeiculoListagem" } },
                    configuracoes_empresa: { type: "object", nullable: true },
                    rotas_metas: { type: "array", items: { $ref: "#/components/schemas/RotaMetaItem" } },
                    fechamentos_rdv: { type: "array", items: { type: "object" } },
                    viagens_ativas_ids: { type: "array", items: { type: "string" } },
                    despesas_ativas_ids: { type: "array", items: { type: "string" } }
                }
            }
        }
    }
};

export default syncSchemas;
