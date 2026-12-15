// src/models/AuditLog.js

import mongoose from 'mongoose';
import mongoosePaginate from 'mongoose-paginate-v2';

/**
 * Trilha de auditoria imutável de ações críticas no sistema.
 * Não utiliza brazilianDatePlugin para preservar timestamps UTC ISO completos.
 */
class AuditLog {
    constructor() {
        const auditLogSchema = new mongoose.Schema({
            empresa_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'empresas',
                default: null,
                index: true,
            },
            ator_id: {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'usuarios',
                required: true,
                index: true,
            },
            ator_nome: {
                type: String,
                default: '',
            },
            ator_role: {
                type: String,
                enum: ['superAdmin', 'admin', 'gestor', 'motorista', 'sistema'],
                default: 'sistema',
            },
            acao: {
                type: String,
                required: true,
                index: true,
            },
            entidade: {
                type: String,
                required: true,
                index: true,
            },
            entidade_id: {
                type: String,
                required: true,
                index: true,
            },
            antes: {
                type: mongoose.Schema.Types.Mixed,
                default: null,
            },
            depois: {
                type: mongoose.Schema.Types.Mixed,
                default: null,
            },
            motivo: {
                type: String,
                default: '',
            },
            ip: {
                type: String,
                default: '',
            },
            user_agent: {
                type: String,
                default: '',
            },
        }, {
            timestamps: { createdAt: true, updatedAt: false },
            versionKey: false,
            collection: 'audit_logs',
        });

        auditLogSchema.index({ empresa_id: 1, createdAt: -1 });
        auditLogSchema.index({ entidade: 1, entidade_id: 1, createdAt: -1 });

        auditLogSchema.plugin(mongoosePaginate);

        this.model = mongoose.models.audit_logs || mongoose.model('audit_logs', auditLogSchema);
    }
}

export default new AuditLog().model;
