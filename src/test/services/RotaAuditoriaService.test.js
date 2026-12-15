// src/test/services/RotaAuditoriaService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { cpf as cpfUtil, cnpj as cnpjUtil } from 'cpf-cnpj-validator';

import RotaAuditoriaService, {
    calcularDistanciaHaversineKm,
    analisarTrilhaGps,
} from '../../services/RotaAuditoriaService.js';
import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import Despesa from '../../models/Despesa.js';
import PontoGps from '../../models/PontoGps.js';

let service;

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    service = new RotaAuditoriaService();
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

describe('Unitário: RotaAuditoriaService (Haversine, Paradas, Velocidade e Desvios)', () => {
    it('deve calcular distância Haversine com precisão entre coordenadas conhecidas', () => {
        // Porto Velho (-8.7619, -63.9039) -> Ariquemes (-9.9133, -63.0408): ~159 km em linha reta
        const dist = calcularDistanciaHaversineKm(-8.7619, -63.9039, -9.9133, -63.0408);
        expect(dist).toBeGreaterThan(150);
        expect(dist).toBeLessThan(170);
    });

    it('deve detectar excesso de velocidade, parada prolongada, divergência de odômetro, salto GPS e despesa fora da rota', () => {
        const baseTime = new Date('2026-12-10T08:00:00.000Z').getTime();
        const pontos = [
            // Trecho 1: deslocamento normal (~11.1 km em 10 min -> ~66 km/h)
            { _id: crypto.randomUUID(), latitude: -8.7600, longitude: -63.9000, precisao: 12, velocidade_kmh: 65, capturado_em: new Date(baseTime) },
            { _id: crypto.randomUUID(), latitude: -8.8600, longitude: -63.9000, precisao: 10, velocidade_kmh: 72, capturado_em: new Date(baseTime + 10 * 60000) },
            // Excesso de velocidade (> 85 km/h)
            { _id: crypto.randomUUID(), latitude: -8.9600, longitude: -63.9000, precisao: 10, velocidade_kmh: 108, capturado_em: new Date(baseTime + 18 * 60000) },
            // Parada prolongada (25 minutos no mesmo ponto)
            { _id: crypto.randomUUID(), latitude: -8.9601, longitude: -63.9001, precisao: 8, velocidade_kmh: 0, capturado_em: new Date(baseTime + 43 * 60000) },
            // Salto GPS anômalo (> 180 km/h) que deve ser descartado da distância
            { _id: crypto.randomUUID(), latitude: -15.0000, longitude: -56.0000, precisao: 15, velocidade_kmh: 50, capturado_em: new Date(baseTime + 45 * 60000) },
            // Ponto ruidoso (> 100m precisão) filtrado
            { _id: crypto.randomUUID(), latitude: -9.5000, longitude: -63.9000, precisao: 450, velocidade_kmh: 60, capturado_em: new Date(baseTime + 50 * 60000) },
        ];

        const relatorio = analisarTrilhaGps({
            pontos,
            viagem: {
                km_inicial: 100000,
                km_final: 100080, // 80 km no odômetro vs ~22.2 km no GPS -> divergência crítica!
                meta_snapshot: { km_padrao: 25 },
            },
            despesas: [
                {
                    _id: crypto.randomUUID(),
                    tipo: 'ABASTECIMENTO',
                    local: 'Posto Fora da Rota',
                    valor_total: 500,
                    data: new Date(baseTime + 20 * 60000),
                    localizacao: { latitude: -8.7600, longitude: -64.2000 }, // ~33 km de distância da trilha!
                },
            ],
            configRastreamento: {
                precisao_maxima_metros: 100,
                tolerancia_desvio_km_percentual: 15,
                velocidade_alerta_kmh: 85,
                tempo_minimo_parada_minutos: 15,
            },
        });

        expect(relatorio.status_auditoria_rota).toBe('CRITICO');
        expect(relatorio.distancia_gps_km).toBeGreaterThan(20);
        expect(relatorio.distancia_gps_km).toBeLessThan(30); // salto de 1000 km foi descartado!
        expect(relatorio.excessos_velocidade).toHaveLength(1);
        expect(relatorio.excessos_velocidade[0].velocidade_kmh).toBe(108);
        expect(relatorio.paradas_detectadas).toHaveLength(1);
        expect(relatorio.paradas_detectadas[0].duracao_minutos).toBe(25);
        expect(relatorio.despesas_geolocalizadas).toHaveLength(1);
        expect(relatorio.despesas_geolocalizadas[0].fora_da_rota).toBe(true);

        const codigos = relatorio.alertas.map((a) => a.codigo);
        expect(codigos).toEqual(expect.arrayContaining([
            'DIVERGENCIA_ODOMETRO_GPS',
            'EXCESSO_VELOCIDADE',
            'DESPESA_FORA_DA_ROTA',
            'SALTO_GPS_SUSPEITO',
        ]));
    });

    it('deve persistir lote de pontos GPS de forma idempotente e impor isolamento multi-tenant na consulta', async () => {
        const empresaA = await Empresa.create({
            nome_empresa: 'Trans GPS A',
            cnpj: cnpjUtil.generate(false),
            email: `gps_a_${Date.now()}@teste.com`,
        });
        const empresaB = await Empresa.create({
            nome_empresa: 'Trans GPS B',
            cnpj: cnpjUtil.generate(false),
            email: `gps_b_${Date.now()}@teste.com`,
        });

        const veiculo = await Veiculo.create({
            placa: 'GPS1A23',
            modelo: 'Scania R450',
            ano_fabricacao: 2024,
            combustivel_preferencial: 'DIESEL_S10',
            empresa_id: empresaA._id,
        });
        const motoristaA = await Usuario.create({
            nome: 'Motorista GPS',
            email: `mot_gps_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'motorista',
            empresa_id: empresaA._id,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
        });
        const adminB = await Usuario.create({
            nome: 'Admin Outra Empresa',
            email: `adm_b_${Date.now()}@teste.com`,
            senha: 'hash',
            cpf: cpfUtil.generate(false),
            role: 'admin',
            empresa_id: empresaB._id,
            status: 'ativo',
            email_verificado: true,
        });

        const viagem = await Viagem.create({
            _id: crypto.randomUUID(),
            usuario_id: motoristaA._id,
            empresa_id: empresaA._id,
            veiculo_id: veiculo._id,
            usuario_snapshot: { nome: motoristaA.nome, email: motoristaA.email },
            veiculo_snapshot: { placa: veiculo.placa, modelo: veiculo.modelo },
            origem: { cidade: 'Porto Velho', estado: 'RO' },
            destino: { cidade: 'Ariquemes', estado: 'RO' },
            km_inicial: 10000,
            data_inicio: new Date(),
        });

        const pt1Id = crypto.randomUUID();
        const pt2Id = crypto.randomUUID();
        const pontos = [
            { _id: pt1Id, latitude: -8.76, longitude: -63.90, precisao: 10, velocidade_kmh: 60, capturado_em: '2026-12-10T10:00:00.000Z' },
            { _id: pt2Id, latitude: -8.86, longitude: -63.90, precisao: 10, velocidade_kmh: 65, capturado_em: '2026-12-10T10:10:00.000Z' },
        ];

        const reg1 = await service.registrarPontosLote(viagem._id, pontos, { user_id: motoristaA._id });
        expect(reg1.pontosInseridos).toBe(2);

        // Reenvio idempotente dos mesmos UUIDs não duplica
        const reg2 = await service.registrarPontosLote(viagem._id, pontos, { user_id: motoristaA._id });
        expect(reg2.pontosInseridos).toBe(0);

        const auditoria = await service.obterAuditoriaRota(viagem._id, { user_id: motoristaA._id });
        expect(auditoria.status_auditoria_rota).toBe('CONFORME');
        expect(auditoria.total_pontos_validos).toBe(2);
        expect(auditoria.distancia_gps_km).toBeGreaterThan(10);

        // Admin de empresa B não pode ver a trilha da empresa A (403)
        await expect(
            service.obterAuditoriaRota(viagem._id, { user_id: adminB._id })
        ).rejects.toMatchObject({ statusCode: 403 });
    });
});
