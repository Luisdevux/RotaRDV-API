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
                        is_deleted: { type: "boolean" }
                    },
                    additionalProperties: true
                }
            },
            jornadas: {
                type: "array",
                description: "Apontamentos diários do Diário de Bordo (RDV Legal — Doc 62). Ciclos já assinados/fechados são devolvidos em rejeitados.",
                items: { $ref: "#/components/schemas/JornadaDiariaUpsert" }
            }
        }
    },
    SyncPullResponse: {
        type: "object",
        properties: {
            erro: { type: "boolean", example: false },
            mensagem: { type: "string", example: "Sincronização Pull concluída com sucesso!" },
            data: {
                type: "object",
                properties: {
                    viagens: { type: "array", items: { $ref: "#/components/schemas/ViagemListagem" } },
                    despesas: { type: "array", items: { $ref: "#/components/schemas/DespesaRequest" } },
                    veiculo: { type: "object", nullable: true },
                    veiculos_disponiveis: { type: "array", items: { $ref: "#/components/schemas/VeiculoListagem" } },
                    configuracoes_empresa: { type: "object", nullable: true },
                    rotas_metas: { type: "array", items: { $ref: "#/components/schemas/RotaMetaItem" } },
                    jornadas: { type: "array", items: { type: "object" } },
                    fechamentos_rdv: { type: "array", items: { type: "object" } },
                    viagens_ativas_ids: { type: "array", items: { type: "string" } },
                    despesas_ativas_ids: { type: "array", items: { type: "string" } }
                }
            }
        }
    }
};

export default syncSchemas;
