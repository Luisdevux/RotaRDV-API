// src/test/services/RelatorioEnvelopeService.test.js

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
import RelatorioEnvelopeService from '../../services/RelatorioEnvelopeService.js';

let service;
let seq = 1;

function nextPlaca() {
    const id = seq++;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    return `${chars[id % 26]}${chars[(id + 2) % 26]}${chars[(id + 5) % 26]}${id % 10}${chars[(id + 8) % 26]}${(id + 1) % 10}${(id + 3) % 10}`;
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    service = new RelatorioEnvelopeService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            Empresa.deleteMany({}),
            Usuario.deleteMany({}),
            Veiculo.deleteMany({}),
            Viagem.deleteMany({}),
            Despesa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('RelatorioEnvelopeService (src/test/services/RelatorioEnvelopeService)', () => {
    it('deve consolidar Frente (abastecimentos separados de Arla 32) e Verso (trechos expandidos) conforme Documento 38', async () => {
        const empresa = await Empresa.create({
            nome_empresa: 'Transportadora Envelope Ltda',
            cnpj: cnpjUtil.generate(false),
            email: `env_${Date.now()}@teste.com`,
            status: 'ativo',
        });
        const veiculo = await Veiculo.create({
            placa: nextPlaca(),
            modelo: 'Volvo FH 540',
            numero_frota: '18',
            combustivel_preferencial: 'DIESEL_S10',
            ultimo_local_abastecimento: 'C. do Jamari',
            empresa_id: empresa._id,
            status: 'ativo',
        });
        const motorista = await Usuario.create({
            nome: 'Carlos Envelope',
            email: `mot_env_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresa._id,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
        });

        const viagemId = crypto.randomUUID();
        await Viagem.create({
            _id: viagemId,
            empresa_id: empresa._id,
            usuario_id: motorista._id,
            veiculo_id: veiculo._id,
            usuario_snapshot: { nome: motorista.nome, email: motorista.email },
            veiculo_snapshot: { placa: veiculo.placa, modelo: veiculo.modelo, numero_frota: '18' },
            origem: { local_nome: 'Usina Nova Mutum', cidade: 'Nova Mutum', estado: 'MT' },
            destino: { local_nome: 'Base Porto Velho', cidade: 'Porto Velho', estado: 'RO' },
            local_km_anterior: 'C. do Jamari',
            km_inicial: 306737,
            data_inicio: new Date('2026-02-01T08:00:00Z'),
            status: 'em_andamento',
            trechos: [
                {
                    _id: crypto.randomUUID(),
                    data: new Date('2026-02-01T08:00:00Z'),
                    origem_nome: 'Usina Nova Mutum',
                    origem_cidade: 'N. Mutum',
                    origem_estado: 'MT',
                    destino_nome: 'Base Porto Velho',
                    destino_cidade: 'PVH',
                    destino_estado: 'RO',
                    capacidade_utilizada: 63000,
                    unidade_carga: 'L',
                },
                {
                    _id: crypto.randomUUID(),
                    data: new Date('2026-02-15T08:00:00Z'),
                    origem_nome: 'Base Porto Velho',
                    origem_cidade: 'VHA',
                    origem_estado: 'RO',
                    destino_nome: 'M1 Posto',
                    destino_cidade: 'VHA',
                    destino_estado: 'RO',
                    capacidade_utilizada: 66000,
                    unidade_carga: 'L',
                },
            ],
        });

        await Despesa.create([
            {
                _id: crypto.randomUUID(),
                viagem_id: viagemId,
                tipo: 'ABASTECIMENTO',
                numero_nota: '829119',
                litros: 23.01,
                valor_litro: 6.3899,
                valor_total: 147.03,
                tipo_combustivel: 'DIESEL_S10',
                km_atual: 309566,
                local: 'VHA',
                data: new Date('2026-02-18T11:00:00Z'),
            },
            {
                _id: crypto.randomUUID(),
                viagem_id: viagemId,
                tipo: 'ABASTECIMENTO',
                numero_nota: '829120',
                litros: 30,
                valor_litro: 4.0,
                valor_total: 120.0,
                tipo_combustivel: 'ARLA_32',
                km_atual: 309566,
                local: 'VHA',
                data: new Date('2026-02-18T11:05:00Z'),
            },
        ]);

        const envelope = await service.gerarEnvelope({
            user_id: motorista._id,
            query: { data_inicio: '2026-02-01', data_fim: '2026-02-28' },
        });

        expect(envelope.frente_abastecimentos).toHaveLength(2);
        expect(envelope.frente_abastecimentos[0].numero_nota).toBe('829119');
        expect(envelope.frente_abastecimentos[0].valor_litro).toBe(6.3899);
        expect(envelope.verso_viagens_realizadas).toHaveLength(2);
        expect(envelope.verso_viagens_realizadas[1].origem).toContain('Base Porto Velho');
        expect(envelope.verso_viagens_realizadas[1].destino).toContain('M1 Posto');
        expect(envelope.totais.total_litros_combustivel).toBe(23.01);
        expect(envelope.totais.total_litros_arla).toBe(30);
    });

    it('deve retornar viagens próprias para motorista sem empresa_id e validar query params inválidos com 400', async () => {
        const veiculo = await Veiculo.create({
            placa: nextPlaca(),
            modelo: 'Scania R450',
            combustivel_preferencial: 'DIESEL_S10',
            status: 'ativo',
        });
        const motoristaAutonomo = await Usuario.create({
            nome: 'Autônomo Sem Empresa',
            email: `autonomo_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: null,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
        });

        await Viagem.create({
            _id: crypto.randomUUID(),
            empresa_id: null,
            usuario_id: motoristaAutonomo._id,
            veiculo_id: veiculo._id,
            usuario_snapshot: { nome: motoristaAutonomo.nome, email: motoristaAutonomo.email },
            veiculo_snapshot: { placa: veiculo.placa, modelo: veiculo.modelo },
            origem: { cidade: 'Vilhena', estado: 'RO' },
            destino: { cidade: 'Ji-Paraná', estado: 'RO' },
            km_inicial: 1000,
            data_inicio: new Date('2026-03-10T08:00:00Z'),
            status: 'em_andamento',
        });

        const res = await service.gerarEnvelope({
            user_id: motoristaAutonomo._id,
            query: { data_inicio: '2026-03-01', data_fim: '2026-03-31' },
        });
        expect(res.verso_viagens_realizadas).toHaveLength(1);

        await expect(
            service.gerarEnvelope({ user_id: motoristaAutonomo._id, query: { veiculo_id: 'invalido' } })
        ).rejects.toMatchObject({ statusCode: 400, field: 'veiculo_id' });

        await expect(
            service.gerarEnvelope({ user_id: motoristaAutonomo._id, query: { ciclo: '2026-99' } })
        ).rejects.toMatchObject({ statusCode: 400, field: 'ciclo' });
    });
});
