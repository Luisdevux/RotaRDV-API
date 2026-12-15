// src/test/services/DespesaService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { cpf as cpfUtil, cnpj as cnpjUtil } from 'cpf-cnpj-validator';

import DespesaService from '../../services/DespesaService.js';
import AuditService from '../../services/AuditService.js';
import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import Despesa from '../../models/Despesa.js';
import AuditLog from '../../models/AuditLog.js';
import DespesaAbastecimento from '../../models/DespesaAbastecimento.js';
import DespesaAlimentacao from '../../models/DespesaAlimentacao.js';
import CustomError from '../../utils/helpers/CustomError.js';

let service;
let contador = 1;

async function criarUsuario(extra = {}) {
    const id = contador++;
    return await Usuario.create({
        nome: `Usuario ${id}`,
        email: `usuario${id}_${Date.now()}@teste.com`,
        senha: 'hash_senha_teste_123',
        cpf: cpfUtil.generate(false),
        cnh: `${Math.floor(10000000000 + Math.random() * 90000000000)}`,
        telefone: '11988887777',
        status: 'ativo',
        role: 'motorista',
        email_verificado: true,
        authProvider: 'local',
        empresa_id: new mongoose.Types.ObjectId(),
        ...extra,
    });
}

async function criarViagem(extra = {}) {
    return await Viagem.create({
        _id: crypto.randomUUID(),
        usuario_id: extra.usuario_id || new mongoose.Types.ObjectId(),
        veiculo_id: extra.veiculo_id || new mongoose.Types.ObjectId(),
        origem: { cidade: 'Curitiba', estado: 'PR' },
        destino: { cidade: 'Florianópolis', estado: 'SC' },
        km_inicial: 20000,
        status: 'em_andamento',
        data_inicio: new Date('2026-01-01T00:00:00.000Z'),
        usuario_snapshot: { nome: 'Motorista', email: 'motorista@teste.com' },
        veiculo_snapshot: { placa: 'ABC1D23', modelo: 'Volvo FH 540' },
        empresa_id: new mongoose.Types.ObjectId(),
        ...extra,
    });
}

async function criarDespesa(tipo, extra = {}) {
    const base = {
        _id: crypto.randomUUID(),
        tipo,
        valor_total: 100,
        data: new Date(),
        local: 'Posto Rodoviário',
        descricao: 'Teste',
        ...extra,
    };

    if (tipo === 'ABASTECIMENTO') {
        return await DespesaAbastecimento.create({
            ...base,
            litros: extra.litros || 100,
            valor_litro: extra.valor_litro || 6.00,
            valor_total: extra.valor_total || 600,
            tipo_combustivel: extra.tipo_combustivel || 'DIESEL_S10',
            km_atual: extra.km_atual || 20500,
        });
    }

    if (tipo === 'ALIMENTACAO') {
        return await DespesaAlimentacao.create({
            ...base,
            tipo_refeicao: extra.tipo_refeicao || 'Almoço',
            valor_total: extra.valor_total || 60,
        });
    }

    return await Despesa.create(base);
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    service = new DespesaService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            Usuario.deleteMany({}),
            Viagem.deleteMany({}),
            Despesa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('Unitário: DespesaService (Regras de Negócio de Despesas)', () => {
    describe('Criação de Despesa', () => {
        it('deve registrar despesa com sucesso quando os dados forem válidos', async () => {
            const empresaId = new mongoose.Types.ObjectId();
            const motorista = await criarUsuario({ empresa_id: empresaId });
            const viagem = await criarViagem({ usuario_id: motorista._id, empresa_id: empresaId });

            const payload = {
                viagem_id: viagem._id,
                tipo: 'ALIMENTACAO',
                valor_total: 45,
                data: new Date(),
                tipo_refeicao: 'Almoço',
                local: 'Posto Rodovia',
            };

            const despesaCriada = await service.criar(payload, { user_id: motorista._id });
            expect(despesaCriada).toBeDefined();
            expect(despesaCriada.tipo).toBe('ALIMENTACAO');
            expect(despesaCriada.valor_total).toBe(45);
        });

        it('deve lançar CustomError 404 se a viagem vinculada não existir', async () => {
            const motorista = await criarUsuario();
            const payload = {
                viagem_id: crypto.randomUUID(),
                tipo: 'ALIMENTACAO',
                valor_total: 45,
                data: new Date(),
            };

            let erro;
            try {
                await service.criar(payload, { user_id: motorista._id });
            } catch (err) {
                erro = err;
            }

            expect(erro).toBeInstanceOf(CustomError);
            expect(erro.statusCode).toBe(404);
            expect(erro.errorType).toBe('resourceNotFound');
        });

        it('deve lançar CustomError 403 se o motorista tentar lançar despesa em viagem de outro motorista', async () => {
            const motorista1 = await criarUsuario();
            const motorista2 = await criarUsuario();
            const viagemMotorista2 = await criarViagem({ usuario_id: motorista2._id });

            const payload = {
                viagem_id: viagemMotorista2._id,
                tipo: 'ALIMENTACAO',
                valor_total: 50,
                data: new Date(),
            };

            let erro;
            try {
                await service.criar(payload, { user_id: motorista1._id });
            } catch (err) {
                erro = err;
            }

            expect(erro).toBeInstanceOf(CustomError);
            expect(erro.statusCode).toBe(403);
            expect(erro.errorType).toBe('forbidden');
        });

        it('deve lançar CustomError 400 se a viagem estiver com status cancelada', async () => {
            const motorista = await criarUsuario();
            const viagemCancelada = await criarViagem({
                usuario_id: motorista._id,
                status: 'cancelada',
            });

            const payload = {
                viagem_id: viagemCancelada._id,
                tipo: 'ALIMENTACAO',
                valor_total: 50,
                data: new Date(),
            };

            let erro;
            try {
                await service.criar(payload, { user_id: motorista._id });
            } catch (err) {
                erro = err;
            }

            expect(erro).toBeInstanceOf(CustomError);
            expect(erro.statusCode).toBe(400);
            expect(erro.errorType).toBe('validation');
            expect(erro.field).toBe('viagem_id');
        });
    });

    describe('Exclusão de Despesa', () => {
        it('deve lançar CustomError 400 ao tentar excluir despesa vinculada a viagem concluída', async () => {
            const motorista = await criarUsuario();
            const viagemConcluida = await criarViagem({
                usuario_id: motorista._id,
                status: 'concluída',
                km_final: 25000,
            });

            const despesa = await criarDespesa('ALIMENTACAO', { viagem_id: viagemConcluida._id });

            let erro;
            try {
                await service.deletar(despesa._id, { user_id: motorista._id });
            } catch (err) {
                erro = err;
            }

            expect(erro).toBeInstanceOf(CustomError);
            expect(erro.statusCode).toBe(400);
            expect(erro.errorType).toBe('validation');
            expect(await Despesa.findById(despesa._id)).not.toBeNull();
        });

        it('deve permitir exclusão de despesa vinculada a viagem em andamento', async () => {
            const motorista = await criarUsuario();
            const viagemAtiva = await criarViagem({
                usuario_id: motorista._id,
                status: 'em_andamento',
            });

            const despesa = await criarDespesa('ALIMENTACAO', { viagem_id: viagemAtiva._id });

            const res = await service.deletar(despesa._id, { user_id: motorista._id });
            expect(res).toBeDefined();
            expect(await Despesa.findById(despesa._id)).toBeNull();
        });
    });

    describe('Isolamento Multi-Tenant e Proteção contra IDOR', () => {
        it('deve bloquear consulta individual (GET /despesas/:id) por motorista de outra viagem', async () => {
            const motoristaDono = await criarUsuario();
            const motoristaIntruso = await criarUsuario();
            const viagem = await criarViagem({ usuario_id: motoristaDono._id });
            const despesa = await criarDespesa('ALIMENTACAO', { viagem_id: viagem._id });

            let erro;
            try {
                await service.listar({
                    params: { id: despesa._id },
                    user_id: motoristaIntruso._id,
                });
            } catch (err) {
                erro = err;
            }

            expect(erro).toBeInstanceOf(CustomError);
            expect(erro.statusCode).toBe(403);
        });

        it('deve impedir que admin de outra empresa crie, visualize ou delete despesa alheia', async () => {
            const empresaA = new mongoose.Types.ObjectId();
            const empresaB = new mongoose.Types.ObjectId();
            const motoristaA = await criarUsuario({ empresa_id: empresaA });
            const adminEmpresaB = await criarUsuario({ role: 'admin', empresa_id: empresaB });
            const viagemEmpresaA = await criarViagem({
                usuario_id: motoristaA._id,
                empresa_id: empresaA,
            });
            const despesaEmpresaA = await criarDespesa('ALIMENTACAO', { viagem_id: viagemEmpresaA._id });

            await expect(
                service.listar({ params: { id: despesaEmpresaA._id }, user_id: adminEmpresaB._id })
            ).rejects.toMatchObject({ statusCode: 403 });

            await expect(
                service.criar(
                    {
                        viagem_id: viagemEmpresaA._id,
                        tipo: 'ALIMENTACAO',
                        valor_total: 40,
                        data: new Date(),
                    },
                    { user_id: adminEmpresaB._id }
                )
            ).rejects.toMatchObject({ statusCode: 403 });

            await expect(
                service.deletar(despesaEmpresaA._id, { user_id: adminEmpresaB._id })
            ).rejects.toMatchObject({ statusCode: 403 });
        });
    });

    describe('Evolução — Nº Nota, Monotonicidade, Auditoria, Edição Auditada e Anti-Spoofing', () => {
        it('deve validar numero_nota configurável, monotonicidade de KM, atualizar ultimo_local_abastecimento e impedir spoofing de status_auditoria', async () => {
            const empresa = await Empresa.create({
                nome_empresa: 'Trans Combustivel',
                cnpj: cnpjUtil.generate(false),
                email: `emp_desp_${Date.now()}@teste.com`,
                status: 'ativo',
                configuracoes: {
                    combustivel: { exigir_numero_nota_abastecimento: true, tolerancia_bomba_reais: 0.10 },
                },
            });
            const veiculo = await Veiculo.create({
                placa: `DSP${contador % 10}A${(contador + 2) % 100}`.padEnd(7, '1'),
                modelo: 'Volvo FH',
                combustivel_preferencial: 'DIESEL_S10',
                capacidade_tanque: 900,
                km_atual: 306737,
                empresa_id: empresa._id,
                status: 'ativo',
            });
            const motorista = await criarUsuario({ empresa_id: empresa._id, veiculo_id: veiculo._id });
            const viagem = await criarViagem({
                usuario_id: motorista._id,
                veiculo_id: veiculo._id,
                empresa_id: empresa._id,
                km_inicial: 306737,
                data_inicio: new Date('2026-02-01T08:00:00Z'),
            });

            // Rejeita sem numero_nota
            await expect(
                service.criar({
                    viagem_id: viagem._id,
                    tipo: 'ABASTECIMENTO',
                    litros: 511,
                    valor_litro: 6.53,
                    valor_total: 3336.83,
                    tipo_combustivel: 'DIESEL_S10',
                    km_atual: 307958,
                    data: new Date('2026-02-02T10:00:00Z'),
                    local: 'VHA',
                }, { user_id: motorista._id })
            ).rejects.toMatchObject({ statusCode: 400, field: 'numero_nota' });

            // Aceita com numero_nota e ignora tentativa de spoofing status_auditoria='aprovada'
            const d1 = await service.criar({
                viagem_id: viagem._id,
                tipo: 'ABASTECIMENTO',
                numero_nota: '824693',
                litros: 511,
                valor_litro: 6.53,
                valor_total: 3336.83,
                tipo_combustivel: 'DIESEL_S10',
                km_atual: 307958,
                data: new Date('2026-02-02T10:00:00Z'),
                local: 'VHA',
                status_auditoria: 'aprovada',
            }, { user_id: motorista._id });

            expect(d1.numero_nota).toBe('824693');
            expect(d1.status_auditoria).toBe('pendente');
            const veicDb = await Veiculo.findById(veiculo._id).lean();
            expect(veicDb.ultimo_local_abastecimento).toBe('VHA');

            // Monotonicidade de KM no abastecimento seguinte
            await expect(
                service.criar({
                    viagem_id: viagem._id,
                    tipo: 'ABASTECIMENTO',
                    numero_nota: '670265',
                    litros: 449.22,
                    valor_litro: 6.33,
                    valor_total: 2843.56,
                    tipo_combustivel: 'DIESEL_S10',
                    km_atual: 307500,
                    data: new Date('2026-02-11T10:00:00Z'),
                    local: 'C. do Jamari',
                }, { user_id: motorista._id })
            ).rejects.toMatchObject({ statusCode: 400, field: 'km_atual' });

            await Promise.all([Empresa.deleteMany({}), Veiculo.deleteMany({}), AuditLog.deleteMany({})]);
        });

        it('deve permitir edição auditada, aprovação/reprovação individual e em lote para gestor, bloqueando motorista', async () => {
            const empresaId = new mongoose.Types.ObjectId();
            const gestor = await criarUsuario({ role: 'gestor', empresa_id: empresaId });
            const motorista = await criarUsuario({ role: 'motorista', empresa_id: empresaId });
            const viagem = await criarViagem({ usuario_id: motorista._id, empresa_id: empresaId });
            const despesa = await criarDespesa('ALIMENTACAO', { viagem_id: viagem._id, valor_total: 45 });

            await expect(service.atualizar(despesa._id, { valor_total: 50 }, { user_id: motorista._id }))
                .rejects.toMatchObject({ statusCode: 403 });
            await expect(service.auditar(despesa._id, { status_auditoria: 'aprovada' }, { user_id: motorista._id }))
                .rejects.toMatchObject({ statusCode: 403 });

            const editada = await service.atualizar(despesa._id, {
                valor_total: 48.5,
                numero_nota: 'NF-991',
                motivo_edicao: 'Ajuste conforme cupom fiscal',
            }, { user_id: gestor._id, headers: { 'user-agent': 'vitest' }, ip: '127.0.0.1' });
            expect(editada.valor_total).toBe(48.5);

            const reprovada = await service.auditar(despesa._id, {
                status_auditoria: 'reprovada',
                motivo_reprovacao: 'Cupom ilegível',
            }, { user_id: gestor._id });
            expect(reprovada.status_auditoria).toBe('reprovada');
            expect(reprovada.auditoria.motivo_reprovacao).toBe('Cupom ilegível');

            const lote = await service.auditarLote({
                ids: [despesa._id],
                status_auditoria: 'aprovada',
                motivo_reprovacao: '',
            }, { user_id: gestor._id });
            expect(lote.atualizadas).toBe(1);

            const auditService = new AuditService();
            const logs = await auditService.listar({ user_id: gestor._id, query: { entidade: 'Despesa' } });
            expect(logs.docs.map((l) => l.acao)).toEqual(
                expect.arrayContaining(['DESPESA_EDITADA', 'DESPESA_REPROVADA', 'DESPESA_APROVADA'])
            );
            await AuditLog.deleteMany({});
        });
    });
});
