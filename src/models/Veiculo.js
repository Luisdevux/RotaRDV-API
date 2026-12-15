// src/models/Veiculo.js

import mongoose from "mongoose";
import mongoosePaginate from "mongoose-paginate-v2";
import brazilianDatePlugin from "../utils/helpers/mongooseBrazilianDatePlugin.js";

class Veiculo {
    constructor() {
        const veiculoSchema = new mongoose.Schema({
            modelo: {
                type: String,
                required: [true, "O modelo é obrigatório!"]
            },
            placa: {
                type: String,
                required: [true, "A placa é obrigatória!"],
                unique: true
            },
            numero_frota: {
                type: String,
                default: "",
                trim: true
            },
            configuracao_eixos: {
                type: String,
                default: "",
                trim: true
            },
            quantidade_eixos: {
                type: Number,
                default: null,
                min: [2, "A quantidade de eixos deve ser no mínimo 2."]
            },
            capacidade_carga_m3: {
                type: Number,
                default: null,
                min: [0, "A capacidade em m³ não pode ser negativa."]
            },
            capacidade_carga_litros: {
                type: Number,
                default: null,
                min: [0, "A capacidade em litros não pode ser negativa."]
            },
            capacidade_carga_kg: {
                type: Number,
                default: null,
                min: [0, "A capacidade em kg não pode ser negativa."]
            },
            ultimo_local_abastecimento: {
                type: String,
                default: "",
                trim: true
            },
            combustivel_preferencial: {
                type: String,
                enum: ["DIESEL_S10", "DIESEL_S500", "GASOLINA", "ETANOL", "ARLA_32", "OUTRO"],
                required: [true, "O combustível preferencial é obrigatório!"]
            },
            status: {
                type: String,
                enum: ["ativo", "inativo"],
                default: "ativo"
            },
            capacidade_tanque: {
                type: Number,
                default: 400
            },
            capacidade_arla: {
                type: Number,
                default: null
            },
            ano_fabricacao: {
                type: Number,
                default: 2024
            },
            km_atual: {
                type: Number,
                default: 0,
                min: [0, "O KM atual não pode ser negativo!"]
            },
            reboque: {
                modelo: {
                    type: String,
                    required: false
                },
                placas: {
                    type: [String], // Array para receber as placas das carretas do conjunto
                    required: false
                },
                ano_fabricacao: {
                    type: Number,
                    required: false
                }
            },
            empresa_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "empresas",
                required: false,
                default: null
            }
        }, {
            timestamps: true,
            versionKey: false
        });

        veiculoSchema.index(
            { empresa_id: 1, numero_frota: 1 },
            {
                unique: true,
                partialFilterExpression: {
                    numero_frota: { $type: "string", $gt: "" }
                }
            }
        );

        veiculoSchema.plugin(mongoosePaginate);
        veiculoSchema.plugin(brazilianDatePlugin);

        this.model =
            mongoose.models.veiculos || mongoose.model("veiculos", veiculoSchema);
    }
}

export default new Veiculo().model;
