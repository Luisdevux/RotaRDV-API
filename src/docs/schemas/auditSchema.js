// src/docs/schemas/auditSchema.js

const auditSchemas = {
    AuditLogItem: {
        type: "object",
        properties: {
            _id: { type: "string", example: "674fa21d79969d2172e79001" },
            empresa_id: { type: "string", nullable: true },
            ator_id: { type: "string" },
            ator_nome: { type: "string", example: "Gestor de Frota" },
            ator_role: { type: "string", example: "gestor" },
            acao: {
                type: "string",
                example: "DESPESA_APROVADA",
                description: "Ação auditada (DESPESA_APROVADA, DESPESA_REPROVADA, DESPESA_EDITADA, VIAGEM_EDITADA, CONFIG_EMPRESA_ATUALIZADA, ROTA_META_CRIADA, RDV_ASSINADO_MOTORISTA, RDV_FECHADO_EMPRESA, RDV_RETIFICADO, etc.)"
            },
            entidade: { type: "string", example: "Despesa" },
            entidade_id: { type: "string" },
            antes: { type: "object", nullable: true },
            depois: { type: "object", nullable: true },
            motivo: { type: "string", example: "Ajuste conforme cupom fiscal" },
            ip: { type: "string", example: "192.168.1.10" },
            user_agent: { type: "string" },
            createdAt: { type: "string", format: "date-time" }
        }
    }
};

export default auditSchemas;
