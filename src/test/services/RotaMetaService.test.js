// src/test/services/RotaMetaService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { cnpj as cnpjUtil, cpf as cpfUtil } from 'cpf-cnpj-validator';

import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import RotaMeta from '../../models/RotaMeta.js';
import AuditLog from '../../models/AuditLog.js';
import RotaMetaService from '../../services/RotaMetaService.js';

let service;
let seq = 1;

async function criarEmpresa(extra = {}) {
    const id = seq++;
    return await Empresa.create({
        nome_empresa: `Empresa Rota ${id}`,
        cnpj: cnpjUtil.generate(false),
        email: `rota_emp_${id}_${Date.now()}@teste.com`,
        status: 'ativo',
        ...extra,
    });
}

async function criarUsuario(extra = {}) {
    const id = seq++;
    return await Usuario.create({
        nome: `Usuario Rota ${id}`,
        email: `rota_usr_${id}_${Date.now()}@teste.com`,
        senha: 'hash',
        cpf: cpfUtil.generate(false),
        role: 'admin',
        status: 'ativo',
        email_verificado: true,
        ...extra,
    });
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    service = new RotaMetaService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            RotaMeta.deleteMany({}),
            AuditLog.deleteMany({}),
            Usuario.deleteMany({}),
            Empresa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('RotaMetaService (src/test/services/RotaMetaService)', () => {
    it('deve realizar CRUD, importar preset opcional com AuditLog e impedir criação por motorista', async () => {
        const empresa = await criarEmpresa();
        const admin = await criarUsuario({ role: 'admin', empresa_id: empresa._id });
        const motorista = await criarUsuario({ role: 'motorista', empresa_id: empresa._id });

        const presets = service.listarPresets();
        expect(presets.length).toBeGreaterThanOrEqual(1);

        const resImport = await service.importarPreset({
            user_id: admin._id,
            body: { preset: presets[0].codigo, empresa_id: String(empresa._id) },
        });
        expect(resImport.importadas).toBeGreaterThanOrEqual(10);

        const logs = await AuditLog.find({ acao: 'ROTAS_METAS_IMPORTADAS', empresa_id: empresa._id }).lean();
        expect(logs).toHaveLength(1);

        const criada = await service.criar(
            {
                empresa_id: String(empresa._id),
                origem_cidade: 'Porto Velho',
                origem_estado: 'RO',
                unidade_produtora: 'Usina Sinop',
                destino_cidade: 'Vilhena',
                destino_estado: 'RO',
                regime_carga: 'C/C',
                km_padrao: 1500,
                metas_por_eixo: [{ codigo_eixo: '9_EIXOS', meta_km_l: 1.85 }],
                versao_tabela: '2026-Q4',
            },
            { user_id: admin._id }
        );
        expect(criada.metas_por_eixo[0].litros_meta).toBeCloseTo(810.81, 2);

        await expect(
            service.criar(
                {
                    origem_cidade: 'A',
                    destino_cidade: 'B',
                    metas_por_eixo: [{ codigo_eixo: '9_EIXOS', meta_km_l: 2 }],
                },
                { user_id: motorista._id }
            )
        ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('deve impedir vazamento de rotas para motorista sem empresa_id e herdar rotas da matriz na filial', async () => {
        const matriz = await criarEmpresa();
        const filial = await criarEmpresa({ matriz_id: matriz._id, herdar_configuracoes_matriz: true });
        const outra = await criarEmpresa();
        const adminMatriz = await criarUsuario({ role: 'admin', empresa_id: matriz._id });
        const adminOutra = await criarUsuario({ role: 'admin', empresa_id: outra._id });
        const motFilial = await criarUsuario({ role: 'motorista', empresa_id: filial._id });
        const motSemEmpresa = await criarUsuario({ role: 'motorista', empresa_id: null });

        await service.criar(
            {
                empresa_id: String(matriz._id),
                origem_cidade: 'Porto Velho',
                destino_cidade: 'Vilhena',
                metas_por_eixo: [{ codigo_eixo: '7_EIXOS', meta_km_l: 2.1 }],
            },
            { user_id: adminMatriz._id }
        );
        await service.criar(
            {
                empresa_id: String(outra._id),
                origem_cidade: 'São Paulo',
                destino_cidade: 'Campinas',
                metas_por_eixo: [{ codigo_eixo: '7_EIXOS', meta_km_l: 2.5 }],
            },
            { user_id: adminOutra._id }
        );

        // Motorista sem empresa NÃO pode ver rotas de outras empresas
        const resSemEmpresa = await service.listar({ user_id: motSemEmpresa._id, query: {} });
        expect(resSemEmpresa.docs).toHaveLength(0);

        // Motorista da filial enxerga rota herdada da matriz, mas NÃO da outra transportadora
        const resFilial = await service.listar({ user_id: motFilial._id, query: {} });
        expect(resFilial.docs).toHaveLength(1);
        expect(resFilial.docs[0].origem_cidade).toBe('Porto Velho');
    });
});
