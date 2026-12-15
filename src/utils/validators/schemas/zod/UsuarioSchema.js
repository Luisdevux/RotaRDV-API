// src/utils/validators/schemas/zod/UsuarioSchema.js

import { z } from 'zod';
import objectIdSchema from './ObjectIdSchema.js';

const senhaRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;
const cpfRegex = /^\d{11}$/;

const usuarioBaseFields = {
    nome: z
        .string()
        .nonempty('Campo nome é obrigatório.')
        .min(2, 'Nome deve ter pelo menos 2 caracteres.'),
    email: z
        .string()
        .email('Formato de email inválido.')
        .nonempty('Campo email é obrigatório.'),
    senha: z
        .string()
        .min(8, 'A senha deve ter pelo menos 8 caracteres.')
        .refine((senha) => {
            if (!senha) return true;
            return senhaRegex.test(senha);
        }, {
            message: 'A senha deve conter pelo menos 1 letra maiúscula, 1 letra minúscula, 1 número, 1 caractere especial e no mínimo 8 caracteres.',
        })
        .optional(),
    cpf: z
        .string()
        .nonempty('Campo CPF é obrigatório.')
        .refine((val) => {
            const cleaned = val.replace(/\D/g, '');
            return cpfRegex.test(cleaned);
        }, {
            message: 'CPF deve conter exatamente 11 dígitos numéricos.',
        }),
    cnh: z
        .string()
        .refine((val) => {
            if (!val) return true;
            const cleaned = val.replace(/\D/g, '');
            return /^\d{11}$/.test(cleaned);
        }, {
            message: 'CNH deve conter exatamente 11 dígitos numéricos.',
        })
        .optional()
        .nullable(),
    rg: z.string().trim().optional(),
    matricula: z.string().trim().optional(),
    telefone: z.string().optional(),
    status: z.enum(['ativo', 'inativo']).optional(),
    isAdmin: z.boolean().optional(),
    role: z.enum(['superAdmin', 'admin', 'gestor', 'motorista']).optional(),
    foto_perfil: z
        .string()
        .refine((val) => val === '' || /\.(jpg|jpeg|png|svg)$/i.test(val), {
            message: 'Deve ser um link de imagem com extensão válida (jpg, png, etc).',
        })
        .optional(),
    empresa_id: objectIdSchema.optional(),
    empresa: z
        .object({
          nome: z.string().optional(),
          cargo: z.string().optional(),
    }).optional(),
    veiculo_id: objectIdSchema.nullable().optional(),
    veiculos_autorizados: z.array(objectIdSchema).optional(),
    googleId: z.string().optional(),
    authProvider: z.enum(['local', 'google']).optional(),
};

const UsuarioBaseSchema = z.object(usuarioBaseFields);

// Criação: aplica defaults de role 'motorista' e authProvider 'local'
const UsuarioSchema = UsuarioBaseSchema.extend({
    role: z.enum(['superAdmin', 'admin', 'gestor', 'motorista']).optional().default('motorista'),
    authProvider: z.enum(['local', 'google']).default('local'),
});

const UsuarioUpdateSchema = UsuarioBaseSchema.partial();

const UsuarioStatusUpdateSchema = z.object({
    status: z.enum(['ativo', 'inativo'], {
        errorMap: () => ({ message: "O status deve ser 'ativo' ou 'inativo'." })
    })
});

export { UsuarioSchema, UsuarioUpdateSchema, UsuarioStatusUpdateSchema };
