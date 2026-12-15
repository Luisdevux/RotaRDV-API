// src/docs/paths/jornadaRdv.js

import commonResponses from "../schemas/swaggerCommonResponses.js";

const jornadaRdvPaths = {
    "/jornadas": {
        get: {
            tags: ["RDV & Jornada CLT"],
            summary: "Lista apontamentos diários de jornada (Diário de Bordo) com alertas CLT parametrizados",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "empresa_id", in: "query", schema: { type: "string" } },
                { name: "incluir_filiais", in: "query", schema: { type: "boolean", default: false } },
                { name: "usuario_id", in: "query", schema: { type: "string" } },
                { name: "ciclo", in: "query", schema: { type: "string", example: "2026-12" } },
                { name: "data_inicio", in: "query", schema: { type: "string", format: "date" } },
                { name: "data_fim", in: "query", schema: { type: "string", format: "date" } },
                { name: "tipo_dia", in: "query", schema: { type: "string", enum: ["TRABALHO", "FOLGA", "ATESTADO", "FERIAS", "MANUTENCAO_BASE", "OUTRO"] } }
            ],
            responses: {
                200: { description: "Jornadas diárias com resumo de compliance e alertas CLT." },
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403]()
            }
        },
        post: {
            tags: ["RDV & Jornada CLT"],
            summary: "Cria ou atualiza (upsert por data_referencia) o apontamento diário de jornada",
            description: "Calcula o ciclo operacional conforme Empresa.configuracoes.rdv.dia_inicio_ciclo. Retorna HTTP 409 Conflict se o ciclo já estiver assinado ou fechado (trava anti-rasura).",
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/JornadaDiariaUpsert" } } }
            },
            responses: {
                201: { description: "Jornada salva com sucesso." },
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                409: commonResponses[409](null, "Ciclo RDV já assinado/fechado (bloqueio anti-rasura).")
            }
        }
    },
    "/jornadas/{id}": {
        patch: {
            tags: ["RDV & Jornada CLT"],
            summary: "Atualiza parcialmente um apontamento diário existente pelo ID (data_referencia imutável)",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/JornadaDiariaUpsert" } } }
            },
            responses: {
                200: { description: "Jornada atualizada." },
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                409: commonResponses[409]()
            }
        },
        delete: {
            tags: ["RDV & Jornada CLT"],
            summary: "Remove um apontamento diário (bloqueado com 409 se ciclo estiver assinado/fechado)",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            responses: {
                200: { description: "Jornada removida." },
                403: commonResponses[403](),
                404: commonResponses[404](),
                409: commonResponses[409]()
            }
        }
    },
    "/rdv-fechamentos": {
        get: {
            tags: ["RDV & Jornada CLT"],
            summary: "Lista os fechamentos mensais/por ciclo de RDV",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "empresa_id", in: "query", schema: { type: "string" } },
                { name: "incluir_filiais", in: "query", schema: { type: "boolean" } },
                { name: "usuario_id", in: "query", schema: { type: "string" } },
                { name: "ciclo", in: "query", schema: { type: "string", example: "2026-12" } },
                { name: "status", in: "query", schema: { type: "string", enum: ["aberto", "aguardando_assinatura_motorista", "assinado_motorista", "fechado", "retificado"] } }
            ],
            responses: {
                200: { description: "Lista paginada de fechamentos RDV." },
                400: commonResponses[400](),
                401: commonResponses[401]()
            }
        }
    },
    "/rdv-fechamentos/ciclo": {
        get: {
            tags: ["RDV & Jornada CLT"],
            summary: "Retorna a visão completa de Jornada Diária + Eventos + Ocorrências + Alertas CLT + Fechamento de um ciclo RDV",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "usuario_id", in: "query", schema: { type: "string" } },
                { name: "ciclo", in: "query", schema: { type: "string", example: "2026-12" } }
            ],
            responses: {
                200: { description: "Ciclo RDV completo." },
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404]()
            }
        }
    },
    "/rdv-fechamentos/assinar-motorista": {
        post: {
            tags: ["RDV & Jornada CLT"],
            summary: "Assinatura digital do motorista: valida PNG, gera selo canônico SHA-256 e trava o ciclo contra rasuras",
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/AssinarMotoristaRdvInput" } } }
            },
            responses: {
                201: { description: "RDV assinado pelo motorista e selado com SHA-256." },
                400: commonResponses[400](),
                401: commonResponses[401](),
                409: commonResponses[409]()
            }
        }
    },
    "/rdv-fechamentos/{id}/assinar-empresa": {
        post: {
            tags: ["RDV & Jornada CLT"],
            summary: "Assinatura da empresa/digitador: conclui e fecha oficialmente o ciclo RDV",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/AssinarEmpresaRdvInput" } } }
            },
            responses: {
                200: { description: "RDV fechado pela empresa." },
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                409: commonResponses[409]()
            }
        }
    },
    "/rdv-fechamentos/{id}/retificar": {
        post: {
            tags: ["RDV & Jornada CLT"],
            summary: "Retificação formal versionada (apenas admin/superAdmin): destrava o ciclo preservando o hash anterior",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/RetificarRdvInput" } } }
            },
            responses: {
                200: { description: "Retificação aberta com sucesso." },
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                409: commonResponses[409]()
            }
        }
    },
    "/rdv-fechamentos/{id}/verificar-integridade": {
        get: {
            tags: ["RDV & Jornada CLT"],
            summary: "Recalcula e audita criptograficamente o hash SHA-256 do snapshot canônico e das jornadas vivas no banco",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            responses: {
                200: commonResponses[200]("#/components/schemas/RdvIntegridadeResponse"),
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404]()
            }
        }
    }
};

export default jornadaRdvPaths;
