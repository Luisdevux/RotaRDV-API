// src/models/FechamentoRdv.js
// NÃO aplica mongooseBrazilianDatePlugin — timestamps criptográficos e auditoria exigem UTC ISO completo.

import mongoose from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';

export const STATUS_FECHAMENTO_RDV = [
    'aberto',
    'aguardando_assinatura_motorista',
    'assinado_motorista',
    'fechado',
    'retificado',
];

const retificacaoHistoricoSchema = new mongoose.Schema(
    {
        versao: { type: Number, required: true },
        motivo: { type: String, required: true },
        retificado_por: { type: mongoose.Schema.Types.ObjectId, ref: 'usuarios' },
        retificado_por_nome: { type: String, default: '' },
        retificado_em: { type: Date, default: Date.now },
        hash_anterior: { type: String, default: '' },
    },
    { _id: false }
);

class FechamentoRdv {
    constructor() {
        const schema = new mongoose.Schema(
            {
                empresa_id: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'empresas',
                    required: true,
                    index: true,
                },
                usuario_id: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: 'usuarios',
                    required: true,
                    index: true,
                },
                usuario_snapshot: {
                    nome: { type: String, default: '' },
                    rg: { type: String, default: '' },
                    cpf: { type: String, default: '' },
                    cnh: { type: String, default: '' },
                    matricula: { type: String, default: '' },
                    email: { type: String, default: '' },
                },
                veiculo_snapshot: {
                    placa: { type: String, default: '' },
                    modelo: { type: String, default: '' },
                    numero_frota: { type: String, default: '' },
                    capacidade_carga_m3: { type: Number, default: null },
                },
                ciclo_referencia: {
                    type: String,
                    required: true,
                    match: /^\d{4}-\d{2}$/,
                    index: true,
                },
                data_inicio_ciclo: {
                    type: Date,
                    required: true,
                },
                data_fim_ciclo: {
                    type: Date,
                    required: true,
                },
                status: {
                    type: String,
                    enum: STATUS_FECHAMENTO_RDV,
                    default: 'aberto',
                    index: true,
                },
                resumo_jornada: {
                    dias_trabalhados: { type: Number, default: 0 },
                    dias_folga: { type: Number, default: 0 },
                    dias_outros: { type: Number, default: 0 },
                    total_minutos_jornada: { type: Number, default: 0 },
                    total_minutos_refeicao: { type: Number, default: 0 },
                    total_minutos_espera: { type: Number, default: 0 },
                    total_minutos_eventos: { type: Number, default: 0 },
                    km_rodado_total: { type: Number, default: 0 },
                    total_ocorrencias: { type: Number, default: 0 },
                    total_alertas_clt: { type: Number, default: 0 },
                },
                resumo_combustivel: {
                    total_abastecimentos: { type: Number, default: 0 },
                    total_litros: { type: Number, default: 0 },
                    total_litros_arla: { type: Number, default: 0 },
                    total_valor: { type: Number, default: 0 },
                },
                hash_sha256: {
                    type: String,
                    default: '',
                },
                snapshot_canonico_json: {
                    type: String,
                    default: '',
                },
                assinatura_motorista: {
                    imagem_url: { type: String, default: '' },
                    confirmado_em: { type: Date, default: null },
                    ip: { type: String, default: '' },
                    user_agent: { type: String, default: '' },
                    nome_snapshot: { type: String, default: '' },
                    rg_snapshot: { type: String, default: '' },
                    cpf_snapshot: { type: String, default: '' },
                    termo_aceite: { type: Boolean, default: false },
                    metodo_confirmacao: { type: String, default: 'sessao_autenticada' },
                },
                assinatura_empresa: {
                    imagem_url: { type: String, default: '' },
                    usuario_id: { type: mongoose.Schema.Types.ObjectId, ref: 'usuarios', default: null },
                    nome_snapshot: { type: String, default: '' },
                    role_snapshot: { type: String, default: '' },
                    confirmado_em: { type: Date, default: null },
                    ip: { type: String, default: '' },
                    user_agent: { type: String, default: '' },
                },
                versao_retificacao: {
                    type: Number,
                    default: 0,
                },
                motivo_retificacao: {
                    type: String,
                    default: '',
                },
                historico_retificacoes: {
                    type: [retificacaoHistoricoSchema],
                    default: [],
                },
            },
            {
                timestamps: true,
                versionKey: false,
            }
        );

        schema.index({ empresa_id: 1, usuario_id: 1, ciclo_referencia: 1 }, { unique: true });
        schema.plugin(mongoosePaginate);

        this.model = mongoose.models.fechamentos_rdv || mongoose.model('fechamentos_rdv', schema);
    }
}

export default new FechamentoRdv().model;
