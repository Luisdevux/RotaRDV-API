// src/models/Viagem.js

import mongoose from "mongoose";
import mongoosePaginate from "mongoose-paginate-v2";
import crypto from "crypto";
import brazilianDatePlugin from "../utils/helpers/mongooseBrazilianDatePlugin.js";

const veiculoSnapshotSchema = new mongoose.Schema({
    placa: String,
    modelo: String,
    numero_frota: { type: String, default: "" },
    configuracao_eixos: { type: String, default: "" },
    quantidade_eixos: { type: Number, default: null },
    capacidade_carga_m3: { type: Number, default: null },
    reboque: {
        modelo: String,
        placas: [String]
    }
}, { _id: false });

const usuarioSnapshotSchema = new mongoose.Schema({
    nome: String,
    email: String,
    rg: { type: String, default: "" },
    cpf: { type: String, default: "" },
    matricula: { type: String, default: "" },
}, { _id: false });

const pontoIntermediarioSchema = new mongoose.Schema({
    nome: { type: String, default: "", trim: true },
    cidade: { type: String, default: "", trim: true },
    estado: { type: String, default: "", trim: true },
}, { _id: false });

const trechoViagemSchema = new mongoose.Schema({
    _id: {
        type: String,
        default: () => crypto.randomUUID(),
    },
    data: { type: Date, required: false },
    origem_nome: { type: String, default: "", trim: true },
    origem_cidade: { type: String, default: "", trim: true },
    origem_estado: { type: String, default: "", trim: true },
    destino_nome: { type: String, default: "", trim: true },
    destino_cidade: { type: String, default: "", trim: true },
    destino_estado: { type: String, default: "", trim: true },
    capacidade_utilizada: { type: Number, default: null, min: 0 },
    unidade_carga: { type: String, enum: ["L", "M3", "KG", "TON", ""], default: "" },
    produto: { type: String, default: "", trim: true },
    numero_cte: { type: String, default: "", trim: true },
    observacao: { type: String, default: "", trim: true },
});

const metaSnapshotSchema = new mongoose.Schema({
    meta_km_l: { type: Number, default: null },
    km_padrao: { type: Number, default: null },
    litros_meta: { type: Number, default: null },
    origem_meta: { type: String, enum: ["ROTA_OFICIAL", "REGRA_GERAL", "MANUAL", ""], default: "" },
    versao_tabela: { type: String, default: "" },
    codigo_eixo: { type: String, default: "" },
    regime_carga: { type: String, default: "" },
}, { _id: false });

class Viagem {
    constructor() {
        const viagemSchema = new mongoose.Schema({
            _id: {
                type: String,
                default: () => crypto.randomUUID(),
                required: [true, "O UUID da viagem é obrigatório para sincronização offline!"]
            },
            usuario_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "usuarios",
                required: [true, "O ID do usuário é obrigatório!"]
            },
            empresa_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "empresas",
                required: false,
                default: null
            },
            // Snapshot do motorista
            usuario_snapshot: {
                type: usuarioSnapshotSchema,
                required: [true, "O snapshot do usuário é obrigatório!"]
            },
            veiculo_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "veiculos",
                required: [true, "O ID do veículo é obrigatório!"]
            },
            // Snapshot do veículo
            veiculo_snapshot: {
                type: veiculoSnapshotSchema,
                required: [true, "O snapshot do veículo é obrigatório!"]
            },
            origem: {
                local_nome: {
                    type: String,
                    default: "",
                    trim: true
                },
                cidade: {
                    type: String,
                    required: [true, "A cidade de origem é obrigatória!"]
                },
                estado: {
                    type: String,
                    required: [true, "O estado de origem é obrigatório!"]
                }
            },
            ponto_intermediario: {
                type: pontoIntermediarioSchema,
                default: null
            },
            destino: {
                local_nome: {
                    type: String,
                    default: "",
                    trim: true
                },
                cidade: {
                    type: String,
                    required: [true, "A cidade de destino é obrigatória!"]
                },
                estado: {
                    type: String,
                    required: [true, "O estado de destino é obrigatório!"]
                }
            },
            regime_carga: {
                type: String,
                enum: ["C/C", "V/C", "V/V", "CITY", ""],
                default: ""
            },
            capacidade_utilizada: {
                type: Number,
                default: null,
                min: 0
            },
            unidade_carga: {
                type: String,
                enum: ["L", "M3", "KG", "TON", ""],
                default: ""
            },
            local_km_anterior: {
                type: String,
                default: "",
                trim: true
            },
            trechos: {
                type: [trechoViagemSchema],
                default: []
            },
            rota_meta_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "rotas_metas",
                default: null
            },
            meta_snapshot: {
                type: metaSnapshotSchema,
                default: null
            },
            data_inicio: {
                type: Date,
                required: [true, "A data de início é obrigatória!"]
            },
            data_fim: {
                type: Date,
                required: false
            },
            km_inicial: {
                type: Number,
                required: [true, "O km inicial é obrigatório!"]
            },
            km_final: {
                type: Number,
                default: null
            },
            valor_adiantamento: {
                type: Number,
                default: 0,
                min: 0
            },
            descricao: {
                type: String,
                default: ""
            },
            status: {
                type: String,
                enum: ["em_andamento", "concluída", "cancelada"],
                default: "em_andamento"
            }
        }, {
            timestamps: true,
            versionKey: false
        });

        viagemSchema.plugin(mongoosePaginate);
        viagemSchema.plugin(brazilianDatePlugin);

        this.model =
            mongoose.models.viagens || mongoose.model("viagens", viagemSchema);
    }
}

export default new Viagem().model;
