// src/utils/validators/schemas/zod/querys/DespesaQuerySchema.js

import { z } from 'zod';

export const DespesaIdSchema = z.string().uuid('UUID da despesa inválido.');

export const DespesaQuerySchema = z.object({
    todos: z
        .preprocess((val) => val === 'true' || val === true || val === '1' || val === 1, z.boolean())
        .optional(),
    empresa_id: z
        .string()
        .optional()
        .transform((val) => val?.trim()),
    incluir_filiais: z
        .preprocess((val) => val === 'true' || val === true || val === '1' || val === 1, z.boolean())
        .optional(),
    viagem_id: z
        .string()
        .optional()
        .transform((val) => val?.trim()),
    usuario_id: z
        .string()
        .optional()
        .transform((val) => val?.trim()),
    veiculo_id: z
        .string()
        .optional()
        .transform((val) => val?.trim()),
    tipo: z
        .enum(["ABASTECIMENTO", "ALIMENTACAO", "MANUTENCAO", "PEDAGIO", "OUTROS"])
        .optional(),
    tipo_combustivel: z
        .enum(["DIESEL_S10", "DIESEL_S500", "GASOLINA", "ETANOL", "ARLA_32", "OUTRO"])
        .optional(),
    status_auditoria: z
        .enum(["pendente", "aprovada", "reprovada"])
        .optional(),
    numero_nota: z
        .string()
        .optional()
        .transform((val) => val?.trim()),
    sem_comprovante: z
        .preprocess((val) => {
            if (val === 'true' || val === true || val === '1' || val === 1) return true;
            if (val === 'false' || val === false || val === '0' || val === 0) return false;
            return undefined;
        }, z.boolean().optional()),
    incluir_viagem: z
        .preprocess((val) => val === 'true' || val === true || val === '1' || val === 1, z.boolean())
        .optional(),
    busca: z
        .string()
        .optional()
        .transform((val) => val?.trim()),
    valor_min: z
        .preprocess((val) => (val !== undefined && val !== '' ? Number(val) : undefined), z.number().nonnegative().optional()),
    valor_max: z
        .preprocess((val) => (val !== undefined && val !== '' ? Number(val) : undefined), z.number().nonnegative().optional()),
    data_inicio: z
        .string()
        .optional()
        .refine((val) => !val || !isNaN(Date.parse(val)) || /^\d{2}\/\d{2}\/\d{4}/.test(val), {
            message: 'data_inicio deve ser uma data válida.',
        }),
    data_fim: z
        .string()
        .optional()
        .refine((val) => !val || !isNaN(Date.parse(val)) || /^\d{2}\/\d{2}\/\d{4}/.test(val), {
            message: 'data_fim deve ser uma data válida.',
        }),
    page: z
        .string()
        .optional()
        .transform((val) => (val ? parseInt(val, 10) : 1))
        .refine((val) => Number.isInteger(val) && val > 0, {
            message: 'Page deve ser um número inteiro maior que 0.',
        }),
    limite: z
        .string()
        .optional()
        .transform((val) => (val ? parseInt(val, 10) : 10))
        .refine((val) => Number.isInteger(val) && val >= 0 && val <= 1000, {
            message: 'Limite deve ser um número inteiro entre 0 e 1000.',
        }),
});
