// src/models/Empresa.js

import mongoose from "mongoose";
import mongoosePaginate from "mongoose-paginate-v2";
import brazilianDatePlugin from "../utils/helpers/mongooseBrazilianDatePlugin.js";
import { getDefaultEmpresaConfiguracoes } from "../utils/helpers/EmpresaConfigHelper.js";

const enderecoSchema = new mongoose.Schema({
    cep: {
        type: String,
        required: false,
        default: ""
    },
    logradouro: {
        type: String,
        required: false,
        default: ""
    },
    numero: {
        type: String,
        required: false,
        default: ""
    },
    complemento: {
        type: String,
        required: false,
        default: ""
    },
    bairro: {
        type: String,
        required: false,
        default: ""
    },
    cidade: {
        type: String,
        required: false,
        default: ""
    },
    estado: {
        type: String,
        required: false,
        default: ""
    }
}, { _id: false });

const configuracaoEixoSchema = new mongoose.Schema({
    codigo: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    eixos: { type: Number, required: true, min: 2, max: 20 },
}, { _id: false });

const metaGeralRegimeSchema = new mongoose.Schema({
    codigo_eixo: { type: String, required: true, trim: true },
    regime_carga: { type: String, enum: ["C/C", "V/C", "V/V", "CITY"], required: true },
    meta_km_l: { type: Number, required: true, min: 0.1 },
}, { _id: false });

const configuracoesEmpresaSchema = new mongoose.Schema({
    timezone: { type: String, default: "America/Porto_Velho" },
    rdv: {
        dia_inicio_ciclo: { type: Number, default: 21, min: 1, max: 28 },
        refeicao_minima_minutos: { type: Number, default: 60, min: 15, max: 240 },
        interjornada_minima_minutos: { type: Number, default: 660, min: 300, max: 1440 },
        max_direcao_continua_minutos: { type: Number, default: 330, min: 60, max: 600 },
        intervalo_direcao_minutos: { type: Number, default: 30, min: 5, max: 120 },
        intervalo_curto_apos_minutos: { type: Number, default: 120, min: 30, max: 360 },
        intervalo_curto_minutos: { type: Number, default: 15, min: 5, max: 60 },
        max_dias_sem_folga: { type: Number, default: 7, min: 1, max: 30 },
        velocidade_pista_seca_kmh: { type: Number, default: 80, min: 30, max: 120 },
        velocidade_pista_molhada_kmh: { type: Number, default: 60, min: 20, max: 100 },
        telefone_emergencia: { type: String, default: "" },
        setor_emissor: { type: String, default: "Coordenação de SSMA / Operações" },
        revisao_documento: { type: String, default: "Rev. 01" },
    },
    combustivel: {
        tolerancia_bomba_reais: { type: Number, default: 0.10, min: 0, max: 50 },
        casas_decimais_valor_litro: { type: Number, default: 4, min: 2, max: 4 },
        exigir_numero_nota_abastecimento: { type: Boolean, default: false },
        exigir_comprovante_abastecimento: { type: Boolean, default: false },
        permitir_motorista_trocar_veiculo: { type: Boolean, default: true },
        configuracoes_eixos: {
            type: [configuracaoEixoSchema],
            default: () => getDefaultEmpresaConfiguracoes().combustivel.configuracoes_eixos,
        },
        metas_gerais_por_regime: {
            type: [metaGeralRegimeSchema],
            default: () => [],
        },
    },
    rastreamento: {
        ativo: { type: Boolean, default: true },
        intervalo_segundos: { type: Number, default: 60, min: 15, max: 600 },
        distancia_minima_metros: { type: Number, default: 250, min: 50, max: 5000 },
        precisao_maxima_metros: { type: Number, default: 100, min: 10, max: 500 },
        tolerancia_desvio_km_percentual: { type: Number, default: 15, min: 1, max: 100 },
        velocidade_alerta_kmh: { type: Number, default: 85, min: 30, max: 140 },
        tempo_minimo_parada_minutos: { type: Number, default: 15, min: 5, max: 180 },
    },
}, { _id: false });

class Empresa {
    constructor() {
        const empresaSchema = new mongoose.Schema({
            nome_empresa: {
                type: String,
                required: [true, "O nome da empresa é obrigatório!"],
                trim: true
            },
            cnpj: {
                type: String,
                required: [true, "O CNPJ é obrigatório!"],
                unique: true,
                trim: true
            },
            inscricao_estadual: {
                type: String,
                required: false,
                default: "",
                trim: true
            },
            email: {
                type: String,
                required: [true, "O email institucional é obrigatório!"],
                unique: true,
                trim: true,
                lowercase: true
            },
            telefone: {
                type: String,
                required: false,
                default: ""
            },
            endereco: {
                type: enderecoSchema,
                required: false,
                default: () => ({})
            },
            status: {
                type: String,
                enum: ["ativo", "inativo"],
                default: "ativo"
            },
            foto_logo: {
                type: String,
                default: ""
            },
            admin_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "usuarios",
                required: false
            },
            matriz_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "empresas",
                required: false,
                default: null
            },
            herdar_configuracoes_matriz: {
                type: Boolean,
                default: false
            },
            configuracoes: {
                type: configuracoesEmpresaSchema,
                default: () => getDefaultEmpresaConfiguracoes()
            }
        }, {
            timestamps: true,
            versionKey: false
        });

        empresaSchema.plugin(mongoosePaginate);
        empresaSchema.plugin(brazilianDatePlugin);

        this.model =
            mongoose.models.empresas || mongoose.model("empresas", empresaSchema);
    }
}

export default new Empresa().model;
