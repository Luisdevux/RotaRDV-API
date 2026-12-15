// src/docs/paths/rotaMeta.js

import commonResponses from "../schemas/swaggerCommonResponses.js";

const rotaMetaPaths = {
    "/rotas-metas": {
        get: {
            tags: ["Rotas & Metas"],
            summary: "Lista o quadro de rotas e metas de consumo (km/L) da transportadora",
            description: "Retorna rotas ativas/inativas paginadas com suporte a herança de rotas da matriz para filiais.",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "empresa_id", in: "query", schema: { type: "string" } },
                { name: "incluir_filiais", in: "query", schema: { type: "boolean", default: false } },
                { name: "status", in: "query", schema: { type: "string", enum: ["ativo", "inativo"] } },
                { name: "regime_carga", in: "query", schema: { type: "string", enum: ["C/C", "V/C", "V/V", "CITY", "OUTRO"] } },
                { name: "codigo_eixo", in: "query", schema: { type: "string" } },
                { name: "busca", in: "query", schema: { type: "string" } },
                { name: "page", in: "query", schema: { type: "integer", default: 1 } },
                { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 200 } }
            ],
            responses: {
                200: commonResponses[200]("#/components/schemas/RotaMetaItem"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                500: commonResponses[500]()
            }
        },
        post: {
            tags: ["Rotas & Metas"],
            summary: "Cadastra uma nova rota oficial com metas por eixo",
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/RotaMetaCriacao" } } }
            },
            responses: {
                201: commonResponses[201]("#/components/schemas/RotaMetaItem"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                500: commonResponses[500]()
            }
        }
    },
    "/rotas-metas/presets": {
        get: {
            tags: ["Rotas & Metas"],
            summary: "Lista os presets opcionais de tabelas de rotas/metas disponíveis para importação inicial",
            security: [{ bearerAuth: [] }],
            responses: {
                200: { description: "Lista de presets disponíveis." },
                401: commonResponses[401]()
            }
        }
    },
    "/rotas-metas/importar": {
        post: {
            tags: ["Rotas & Metas"],
            summary: "Importa rotas e metas em lote (JSON/CSV convertido) com registro em AuditLog",
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/RotaMetaImportacaoLote" } } }
            },
            responses: {
                201: { description: "Rotas importadas com sucesso." },
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403]()
            }
        }
    },
    "/rotas-metas/importar-preset": {
        post: {
            tags: ["Rotas & Metas"],
            summary: "Importa um preset opcional de rotas/metas para a empresa",
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/RotaMetaImportarPresetInput" } } }
            },
            responses: {
                201: { description: "Preset importado com sucesso." },
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403]()
            }
        }
    },
    "/rotas-metas/{id}": {
        get: {
            tags: ["Rotas & Metas"],
            summary: "Busca uma rota/meta pelo ID",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            responses: {
                200: commonResponses[200]("#/components/schemas/RotaMetaItem"),
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404]()
            }
        },
        patch: {
            tags: ["Rotas & Metas"],
            summary: "Atualiza uma rota/meta existente (não altera meta_snapshot congelada em viagens passadas)",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { $ref: "#/components/schemas/RotaMetaCriacao" } } }
            },
            responses: {
                200: commonResponses[200]("#/components/schemas/RotaMetaItem"),
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404]()
            }
        },
        delete: {
            tags: ["Rotas & Metas"],
            summary: "Remove uma rota/meta",
            security: [{ bearerAuth: [] }],
            parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
            responses: {
                200: { description: "Rota/Meta removida com sucesso." },
                400: commonResponses[400](),
                403: commonResponses[403](),
                404: commonResponses[404]()
            }
        }
    }
};

export default rotaMetaPaths;
