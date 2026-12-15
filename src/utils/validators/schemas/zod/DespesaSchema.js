// src/utils/validators/schemas/zod/DespesaSchema.js

import { z } from 'zod';
import { DateHelper, isValidChaveNfe, sanitizarChaveNfe } from '../../../helpers/index.js';

const localizacaoSchema = z.object({
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
    precisao: z.coerce.number().min(0).optional().nullable(),
}).optional().nullable();

const chaveNfeFieldSchema = z.preprocess(
    (val) => (typeof val === 'string' ? sanitizarChaveNfe(val) : val),
    z.string().refine((val) => !val || isValidChaveNfe(val), {
        message: 'Chave de acesso NF-e/NFC-e inválida (deve conter 44 dígitos válidos pelo Módulo 11).',
    })
).optional();

// Schema Base
const viagemIdSchema = z.string().refine(
    (val) => /^[0-9a-fA-F]{24}$/.test(val) || /^[0-9a-fA-F-]{36}$/.test(val),
    { message: "ID da viagem inválido (deve ser UUID ou ObjectId)." }
);

const baseDespesaSchema = z.object({
    viagem_id: viagemIdSchema,
    data: z.preprocess((arg) => {
        if (!arg) return arg;
        if (arg instanceof Date) return arg;
        if (typeof arg === 'string') {
            const parsed = DateHelper.parseFlexibleDate(arg);
            return parsed || arg;
        }
        return arg;
    }, z.date({
        required_error: "A data da despesa é obrigatória.",
        invalid_type_error: "Formato de data inválido. Use ISO (YYYY-MM-DD) ou formato BR (DD/MM/YYYY)."
    })).refine(data => data <= new Date(), {
        message: "A data da despesa não pode estar no futuro."
    }),
    local: z.string().optional(),
    numero_nota: z.string().trim().max(80).optional(),
    chave_nfe: chaveNfeFieldSchema,
    cnpj_fornecedor: z.string().trim().max(20).optional(),
    origem_leitura: z.enum(['MANUAL', 'QR_CODE', 'OCR']).optional().default('MANUAL'),
    localizacao: localizacaoSchema,
    descricao: z.string().optional(),
    foto_anexo: z.string().optional(),
    pago_pelo_motorista: z.boolean().optional().default(false)
});

// Schema Abastecimento
const abastecimentoSchema = baseDespesaSchema.extend({
    tipo: z.literal("ABASTECIMENTO"),
    litros: z.number().positive("Litros devem ser maiores que zero."),
    valor_litro: z.number().positive("Valor por litro deve ser maior que zero."),
    tipo_combustivel: z.enum(["DIESEL_S10", "DIESEL_S500", "GASOLINA", "ETANOL", "ARLA_32", "OUTRO"], {
        errorMap: () => ({ message: "Tipo de combustível inválido." })
    }),
    km_atual: z.number().positive("KM atual deve ser maior que zero."),
    tanque_cheio: z.boolean().optional().default(true),
    valor_total: z.number().positive("Valor total deve ser maior que zero.")
});

// Schema Alimentacao
const alimentacaoSchema = baseDespesaSchema.extend({
    tipo: z.literal("ALIMENTACAO"),
    tipo_refeicao: z.string().optional().default(""),
    valor_total: z.number().positive("Valor total deve ser maior que zero.")
});

// Schema Manutencao
const manutencaoSchema = baseDespesaSchema.extend({
    tipo: z.literal("MANUTENCAO"),
    oficina_nome: z.string().optional(),
    valor_total: z.number().positive("Valor total deve ser maior que zero.")
});

// Schema Pedagio
const pedagioSchema = baseDespesaSchema.extend({
    tipo: z.literal("PEDAGIO"),
    praca_nome: z.string().optional(),
    valor_total: z.number().positive("Valor total deve ser maior que zero.")
});

// Schema Outros
const outrosSchema = baseDespesaSchema.extend({
    tipo: z.literal("OUTROS"),
    valor_total: z.number().positive("Valor total deve ser maior que zero.")
});

// Discriminated Union principal
const DespesaSchema = z.discriminatedUnion("tipo", [
    abastecimentoSchema,
    alimentacaoSchema,
    manutencaoSchema,
    pedagioSchema,
    outrosSchema
]);

const DateUpdateFlexible = z.preprocess((arg) => {
    if (!arg) return arg;
    if (arg instanceof Date) return arg;
    if (typeof arg === 'string') {
        const parsed = DateHelper.parseFlexibleDate(arg);
        return parsed || arg;
    }
    return arg;
}, z.date({
    invalid_type_error: "Formato de data inválido. Use ISO (YYYY-MM-DD) ou formato BR (DD/MM/YYYY)."
})).refine(data => data <= new Date(Date.now() + 10 * 60 * 1000), {
    message: "A data da despesa não pode estar no futuro."
});

const DespesaUpdateSchema = z.object({
    valor_total: z.number().positive("Valor total deve ser maior que zero.").optional(),
    data: DateUpdateFlexible.optional(),
    local: z.string().optional(),
    numero_nota: z.string().trim().max(80).optional(),
    chave_nfe: chaveNfeFieldSchema,
    cnpj_fornecedor: z.string().trim().max(20).optional(),
    origem_leitura: z.enum(['MANUAL', 'QR_CODE', 'OCR']).optional(),
    localizacao: localizacaoSchema,
    descricao: z.string().optional(),
    litros: z.number().positive("Litros devem ser maiores que zero.").optional(),
    valor_litro: z.number().positive("Valor por litro deve ser maior que zero.").optional(),
    tipo_combustivel: z.enum(["DIESEL_S10", "DIESEL_S500", "GASOLINA", "ETANOL", "ARLA_32", "OUTRO"]).optional(),
    km_atual: z.number().positive("KM atual deve ser maior que zero.").optional(),
    tanque_cheio: z.boolean().optional(),
    tipo_refeicao: z.string().optional(),
    oficina_nome: z.string().optional(),
    praca_nome: z.string().optional(),
    pago_pelo_motorista: z.boolean().optional(),
    motivo_edicao: z.string().trim().max(500).optional(),
});

const DespesaAuditoriaSchema = z.object({
    status_auditoria: z.enum(["pendente", "aprovada", "reprovada"], {
        errorMap: () => ({ message: "Status de auditoria deve ser 'pendente', 'aprovada' ou 'reprovada'." })
    }),
    motivo_reprovacao: z.string().trim().max(500).optional().default(""),
}).refine((data) => {
    if (data.status_auditoria === 'reprovada') {
        return Boolean(data.motivo_reprovacao && data.motivo_reprovacao.trim().length >= 3);
    }
    return true;
}, {
    message: "Informe o motivo da reprovação (mínimo 3 caracteres).",
    path: ["motivo_reprovacao"],
});

const DespesaAuditoriaLoteSchema = z.object({
    ids: z.array(z.string().uuid('UUID de despesa inválido.')).min(1, 'Informe ao menos uma despesa.').max(200),
    status_auditoria: z.enum(["pendente", "aprovada", "reprovada"]),
    motivo_reprovacao: z.string().trim().max(500).optional().default(""),
}).refine((data) => {
    if (data.status_auditoria === 'reprovada') {
        return Boolean(data.motivo_reprovacao && data.motivo_reprovacao.trim().length >= 3);
    }
    return true;
}, {
    message: "Informe o motivo da reprovação (mínimo 3 caracteres).",
    path: ["motivo_reprovacao"],
});

export { DespesaSchema, DespesaUpdateSchema, DespesaAuditoriaSchema, DespesaAuditoriaLoteSchema };
