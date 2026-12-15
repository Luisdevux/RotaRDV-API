// src/docs/paths/audit.js

import commonResponses from "../schemas/swaggerCommonResponses.js";

const auditPaths = {
    "/audit-logs": {
        get: {
            tags: ["Auditoria"],
            summary: "Consulta a trilha imutável de auditoria (append-only)",
            description: "Lista eventos auditados (aprovações/reprovações de despesas, edições, exclusões, alterações de configuração da empresa, gestão de rotas/metas e fechamentos/retificações RDV). Restrito a gestores, admins e superAdmin.",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "empresa_id", in: "query", schema: { type: "string" } },
                { name: "incluir_filiais", in: "query", schema: { type: "boolean", default: false } },
                { name: "entidade", in: "query", schema: { type: "string", enum: ["Despesa", "Viagem", "Empresa", "Usuario", "RotaMeta", "JornadaDiaria", "FechamentoRdv"] } },
                { name: "entidade_id", in: "query", schema: { type: "string" } },
                { name: "acao", in: "query", schema: { type: "string" } },
                { name: "ator_id", in: "query", schema: { type: "string" } },
                { name: "busca", in: "query", schema: { type: "string" } },
                { name: "data_inicio", in: "query", schema: { type: "string", format: "date" } },
                { name: "data_fim", in: "query", schema: { type: "string", format: "date" } },
                { name: "page", in: "query", schema: { type: "integer", default: 1 } },
                { name: "limite", in: "query", schema: { type: "integer", default: 25, maximum: 200 } }
            ],
            responses: {
                200: commonResponses[200]("#/components/schemas/AuditLogItem"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                500: commonResponses[500]()
            }
        }
    }
};

export default auditPaths;
