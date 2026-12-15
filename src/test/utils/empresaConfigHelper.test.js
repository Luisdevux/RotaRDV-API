// src/test/utils/empresaConfigHelper.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { cnpj as cnpjUtil } from 'cpf-cnpj-validator';

import Empresa from '../../models/Empresa.js';
import {
    calcularCicloReferencia,
    obterIntervaloCiclo,
    resolverConfiguracoesEmpresa,
    mergeDeepConfig,
    getDefaultEmpresaConfiguracoes,
} from '../../utils/helpers/index.js';

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Empresa.deleteMany({});
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('EmpresaConfigHelper (src/test/utils/empresaConfigHelper)', () => {
    describe('Cálculo de Ciclos Operacionais (RDV / Envelope)', () => {
        it('deve calcular ciclo 21→20 com virada de mês e ano conforme Documento 62', () => {
            const c1 = calcularCicloReferencia('2025-11-29', 21);
            expect(c1.ciclo_referencia).toBe('2025-12');
            expect(c1.data_inicio_ciclo).toBe('2025-11-21');
            expect(c1.data_fim_ciclo).toBe('2025-12-20');

            const c2 = calcularCicloReferencia('2025-12-20', 21);
            expect(c2.ciclo_referencia).toBe('2025-12');

            const c3 = calcularCicloReferencia('2025-12-21', 21);
            expect(c3.ciclo_referencia).toBe('2026-01');
            expect(c3.data_inicio_ciclo).toBe('2025-12-21');
            expect(c3.data_fim_ciclo).toBe('2026-01-20');
        });

        it('deve suportar ciclo de mês civil padrão (dia_inicio_ciclo = 1)', () => {
            const civil = obterIntervaloCiclo('2025-02', 1);
            expect(civil.data_inicio_ciclo).toBe('2025-02-01');
            expect(civil.data_fim_ciclo).toBe('2025-02-28');

            const bissexto = obterIntervaloCiclo('2024-02', 1);
            expect(bissexto.data_fim_ciclo).toBe('2024-02-29');
        });
    });

    describe('Mesclagem Profunda e Herança Matriz → Filial', () => {
        it('deve mesclar atualizações parciais sem perder demais parâmetros padrão', () => {
            const base = getDefaultEmpresaConfiguracoes();
            const merged = mergeDeepConfig(base, {
                rdv: { dia_inicio_ciclo: 10 },
                combustivel: { tolerancia_bomba_reais: 0.35 },
            });
            expect(merged.rdv.dia_inicio_ciclo).toBe(10);
            expect(merged.rdv.refeicao_minima_minutos).toBe(base.rdv.refeicao_minima_minutos);
            expect(merged.combustivel.tolerancia_bomba_reais).toBe(0.35);
            expect(merged.combustivel.casas_decimais_valor_litro).toBe(4);
        });

        it('deve herdar configurações da matriz quando herdar_configuracoes_matriz=true', async () => {
            const matriz = await Empresa.create({
                nome_empresa: 'Matriz Config',
                cnpj: cnpjUtil.generate(false),
                email: `matriz_cfg_${Date.now()}@teste.com`,
                status: 'ativo',
                configuracoes: {
                    timezone: 'America/Cuiaba',
                    rdv: { dia_inicio_ciclo: 15, max_dias_sem_folga: 6 },
                    combustivel: { exigir_numero_nota_abastecimento: true, tolerancia_bomba_reais: 0.25 },
                },
            });
            const filial = await Empresa.create({
                nome_empresa: 'Filial Config',
                cnpj: cnpjUtil.generate(false),
                email: `filial_cfg_${Date.now()}@teste.com`,
                status: 'ativo',
                matriz_id: matriz._id,
                herdar_configuracoes_matriz: true,
            });

            const efetiva = await resolverConfiguracoesEmpresa(filial, Empresa);
            expect(efetiva.timezone).toBe('America/Cuiaba');
            expect(efetiva.rdv.dia_inicio_ciclo).toBe(15);
            expect(efetiva.rdv.max_dias_sem_folga).toBe(6);
            expect(efetiva.combustivel.exigir_numero_nota_abastecimento).toBe(true);
            expect(efetiva.combustivel.tolerancia_bomba_reais).toBe(0.25);
        });
    });
});
