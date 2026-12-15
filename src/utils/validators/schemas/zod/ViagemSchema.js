// src/utils/validators/schemas/zod/ViagemSchema.js

import { z } from 'zod';
import objectIdSchema from './ObjectIdSchema.js';
import { DateHelper } from '../../../helpers/index.js';

const LocalSchema = z.object({
    local_nome: z.string().trim().optional().default(''),
    cidade: z.string().nonempty('A cidade é obrigatória.'),
    estado: z.string().nonempty('O estado é obrigatório.').length(2, 'O estado deve ser a sigla (ex: SP).'),
});

const PontoIntermediarioSchema = z.object({
    nome: z.string().trim().optional().default(''),
    cidade: z.string().trim().optional().default(''),
    estado: z.string().trim().max(2).optional().default(''),
}).nullable().optional();

const RegimeCargaSchema = z.enum(['C/C', 'V/C', 'V/V', 'CITY', '']).optional().default('');
const UnidadeCargaSchema = z.enum(['L', 'M3', 'KG', 'TON', '']).optional().default('');

const DateFlexible = z.preprocess((arg) => {
    if (!arg) return arg;
    if (arg instanceof Date) return arg;
    if (typeof arg === 'string') {
        const parsed = DateHelper.parseFlexibleDate(arg);
        return parsed || arg;
    }
    return arg;
}, z.date({
    required_error: 'A data é obrigatória.',
    invalid_type_error: 'Formato de data inválido. Use ISO (YYYY-MM-DD) ou formato BR (DD/MM/YYYY).',
}));

const TrechoViagemSchema = z.object({
    _id: z.string().uuid('UUID do trecho inválido.').optional(),
    data: DateFlexible.nullable().optional(),
    origem_nome: z.string().trim().optional().default(''),
    origem_cidade: z.string().trim().optional().default(''),
    origem_estado: z.string().trim().max(2).optional().default(''),
    destino_nome: z.string().trim().optional().default(''),
    destino_cidade: z.string().trim().optional().default(''),
    destino_estado: z.string().trim().max(2).optional().default(''),
    capacidade_utilizada: z.coerce.number().min(0).nullable().optional().default(null),
    unidade_carga: UnidadeCargaSchema,
    produto: z.string().trim().optional().default(''),
    numero_cte: z.string().trim().optional().default(''),
    observacao: z.string().trim().optional().default(''),
});

const MetaSnapshotSchema = z.object({
    meta_km_l: z.coerce.number().positive().nullable().optional(),
    km_padrao: z.coerce.number().min(0).nullable().optional(),
    litros_meta: z.coerce.number().min(0).nullable().optional(),
    origem_meta: z.enum(['ROTA_OFICIAL', 'REGRA_GERAL', 'MANUAL', '']).optional(),
    versao_tabela: z.string().optional(),
    codigo_eixo: z.string().optional(),
    regime_carga: z.string().optional(),
}).nullable().optional();

const StatusViagemSchema = z.preprocess(
    (val) => (val === 'concluida' ? 'concluída' : val),
    z.enum(['em_andamento', 'concluída', 'cancelada'])
);

const ViagemBaseSchema = z.object({
    _id: z.string().uuid('UUID inválido.').optional(),
    usuario_id: objectIdSchema,
    veiculo_id: objectIdSchema,
    empresa_id: objectIdSchema.optional(),
    origem: LocalSchema,
    ponto_intermediario: PontoIntermediarioSchema,
    destino: LocalSchema,
    regime_carga: RegimeCargaSchema,
    capacidade_utilizada: z.coerce.number().min(0, 'Capacidade utilizada não pode ser negativa.').nullable().optional().default(null),
    unidade_carga: UnidadeCargaSchema,
    local_km_anterior: z.string().trim().optional().default(''),
    trechos: z.array(TrechoViagemSchema).optional().default([]),
    rota_meta_id: objectIdSchema.nullable().optional().default(null),
    meta_snapshot: MetaSnapshotSchema,
    data_inicio: DateFlexible,
    data_fim: DateFlexible.nullable().optional().default(null),
    km_inicial: z.number().min(0, 'KM inicial não pode ser negativo.'),
    km_final: z.number().min(0, 'KM final não pode ser negativo.').nullable().optional().default(null),
    valor_adiantamento: z.coerce.number().min(0, 'Valor de adiantamento não pode ser negativo.').optional().default(0),
    descricao: z.string().optional().default(''),
    status: StatusViagemSchema.optional().default('em_andamento'),
});

const ViagemSchema = ViagemBaseSchema.refine((data) => {
    if (data.data_inicio && data.data_fim) {
        const inicio = new Date(data.data_inicio);
        const fim = new Date(data.data_fim);
        return fim >= inicio;
    }
    return true;
}, {
    message: "A data de fim não pode ser anterior à data de início.",
    path: ["data_fim"],
}).refine((data) => {
    // Se status for concluída, km_final é obrigatório
    if (data.status === 'concluída' && (data.km_final === null || data.km_final === undefined)) {
        return false;
    }
    return true;
}, {
    message: "O KM final é obrigatório para concluir a viagem.",
    path: ["km_final"],
}).refine((data) => {
    // Se km_final existir, deve ser >= km_inicial
    if (data.km_final !== null && data.km_final !== undefined) {
        return data.km_final >= data.km_inicial;
    }
    return true;
}, {
    message: "O KM final não pode ser menor que o KM inicial.",
    path: ["km_final"],
});

const ViagemUpdateBaseSchema = z.object({
    _id: z.string().uuid('UUID inválido.').optional(),
    usuario_id: objectIdSchema.optional(),
    veiculo_id: objectIdSchema.optional(),
    empresa_id: objectIdSchema.optional(),
    origem: LocalSchema.optional(),
    ponto_intermediario: PontoIntermediarioSchema,
    destino: LocalSchema.optional(),
    regime_carga: z.enum(['C/C', 'V/C', 'V/V', 'CITY', '']).optional(),
    capacidade_utilizada: z.coerce.number().min(0, 'Capacidade utilizada não pode ser negativa.').nullable().optional(),
    unidade_carga: z.enum(['L', 'M3', 'KG', 'TON', '']).optional(),
    local_km_anterior: z.string().trim().optional(),
    trechos: z.array(TrechoViagemSchema).optional(),
    rota_meta_id: objectIdSchema.nullable().optional(),
    meta_snapshot: MetaSnapshotSchema,
    data_inicio: DateFlexible.optional(),
    data_fim: DateFlexible.nullable().optional(),
    km_inicial: z.number().min(0, 'KM inicial não pode ser negativo.').optional(),
    km_final: z.number().min(0, 'KM final não pode ser negativo.').nullable().optional(),
    valor_adiantamento: z.coerce.number().min(0, 'Valor de adiantamento não pode ser negativo.').optional(),
    descricao: z.string().optional(),
    status: StatusViagemSchema.optional(),
});

const ViagemUpdateSchema = ViagemUpdateBaseSchema.refine((data) => {
    if (data.data_inicio && data.data_fim) {
        return new Date(data.data_fim) >= new Date(data.data_inicio);
    }
    return true;
}, {
    message: "A data de fim não pode ser anterior à data de início.",
    path: ["data_fim"],
}).refine((data) => {
    // Validação condicional para o update
    if (data.status === 'concluída' && (data.km_final === null || data.km_final === undefined)) {
        return false;
    }
    return true;
}, {
    message: "O KM final é obrigatório para concluir a viagem.",
    path: ["km_final"],
});

export { ViagemSchema, ViagemUpdateSchema };
