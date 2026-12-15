// src/docs/paths/sync.js

import commonResponses from "../schemas/swaggerCommonResponses.js";

const syncRoutes = {
    "/sync/push": {
        post: {
            tags: ["Sincronização"],
            summary: "Sincroniza dados locais em lotes com a nuvem (Push — limite 100 KiB)",
            description: `
            + Caso de uso: Envio de Dados Offline em Lotes (Push Sync)

            + Função de Negócio:
                - Recebe viagens, despesas (incluindo chave NF-e/OCR/QR Code e carimbo GPS), jornadas RDV e pontos GPS de auditoria de rota criados/editados/deletados offline.
                - Consolida (upsert/delete) os dados no MongoDB de forma idempotente por UUID.

            + Regras de Negócio:
                - Controle de Payload (HTTP 413): Cada lote respeita o teto de 100 KiB (configurável via SYNC_PUSH_MAX_BYTES, retornado no header X-Sync-Max-Bytes). Acima disso a API retorna HTTP 413 Payload Too Large para que o cliente fatie automaticamente o lote.
                - Anti-fraude: Bloqueia spoofing de status_auditoria e meta_snapshot, valida Módulo 11 de chave_nfe e impede lançamento duplicado do mesmo cupom fiscal na empresa.
                - Imutabilidade: Viagens só aceitam campos de fechamento após criação; despesas usam $setOnInsert; ciclos RDV assinados rejeitam novas edições.

            + Resultado Esperado:
                - HTTP 200 OK com contadores de upsert/delete e lista de eventuais itens rejeitados.
        `,
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: { $ref: "#/components/schemas/SyncPushPayload" }
                    }
                }
            },
            responses: {
                200: {
                    description: "Sincronização concluída com sucesso",
                    headers: {
                        "X-Sync-Max-Bytes": {
                            schema: { type: "integer", example: 102400 },
                            description: "Limite máximo em bytes aceito por lote no endpoint de Push."
                        }
                    },
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                properties: {
                                    message: { type: "string", example: "Sincronização Push concluída com sucesso!" },
                                    data: {
                                        type: "object",
                                        properties: {
                                            viagensUpserted: { type: "integer", example: 1 },
                                            viagensDeleted: { type: "integer", example: 0 },
                                            despesasUpserted: { type: "integer", example: 2 },
                                            despesasDeleted: { type: "integer", example: 0 },
                                            jornadasUpserted: { type: "integer", example: 1 },
                                            jornadasDeleted: { type: "integer", example: 0 },
                                            pontosGpsUpserted: { type: "integer", example: 42 },
                                            rejeitados: { type: "array", items: { type: "object" } }
                                        }
                                    }
                                }
                            }
                        }
                    }
                },
                400: commonResponses[400](),
                401: commonResponses[401](),
                413: {
                    description: "Payload acima de 100 KiB — cliente deve dividir o lote e reenviar",
                    headers: {
                        "X-Sync-Max-Bytes": {
                            schema: { type: "integer", example: 102400 }
                        }
                    }
                },
                500: commonResponses[500]()
            }
        }
    },
    "/sync/pull": {
        get: {
            tags: ["Sincronização"],
            summary: "Busca dados da nuvem com Delta Sync e Paginação por Cursor (Pull)",
            description: `
            + Caso de uso: Recebimento Incremental e Paginado de Dados (Pull Sync)

            + Regras de Negócio:
                - Sincronização Delta: Filtra registros modificados após updatedAfter.
                - Paginação por Cursor (Keyset): Utiliza ordenação estável { updatedAt: 1, _id: 1 } com limit (1..500, padrão 200) e cursor base64url opaco, retornando pagination.has_more e pagination.next_cursor.
                - Metadados estáticos (veiculo, veiculos_disponiveis, configuracoes_empresa, rotas_metas, fechamentos_rdv e IDs ativos de reconciliação) são enviados apenas na 1ª página para economizar banda móvel.
                - server_time autoritativo evita perda de registros causada por clock skew no dispositivo.
        `,
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: "updatedAfter",
                    in: "query",
                    schema: { type: "string", example: "2026-12-01T00:00:00.000Z" },
                    description: "Retornar apenas registros criados/atualizados após esta data (ISO-8601 ou DD/MM/YYYY)."
                },
                {
                    name: "limit",
                    in: "query",
                    schema: { type: "integer", minimum: 1, maximum: 500, default: 200 },
                    description: "Tamanho máximo da página por entidade (viagens, despesas, jornadas)."
                },
                {
                    name: "cursor",
                    in: "query",
                    schema: { type: "string" },
                    description: "Cursor opaco retornado em pagination.next_cursor na página anterior."
                }
            ],
            responses: {
                200: {
                    description: "Página de dados obtida com sucesso",
                    content: {
                        "application/json": {
                            schema: { $ref: "#/components/schemas/SyncPullResponse" }
                        }
                    }
                },
                400: commonResponses[400](),
                401: commonResponses[401](),
                500: commonResponses[500]()
            }
        }
    }
};

export default syncRoutes;
