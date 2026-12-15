// src/test/routes/syncAndRotaAuditoriaRoutes.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { cpf as cpfUtil, cnpj as cnpjUtil } from 'cpf-cnpj-validator';

import syncRoutes from '../../routes/syncRoutes.js';
import rotaAuditoriaRoutes from '../../routes/rotaAuditoriaRoutes.js';
import errorHandler from '../../utils/helpers/errorHandler.js';
import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import Despesa from '../../models/Despesa.js';
import PontoGps from '../../models/PontoGps.js';

let app;

function gerarToken(usuario) {
    return jwt.sign(
        { id: String(usuario._id), role: usuario.role },
        process.env.JWT_SECRET_ACCESS_TOKEN,
        { expiresIn: '1h' }
    );
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    app = express();
    app.use(express.json({ limit: '1mb' }));
    app.use(syncRoutes);
    app.use(rotaAuditoriaRoutes);
    app.use(errorHandler);
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            PontoGps.deleteMany({}),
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

describe('Rotas HTTP: Sync em Lotes (HTTP 413 + Pull Paginado) e Auditoria GPS de Rotas', () => {
    it('deve retornar HTTP 413 Payload Too Large com header X-Sync-Max-Bytes acima de 100 KiB no POST /sync/push', async () => {
        const empresa = await Empresa.create({
            nome_empresa: 'Trans HTTP Sync',
            cnpj: cnpjUtil.generate(false),
            email: `sync_http_${Date.now()}@teste.com`,
        });
        const veiculo = await Veiculo.create({
            placa: 'SYN1A23',
            modelo: 'Volvo FH 540',
            ano_fabricacao: 2024,
            combustivel_preferencial: 'DIESEL_S10',
            empresa_id: empresa._id,
        });
        const motorista = await Usuario.create({
            nome: 'Motorista HTTP Sync',
            email: `mot_sync_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresa._id,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
            refreshtoken: 'test_refresh_token_ativo',
        });
        const token = gerarToken(motorista);

        // Gera payload > 110 KiB (> 100 KiB = 102400 bytes)
        const viagemGigante = {
            _id: crypto.randomUUID(),
            origem: { cidade: 'Porto Velho', estado: 'RO' },
            destino: { cidade: 'Vilhena', estado: 'RO' },
            km_inicial: 10000,
            data_inicio: new Date().toISOString(),
            descricao: 'X'.repeat(115 * 1024),
        };

        const res413 = await request(app)
            .post('/sync/push')
            .set('Authorization', `Bearer ${token}`)
            .send({ viagens: [viagemGigante] });

        expect(res413.status).toBe(413);
        expect(res413.headers['x-sync-max-bytes']).toBe('102400');
        expect(res413.body.errors?.[0]?.max_bytes).toBe(102400);
        expect(res413.body.errors?.[0]?.received_bytes).toBeGreaterThan(102400);
    });

    it('deve sincronizar viagens/despesas/pontos_gps em lotes, paginar GET /sync/pull com cursor e auditar rota via HTTP', async () => {
        const empresa = await Empresa.create({
            nome_empresa: 'Trans Pull Paginado',
            cnpj: cnpjUtil.generate(false),
            email: `pull_pag_${Date.now()}@teste.com`,
        });
        const outraEmpresa = await Empresa.create({
            nome_empresa: 'Outra Empresa',
            cnpj: cnpjUtil.generate(false),
            email: `outra_${Date.now()}@teste.com`,
        });
        const veiculo = await Veiculo.create({
            placa: 'PAG1B23',
            modelo: 'DAF XF 530',
            ano_fabricacao: 2024,
            combustivel_preferencial: 'DIESEL_S10',
            empresa_id: empresa._id,
        });
        const motorista = await Usuario.create({
            nome: 'Motorista Paginado',
            email: `mot_pag_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresa._id,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
            refreshtoken: 'test_refresh_token_ativo',
        });
        const adminOutra = await Usuario.create({
            nome: 'Admin Outra',
            email: `adm_outra_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'admin',
            empresa_id: outraEmpresa._id,
            status: 'ativo',
            email_verificado: true,
            refreshtoken: 'test_refresh_token_ativo',
        });
        const tokenMot = gerarToken(motorista);
        const tokenOutra = gerarToken(adminOutra);

        const v1Id = crypto.randomUUID();
        const v2Id = crypto.randomUUID();
        const v3Id = crypto.randomUUID();

        // Push de 3 viagens + 2 pontos GPS em lote válido (< 100 KiB)
        const pushRes = await request(app)
            .post('/sync/push')
            .set('Authorization', `Bearer ${tokenMot}`)
            .send({
                viagens: [
                    {
                        _id: v1Id,
                        origem: { cidade: 'Porto Velho', estado: 'RO' },
                        destino: { cidade: 'Ariquemes', estado: 'RO' },
                        km_inicial: 10000,
                        km_final: 10025,
                        status: 'concluída',
                        data_inicio: '2026-12-01T08:00:00.000Z',
                        data_fim: '2026-12-01T11:00:00.000Z',
                    },
                    {
                        _id: v2Id,
                        origem: { cidade: 'Ariquemes', estado: 'RO' },
                        destino: { cidade: 'Ji-Paraná', estado: 'RO' },
                        km_inicial: 10025,
                        status: 'em_andamento',
                        data_inicio: '2026-12-02T08:00:00.000Z',
                    },
                    {
                        _id: v3Id,
                        origem: { cidade: 'Ji-Paraná', estado: 'RO' },
                        destino: { cidade: 'Vilhena', estado: 'RO' },
                        km_inicial: 10200,
                        status: 'em_andamento',
                        data_inicio: '2026-12-03T08:00:00.000Z',
                    },
                ],
                pontos_gps: [
                    {
                        _id: crypto.randomUUID(),
                        viagem_id: v1Id,
                        latitude: -8.76,
                        longitude: -63.90,
                        precisao: 10,
                        velocidade_kmh: 68,
                        capturado_em: '2026-12-01T08:10:00.000Z',
                    },
                    {
                        _id: crypto.randomUUID(),
                        viagem_id: v1Id,
                        latitude: -8.98,
                        longitude: -63.90,
                        precisao: 10,
                        velocidade_kmh: 70,
                        capturado_em: '2026-12-01T08:35:00.000Z',
                    },
                ],
            });

        expect(pushRes.status).toBe(200);
        expect(pushRes.body.data.viagensUpserted).toBe(3);
        expect(pushRes.body.data.pontosGpsUpserted).toBe(2);

        // Pull paginado com limit=2 -> página 1 traz 2 viagens + metadados + has_more=true
        const pullP1 = await request(app)
            .get('/sync/pull')
            .query({ limit: 2 })
            .set('Authorization', `Bearer ${tokenMot}`);

        expect(pullP1.status).toBe(200);
        expect(pullP1.body.data.viagens).toHaveLength(2);
        expect(pullP1.body.data.pagination.has_more).toBe(true);
        expect(pullP1.body.data.pagination.next_cursor).toBeTruthy();
        expect(pullP1.body.data.pagination.is_first_page).toBe(true);
        expect(pullP1.body.data.server_time).toBeTruthy();
        expect(pullP1.body.data.viagens_ativas_ids).toHaveLength(3);

        // Página 2 usando next_cursor -> traz a 3ª viagem, has_more=false e omite metadados estáticos
        const pullP2 = await request(app)
            .get('/sync/pull')
            .query({ limit: 2, cursor: pullP1.body.data.pagination.next_cursor })
            .set('Authorization', `Bearer ${tokenMot}`);

        expect(pullP2.status).toBe(200);
        expect(pullP2.body.data.viagens).toHaveLength(1);
        expect(pullP2.body.data.pagination.has_more).toBe(false);
        expect(pullP2.body.data.pagination.next_cursor).toBeNull();
        expect(pullP2.body.data.pagination.is_first_page).toBe(false);
        expect(pullP2.body.data.viagens_ativas_ids).toBeUndefined();

        const todosIds = [
            ...pullP1.body.data.viagens.map((v) => v._id),
            ...pullP2.body.data.viagens.map((v) => v._id),
        ];
        expect(new Set(todosIds)).toEqual(new Set([v1Id, v2Id, v3Id]));

        // Cursor malformado retorna 400
        const pullBadCursor = await request(app)
            .get('/sync/pull')
            .query({ cursor: '!!!cursor-corrompido!!!' })
            .set('Authorization', `Bearer ${tokenMot}`);
        expect(pullBadCursor.status).toBe(400);

        // Auditoria de rota via HTTP
        const auditRes = await request(app)
            .get(`/viagens/${v1Id}/rastreamento`)
            .set('Authorization', `Bearer ${tokenMot}`);
        expect(auditRes.status).toBe(200);
        expect(auditRes.body.data.status_auditoria_rota).toBe('CONFORME');
        expect(auditRes.body.data.distancia_gps_km).toBeGreaterThan(20);

        // Isolamento multi-tenant -> admin de outra empresa recebe 403
        const auditForbidden = await request(app)
            .get(`/viagens/${v1Id}/rastreamento`)
            .set('Authorization', `Bearer ${tokenOutra}`);
        expect(auditForbidden.status).toBe(403);
    });
});
