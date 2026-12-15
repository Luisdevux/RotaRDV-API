// src/docs/schemas/rotaAuditoriaSchema.js

const rotaAuditoriaSchemas = {
    PontoGpsInput: {
        type: 'object',
        required: ['latitude', 'longitude', 'capturado_em'],
        properties: {
            _id: { type: 'string', format: 'uuid' },
            viagem_id: { type: 'string', format: 'uuid' },
            latitude: { type: 'number', minimum: -90, maximum: 90, example: -8.7619 },
            longitude: { type: 'number', minimum: -180, maximum: 180, example: -63.9039 },
            precisao: { type: 'number', nullable: true, example: 12.5 },
            velocidade_kmh: { type: 'number', nullable: true, example: 74.2 },
            altitude: { type: 'number', nullable: true, example: 85.0 },
            heading: { type: 'number', nullable: true, minimum: 0, maximum: 360, example: 142.0 },
            capturado_em: { type: 'string', format: 'date-time', example: '2026-12-10T10:15:00.000Z' },
        },
    },
    RegistrarPontosGpsRequest: {
        type: 'object',
        required: ['pontos'],
        properties: {
            pontos: {
                type: 'array',
                minItems: 1,
                maxItems: 1000,
                items: { $ref: '#/components/schemas/PontoGpsInput' },
            },
        },
    },
    AuditoriaRotaResponse: {
        type: 'object',
        properties: {
            status_auditoria_rota: { type: 'string', enum: ['CONFORME', 'ATENCAO', 'CRITICO', 'SEM_DADOS'] },
            total_pontos_brutos: { type: 'integer' },
            total_pontos_validos: { type: 'integer' },
            distancia_gps_km: { type: 'number', example: 218.4 },
            distancia_odometro_km: { type: 'number', nullable: true, example: 224.0 },
            distancia_meta_km: { type: 'number', nullable: true, example: 220.0 },
            divergencia_odometro_gps_km: { type: 'number', nullable: true, example: 5.6 },
            divergencia_odometro_gps_percentual: { type: 'number', nullable: true, example: 2.5 },
            velocidade_maxima_kmh: { type: 'number', example: 82.4 },
            velocidade_media_kmh: { type: 'number', example: 64.1 },
            duracao_rastreamento_minutos: { type: 'integer', example: 215 },
            paradas_detectadas: { type: 'array', items: { type: 'object' } },
            excessos_velocidade: { type: 'array', items: { type: 'object' } },
            despesas_geolocalizadas: { type: 'array', items: { type: 'object' } },
            alertas: { type: 'array', items: { type: 'object' } },
            pontos: { type: 'array', items: { $ref: '#/components/schemas/PontoGpsInput' } },
        },
    },
};

export default rotaAuditoriaSchemas;
