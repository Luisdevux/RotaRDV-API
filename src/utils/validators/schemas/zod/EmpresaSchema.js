// src/utils/validators/schemas/zod/EmpresaSchema.js

import { z } from 'zod';
import objectIdSchema from './ObjectIdSchema.js';
import { cpf as cpfValidator } from 'cpf-cnpj-validator';
import ValidationHelper from '../../../helpers/ValidationHelper.js';

const cepRegex = /^\d{5}-?\d{3}$/;
const cnpjRegex = /^[0-9A-Za-z]{2}\.?[0-9A-Za-z]{3}\.?[0-9A-Za-z]{3}\/?[0-9A-Za-z]{4}-?\d{2}$/;
const senhaRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/;

const EnderecoSchema = z.object({
    cep: z.string().optional().refine((val) => !val || cepRegex.test(val), {
        message: 'CEP inválido. Utilize o formato 00000-000 ou 00000000.',
    }),
    logradouro: z.string().optional(),
    numero: z.string().optional(),
    complemento: z.string().optional(),
    bairro: z.string().optional(),
    cidade: z.string().optional(),
    estado: z.string().optional().refine((val) => !val || val.length === 2, {
        message: 'O estado deve conter a sigla de 2 letras (ex: RO, MT).',
    }),
}).optional();

const ConfiguracaoEixoSchema = z.object({
    codigo: z.string().trim().min(1, 'Código da configuração de eixo é obrigatório.'),
    label: z.string().trim().min(1, 'Rótulo da configuração de eixo é obrigatório.'),
    eixos: z.coerce.number().int().min(2, 'Mínimo de 2 eixos.').max(20, 'Máximo de 20 eixos.'),
});

const MetaGeralRegimeSchema = z.object({
    codigo_eixo: z.string().trim().min(1, 'Código de eixo é obrigatório.'),
    regime_carga: z.enum(['C/C', 'V/C', 'V/V', 'CITY']),
    meta_km_l: z.coerce.number().positive('A meta km/L deve ser maior que zero.'),
});

const ConfiguracoesEmpresaSchema = z.object({
    timezone: z.string().trim().min(3).optional(),
    rdv: z.object({
        dia_inicio_ciclo: z.coerce.number().int().min(1).max(28).optional(),
        refeicao_minima_minutos: z.coerce.number().int().min(15).max(240).optional(),
        interjornada_minima_minutos: z.coerce.number().int().min(300).max(1440).optional(),
        max_direcao_continua_minutos: z.coerce.number().int().min(60).max(600).optional(),
        intervalo_direcao_minutos: z.coerce.number().int().min(5).max(120).optional(),
        intervalo_curto_apos_minutos: z.coerce.number().int().min(30).max(360).optional(),
        intervalo_curto_minutos: z.coerce.number().int().min(5).max(60).optional(),
        max_dias_sem_folga: z.coerce.number().int().min(1).max(30).optional(),
        velocidade_pista_seca_kmh: z.coerce.number().int().min(30).max(120).optional(),
        velocidade_pista_molhada_kmh: z.coerce.number().int().min(20).max(100).optional(),
        telefone_emergencia: z.string().trim().optional(),
        setor_emissor: z.string().trim().optional(),
        revisao_documento: z.string().trim().optional(),
    }).optional(),
    combustivel: z.object({
        tolerancia_bomba_reais: z.coerce.number().min(0).max(50).optional(),
        casas_decimais_valor_litro: z.coerce.number().int().min(2).max(4).optional(),
        exigir_numero_nota_abastecimento: z.boolean().optional(),
        exigir_comprovante_abastecimento: z.boolean().optional(),
        permitir_motorista_trocar_veiculo: z.boolean().optional(),
        configuracoes_eixos: z.array(ConfiguracaoEixoSchema).optional(),
        metas_gerais_por_regime: z.array(MetaGeralRegimeSchema).optional(),
    }).optional(),
    rastreamento: z.object({
        ativo: z.boolean().optional(),
        intervalo_segundos: z.coerce.number().int().min(15).max(600).optional(),
        distancia_minima_metros: z.coerce.number().int().min(50).max(5000).optional(),
        precisao_maxima_metros: z.coerce.number().int().min(10).max(500).optional(),
        tolerancia_desvio_km_percentual: z.coerce.number().min(1).max(100).optional(),
        velocidade_alerta_kmh: z.coerce.number().min(30).max(140).optional(),
        tempo_minimo_parada_minutos: z.coerce.number().int().min(5).max(180).optional(),
    }).optional(),
}).optional();

const EmpresaSchema = z.object({
    nome_empresa: z
        .string()
        .nonempty('Nome da empresa é obrigatório.')
        .min(2, 'Nome da empresa deve ter pelo menos 2 caracteres.'),
    cnpj: z
        .string()
        .nonempty('CNPJ é obrigatório.')
        .refine((val) => cnpjRegex.test(val), {
            message: 'Formato de CNPJ inválido.',
        })
        .refine((val) => ValidationHelper.isValidCnpj(val), {
            message: 'CNPJ inválido.',
        }),
    inscricao_estadual: z.string().trim().optional(),
    email: z
        .string()
        .email('Formato de email corporativo inválido.')
        .nonempty('Email corporativo é obrigatório.'),
    telefone: z.string().optional(),
    endereco: EnderecoSchema,
    status: z.enum(['ativo', 'inativo']).optional(),
    foto_logo: z
        .string()
        .refine((val) => !val || val === '' || /\.(jpg|jpeg|png|svg|webp)$/i.test(val) || /^https?:\/\//i.test(val), {
            message: 'Deve ser um link de imagem válido.',
        })
        .optional(),
    admin_id: objectIdSchema.optional(),
    herdar_configuracoes_matriz: z.boolean().optional(),
    configuracoes: ConfiguracoesEmpresaSchema,
});

const EmpresaUpdateSchema = EmpresaSchema.partial();

const EmpresaStatusUpdateSchema = z.object({
    status: z.enum(['ativo', 'inativo'], {
        errorMap: () => ({ message: "O status deve ser 'ativo' ou 'inativo'." })
    })
});

const CadastrarMotoristaEmpresaSchema = z.object({
    nome: z
        .string()
        .nonempty('Nome do motorista é obrigatório.')
        .min(2, 'Nome deve ter pelo menos 2 caracteres.'),
    email: z
        .string()
        .email('Email do motorista inválido.')
        .nonempty('Email é obrigatório.'),
    cpf: z
        .string()
        .nonempty('CPF do motorista é obrigatório.')
        .refine((val) => {
            const cleaned = val.replace(/\D/g, '');
            return cleaned.length === 11 && cpfValidator.isValid(cleaned);
        }, {
            message: 'CPF inválido.',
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
    cargo: z.string().optional().default('Motorista'),
    veiculo_id: objectIdSchema.optional(),
    veiculos_autorizados: z.array(objectIdSchema).optional(),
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
});

const VincularMotoristaSchema = z.object({
    usuario_id: objectIdSchema.optional(),
    email: z.string().email('Email inválido.').optional(),
    cpf: z.string().optional(),
    cargo: z.string().optional().default('Motorista'),
    veiculo_id: objectIdSchema.optional(),
}).refine((data) => data.usuario_id || data.email || data.cpf, {
    message: 'Informe o usuario_id, email ou CPF do motorista a ser vinculado.',
    path: ['usuario_id'],
});

const VincularVeiculoSchema = z.object({
    veiculo_id: objectIdSchema,
});

const AdminResponsavelSchema = z.object({
    nome: z
        .string()
        .nonempty('Nome do administrador é obrigatório.')
        .min(2, 'Nome deve ter pelo menos 2 caracteres.'),
    email: z
        .string()
        .email('Email do administrador inválido.')
        .nonempty('Email do administrador é obrigatório.'),
    senha: z
        .string()
        .min(8, 'A senha deve ter pelo menos 8 caracteres.')
        .refine((senha) => !senha || senhaRegex.test(senha), {
            message: 'A senha deve conter pelo menos 1 letra maiúscula, 1 letra minúscula, 1 número, 1 caractere especial e no mínimo 8 caracteres.',
        }),
    cpf: z
        .string()
        .optional()
        .refine((val) => !val || ValidationHelper.isValidCpf(val), {
            message: 'CPF inválido.',
        }),
    telefone: z.string().optional(),
});

const SignupEmpresaSchema = z.object({
    nome_empresa: z
        .string()
        .nonempty('Nome da empresa é obrigatório.')
        .min(2, 'Nome da empresa deve ter pelo menos 2 caracteres.'),
    cnpj: z
        .string()
        .nonempty('CNPJ é obrigatório.')
        .refine((val) => ValidationHelper.isValidCnpj(val), {
            message: 'CNPJ inválido.',
        }),
    email_empresa: z
        .string()
        .email('Formato de email corporativo inválido.')
        .nonempty('Email corporativo é obrigatório.'),
    telefone_empresa: z.string().optional(),
    endereco: EnderecoSchema,
    admin: AdminResponsavelSchema,
});

const CadastrarFilialSchema = z.object({
    matriz_id: objectIdSchema.optional().nullable(),
    nome_empresa: z
        .string()
        .nonempty('Nome da filial é obrigatório.')
        .min(2, 'Nome da filial deve ter pelo menos 2 caracteres.'),
    cnpj: z
        .string()
        .nonempty('CNPJ é obrigatório.')
        .refine((val) => ValidationHelper.isValidCnpj(val), {
            message: 'CNPJ inválido.',
        }),
    email: z
        .string()
        .email('Formato de email institucional inválido.')
        .optional(),
    email_empresa: z
        .string()
        .email('Formato de email institucional inválido.')
        .optional(),
    telefone: z.string().optional(),
    telefone_empresa: z.string().optional(),
    endereco: EnderecoSchema,
    foto_logo: z
        .string()
        .refine((val) => !val || val === '' || /\.(jpg|jpeg|png|svg|webp)$/i.test(val) || /^https?:\/\//i.test(val), {
            message: 'Deve ser um link de imagem válido.',
        })
        .optional(),
}).refine((data) => data.email || data.email_empresa, {
    message: 'Email institucional da filial é obrigatório.',
    path: ['email'],
});

export {
    EmpresaSchema,
    EmpresaUpdateSchema,
    EmpresaStatusUpdateSchema,
    CadastrarMotoristaEmpresaSchema,
    VincularMotoristaSchema,
    VincularVeiculoSchema,
    SignupEmpresaSchema,
    CadastrarFilialSchema,
};

