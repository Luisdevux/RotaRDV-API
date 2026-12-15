// src/utils/validators/schemas/zod/VeiculoSchema.js

import { z } from 'zod';

const baseVeiculoFields = {
    modelo: z.string()
        .nonempty('Campo modelo é obrigatório.')
        .min(2, 'Modelo deve ter pelo menos 2 caracteres.'),
    placa: z.string()
        .nonempty('Campo placa é obrigatório.')
        .regex(/^[A-Za-z]{3}-?\d[A-Za-z0-9]\d{2}$/, 'Placa deve seguir o formato ABC-1234 ou ABC1D23.'),
    numero_frota: z.string().trim().max(30).optional(),
    configuracao_eixos: z.string().trim().max(40).optional(),
    quantidade_eixos: z.coerce.number().int().min(2).max(20).nullable().optional(),
    capacidade_carga_m3: z.coerce.number().min(0).nullable().optional(),
    capacidade_carga_litros: z.coerce.number().min(0).nullable().optional(),
    capacidade_carga_kg: z.coerce.number().min(0).nullable().optional(),
    ultimo_local_abastecimento: z.string().trim().optional(),
    combustivel_preferencial: z.enum([
        'DIESEL_S10',
        'DIESEL_S500',
        'GASOLINA',
        'ETANOL',
        'ARLA_32',
        'OUTRO'
    ]).optional().default('DIESEL_S10'),
    status: z.enum(['ativo', 'inativo']).optional().default('ativo'),
    capacidade_tanque: z.number().optional(),
    capacidade_arla: z.number().nullable().optional(),
    ano_fabricacao: z.number().optional(),
    km_atual: z.coerce.number().min(0, 'O KM atual não pode ser negativo.').optional().default(0),
    km: z.coerce.number().optional(),
    quilometragem: z.coerce.number().optional(),
    empresa_id: z.string().optional(),
    reboque: z.object({
        modelo: z.string().optional(),
        placas: z.array(z.string()).optional(),
        ano_fabricacao: z.number().optional(),
    }).optional(),
};

const VeiculoSchema = z.object(baseVeiculoFields).transform((data) => {
    if (data.km_atual === 0 && (data.km !== undefined || data.quilometragem !== undefined)) {
        data.km_atual = data.km !== undefined ? data.km : data.quilometragem;
    }
    delete data.km;
    delete data.quilometragem;
    return data;
});

const VeiculoUpdateSchema = z.object(baseVeiculoFields).partial().transform((data) => {
    if (data.km !== undefined || data.quilometragem !== undefined) {
        if (data.km_atual === undefined || data.km_atual === 0) {
            data.km_atual = data.km !== undefined ? data.km : data.quilometragem;
        }
    }
    delete data.km;
    delete data.quilometragem;
    return data;
});

const VeiculoStatusUpdateSchema = z.object({
    status: z.enum(['ativo', 'inativo'], {
        errorMap: () => ({ message: "O status deve ser 'ativo' ou 'inativo'." })
    })
});

export { VeiculoSchema, VeiculoUpdateSchema, VeiculoStatusUpdateSchema };
