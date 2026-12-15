// src/test/services/JornadaService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { cnpj as cnpjUtil, cpf as cpfUtil } from 'cpf-cnpj-validator';

import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import JornadaDiaria from '../../models/JornadaDiaria.js';
import FechamentoRdv from '../../models/FechamentoRdv.js';
import AuditLog from '../../models/AuditLog.js';
import JornadaService from '../../services/JornadaService.js';

let service;
let seq = 1;

function nextPlaca() {
    const id = seq++;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return `${chars[id % 26]}${chars[(id + 1) % 26]}${chars[(id + 6) % 26]}${id % 10}${chars[(id + 9) % 26]}${(id + 3) % 10}${(id + 7) % 10}`;
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    service = new JornadaService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            JornadaDiaria.deleteMany({}),
            FechamentoRdv.deleteMany({}),
            AuditLog.deleteMany({}),
            Veiculo.deleteMany({}),
            Usuario.deleteMany({}),
            Empresa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('JornadaService (src/test/services/JornadaService)', () => {
    it('deve criar jornada calculando ciclo 21→20, preservar eventos em atualização parcial e manter data_referencia imutável em atualizarPorId', async () => {
        const empresa = await Empresa.create({
            nome_empresa: 'Trans Jornada Ltda',
            cnpj: cnpjUtil.generate(false),
            email: `jor_${Date.now()}@teste.com`,
            status: 'ativo',
            configuracoes: { rdv: { dia_inicio_ciclo: 21 } },
        });
        const veiculo = await Veiculo.create({
            placa: nextPlaca(),
            modelo: 'Scania R500',
            combustivel_preferencial: 'DIESEL_S10',
            empresa_id: empresa._id,
            status: 'ativo',
        });
        const gestor = await Usuario.create({
            nome: 'Gestor Jornada',
            email: `gestor_j_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'gestor',
            empresa_id: empresa._id,
            status: 'ativo',
            email_verificado: true,
        });
        const motorista = await Usuario.create({
            nome: 'Motorista Jornada',
            email: `mot_j_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresa._id,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
        });

        const criada = await service.salvarOuAtualizar(
            {
                data_referencia: '2026-11-21',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'PVH', hora: '06:00', km: 100000 },
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'JPR', hora_inicio: '18:00', km: 100350 },
                eventos: [
                    { local: 'Base PVH', hora_inicio: '06:15', hora_termino: '07:30', categoria: 'CARREGAMENTO' },
                ],
                ocorrencias: [
                    { local: 'BR-364', descricao: 'Parada PRF de rotina', autorizado_por: 'SSMA' },
                ],
            },
            { user_id: motorista._id }
        );
        expect(criada.ciclo_referencia).toBe('2026-12');
        expect(criada.eventos).toHaveLength(1);
        expect(criada.ocorrencias).toHaveLength(1);

        // Atualização parcial feita pelo gestor sem enviar eventos/ocorrencias DEVE preservar os já salvos
        const editada = await service.salvarOuAtualizar(
            {
                usuario_id: String(motorista._id),
                data_referencia: '2026-11-21',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'PVH', hora: '06:30', km: 100000 },
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'JPR', hora_inicio: '18:00', km: 100350 },
            },
            { user_id: gestor._id }
        );
        expect(editada.inicio_jornada.hora).toBe('06:30');
        expect(editada.eventos).toHaveLength(1);
        expect(editada.ocorrencias).toHaveLength(1);

        // atualizarPorId não pode sobrescrever data_referencia para outro dia
        const atualizadaPorId = await service.atualizarPorId(
            criada._id,
            { data_referencia: '2026-11-28', observacoes: 'Ajuste pontual' },
            { user_id: gestor._id }
        );
        expect(atualizadaPorId.data_referencia).toBe('2026-11-21');
        expect(atualizadaPorId.observacoes).toBe('Ajuste pontual');
    });

    it('deve aplicar RBAC multi-tenant e rejeitar query params inválidos com 400', async () => {
        const empA = await Empresa.create({ nome_empresa: 'Emp A', cnpj: cnpjUtil.generate(false), email: `ea_${Date.now()}@t.com`, status: 'ativo' });
        const empB = await Empresa.create({ nome_empresa: 'Emp B', cnpj: cnpjUtil.generate(false), email: `eb_${Date.now()}@t.com`, status: 'ativo' });
        const gestorA = await Usuario.create({ nome: 'Gestor A', email: `ga_${Date.now()}@t.com`, senha: 'h', cpf: cpfUtil.generate(false), role: 'gestor', empresa_id: empA._id, status: 'ativo', email_verificado: true });
        const motB = await Usuario.create({ nome: 'Mot B', email: `mb_${Date.now()}@t.com`, senha: 'h', cpf: cpfUtil.generate(false), role: 'motorista', empresa_id: empB._id, status: 'ativo', email_verificado: true });

        await expect(
            service.salvarOuAtualizar({ usuario_id: String(motB._id), data_referencia: '2026-11-22', tipo_dia: 'FOLGA', cidade_folga: 'PVH' }, { user_id: gestorA._id })
        ).rejects.toMatchObject({ statusCode: 403 });

        await expect(
            service.listar({ user_id: gestorA._id, query: { usuario_id: 'invalido' } })
        ).rejects.toMatchObject({ statusCode: 400, field: 'usuario_id' });

        await expect(
            service.listar({ user_id: gestorA._id, query: { ciclo: '2026-13' } })
        ).rejects.toMatchObject({ statusCode: 400, field: 'ciclo' });
    });
});
