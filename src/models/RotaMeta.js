// src/models/RotaMeta.js

import mongoose from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';

const metaPorEixoSchema = new mongoose.Schema(
    {
        codigo_eixo: {
            type: String,
            required: true,
            trim: true,
            uppercase: true,
        },
        meta_km_l: {
            type: Number,
            required: true,
            min: 0.1,
            max: 50,
        },
        litros_meta: {
            type: Number,
            default: null,
            min: 0,
        },
    },
    { _id: false }
);

class RotaMeta {
    constructor() {
        const schema = new mongoose.Schema(
            {
                empresa_id: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'empresas',
                    required: true,
                    index: true,
                },
                origem_cidade: {
                    type: String,
                    required: true,
                    trim: true,
                },
                origem_estado: {
                    type: String,
                    default: '',
                    trim: true,
                    uppercase: true,
                },
                origem_local: {
                    type: String,
                    default: '',
                    trim: true,
                },
                unidade_produtora: {
                    type: String,
                    default: '',
                    trim: true,
                },
                destino_cidade: {
                    type: String,
                    required: true,
                    trim: true,
                },
                destino_estado: {
                    type: String,
                    default: '',
                    trim: true,
                    uppercase: true,
                },
                destino_local: {
                    type: String,
                    default: '',
                    trim: true,
                },
                regime_carga: {
                    type: String,
                    enum: ['C/C', 'V/C', 'V/V', 'CITY', 'OUTRO', ''],
                    default: 'C/C',
                },
                km_padrao: {
                    type: Number,
                    default: null,
                    min: 0,
                },
                metas_por_eixo: {
                    type: [metaPorEixoSchema],
                    default: [],
                },
                versao_tabela: {
                    type: String,
                    default: 'v1',
                    trim: true,
                },
                vigencia_inicio: {
                    type: Date,
                    default: Date.now,
                },
                observacoes: {
                    type: String,
                    default: '',
                    trim: true,
                },
                status: {
                    type: String,
                    enum: ['ativo', 'inativo'],
                    default: 'ativo',
                    index: true,
                },
            },
            {
                timestamps: true,
                versionKey: false,
            }
        );

        schema.index({ empresa_id: 1, status: 1, origem_cidade: 1, destino_cidade: 1 });
        schema.plugin(mongoosePaginate);

        this.model = mongoose.models.rotas_metas || mongoose.model('rotas_metas', schema);
    }
}

export default new RotaMeta().model;
