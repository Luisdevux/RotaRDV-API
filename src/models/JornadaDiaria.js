// src/models/JornadaDiaria.js
// NÃO aplica mongooseBrazilianDatePlugin — preserva datas civis YYYY-MM-DD, horários HH:mm e timestamps UTC ISO completos.

import mongoose from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';
import crypto from 'crypto';

export const TIPOS_DIA_JORNADA = ['TRABALHO', 'FOLGA', 'ATESTADO', 'FERIAS', 'MANUTENCAO_BASE'];

export const CATEGORIAS_EVENTO_RDV = [
    'CARREGAMENTO',
    'DESCARREGAMENTO',
    'INTERVALO_DIRECAO',
    'ABASTECIMENTO',
    'AGUARDANDO_CARGA',
    'AGUARDANDO_CARREGAMENTO',
    'AGUARDANDO_DOCUMENTO',
    'POSTO_FISCAL',
    'TROCA_NOTA',
    'INTERRUPCAO_RODOVIA',
    'OUTROS',
];

const tempoEsperaSchema = new mongoose.Schema(
    {
        _id: { type: String, default: () => crypto.randomUUID() },
        hora_inicio: { type: String, required: true, trim: true },
        hora_termino: { type: String, default: '', trim: true },
        local: { type: String, default: '', trim: true },
        observacao: { type: String, default: '', trim: true },
    },
    { _id: false }
);

const eventoDiarioSchema = new mongoose.Schema(
    {
        _id: { type: String, default: () => crypto.randomUUID() },
        local: { type: String, default: '', trim: true },
        hora_inicio: { type: String, required: true, trim: true },
        hora_termino: { type: String, default: '', trim: true },
        categoria: {
            type: String,
            enum: CATEGORIAS_EVENTO_RDV,
            required: true,
        },
        motivo: { type: String, default: '', trim: true },
        despesa_id: { type: String, default: null },
    },
    { _id: false }
);

const ocorrenciaRdvSchema = new mongoose.Schema(
    {
        _id: { type: String, default: () => crypto.randomUUID() },
        local: { type: String, default: '', trim: true },
        data_hora: { type: Date, default: Date.now },
        descricao: { type: String, required: true, trim: true },
        autorizado_por: { type: String, default: '', trim: true },
        assinatura_autorizador_url: { type: String, default: '', trim: true },
    },
    { _id: false }
);

class JornadaDiaria {
    constructor() {
        const schema = new mongoose.Schema(
            {
                _id: {
                    type: String,
                    default: () => crypto.randomUUID(),
                },
                empresa_id: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'empresas',
                    default: null,
                    index: true,
                },
                usuario_id: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'usuarios',
                    required: true,
                    index: true,
                },
                veiculo_id: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'veiculos',
                    default: null,
                },
                veiculo_snapshot: {
                    placa: { type: String, default: '' },
                    modelo: { type: String, default: '' },
                    numero_frota: { type: String, default: '' },
                    configuracao_eixos: { type: String, default: '' },
                    capacidade_carga_m3: { type: Number, default: null },
                },
                viagem_id: {
                    type: String,
                    ref: 'viagens',
                    default: null,
                },
                data_referencia: {
                    type: String,
                    required: true,
                    match: /^\d{4}-\d{2}-\d{2}$/,
                },
                ciclo_referencia: {
                    type: String,
                    required: true,
                    match: /^\d{4}-\d{2}$/,
                    index: true,
                },
                tipo_dia: {
                    type: String,
                    enum: TIPOS_DIA_JORNADA,
                    default: 'TRABALHO',
                },
                cidade_folga: {
                    type: String,
                    default: '',
                    trim: true,
                },
                inicio_jornada: {
                    local: { type: String, default: '', trim: true },
                    hora: { type: String, default: '', trim: true },
                    km: { type: Number, default: null, min: 0 },
                },
                refeicao: {
                    hora_inicio: { type: String, default: '', trim: true },
                    hora_termino: { type: String, default: '', trim: true },
                },
                pernoite: {
                    local: { type: String, default: '', trim: true },
                    hora_inicio: { type: String, default: '', trim: true },
                    km: { type: Number, default: null, min: 0 },
                },
                tempo_espera: {
                    type: [tempoEsperaSchema],
                    default: [],
                },
                eventos: {
                    type: [eventoDiarioSchema],
                    default: [],
                },
                ocorrencias: {
                    type: [ocorrenciaRdvSchema],
                    default: [],
                },
                observacoes: {
                    type: String,
                    default: '',
                    trim: true,
                },
                fechamento_rdv_id: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'fechamentos_rdv',
                    default: null,
                    index: true,
                },
            },
            {
                timestamps: true,
                versionKey: false,
            }
        );

        schema.index({ usuario_id: 1, data_referencia: 1 }, { unique: true });
        schema.index({ empresa_id: 1, ciclo_referencia: 1, data_referencia: 1 });
        schema.plugin(mongoosePaginate);

        this.model = mongoose.models.jornadas_diarias || mongoose.model('jornadas_diarias', schema);
    }
}

export default new JornadaDiaria().model;
