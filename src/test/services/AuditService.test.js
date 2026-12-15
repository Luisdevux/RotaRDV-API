// src/test/services/AuditService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { cnpj as cnpjUtil, cpf as cpfUtil } from 'cpf-cnpj-validator';

import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import AuditLog from '../../models/AuditLog.js';
import AuditService from '../../services/AuditService.js';

let service;
let seq = 1;

async function criarEmpresa() {
    const id = seq++;
    return await Empresa.create({
        nome_empresa: `Empresa Audit ${id}`,
        cnpj: cnpjUtil.generate(false),
        email: `audit_emp_${id}_${Date.now()}@teste.com`,
        status: 'ativo',
    });
}

async function criarUsuario(extra = {}) {
    const id = seq++;
    return await Usuario.create({
        nome: `Usuario Audit ${id}`,
        email: `audit_usr_${id}_${Date.now()}@teste.com`,
        senha: 'hash_super_secreto',
        cpf: cpfUtil.generate(false),
        status: 'ativo',
        role: 'gestor',
        email_verificado: true,
        authProvider: 'local',
        ...extra,
    });
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    service = new AuditService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            AuditLog.deleteMany({}),
            Usuario.deleteMany({}),
            Empresa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('AuditService (src/test/services/AuditService)', () => {
    it('deve gravar log imutável removendo campos sensíveis dos snapshots antes/depois', async () => {
        const emp = await criarEmpresa();
        const gestor = await criarUsuario({ empresa_id: emp._id, role: 'gestor' });

        const log = await AuditService.registrar({
            empresaId: emp._id,
            ator: gestor,
            acao: 'USUARIO_STATUS_ALTERADO',
            entidade: 'Usuario',
            entidadeId: String(gestor._id),
            antes: { nome: 'Teste', senha: 'secret', refreshtoken: 'rt_123' },
            depois: { nome: 'Teste', status: 'inativo', senha: 'secret' },
            motivo: 'Desligamento',
            req: { ip: '10.0.0.5', headers: { 'user-agent': 'vitest-agent' } },
        });

        expect(log).not.toBeNull();
        expect(log.antes.senha).toBeUndefined();
        expect(log.antes.refreshtoken).toBeUndefined();
        expect(log.depois.senha).toBeUndefined();
        expect(log.ip).toBe('10.0.0.5');
        expect(log.motivo).toBe('Desligamento');
    });

    it('deve isolar logs por tenant, bloquear motorista com 403 e rejeitar ator_id inválido com 400', async () => {
        const empA = await criarEmpresa();
        const empB = await criarEmpresa();
        const gestorA = await criarUsuario({ empresa_id: empA._id, role: 'gestor' });
        const gestorB = await criarUsuario({ empresa_id: empB._id, role: 'gestor' });
        const motoristaA = await criarUsuario({ empresa_id: empA._id, role: 'motorista' });

        await AuditService.registrar({ empresaId: empA._id, ator: gestorA, acao: 'DESPESA_APROVADA', entidade: 'Despesa', entidadeId: 'd-1' });
        await AuditService.registrar({ empresaId: empB._id, ator: gestorB, acao: 'DESPESA_REPROVADA', entidade: 'Despesa', entidadeId: 'd-2' });

        const resA = await service.listar({ user_id: gestorA._id, query: { entidade: 'Despesa' } });
        expect(resA.totalDocs).toBe(1);
        expect(resA.docs[0].entidade_id).toBe('d-1');

        await expect(service.listar({ user_id: motoristaA._id, query: {} }))
            .rejects.toMatchObject({ statusCode: 403 });

        await expect(service.listar({ user_id: gestorA._id, query: { ator_id: 'id-invalido' } }))
            .rejects.toMatchObject({ statusCode: 400, field: 'ator_id' });
    });
});
