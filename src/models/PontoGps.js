// src/models/PontoGps.js

import mongoose from 'mongoose';
import crypto from 'crypto';
import brazilianDatePlugin from '../utils/helpers/mongooseBrazilianDatePlugin.js';

const pontoGpsSchema = new mongoose.Schema({
    _id: {
        type: String,
        default: () => crypto.randomUUID(),
        required: true,
    },
    viagem_id: {
        type: String,
        ref: 'viagens',
        required: [true, 'O UUID da viagem é obrigatório para o ponto GPS.'],
        index: true,
    },
    usuario_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'usuarios',
        required: [true, 'O ID do motorista é obrigatório para o ponto GPS.'],
        index: true,
    },
    empresa_id: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'empresas',
        default: null,
        index: true,
    },
    latitude: {
        type: Number,
        required: true,
        min: -90,
        max: 90,
    },
    longitude: {
        type: Number,
        required: true,
        min: -180,
        max: 180,
    },
    precisao: {
        type: Number,
        default: null,
        min: 0,
    },
    velocidade_kmh: {
        type: Number,
        default: null,
        min: 0,
    },
    altitude: {
        type: Number,
        default: null,
    },
    heading: {
        type: Number,
        default: null,
        min: 0,
        max: 360,
    },
    capturado_em: {
        type: Date,
        required: [true, 'O timestamp de captura GPS é obrigatório.'],
        index: true,
    },
}, {
    timestamps: true,
    versionKey: false,
    collection: 'pontos_gps',
});

pontoGpsSchema.index({ viagem_id: 1, capturado_em: 1 });
pontoGpsSchema.index({ empresa_id: 1, capturado_em: -1 });
pontoGpsSchema.plugin(brazilianDatePlugin);

const PontoGps = mongoose.models.pontos_gps || mongoose.model('pontos_gps', pontoGpsSchema);

export default PontoGps;
