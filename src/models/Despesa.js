// src/models/Despesa.js

import mongoose from "mongoose";
import mongoosePaginate from "mongoose-paginate-v2";
import crypto from "crypto";
import brazilianDatePlugin from "../utils/helpers/mongooseBrazilianDatePlugin.js";

const despesaSchema = new mongoose.Schema({
    _id: {
        type: String,
        default: () => crypto.randomUUID(),
        required: [true, "O UUID da despesa é obrigatório para sincronização offline!"]
    },
    viagem_id: {
        type: String,
        ref: "viagens",
        required: [true, "O UUID da viagem é obrigatório!"]
    },
    tipo: {
        type: String,
        required: [true, "O tipo da despesa é obrigatório!"],
        enum: ["ABASTECIMENTO", "ALIMENTACAO", "MANUTENCAO", "PEDAGIO", "OUTROS"]
    },
    valor_total: {
        type: Number,
        required: [true, "O valor da despesa é obrigatório!"]
    },
    data: {
        type: Date,
        required: [true, "A data da despesa é obrigatória!"]
    },
    local: {
        type: String,
        default: ""
    },
    numero_nota: {
        type: String,
        default: "",
        trim: true
    },
    chave_nfe: {
        type: String,
        default: "",
        trim: true,
        index: true
    },
    cnpj_fornecedor: {
        type: String,
        default: "",
        trim: true
    },
    origem_leitura: {
        type: String,
        enum: ["MANUAL", "QR_CODE", "OCR"],
        default: "MANUAL"
    },
    localizacao: {
        latitude: {
            type: Number,
            default: null,
            min: -90,
            max: 90
        },
        longitude: {
            type: Number,
            default: null,
            min: -180,
            max: 180
        },
        precisao: {
            type: Number,
            default: null,
            min: 0
        }
    },
    descricao: {
        type: String,
        default: ""
    },
    foto_anexo: {
        type: String,
        default: ""
    },
    pago_pelo_motorista: {
        type: Boolean,
        default: false
    },
    status_auditoria: {
        type: String,
        enum: ["pendente", "aprovada", "reprovada"],
        default: "pendente",
        index: true
    },
    auditoria: {
        avaliado_por: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "usuarios",
            default: null
        },
        avaliado_por_nome: {
            type: String,
            default: ""
        },
        avaliado_em: {
            type: Date,
            default: null
        },
        motivo_reprovacao: {
            type: String,
            default: ""
        }
    }
}, {
    timestamps: true,
    versionKey: false,
    discriminatorKey: "tipo",
    collection: "despesas"
});

despesaSchema.plugin(mongoosePaginate);
despesaSchema.plugin(brazilianDatePlugin);

const Despesa = mongoose.models.despesas || mongoose.model("despesas", despesaSchema);

export default Despesa;
