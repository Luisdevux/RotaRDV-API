// src/test/services/AnalyticsAndSecurity.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { cnpj as cnpjUtil, cpf as cpfUtil } from 'cpf-cnpj-validator';

import AnalyticsService from '../../services/AnalyticsService.js';
import EmpresaService from '../../services/EmpresaService.js';
import UsuarioService from '../../services/UsuarioService.js';
import DespesaService from '../../services/DespesaService.js';
import Usuario from '../../models/Usuario.js';
import Empresa from '../../models/Empresa.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import Despesa from '../../models/Despesa.js';
import DespesaAbastecimento from '../../models/DespesaAbastecimento.js';
import DespesaManutencao from '../../models/DespesaManutencao.js';
import CustomError from '../../utils/helpers/CustomError.js';

let analyticsService;
let empresaService;
let usuarioService;
let despesaService;
let seq = 1;

async function mkEmpresa(extra = {}) {
    const n = seq++;
    return Empresa.create({
        nome_empresa: `Transp ${n}`,
        cnpj: cnpjUtil.generate(false),
        email: `emp${n}_${Date.now()}@transp.test`,
        status: 'ativo',
        ...extra,
    });
}

async function mkUser(extra = {}) {
    const n = seq++;
    return Usuario.create({
        nome: `User ${n}`,
        email: `u${n}_${Date.now()}@transp.test`,
        senha: 'hash_value_placeholder',
        cpf: cpfUtil.generate(false),
        cnh: `${Math.floor(10000000000 + Math.random() * 89999999999)}`,
        status: 'ativo',
        role: 'motorista',
        email_verificado: true,
        authProvider: 'local',
        ...extra,
    });
}

async function mkVeiculo(extra = {}) {
    const n = seq++;
    return Veiculo.create({
        placa: `TST${n % 10}A${String(n).padStart(2, '0')}`.slice(0, 7),
        modelo: 'Scania R450',
        ano_fabricacao: 2023,
        combustivel_preferencial: 'DIESEL_S10',
        status: 'ativo',
        ...extra,
    });
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    analyticsService = new AnalyticsService();
    empresaService = new EmpresaService();
    usuarioService = new UsuarioService();
    despesaService = new DespesaService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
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

describe('Segurança Multi-Tenant & AnalyticsService', () => {
    it('bloqueia IDOR cross-tenant: admin/gestor da Empresa A não acessa Empresa B', async () => {
        const empA = await mkEmpresa({ nome_empresa: 'Empresa A' });
        const empB = await mkEmpresa({ nome_empresa: 'Empresa B' });
        const adminA = await mkUser({ role: 'admin', empresa_id: empA._id });
        const gestorA = await mkUser({ role: 'gestor', empresa_id: empA._id });
        const userB = await mkUser({ role: 'motorista', empresa_id: empB._id });

        await expect(
            empresaService.obterDashboard(empB._id, { user_id: adminA._id })
        ).rejects.toMatchObject({ statusCode: 403 });

        await expect(
            empresaService.listarMotoristas(empB._id, { user_id: gestorA._id, query: {} })
        ).rejects.toMatchObject({ statusCode: 403 });

        await expect(
            usuarioService.deletar(userB._id, { user_id: adminA._id })
        ).rejects.toMatchObject({ statusCode: 403 });
    });

    it('bloqueia elevação de privilégio de motorista nas rotas administrativas de empresa', async () => {
        const emp = await mkEmpresa();
        const motorista = await mkUser({ role: 'motorista', empresa_id: emp._id });

        await expect(
            empresaService.obterDashboard(emp._id, { user_id: motorista._id })
        ).rejects.toMatchObject({ statusCode: 403 });

        await expect(
            empresaService.listarMotoristas(emp._id, { user_id: motorista._id, query: {} })
        ).rejects.toMatchObject({ statusCode: 403 });

        await expect(
            empresaService.atualizar(emp._id, { nome_empresa: 'Hackeada' }, { user_id: motorista._id })
        ).rejects.toMatchObject({ statusCode: 403 });

        // Motorista ainda pode consultar os dados básicos da própria empresa (GET /empresas/:id)
        const leituraBasica = await empresaService.listar({ user_id: motorista._id, params: { id: String(emp._id) } });
        expect(String(leituraBasica._id)).toBe(String(emp._id));
    });

    it('revoga refreshtoken imediatamente ao inativar usuário e bloqueia motorista de alterar próprio status', async () => {
        const emp = await mkEmpresa();
        const admin = await mkUser({ role: 'admin', empresa_id: emp._id });
        const motorista = await mkUser({ role: 'motorista', empresa_id: emp._id, refreshtoken: 'tok-ativo-123' });

        await expect(
            usuarioService.atualizarStatus(motorista._id, { status: 'inativo' }, { user_id: motorista._id })
        ).rejects.toBeInstanceOf(CustomError);

        await usuarioService.atualizarStatus(motorista._id, { status: 'inativo' }, { user_id: admin._id });
        const reloaded = await Usuario.findById(motorista._id).select('+refreshtoken');
        expect(reloaded.status).toBe('inativo');
        expect(reloaded.refreshtoken).toBeNull();
    });

    it('gera dashboard analítico completo com KPIs, rankings, série temporal, alertas e consolidação Matriz+Filial', async () => {
        const matriz = await mkEmpresa({ nome_empresa: 'Matriz Log' });
        const admin = await mkUser({ role: 'admin', empresa_id: matriz._id });
        await Empresa.findByIdAndUpdate(matriz._id, { admin_id: admin._id });
        const filial = await mkEmpresa({ nome_empresa: 'Filial Sul', matriz_id: matriz._id, admin_id: admin._id });

        const v1 = await mkVeiculo({ empresa_id: matriz._id, placa: 'AAA1B23', modelo: 'Volvo FH 540' });
        const v2 = await mkVeiculo({ empresa_id: filial._id, placa: 'BBB2C34', modelo: 'Scania S500' });
        const m1 = await mkUser({ role: 'motorista', empresa_id: matriz._id, nome: 'Carlos Mot', veiculo_id: v1._id });
        const m2 = await mkUser({ role: 'motorista', empresa_id: filial._id, nome: 'Pedro SemCam', veiculo_id: null });

        const now = new Date();
        const dezDiasAtras = new Date(Date.now() - 10 * 86400_000);

        const vg1 = await Viagem.create({
            _id: crypto.randomUUID(),
            usuario_id: m1._id,
            empresa_id: matriz._id,
            usuario_snapshot: { nome: m1.nome, email: m1.email },
            veiculo_id: v1._id,
            veiculo_snapshot: { placa: v1.placa, modelo: v1.modelo },
            origem: { cidade: 'Vilhena', estado: 'RO' },
            destino: { cidade: 'Cuiabá', estado: 'MT' },
            data_inicio: now,
            km_inicial: 10000,
            km_final: 10800,
            status: 'concluída',
        });

        const vg2 = await Viagem.create({
            _id: crypto.randomUUID(),
            usuario_id: m2._id,
            empresa_id: filial._id,
            usuario_snapshot: { nome: m2.nome, email: m2.email },
            veiculo_id: v2._id,
            veiculo_snapshot: { placa: v2.placa, modelo: v2.modelo },
            origem: { cidade: 'Curitiba', estado: 'PR' },
            destino: { cidade: 'Joinville', estado: 'SC' },
            data_inicio: dezDiasAtras,
            km_inicial: 5000,
            status: 'em_andamento',
        });

        await DespesaAbastecimento.create({
            _id: crypto.randomUUID(),
            viagem_id: vg1._id,
            valor_total: 1200,
            data: now,
            litros: 200,
            valor_litro: 6,
            tipo_combustivel: 'DIESEL_S10',
            km_atual: 10400,
            foto_anexo: 'https://cdn.example/nota1.jpg',
        });

        await DespesaManutencao.create({
            _id: crypto.randomUUID(),
            viagem_id: vg2._id,
            valor_total: 1500,
            data: now,
            oficina_nome: 'Auto Center Sul',
            foto_anexo: '',
        });

        // Consolidado Matriz + Filial
        const dash = await analyticsService.obterDashboardAnalitico({
            user_id: admin._id,
            validatedQuery: { periodo: '30d', incluir_filiais: true },
        });

        expect(dash.escopo.modo).toBe('grupo');
        expect(dash.escopo.empresas_incluidas).toBe(2);
        expect(dash.kpis.total_despesas).toBe(2700);
        expect(dash.kpis.total_km_rodado).toBe(800);
        expect(dash.kpis.media_consumo_frota).toBe(4);
        expect(dash.kpis.despesas_sem_comprovante_qtd).toBe(1);
        expect(dash.kpis.compliance_comprovantes_pct).toBe(50);
        expect(dash.ranking_veiculos).toHaveLength(2);
        expect(dash.ranking_motoristas).toHaveLength(2);
        expect(dash.top_rotas.length).toBeGreaterThanOrEqual(2);
        expect(dash.evolucao.length).toBeGreaterThanOrEqual(30);
        expect(dash.alertas.some((a) => a.tipo === 'sem_comprovante')).toBe(true);
        expect(dash.alertas.some((a) => a.tipo === 'viagem_longa')).toBe(true);
        expect(dash.alertas.some((a) => a.tipo === 'motorista_sem_veiculo')).toBe(true);

        // Despesas com filtro sem_comprovante e incluir_viagem
        const despSemNota = await despesaService.listar({
            user_id: admin._id,
            params: {},
            validatedQuery: {
                incluir_filiais: true,
                sem_comprovante: true,
                incluir_viagem: true,
                page: 1,
                limite: 10,
            },
        });
        expect(despSemNota.docs).toHaveLength(1);
        expect(despSemNota.docs[0].viagem_resumo?.veiculo_snapshot?.placa).toBe('BBB2C34');
    });

    it('restringe Analytics SaaS exclusivamente ao superAdmin', async () => {
        const emp = await mkEmpresa();
        const admin = await mkUser({ role: 'admin', empresa_id: emp._id });
        const superAdmin = await mkUser({ role: 'superAdmin' });

        await expect(analyticsService.obterVisaoSaas({ user_id: admin._id })).rejects.toMatchObject({ statusCode: 403 });

        const saas = await analyticsService.obterVisaoSaas({ user_id: superAdmin._id });
        expect(saas.resumo.total_empresas).toBe(1);
        expect(saas.ranking_empresas).toHaveLength(1);
    });
});
