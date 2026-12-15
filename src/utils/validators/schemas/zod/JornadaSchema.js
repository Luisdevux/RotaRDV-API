// src/utils/validators/schemas/zod/JornadaSchema.js

import { z } from 'zod';
import mongoose from 'mongoose';
import { TIPOS_DIA_JORNADA, CATEGORIAS_EVENTO_RDV } from '../../../../models/JornadaDiaria.js';

const HHmmSchema = z
    .string()
    .trim()
    .refine((v) => v === '' || /^([01]\d|2[0-3]):([0-5]\d)$/.test(v), {
        message: 'Horário deve estar no formato HH:mm (00:00 a 23:59).',
    });

const TempoEsperaSchema = z.object({
    _id: z.string().trim().optional(),
    hora_inicio: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'hora_inicio deve estar no formato HH:mm.'),
    hora_termino: HHmmSchema.optional().default(''),
    local: z.string().trim().max(150).optional().default(''),
    observacao: z.string().trim().max(300).optional().default(''),
});

const EventoDiarioSchema = z.object({
    _id: z.string().trim().optional(),
    local: z.string().trim().max(150).optional().default(''),
    hora_inicio: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'hora_inicio deve estar no formato HH:mm.'),
    hora_termino: HHmmSchema.optional().default(''),
    categoria: z.enum(CATEGORIAS_EVENTO_RDV),
    motivo: z.string().trim().max(300).optional().default(''),
    despesa_id: z.string().trim().nullable().optional().default(null),
});

const OcorrenciaRdvSchema = z.object({
    _id: z.string().trim().optional(),
    local: z.string().trim().max(150).optional().default(''),
    data_hora: z.union([z.string(), z.date()]).optional(),
    descricao: z.string().trim().min(2, 'Descreva a ocorrência.').max(600),
    autorizado_por: z.string().trim().max(150).optional().default(''),
    assinatura_autorizador_url: z.string().trim().max(500).optional().default(''),
});

const JornadaDiariaUpsertSchema = z.object({
    _id: z.string().trim().optional(),
    usuario_id: z
        .string()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), { message: 'usuario_id inválido.' }),
    veiculo_id: z
        .string()
        .nullable()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), { message: 'veiculo_id inválido.' }),
    viagem_id: z.string().trim().nullable().optional(),
    data_referencia: z
        .string({ required_error: 'data_referencia (YYYY-MM-DD) é obrigatória.' })
        .trim()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'data_referencia deve estar no formato YYYY-MM-DD.'),
    tipo_dia: z.enum(TIPOS_DIA_JORNADA).optional().default('TRABALHO'),
    cidade_folga: z.string().trim().max(120).optional().default(''),
    inicio_jornada: z
        .object({
            local: z.string().trim().max(150).optional().default(''),
            hora: HHmmSchema.optional().default(''),
            km: z.union([z.coerce.number().min(0).max(10000000), z.null()]).optional().default(null),
        })
        .optional()
        .default({ local: '', hora: '', km: null }),
    refeicao: z
        .object({
            hora_inicio: HHmmSchema.optional().default(''),
            hora_termino: HHmmSchema.optional().default(''),
        })
        .optional()
        .default({ hora_inicio: '', hora_termino: '' }),
    pernoite: z
        .object({
            local: z.string().trim().max(150).optional().default(''),
            hora_inicio: HHmmSchema.optional().default(''),
            km: z.union([z.coerce.number().min(0).max(10000000), z.null()]).optional().default(null),
        })
        .optional()
        .default({ local: '', hora_inicio: '', km: null }),
    tempo_espera: z.array(TempoEsperaSchema).optional(),
    eventos: z.array(EventoDiarioSchema).optional(),
    ocorrencias: z.array(OcorrenciaRdvSchema).optional(),
    observacoes: z.string().trim().max(1000).optional(),
});

const JornadaUpdateSchema = JornadaDiariaUpsertSchema.partial();

const AssinarMotoristaRdvSchema = z.object({
    ciclo_referencia: z
        .string({ required_error: 'ciclo_referencia (YYYY-MM) é obrigatório.' })
        .trim()
        .regex(/^\d{4}-\d{2}$/, 'ciclo_referencia deve estar no formato YYYY-MM.'),
    assinatura_base64: z
        .string({ required_error: 'A imagem da assinatura manuscrita é obrigatória.' })
        .min(30, 'Assinatura inválida ou vazia.'),
    termo_aceite: z.literal(true, {
        errorMap: () => ({ message: 'É obrigatório confirmar a declaração de veracidade das informações.' }),
    }),
    senha_confirmacao: z.string().optional(),
});

const AssinarEmpresaRdvSchema = z.object({
    assinatura_base64: z
        .string({ required_error: 'A imagem da assinatura da empresa/digitador é obrigatória.' })
        .min(30, 'Assinatura inválida ou vazia.'),
});

const RetificarRdvSchema = z.object({
    motivo_retificacao: z
        .string({ required_error: 'Informe o motivo formal da retificação.' })
        .trim()
        .min(5, 'O motivo da retificação deve ter ao menos 5 caracteres.')
        .max(500),
});

export {
    JornadaDiariaUpsertSchema,
    JornadaUpdateSchema,
    EventoDiarioSchema,
    OcorrenciaRdvSchema,
    AssinarMotoristaRdvSchema,
    AssinarEmpresaRdvSchema,
    RetificarRdvSchema,
};
