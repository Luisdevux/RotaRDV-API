// src/utils/validators/schemas/zod/SyncSchema.js

import { z } from 'zod';

const ViagemSyncSchema = z.object({
    _id: z.string().uuid(),
    is_deleted: z.boolean().optional().default(false),
}).passthrough();

const DespesaSyncSchema = z.object({
    _id: z.string().uuid(),
    viagem_id: z.string().uuid().optional(),
    is_deleted: z.boolean().optional().default(false),
}).passthrough();

const JornadaSyncSchema = z.object({
    _id: z.string().uuid(),
    data_referencia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    is_deleted: z.boolean().optional().default(false),
}).passthrough();

export const PontoGpsSyncSchema = z.object({
    _id: z.string().uuid(),
    viagem_id: z.string().uuid(),
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
    precisao: z.coerce.number().min(0).optional().nullable(),
    velocidade_kmh: z.coerce.number().min(0).optional().nullable(),
    altitude: z.coerce.number().optional().nullable(),
    heading: z.coerce.number().min(0).max(360).optional().nullable(),
    capturado_em: z.union([z.string().min(8), z.date()]),
});

export const SyncPayloadSchema = z.object({
    viagens: z.array(ViagemSyncSchema).max(1000).optional().default([]),
    despesas: z.array(DespesaSyncSchema).max(1000).optional().default([]),
    jornadas: z.array(JornadaSyncSchema).max(1000).optional().default([]),
    pontos_gps: z.array(PontoGpsSyncSchema).max(1000).optional().default([]),
});

export const SyncPullQuerySchema = z.object({
    updatedAfter: z.string().trim().optional(),
    limit: z.preprocess(
        (val) => (val === undefined || val === '' ? undefined : val),
        z.coerce.number().int().min(1, 'O parâmetro limit deve ser >= 1.').max(500, 'O parâmetro limit deve ser <= 500.').optional()
    ),
    cursor: z.string().trim().max(2048, 'Cursor de paginação excede o tamanho máximo.').optional(),
});
