// src/test/routes/jornadaRdvRoutes.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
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

import jornadaRoutes from '../../routes/jornadaRoutes.js';
import fechamentoRdvRoutes from '../../routes/fechamentoRdvRoutes.js';
import errorHandler from '../../utils/helpers/errorHandler.js';
import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import JornadaDiaria from '../../models/JornadaDiaria.js';
import FechamentoRdv from '../../models/FechamentoRdv.js';
import AuditLog from '../../models/AuditLog.js';

const VALID_PNG_BASE64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let app;

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use(jornadaRoutes);
    app.use(fechamentoRdvRoutes);
    app.use(errorHandler);
});

afterEach(async () => {
    currentUserId = null;
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            JornadaDiaria.deleteMany({}),
            FechamentoRdv.deleteMany({}),
            AuditLog.deleteMany({}),
            Usuario.deleteMany({}),
            Empresa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('Rotas de Jornada CLT e Fechamento RDV SHA-256 (jornadaRoutes + fechamentoRdvRoutes)', () => {
    it('deve lançar jornada, assinar motorista, bloquear edição pós-assinatura (409), fechar pela empresa, verificar SHA-256 e retificar via HTTP', async () => {
        const empresa = await Empresa.create({
            nome_empresa: 'Transportadora HTTP RDV',
            cnpj: cnpjUtil.generate(false),
            email: `http_rdv_${Date.now()}@teste.com`,
            status: 'ativo',
            configuracoes: { rdv: { dia_inicio_ciclo: 21 } },
        });
        const admin = await Usuario.create({
            nome: 'Admin HTTP RDV',
            email: `adm_hrdv_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'admin',
            empresa_id: empresa._id,
            status: 'ativo',
            email_verificado: true,
        });
        const motorista = await Usuario.create({
            nome: 'Driver HTTP RDV',
            email: `drv_hrdv_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresa._id,
            status: 'ativo',
            email_verificado: true,
        });

        // 1. Motorista lança jornada diária
        currentUserId = String(motorista._id);
        const postJornada = await request(app).post('/jornadas').send({
            data_referencia: '2026-11-22',
            tipo_dia: 'TRABALHO',
            inicio_jornada: { local: 'PVH', hora: '06:00', km: 100000 },
            refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
            pernoite: { local: 'JPR', hora_inicio: '18:00', km: 100350 },
        });
        expect(postJornada.status).toBe(201);
        expect(postJornada.body.data.ciclo_referencia).toBe('2026-12');

        // 2. Motorista assina ciclo
        const signMot = await request(app).post('/rdv-fechamentos/assinar-motorista').send({
            ciclo_referencia: '2026-12',
            assinatura_base64: VALID_PNG_BASE64,
            termo_aceite: true,
        });
        expect(signMot.status).toBe(201);
        const fechId = signMot.body.data._id;

        // 3. Tentativa de alterar jornada do ciclo assinado -> 409 Conflict
        const tamperRes = await request(app).post('/jornadas').send({
            data_referencia: '2026-11-22',
            tipo_dia: 'FOLGA',
            cidade_folga: 'PVH',
        });
        expect(tamperRes.status).toBe(409);

        // 4. Admin consulta ciclo completo, assina pela empresa, verifica SHA-256 e retifica
        currentUserId = String(admin._id);
        const cicloRes = await request(app)
            .get('/rdv-fechamentos/ciclo')
            .query({ usuario_id: String(motorista._id), ciclo: '2026-12' });
        expect(cicloRes.status).toBe(200);
        expect(cicloRes.body.data.frente_dias).toHaveLength(1);

        const signEmp = await request(app)
            .post(`/rdv-fechamentos/${fechId}/assinar-empresa`)
            .send({ assinatura_base64: VALID_PNG_BASE64 });
        expect(signEmp.status).toBe(200);
        expect(signEmp.body.data.status).toBe('fechado');

        const verif = await request(app).get(`/rdv-fechamentos/${fechId}/verificar-integridade`);
        expect(verif.status).toBe(200);
        expect(verif.body.data.integro).toBe(true);

        const retif = await request(app)
            .post(`/rdv-fechamentos/${fechId}/retificar`)
            .send({ motivo_retificacao: 'Ajuste formal autorizado pela supervisão.' });
        expect(retif.status).toBe(200);
        expect(retif.body.data.status).toBe('retificado');
    });
});
