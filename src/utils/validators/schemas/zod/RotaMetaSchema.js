// src/utils/validators/schemas/zod/RotaMetaSchema.js

import { z } from 'zod';
import mongoose from 'mongoose';

const MetaPorEixoSchema = z.object({
    codigo_eixo: z
        .string({ required_error: 'codigo_eixo é obrigatório.' })
        .trim()
        .min(1, 'codigo_eixo não pode ser vazio.')
        .max(40)
        .transform((v) => v.toUpperCase()),
    meta_km_l: z
        .coerce
        .number({ invalid_type_error: 'meta_km_l deve ser numérico.' })
        .positive('meta_km_l deve ser maior que zero.')
        .max(50, 'meta_km_l excede o limite plausível.'),
    litros_meta: z
        .union([z.coerce.number().min(0), z.null()])
        .optional()
        .default(null),
});

const RotaMetaSchema = z.object({
    empresa_id: z
        .string()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), {
            message: 'empresa_id inválido.',
        }),
    origem_cidade: z
        .string({ required_error: 'Cidade de origem é obrigatória.' })
        .trim()
        .min(2, 'Cidade de origem deve ter ao menos 2 caracteres.')
        .max(120),
    origem_estado: z
        .string()
        .trim()
        .max(2)
        .optional()
        .default('')
        .transform((v) => v.toUpperCase()),
    origem_local: z.string().trim().max(120).optional().default(''),
    unidade_produtora: z.string().trim().max(120).optional().default(''),
    destino_cidade: z
        .string({ required_error: 'Cidade de destino é obrigatória.' })
        .trim()
        .min(2, 'Cidade de destino deve ter ao menos 2 caracteres.')
        .max(120),
    destino_estado: z
        .string()
        .trim()
        .max(2)
        .optional()
        .default('')
        .transform((v) => v.toUpperCase()),
    destino_local: z.string().trim().max(120).optional().default(''),
    regime_carga: z
        .enum(['C/C', 'V/C', 'V/V', 'CITY', 'OUTRO', ''])
        .optional()
        .default('C/C'),
    km_padrao: z
        .union([z.coerce.number().min(0).max(50000), z.null()])
        .optional()
        .default(null),
    metas_por_eixo: z
        .array(MetaPorEixoSchema)
        .min(1, 'Informe ao menos uma meta de consumo por configuração de eixo.'),
    versao_tabela: z.string().trim().max(60).optional().default('v1'),
    vigencia_inicio: z.union([z.string(), z.date()]).optional(),
    observacoes: z.string().trim().max(500).optional().default(''),
    status: z.enum(['ativo', 'inativo']).optional().default('ativo'),
});

const RotaMetaUpdateSchema = RotaMetaSchema.partial();

const RotaMetaImportSchema = z.object({
    empresa_id: z
        .string()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), {
            message: 'empresa_id inválido.',
        }),
    versao_tabela: z.string().trim().max(60).optional(),
    substituir_existentes: z.boolean().optional().default(false),
    rotas: z.array(RotaMetaSchema.omit({ empresa_id: true })).min(1, 'Envie ao menos uma rota para importar.').max(500),
});

const RotaMetaQuerySchema = z.object({
    empresa_id: z
        .string()
        .optional()
        .refine((v) => !v || mongoose.Types.ObjectId.isValid(v), { message: 'empresa_id inválido.' }),
    incluir_filiais: z
        .preprocess((v) => v === 'true' || v === true || v === '1' || v === 1, z.boolean())
        .optional()
        .default(false),
    status: z.enum(['ativo', 'inativo']).optional(),
    regime_carga: z.enum(['C/C', 'V/C', 'V/V', 'CITY', 'OUTRO', '']).optional(),
    codigo_eixo: z.string().trim().optional(),
    busca: z.string().trim().optional(),
    versao_tabela: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export {
    MetaPorEixoSchema,
    RotaMetaSchema,
    RotaMetaUpdateSchema,
    RotaMetaImportSchema,
    RotaMetaQuerySchema,
};
