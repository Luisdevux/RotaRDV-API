// src/test/routes/rotaMetaRoutes.test.js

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

import rotaMetaRoutes from '../../routes/rotaMetaRoutes.js';
import analyticsRoutes from '../../routes/analyticsRoutes.js';
import errorHandler from '../../utils/helpers/errorHandler.js';
import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import Despesa from '../../models/Despesa.js';
import '../../models/DespesaAbastecimento.js';
import RotaMeta from '../../models/RotaMeta.js';
import AuditLog from '../../models/AuditLog.js';

let app;

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    app = express();
    app.use(express.json());
    app.use(rotaMetaRoutes);
    app.use(analyticsRoutes);
    app.use(errorHandler);
});

afterEach(async () => {
    currentUserId = null;
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            RotaMeta.deleteMany({}),
            Viagem.deleteMany({}),
            Despesa.deleteMany({}),
            Veiculo.deleteMany({}),
            Usuario.deleteMany({}),
            Empresa.deleteMany({}),
            AuditLog.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('Rotas de Metas e Ranking MEDIA (rotaMetaRoutes + analyticsRoutes)', () => {
    it('deve executar ciclo HTTP completo: listar presets, importar preset, criar/editar/remover rota e consultar ranking/mensal', async () => {
        const empresa = await Empresa.create({
            nome_empresa: 'Transportadora HTTP Metas',
            cnpj: cnpjUtil.generate(false),
            email: `http_metas_${Date.now()}@teste.com`,
            status: 'ativo',
            configuracoes: { rdv: { dia_inicio_ciclo: 21 } },
        });
        const admin = await Usuario.create({
            nome: 'Admin Metas',
            email: `adm_hm_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'admin',
            empresa_id: empresa._id,
            status: 'ativo',
            email_verificado: true,
        });
        const veiculo = await Veiculo.create({
            placa: 'MET1A23',
            modelo: 'Volvo FH 540',
            numero_frota: '68',
            configuracao_eixos: '9_EIXOS',
            combustivel_preferencial: 'DIESEL_S10',
            empresa_id: empresa._id,
            status: 'ativo',
        });
        const motorista = await Usuario.create({
            nome: 'Driver Metas',
            email: `drv_hm_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresa._id,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
        });

        currentUserId = String(admin._id);

        const presetsRes = await request(app).get('/rotas-metas/presets');
        expect(presetsRes.status).toBe(200);
        expect(presetsRes.body.data.length).toBeGreaterThanOrEqual(1);

        const importRes = await request(app)
            .post('/rotas-metas/importar-preset')
            .send({ preset: presetsRes.body.data[0].codigo, empresa_id: String(empresa._id) });
        expect(importRes.status).toBe(201);
        expect(importRes.body.data.importadas).toBeGreaterThanOrEqual(10);

        const createRes = await request(app)
            .post('/rotas-metas')
            .send({
                empresa_id: String(empresa._id),
                origem_cidade: 'Porto Velho',
                origem_estado: 'RO',
                destino_cidade: 'Vilhena',
                destino_estado: 'RO',
                regime_carga: 'C/C',
                km_padrao: 700,
                metas_por_eixo: [{ codigo_eixo: '9_EIXOS', meta_km_l: 1.9 }],
            });
        expect(createRes.status).toBe(201);
        const rotaId = createRes.body.data._id;

        const patchRes = await request(app)
            .patch(`/rotas-metas/${rotaId}`)
            .send({ km_padrao: 720 });
        expect(patchRes.status).toBe(200);
        expect(patchRes.body.data.km_padrao).toBe(720);

        const listRes = await request(app).get('/rotas-metas').query({ busca: 'Vilhena' });
        expect(listRes.status).toBe(200);
        expect(listRes.body.data.docs.length).toBeGreaterThanOrEqual(1);

        // Cria viagem concluída + abastecimento para validar GET /analytics/media-ranking e /media-mensal
        const viagemId = crypto.randomUUID();
        await Viagem.create({
            _id: viagemId,
            empresa_id: empresa._id,
            usuario_id: motorista._id,
            veiculo_id: veiculo._id,
            usuario_snapshot: { nome: motorista.nome },
            veiculo_snapshot: { placa: veiculo.placa, modelo: veiculo.modelo, configuracao_eixos: '9_EIXOS' },
            origem: { cidade: 'Porto Velho', estado: 'RO' },
            destino: { cidade: 'Vilhena', estado: 'RO' },
            km_inicial: 10000,
            km_final: 11000,
            data_inicio: new Date('2026-11-25T08:00:00Z'),
            data_fim: new Date('2026-11-26T18:00:00Z'),
            status: 'concluída',
            meta_snapshot: { meta_km_l: 2.0, origem_meta: 'ROTA_OFICIAL', codigo_eixo: '9_EIXOS' },
        });
        await Despesa.create({
            _id: crypto.randomUUID(),
            viagem_id: viagemId,
            tipo: 'ABASTECIMENTO',
            litros: 500,
            valor_litro: 6.5,
            valor_total: 3250,
            tipo_combustivel: 'DIESEL_S10',
            km_atual: 10800,
            data: new Date('2026-11-26T10:00:00Z'),
        });

        const rankingRes = await request(app)
            .get('/analytics/media-ranking')
            .query({ ciclo: '2026-12' });
        expect(rankingRes.status).toBe(200);
        expect(rankingRes.body.data.ranking).toHaveLength(1);
        expect(rankingRes.body.data.ranking[0].indice_pct).toBe(100);

        const mensalRes = await request(app)
            .get('/analytics/media-mensal')
            .query({ usuario_id: String(motorista._id), ciclo: '2026-12' });
        expect(mensalRes.status).toBe(200);
        expect(mensalRes.body.data.viagens).toHaveLength(1);

        // Query inválida -> 400
        const invalidRes = await request(app)
            .get('/analytics/media-ranking')
            .query({ ciclo: 'invalido' });
        expect(invalidRes.status).toBe(400);

        const delRes = await request(app).delete(`/rotas-metas/${rotaId}`);
        expect(delRes.status).toBe(200);
    });
});
