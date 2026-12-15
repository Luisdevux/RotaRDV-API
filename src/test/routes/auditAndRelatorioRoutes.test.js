// src/test/routes/auditAndRelatorioRoutes.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { cnpj as cnpjUtil, cpf as cpfUtil } from 'cpf-cnpj-validator';

let currentUserId = null;

vi.mock('../../middlewares/RateLimitMiddleware.js', () => ({
    strictRateLimit: (req, res, next) => next(),
    authRateLimit: (req, res, next) => next(),
    publicRateLimit: (req, res, next) => next(),
}));

vi.mock('../../middlewares/AuthMiddleware.js', () => ({
    default: vi.fn((req, res, next) => {
        req.user_id = currentUserId;
        next();
    }),
}));

import auditRoutes from '../../routes/auditRoutes.js';
import relatorioRoutes from '../../routes/relatorioRoutes.js';
import empresaRoutes from '../../routes/empresaRoutes.js';
import despesaRoutes from '../../routes/despesaRoutes.js';
import errorHandler from '../../utils/helpers/errorHandler.js';
import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import Despesa from '../../models/Despesa.js';
import '../../models/DespesaAbastecimento.js';
import AuditLog from '../../models/AuditLog.js';

let app;

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    app = express();
    app.use(express.json());
    app.use(auditRoutes);
    app.use(relatorioRoutes);
    app.use(empresaRoutes);
    app.use(despesaRoutes);
    app.use(errorHandler);
});

afterEach(async () => {
    currentUserId = null;
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            AuditLog.deleteMany({}),
            Despesa.deleteMany({}),
            Viagem.deleteMany({}),
            Veiculo.deleteMany({}),
            Usuario.deleteMany({}),
            Empresa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('Rotas de Auditoria, Relatório Envelope, Configurações e Auditoria de Despesas', () => {
    it('deve validar GET /empresas/:id/configuracoes, PATCH /despesas/:id/auditoria, GET /audit-logs e GET /relatorios/envelope', async () => {
        const empresa = await Empresa.create({
            nome_empresa: 'Transportadora HTTP Audit',
            cnpj: cnpjUtil.generate(false),
            email: `http_aud_${Date.now()}@teste.com`,
            status: 'ativo',
            configuracoes: {
                rdv: { dia_inicio_ciclo: 21 },
                combustivel: { tolerancia_bomba_reais: 0.15 },
            },
        });
        const gestor = await Usuario.create({
            nome: 'Gestor Audit HTTP',
            email: `gestor_ha_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'gestor',
            empresa_id: empresa._id,
            status: 'ativo',
            email_verificado: true,
        });
        const motorista = await Usuario.create({
            nome: 'Motorista Audit HTTP',
            email: `mot_ha_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresa._id,
            status: 'ativo',
            email_verificado: true,
        });
        const veiculo = await Veiculo.create({
            placa: 'AUD1B23',
            modelo: 'Volvo FH',
            combustivel_preferencial: 'DIESEL_S10',
            empresa_id: empresa._id,
            status: 'ativo',
        });

        const viagemId = crypto.randomUUID();
        await Viagem.create({
            _id: viagemId,
            empresa_id: empresa._id,
            usuario_id: motorista._id,
            veiculo_id: veiculo._id,
            usuario_snapshot: { nome: motorista.nome },
            veiculo_snapshot: { placa: veiculo.placa, modelo: veiculo.modelo },
            origem: { cidade: 'Porto Velho', estado: 'RO' },
            destino: { cidade: 'Vilhena', estado: 'RO' },
            km_inicial: 10000,
            data_inicio: new Date('2026-04-10T08:00:00Z'),
            status: 'em_andamento',
        });
        const despesaId = crypto.randomUUID();
        await Despesa.create({
            _id: despesaId,
            viagem_id: viagemId,
            tipo: 'ABASTECIMENTO',
            numero_nota: 'NF-777',
            litros: 100,
            valor_litro: 6.5,
            valor_total: 650,
            tipo_combustivel: 'DIESEL_S10',
            km_atual: 10500,
            data: new Date('2026-04-11T10:00:00Z'),
        });

        currentUserId = String(gestor._id);

        // Configurações efetivas da empresa
        const cfgRes = await request(app).get(`/empresas/${empresa._id}/configuracoes`);
        expect(cfgRes.status).toBe(200);
        expect(cfgRes.body.data.configuracoes.combustivel.tolerancia_bomba_reais).toBe(0.15);

        // Aprovação de despesa gera AuditLog
        const audRes = await request(app)
            .patch(`/despesas/${despesaId}/auditoria`)
            .send({ status_auditoria: 'aprovada' });
        expect(audRes.status).toBe(200);
        expect(audRes.body.data.status_auditoria).toBe('aprovada');

        // Consulta trilha de auditoria (gestor 200, ator_id inválido 400)
        const logsRes = await request(app).get('/audit-logs').query({ entidade: 'Despesa' });
        expect(logsRes.status).toBe(200);
        expect(logsRes.body.data.docs.length).toBeGreaterThanOrEqual(1);

        const logsInvalid = await request(app).get('/audit-logs').query({ ator_id: 'invalido' });
        expect(logsInvalid.status).toBe(400);

        // Relatório Consolidado Frente/Verso
        const envRes = await request(app)
            .get('/relatorios/envelope')
            .query({ data_inicio: '2026-04-01', data_fim: '2026-04-30' });
        expect(envRes.status).toBe(200);
        expect(envRes.body.data.frente_abastecimentos).toHaveLength(1);

        // Motorista não pode consultar /audit-logs (403)
        currentUserId = String(motorista._id);
        const motLogsRes = await request(app).get('/audit-logs');
        expect(motLogsRes.status).toBe(403);
    });
});
