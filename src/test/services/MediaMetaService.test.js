// src/test/services/MediaMetaService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { cnpj as cnpjUtil, cpf as cpfUtil } from 'cpf-cnpj-validator';

import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import Despesa from '../../models/Despesa.js';
import '../../models/DespesaAbastecimento.js';
import RotaMeta from '../../models/RotaMeta.js';
import RotaMetaService from '../../services/RotaMetaService.js';
import MediaMetaService from '../../services/MediaMetaService.js';

let mediaMetaService;
let rotaMetaService;
let seq = 1;

function nextPlaca() {
    const id = seq++;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return `${chars[id % 26]}${chars[(id + 4) % 26]}${chars[(id + 7) % 26]}${id % 10}${chars[(id + 9) % 26]}${(id + 2) % 10}${(id + 6) % 10}`;
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    mediaMetaService = new MediaMetaService();
    rotaMetaService = new RotaMetaService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            Empresa.deleteMany({}),
            Usuario.deleteMany({}),
            Veiculo.deleteMany({}),
            Viagem.deleteMany({}),
            Despesa.deleteMany({}),
            RotaMeta.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('MediaMetaService (src/test/services/MediaMetaService)', () => {
    it('deve calcular fórmulas de eficiência e economia de combustível sem erros de divisão por zero', () => {
        const econ = MediaMetaService.calcularPerformance({
            kmRodado: 1000,
            litrosCombustivel: 500,
            valorCombustivel: 3250,
            metaKmL: 1.80,
        });
        expect(econ.media_real).toBe(2);
        expect(econ.preco_medio_litro).toBe(6.5);
        expect(econ.indice_pct).toBeCloseTo(111.1, 1);
        expect(econ.litros_meta).toBeCloseTo(555.56, 2);
        expect(econ.saldo_litros).toBeCloseTo(55.56, 2);
        expect(econ.saldo_reais).toBeCloseTo(361.11, 2);
        expect(econ.economia_pct).toBeCloseTo(11.1, 1);

        const exc = MediaMetaService.calcularPerformance({
            kmRodado: 1000,
            litrosCombustivel: 625,
            valorCombustivel: 3750,
            metaKmL: 2.00,
        });
        expect(exc.media_real).toBe(1.6);
        expect(exc.indice_pct).toBe(80);
        expect(exc.saldo_litros).toBe(-125);
        expect(exc.saldo_reais).toBe(-750);

        const vazio = MediaMetaService.calcularPerformance({ kmRodado: 0, litrosCombustivel: 0, valorCombustivel: 0, metaKmL: null });
        expect(vazio.media_real).toBeNull();
        expect(vazio.indice_pct).toBeNull();
        expect(vazio.saldo_litros).toBeNull();
    });

    it('deve herdar rota da matriz, cair em REGRA_GERAL e bloquear rota_meta_id de outro tenant', async () => {
        const admin = await Usuario.create({
            nome: 'Admin',
            email: `adm_mm_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'admin',
            status: 'ativo',
            email_verificado: true,
        });
        const matriz = await Empresa.create({
            nome_empresa: 'Matriz MM',
            email: `mat_mm_${Date.now()}@teste.com`,
            cnpj: cnpjUtil.generate(false),
            admin_id: admin._id,
            status: 'ativo',
            configuracoes: {
                combustivel: {
                    metas_gerais_por_regime: [{ codigo_eixo: '9_EIXOS', regime_carga: 'V/V', meta_km_l: 2.35 }],
                },
            },
        });
        const filial = await Empresa.create({
            nome_empresa: 'Filial MM',
            email: `fil_mm_${Date.now()}@teste.com`,
            cnpj: cnpjUtil.generate(false),
            admin_id: admin._id,
            matriz_id: matriz._id,
            herdar_configuracoes_matriz: true,
            status: 'ativo',
        });
        const empresaInvasora = await Empresa.create({
            nome_empresa: 'Concorrente',
            email: `conc_mm_${Date.now()}@teste.com`,
            cnpj: cnpjUtil.generate(false),
            status: 'ativo',
        });
        admin.empresa_id = matriz._id;
        await admin.save();

        await rotaMetaService.importarPreset({
            user_id: admin._id,
            body: { preset: 'combustiveis_norte_co', empresa_id: String(matriz._id) },
        });

        const rotaConcorrente = await RotaMeta.create({
            empresa_id: empresaInvasora._id,
            origem_cidade: 'Manaus',
            destino_cidade: 'Boa Vista',
            metas_por_eixo: [{ codigo_eixo: '9_EIXOS', meta_km_l: 0.5 }],
            status: 'ativo',
        });

        // Filial resolve rota oficial da matriz
        const metaFilial = await MediaMetaService.resolverMetaParaViagem({
            empresaId: filial._id,
            veiculo: { configuracao_eixos: '7_EIXOS' },
            viagem: {
                origem: { cidade: 'Porto Velho', estado: 'RO' },
                ponto_intermediario: { nome: 'Usina Sorriso' },
                destino: { cidade: 'Porto Velho', estado: 'RO' },
                regime_carga: 'V/C',
            },
        });
        expect(metaFilial?.meta_snapshot.origem_meta).toBe('ROTA_OFICIAL');
        expect(metaFilial?.meta_snapshot.meta_km_l).toBe(2.05);

        // Tentativa de injetar rota_meta_id de outra empresa é ignorada e cai na REGRA_GERAL própria
        const metaIsolada = await MediaMetaService.resolverMetaParaViagem({
            empresaId: matriz._id,
            veiculo: { configuracao_eixos: '9_EIXOS' },
            viagem: {
                rota_meta_id: rotaConcorrente._id,
                origem: { cidade: 'Manaus', estado: 'AM' },
                destino: { cidade: 'Boa Vista', estado: 'RR' },
                regime_carga: 'V/V',
            },
        });
        expect(metaIsolada?.meta_snapshot.origem_meta).toBe('REGRA_GERAL');
        expect(metaIsolada?.meta_snapshot.meta_km_l).toBe(2.35);
    });

    it('deve ranquear motoristas isolando Arla 32 e gerar planilha mensal com isolamento de motorista', async () => {
        const admin = await Usuario.create({
            nome: 'Admin Ranking',
            email: `adm_rk_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'admin',
            status: 'ativo',
            email_verificado: true,
        });
        const matriz = await Empresa.create({
            nome_empresa: 'Matriz Ranking',
            email: `mat_rk_${Date.now()}@teste.com`,
            cnpj: cnpjUtil.generate(false),
            admin_id: admin._id,
            status: 'ativo',
            configuracoes: { rdv: { dia_inicio_ciclo: 21 } },
        });
        const filial = await Empresa.create({
            nome_empresa: 'Filial Ranking',
            email: `fil_rk_${Date.now()}@teste.com`,
            cnpj: cnpjUtil.generate(false),
            admin_id: admin._id,
            matriz_id: matriz._id,
            status: 'ativo',
        });
        admin.empresa_id = matriz._id;
        await admin.save();

        const v9 = await Veiculo.create({ placa: nextPlaca(), modelo: 'Volvo FH', numero_frota: '68', configuracao_eixos: '9_EIXOS', combustivel_preferencial: 'DIESEL_S10', empresa_id: matriz._id, status: 'ativo' });
        const v7 = await Veiculo.create({ placa: nextPlaca(), modelo: 'Scania R450', numero_frota: '38', configuracao_eixos: '7_EIXOS', combustivel_preferencial: 'DIESEL_S10', empresa_id: filial._id, status: 'ativo' });
        const mot1 = await Usuario.create({ nome: 'Carlos Econômico', email: `m1_${Date.now()}@teste.com`, senha: 'h', cpf: cpfUtil.generate(false), role: 'motorista', matricula: 'M-001', empresa_id: matriz._id, veiculo_id: v9._id, status: 'ativo', email_verificado: true });
        const mot2 = await Usuario.create({ nome: 'Pedro Excedente', email: `m2_${Date.now()}@teste.com`, senha: 'h', cpf: cpfUtil.generate(false), role: 'motorista', matricula: 'M-002', empresa_id: filial._id, veiculo_id: v7._id, status: 'ativo', email_verificado: true });

        const v1Id = crypto.randomUUID();
        const v2Id = crypto.randomUUID();
        await Viagem.create([
            {
                _id: v1Id,
                empresa_id: matriz._id,
                usuario_id: mot1._id,
                veiculo_id: v9._id,
                usuario_snapshot: { nome: mot1.nome, matricula: 'M-001' },
                veiculo_snapshot: { placa: v9.placa, modelo: v9.modelo, numero_frota: '68', configuracao_eixos: '9_EIXOS' },
                origem: { cidade: 'Porto Velho', estado: 'RO' },
                destino: { cidade: 'Vilhena', estado: 'RO' },
                regime_carga: 'C/C',
                km_inicial: 100000,
                km_final: 101000,
                data_inicio: new Date('2026-11-25T08:00:00Z'),
                data_fim: new Date('2026-11-27T18:00:00Z'),
                status: 'concluída',
                meta_snapshot: { meta_km_l: 1.80, km_padrao: 1000, origem_meta: 'ROTA_OFICIAL', codigo_eixo: '9_EIXOS', regime_carga: 'C/C' },
            },
            {
                _id: v2Id,
                empresa_id: filial._id,
                usuario_id: mot2._id,
                veiculo_id: v7._id,
                usuario_snapshot: { nome: mot2.nome, matricula: 'M-002' },
                veiculo_snapshot: { placa: v7.placa, modelo: v7.modelo, numero_frota: '38', configuracao_eixos: '7_EIXOS' },
                origem: { cidade: 'Vilhena', estado: 'RO' },
                destino: { cidade: 'Cuiabá', estado: 'MT' },
                regime_carga: 'V/C',
                km_inicial: 80000,
                km_final: 81000,
                data_inicio: new Date('2026-11-28T08:00:00Z'),
                data_fim: new Date('2026-11-30T18:00:00Z'),
                status: 'concluída',
                meta_snapshot: { meta_km_l: 2.10, km_padrao: 1000, origem_meta: 'ROTA_OFICIAL', codigo_eixo: '7_EIXOS', regime_carga: 'V/C' },
            },
        ]);

        await Despesa.create([
            { _id: crypto.randomUUID(), viagem_id: v1Id, tipo: 'ABASTECIMENTO', valor_total: 3250, data: new Date('2026-11-26T12:00:00Z'), litros: 500, valor_litro: 6.5, tipo_combustivel: 'DIESEL_S10', km_atual: 100800 },
            { _id: crypto.randomUUID(), viagem_id: v1Id, tipo: 'ABASTECIMENTO', valor_total: 200, data: new Date('2026-11-26T12:05:00Z'), litros: 50, valor_litro: 4.0, tipo_combustivel: 'ARLA_32', km_atual: 100800 },
            { _id: crypto.randomUUID(), viagem_id: v2Id, tipo: 'ABASTECIMENTO', valor_total: 3575, data: new Date('2026-11-29T10:00:00Z'), litros: 550, valor_litro: 6.5, tipo_combustivel: 'DIESEL_S10', km_atual: 80900 },
        ]);

        const rankingRes = await mediaMetaService.obterMediaRanking({
            user_id: admin._id,
            query: { ciclo: '2026-12', incluir_filiais: 'true' },
        });
        expect(rankingRes.ranking).toHaveLength(2);
        expect(rankingRes.ranking[0].nome).toBe('Carlos Econômico');
        expect(rankingRes.ranking[0].media_real).toBe(2);
        expect(rankingRes.ranking[0].litros_arla).toBe(50);
        expect(rankingRes.ranking[1].saldo_litros).toBeLessThan(0);

        const mensalRes = await mediaMetaService.obterMediaMensalMotorista({
            user_id: mot1._id,
            query: { ciclo: '2026-12', usuario_id: String(mot2._id) },
        });
        expect(mensalRes.motorista._id).toBe(String(mot1._id));
        expect(mensalRes.viagens).toHaveLength(1);
        expect(mensalRes.resumo.saldo_litros).toBeCloseTo(55.56, 2);
    });
});
