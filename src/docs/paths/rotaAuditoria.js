// src/docs/paths/rotaAuditoria.js

import commonResponses from '../schemas/swaggerCommonResponses.js';

const rotaAuditoriaPaths = {
    '/viagens/{id}/pontos-gps': {
        post: {
            tags: ['Telemetria & Auditoria GPS'],
            summary: 'Registra lote de coordenadas GPS da viagem (idempotente)',
            description: 'Recebe um lote de pontos GPS (até 100 KiB por requisição, com resposta HTTP 413 acima do teto) vinculados a uma viagem para auditoria automática de rotas.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'id',
                    in: 'path',
                    required: true,
                    schema: { type: 'string', format: 'uuid' },
                    description: 'UUID da viagem',
                },
            ],
            requestBody: {
                required: true,
                content: {
                    'application/json': {
                        schema: { $ref: '#/components/schemas/RegistrarPontosGpsRequest' },
                    },
                },
            },
            responses: {
                201: {
                    description: 'Pontos GPS registrados com sucesso',
                    content: {
                        'application/json': {
                            schema: {
                                type: 'object',
                                properties: {
                                    message: { type: 'string' },
                                    data: {
                                        type: 'object',
                                        properties: {
                                            pontosInseridos: { type: 'integer', example: 25 },
                                            totalRecebidos: { type: 'integer', example: 25 },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                413: { description: 'Payload excede o limite de 100 KiB por lote (header X-Sync-Max-Bytes)' },
                500: commonResponses[500](),
            },
        },
    },
    '/viagens/{id}/rastreamento': {
        get: {
            tags: ['Telemetria & Auditoria GPS'],
            summary: 'Obtém trilha GPS e relatório de auditoria automática da rota',
            description: 'Calcula distância geodésica via Haversine, detecta paradas prolongadas, excessos de velocidade, saltos anômalos de sinal, divergências entre odômetro/meta/GPS e verifica despesas geolocalizadas fora da rota.',
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: 'id',
                    in: 'path',
                    required: true,
                    schema: { type: 'string', format: 'uuid' },
                    description: 'UUID da viagem',
                },
            ],
            responses: {
                200: {
                    description: 'Relatório completo de auditoria de rota carregado',
                    content: {
                        'application/json': {
                            schema: { $ref: '#/components/schemas/AuditoriaRotaResponse' },
                        },
                    },
                },
                401: commonResponses[401](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                500: commonResponses[500](),
            },
        },
    },
};

export default rotaAuditoriaPaths;
