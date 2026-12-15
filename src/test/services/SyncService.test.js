// src/test/services/SyncService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import crypto from 'crypto';
import { cpf as cpfUtil, cnpj as cnpjUtil } from 'cpf-cnpj-validator';

import SyncService from '../../services/SyncService.js';
import FechamentoRdvService from '../../services/FechamentoRdvService.js';
import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import Viagem from '../../models/Viagem.js';
import RotaMeta from '../../models/RotaMeta.js';
import JornadaDiaria from '../../models/JornadaDiaria.js';
import FechamentoRdv from '../../models/FechamentoRdv.js';
import PontoGps from '../../models/PontoGps.js';
import Despesa from '../../models/Despesa.js';
import '../../models/DespesaAbastecimento.js';
import '../../models/DespesaAlimentacao.js';
import '../../models/DespesaManutencao.js';
import '../../models/DespesaPedagio.js';

let service;
let contador = 1;

async function criarUsuario(extra = {}) {
    const id = contador++;
    return await Usuario.create({
        nome: `Motorista ${id}`,
        email: `motorista${id}_${Date.now()}@teste.com`,
        senha: 'hash_senha_teste_123',
        cpf: cpfUtil.generate(false),
        cnh: `${Math.floor(10000000000 + Math.random() * 90000000000)}`,
        telefone: '11988887777',
        status: 'ativo',
        role: 'motorista',
        email_verificado: true,
        authProvider: 'local',
        refreshtoken: 'fake_refresh_token',
        ...extra,
    });
}

async function criarVeiculo(extra = {}) {
    const id = contador++;
    return await Veiculo.create({
        placa: `ABC${id % 10}D${(id + 1) % 100}`.padEnd(7, '0'),
        modelo: 'Volvo FH 540',
        ano_fabricacao: 2023,
        combustivel_preferencial: 'DIESEL_S10',
        status: 'ativo',
        ...extra,
    });
}

function viagemPayload(usuarioId, veiculoId, extra = {}) {
    return {
        _id: crypto.randomUUID(),
        usuario_id: String(usuarioId),
        veiculo_id: String(veiculoId),
        origem: { cidade: 'São Paulo', estado: 'SP' },
        destino: { cidade: 'Curitiba', estado: 'PR' },
        km_inicial: 50000,
        status: 'em_andamento',
        data_inicio: new Date(),
        usuario_snapshot: null,
        veiculo_snapshot: { placa: 'ABC1D23', modelo: 'Volvo FH 540' },
        ...extra,
    };
}

function despesaPayload(tipo, viagemId, extra = {}) {
    const base = {
        _id: crypto.randomUUID(),
        viagem_id: String(viagemId),
        tipo,
        valor_total: 100,
        data: new Date(),
        local: 'Posto Graal',
        descricao: 'Teste',
        foto_anexo: '',
        ...extra,
    };

    if (tipo === 'ABASTECIMENTO') {
        return {
            ...base,
            litros: 100,
            valor_litro: 6.00,
            valor_total: 600,
            tipo_combustivel: 'DIESEL_S10',
            km_atual: 50300,
            ...extra,
        };
    }

    if (tipo === 'ALIMENTACAO') {
        return {
            ...base,
            tipo_refeicao: 'Almoço',
            valor_total: 45,
            ...extra,
        };
    }

    return base;
}

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    service = new SyncService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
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

describe('Unitário: SyncService (Motor de Sincronização Offline-First)', () => {
    describe('Push Sync (Processamento em Lote)', () => {
        it('deve sincronizar com sucesso lote de viagens e despesas válidas e autopreencher snapshot', async () => {
            const veiculo = await criarVeiculo({ odometro: 10000 });
            const motorista = await criarUsuario({ veiculo_id: veiculo._id });

            const vPayload = viagemPayload(motorista._id, veiculo._id, { km_inicial: 10000 });
            const dAbastecimento = despesaPayload('ABASTECIMENTO', vPayload._id, {
                km_atual: 10400,
                litros: 100,
                valor_litro: 6.00,
                valor_total: 600,
            });
            const dAlimentacao = despesaPayload('ALIMENTACAO', vPayload._id);

            const resultado = await service.pushSync(
                motorista,
                [vPayload],
                [dAbastecimento, dAlimentacao]
            );

            expect(resultado.viagensUpserted).toBe(1);
            expect(resultado.despesasUpserted).toBe(2);
            expect(resultado.rejeitados).toHaveLength(0);

            const viagemSalva = await Viagem.findById(vPayload._id);
            expect(viagemSalva.usuario_snapshot.nome).toBe(motorista.nome);
        });

        it('deve atualizar o km_atual do veículo no pushSync quando uma viagem concluída for sincronizada', async () => {
            const veiculo = await criarVeiculo({ km_atual: 10000 });
            const motorista = await criarUsuario({ veiculo_id: veiculo._id });

            const vConcluida = viagemPayload(motorista._id, veiculo._id, {
                km_inicial: 10000,
                km_final: 12500,
                status: 'concluída',
                data_inicio: new Date(Date.now() - 3600000),
                data_fim: new Date(),
            });

            const resultado = await service.pushSync(motorista, [vConcluida], []);
            expect(resultado.viagensUpserted).toBe(1);

            const veiculoAtualizado = await Veiculo.findById(veiculo._id);
            expect(veiculoAtualizado.km_atual).toBe(12500);
        });

        it('deve rejeitar despesa de viagem inexistente sem abortar o restante do lote', async () => {
            const veiculo = await criarVeiculo();
            const motorista = await criarUsuario({ veiculo_id: veiculo._id });

            const vValida = viagemPayload(motorista._id, veiculo._id);
            const dValida = despesaPayload('ALIMENTACAO', vValida._id);
            const dInvalidaViagem = despesaPayload('ALIMENTACAO', crypto.randomUUID());

            const resultado = await service.pushSync(
                motorista,
                [vValida],
                [dValida, dInvalidaViagem]
            );

            expect(resultado.viagensUpserted).toBe(1);
            expect(resultado.despesasUpserted).toBe(1);
            expect(resultado.rejeitados).toHaveLength(1);
            expect(resultado.rejeitados[0].id).toBe(dInvalidaViagem._id);
            expect(resultado.rejeitados[0].campo).toBe('viagem_id');
        });

        it('deve garantir imutabilidade de despesas através de $setOnInsert', async () => {
            const veiculo = await criarVeiculo();
            const motorista = await criarUsuario({ veiculo_id: veiculo._id });

            const vPayload = viagemPayload(motorista._id, veiculo._id);
            const dPayload = despesaPayload('ALIMENTACAO', vPayload._id, { valor_total: 50 });

            // Primeiro push
            await service.pushSync(motorista, [vPayload], [dPayload]);

            // Segundo push tentando alterar valor
            dPayload.valor_total = 999;
            await service.pushSync(motorista, [], [dPayload]);

            const despesaNoBanco = await Despesa.findById(dPayload._id);
            expect(despesaNoBanco.valor_total).toBe(50);
        });

        it('deve garantir imutabilidade dos dados de abertura e snapshots da viagem para o motorista no pushSync, permitindo apenas encerramento', async () => {
            const veiculo = await criarVeiculo({ km_atual: 50000 });
            const motorista = await criarUsuario({ veiculo_id: veiculo._id });

            const vAberta = viagemPayload(motorista._id, veiculo._id, {
                km_inicial: 50000,
                status: 'em_andamento',
                origem: { cidade: 'Porto Velho', estado: 'RO' },
                destino: { cidade: 'Vilhena', estado: 'RO' },
            });

            // 1. Cria a viagem aberta no servidor
            await service.pushSync(motorista, [vAberta], []);

            // 2. Motorista tenta adulterar km_inicial ou origem via pushSync -> rejeitado
            const tentativaAdulteracao = {
                ...vAberta,
                km_inicial: 45000,
                origem: { cidade: 'Ariquemes', estado: 'RO' },
            };
            const resAdulteracao = await service.pushSync(motorista, [tentativaAdulteracao], []);
            expect(resAdulteracao.rejeitados).toHaveLength(1);
            expect(resAdulteracao.rejeitados[0].campo).toBe('km_inicial');

            const viagemIntacta = await Viagem.findById(vAberta._id).lean();
            expect(viagemIntacta.km_inicial).toBe(50000);
            expect(viagemIntacta.origem.cidade).toBe('Porto Velho');

            // 3. Motorista envia encerramento válido (mesmos dados de abertura + status concluída e km_final) -> permitido
            const encerramentoValido = {
                ...vAberta,
                status: 'concluída',
                km_final: 50700,
                data_fim: new Date(),
            };
            const resEncerramento = await service.pushSync(motorista, [encerramentoValido], []);
            expect(resEncerramento.rejeitados).toHaveLength(0);

            const viagemEncerrada = await Viagem.findById(vAberta._id).lean();
            expect(viagemEncerrada.status).toBe('concluída');
            expect(viagemEncerrada.km_final).toBe(50700);

            // 4. Tentativa de reabrir ou alterar km_final após concluída -> rejeitado
            const tentativaPosConclusao = {
                ...encerramentoValido,
                km_final: 51000,
            };
            const resPosConclusao = await service.pushSync(motorista, [tentativaPosConclusao], []);
            expect(resPosConclusao.rejeitados).toHaveLength(1);
            expect(resPosConclusao.rejeitados[0].campo).toBe('status');
        });

        it('deve processar exclusão física quando is_deleted for true', async () => {
            const veiculo = await criarVeiculo();
            const motorista = await criarUsuario({ veiculo_id: veiculo._id });

            const vPayload = viagemPayload(motorista._id, veiculo._id);
            const dPayload = despesaPayload('ALIMENTACAO', vPayload._id);

            await service.pushSync(motorista, [vPayload], [dPayload]);

            expect(await Despesa.findById(dPayload._id)).not.toBeNull();

            const resultadoDelete = await service.pushSync(
                motorista,
                [],
                [{ _id: dPayload._id, viagem_id: vPayload._id, is_deleted: true }]
            );

            expect(resultadoDelete.despesasDeleted).toBe(1);
            expect(await Despesa.findById(dPayload._id)).toBeNull();
        });
    });

    describe('Pull Sync (Download Delta por Motorista)', () => {
        it('deve retornar apenas registros do motorista autenticado', async () => {
            const motorista1 = await criarUsuario();
            const motorista2 = await criarUsuario();

            const snapshot1 = { nome: motorista1.nome, email: motorista1.email };
            const v1 = await Viagem.create(viagemPayload(motorista1._id, new mongoose.Types.ObjectId(), { usuario_snapshot: snapshot1 }));
            const d1 = await Despesa.create(despesaPayload('ALIMENTACAO', v1._id));

            const snapshot2 = { nome: motorista2.nome, email: motorista2.email };
            const v2 = await Viagem.create(viagemPayload(motorista2._id, new mongoose.Types.ObjectId(), { usuario_snapshot: snapshot2 }));
            await Despesa.create(despesaPayload('ALIMENTACAO', v2._id));

            const pullMotorista1 = await service.pullSync(motorista1);

            expect(pullMotorista1.viagens).toHaveLength(1);
            expect(pullMotorista1.viagens[0]._id).toBe(v1._id);
            expect(pullMotorista1.despesas).toHaveLength(1);
            expect(pullMotorista1.despesas[0]._id).toBe(d1._id);
        });

        it('deve aplicar filtro incremental delta sync via updatedAfter', async () => {
            const motorista = await criarUsuario();

            const snapshot = { nome: motorista.nome, email: motorista.email };
            const dataAntiga = new Date(Date.now() - 7200000);
            const viagemAntiga = await Viagem.create(viagemPayload(motorista._id, new mongoose.Types.ObjectId(), { usuario_snapshot: snapshot }));
            await Viagem.collection.updateOne({ _id: viagemAntiga._id }, { $set: { updatedAt: dataAntiga } });

            const viagemRecente = await Viagem.create(viagemPayload(motorista._id, new mongoose.Types.ObjectId(), { usuario_snapshot: snapshot }));

            const corteDelta = new Date(Date.now() - 3600000).toISOString();
            const pullDelta = await service.pullSync(motorista, corteDelta);

            expect(pullDelta.viagens).toHaveLength(1);
            expect(pullDelta.viagens[0]._id).toBe(viagemRecente._id);
            expect(pullDelta.viagens_ativas_ids).toEqual(
                expect.arrayContaining([String(viagemAntiga._id), String(viagemRecente._id)])
            );
        });

        it('deve rejeitar viagem sem veículo vinculado e viagem pertencente a outro motorista no pushSync', async () => {
            const motoristaSemVeiculo = await criarUsuario({ veiculo_id: null });
            const outroMotorista = await criarUsuario();

            const vSemVeiculo = viagemPayload(motoristaSemVeiculo._id, '', {
                veiculo_id: undefined,
                veiculo_snapshot: undefined,
            });
            const vDeOutroMotorista = viagemPayload(outroMotorista._id, new mongoose.Types.ObjectId());

            const res = await service.pushSync(motoristaSemVeiculo, [vSemVeiculo, vDeOutroMotorista], []);
            expect(res.viagensUpserted).toBe(0);
            expect(res.rejeitados).toHaveLength(2);
            expect(res.rejeitados.map(r => r.campo)).toEqual(expect.arrayContaining(['veiculo_id', 'usuario_id']));
        });

        it('deve normalizar status "concluida" sem acento e converter datas DD/MM/YYYY para Date no pushSync', async () => {
            const veiculo = await criarVeiculo({ km_atual: 10000 });
            const motorista = await criarUsuario({ veiculo_id: veiculo._id });

            const vPayload = viagemPayload(motorista._id, veiculo._id, {
                km_inicial: 10000,
                km_final: 10500,
                status: 'concluida',
                data_inicio: '10/10/2026',
                data_fim: '11/10/2026',
            });
            const dPayload = despesaPayload('ALIMENTACAO', vPayload._id, {
                data: '10/10/2026',
                createdAt: '10/10/2026',
            });

            const res = await service.pushSync(motorista, [vPayload], [dPayload]);
            expect(res.viagensUpserted).toBe(1);
            expect(res.despesasUpserted).toBe(1);
            expect(res.rejeitados).toHaveLength(0);

            const viagemNoBanco = await Viagem.findById(vPayload._id).lean();
            expect(viagemNoBanco.status).toBe('concluída');
            expect(viagemNoBanco.data_inicio).toBeInstanceOf(Date);

            const despesaNoBanco = await Despesa.collection.findOne({ _id: dPayload._id });
            expect(despesaNoBanco.data).toBeInstanceOf(Date);
            expect(despesaNoBanco.createdAt).toBeInstanceOf(Date);
        });
    });

    describe('Evolução — Troca de Veículo, Metas, Jornadas Offline-First e Anti-Spoofing', () => {
        it('deve sincronizar troca de veículo, impedir spoofing de status_auditoria/meta_snapshot e retornar rotas_metas e veiculos_disponiveis no pullSync', async () => {
            const empresa = await Empresa.create({
                nome_empresa: 'Trans Sync Evolution',
                cnpj: cnpjUtil.generate(false),
                email: `sync_ev_${Date.now()}@teste.com`,
                status: 'ativo',
            });
            const vTitular = await criarVeiculo({ empresa_id: empresa._id, numero_frota: '68', configuracao_eixos: '9_EIXOS', ultimo_local_abastecimento: 'VHA' });
            const vReserva = await criarVeiculo({ empresa_id: empresa._id, numero_frota: '18', configuracao_eixos: '9_EIXOS', ultimo_local_abastecimento: 'C. do Jamari' });
            const motorista = await criarUsuario({ empresa_id: empresa._id, veiculo_id: vTitular._id });

            await RotaMeta.create({
                empresa_id: empresa._id,
                origem_cidade: 'Nova Mutum',
                origem_estado: 'MT',
                unidade_produtora: 'Usina Sorriso',
                destino_cidade: 'Porto Velho',
                destino_estado: 'RO',
                regime_carga: 'C/C',
                metas_por_eixo: [{ codigo_eixo: '9_EIXOS', meta_km_l: 1.90 }],
                status: 'ativo',
            });

            const viagemId = crypto.randomUUID();
            const despesaId = crypto.randomUUID();
            const pushRes = await service.pushSync(motorista, [{
                _id: viagemId,
                veiculo_id: String(vReserva._id),
                origem: { local_nome: 'Usina Nova Mutum', cidade: 'Nova Mutum', estado: 'MT' },
                ponto_intermediario: { nome: 'Usina Sorriso', cidade: 'Sorriso', estado: 'MT' },
                destino: { local_nome: 'Base Porto Velho', cidade: 'Porto Velho', estado: 'RO' },
                regime_carga: 'C/C',
                km_inicial: 306737,
                data_inicio: '2026-02-01T08:00:00.000Z',
                meta_snapshot: { meta_km_l: 0.40, origem_meta: 'MANUAL' }, // tentativa de fraude!
            }], [{
                _id: despesaId,
                viagem_id: viagemId,
                tipo: 'ABASTECIMENTO',
                numero_nota: '829119',
                litros: 23.01,
                valor_litro: 6.3899,
                valor_total: 147.03,
                tipo_combustivel: 'DIESEL_S10',
                km_atual: 309566,
                local: 'VHA',
                data: '2026-02-18T11:00:00.000Z',
                status_auditoria: 'aprovada', // tentativa de autoaprovação!
            }]);

            expect(pushRes.rejeitados).toHaveLength(0);
            const viagemDb = await Viagem.findById(viagemId).lean();
            expect(viagemDb.veiculo_snapshot.numero_frota).toBe('18');
            expect(viagemDb.local_km_anterior).toBe('C. do Jamari');
            expect(viagemDb.meta_snapshot.meta_km_l).toBe(1.9); // oficial, não 0.40!

            const despesaDb = await Despesa.collection.findOne({ _id: despesaId });
            expect(despesaDb.status_auditoria).toBe('pendente'); // nunca 'aprovada'!

            const pullRes = await service.pullSync(motorista);
            expect(pullRes.veiculos_disponiveis).toHaveLength(2);
            expect(pullRes.configuracoes_empresa.rdv.dia_inicio_ciclo).toBe(21);
            expect(pullRes.rotas_metas).toHaveLength(1);

            await Promise.all([Empresa.deleteMany({}), RotaMeta.deleteMany({})]);
        });

        it('deve sincronizar jornadas offline-first, rejeitar horários HH:mm inválidos e respeitar trava de ciclo RDV fechado', async () => {
            const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
            const empresa = await Empresa.create({
                nome_empresa: 'Trans Sync RDV',
                cnpj: cnpjUtil.generate(false),
                email: `sync_rdv_${Date.now()}@teste.com`,
                status: 'ativo',
                configuracoes: { rdv: { dia_inicio_ciclo: 21 } },
            });
            const veiculo = await criarVeiculo({ empresa_id: empresa._id });
            const motorista = await criarUsuario({ empresa_id: empresa._id, veiculo_id: veiculo._id });
            const jId = crypto.randomUUID();

            // Horário inválido deve ir para rejeitados
            const pushInvalido = await service.pushSync(motorista._id, [], [], [{
                _id: crypto.randomUUID(),
                data_referencia: '2026-11-24',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'PVH', hora: '29:99', km: 1000 },
            }]);
            expect(pushInvalido.rejeitados).toHaveLength(1);
            expect(pushInvalido.rejeitados[0].tipo).toBe('JORNADA');

            // Jornada válida sobe e volta no pullSync
            const pushOk = await service.pushSync(motorista._id, [], [], [{
                _id: jId,
                data_referencia: '2026-11-25',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'Vilhena/RO', hora: '06:00', km: 101000 },
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'Cuiabá/MT', hora_inicio: '18:30', km: 101740 },
            }]);
            expect(pushOk.jornadasUpserted).toBe(1);
            expect(pushOk.rejeitados).toHaveLength(0);

            const pull = await service.pullSync(motorista._id);
            expect(pull.jornadas).toHaveLength(1);

            // Assina ciclo -> novo push na mesma data é rejeitado sem derrubar lote
            const fechamentoService = new FechamentoRdvService();
            await fechamentoService.assinarMotorista(
                { ciclo_referencia: '2026-12', assinatura_base64: validPng, termo_aceite: true },
                { user_id: motorista._id }
            );
            const pushBloqueado = await service.pushSync(motorista._id, [], [], [{
                _id: jId,
                data_referencia: '2026-11-25',
                tipo_dia: 'FOLGA',
                cidade_folga: 'Vilhena/RO',
            }]);
            expect(pushBloqueado.rejeitados).toHaveLength(1);
            expect(pushBloqueado.rejeitados[0].tipo).toBe('JORNADA');

            await Promise.all([Empresa.deleteMany({}), JornadaDiaria.deleteMany({}), FechamentoRdv.deleteMany({})]);
        });

        it('deve validar/bloquear chave_nfe duplicada (no mesmo lote e entre lotes), sincronizar pontos_gps e limpar GPS ao deletar viagem', async () => {
            // Gera chave NFC-e 44 dígitos válida (Módulo 11)
            const base43 = '1126121122233300018165001000382633112345678';
            let soma = 0;
            let peso = 2;
            for (let i = 42; i >= 0; i -= 1) {
                soma += Number(base43[i]) * peso;
                peso = peso === 9 ? 2 : peso + 1;
            }
            const resto = soma % 11;
            const dv = resto === 0 || resto === 1 ? 0 : 11 - resto;
            const chaveValida = `${base43}${dv}`;

            const empresa = await Empresa.create({
                nome_empresa: 'Trans Chave GPS',
                cnpj: cnpjUtil.generate(false),
                email: `chave_gps_${Date.now()}@teste.com`,
            });
            const veiculo = await criarVeiculo({ empresa_id: empresa._id });
            const motorista = await criarUsuario({ empresa_id: empresa._id, veiculo_id: veiculo._id });
            const vId = crypto.randomUUID();
            const d1Id = crypto.randomUUID();
            const d2Id = crypto.randomUUID();

            const pushRes = await service.pushSync(
                motorista,
                [viagemPayload(motorista._id, veiculo._id, { _id: vId })],
                [
                    despesaPayload('ALIMENTACAO', vId, {
                        _id: d1Id,
                        chave_nfe: chaveValida,
                        origem_leitura: 'QR_CODE',
                        localizacao: { latitude: -8.761, longitude: -63.903, precisao: 12 },
                    }),
                    // Segunda despesa no mesmo lote com a MESMA chave_nfe -> rejeitada!
                    despesaPayload('ALIMENTACAO', vId, {
                        _id: d2Id,
                        chave_nfe: chaveValida,
                        origem_leitura: 'OCR',
                    }),
                ],
                [],
                [
                    {
                        _id: crypto.randomUUID(),
                        viagem_id: vId,
                        latitude: -8.761,
                        longitude: -63.903,
                        precisao: 10,
                        velocidade_kmh: 62,
                        capturado_em: new Date().toISOString(),
                    },
                ]
            );

            expect(pushRes.despesasUpserted).toBe(1);
            expect(pushRes.pontosGpsUpserted).toBe(1);
            expect(pushRes.rejeitados).toHaveLength(1);
            expect(pushRes.rejeitados[0].id).toBe(d2Id);
            expect(pushRes.rejeitados[0].campo).toBe('chave_nfe');

            const dSalva = await Despesa.collection.findOne({ _id: d1Id });
            expect(dSalva.chave_nfe).toBe(chaveValida);
            expect(dSalva.numero_nota).toBe('382633');
            expect(dSalva.cnpj_fornecedor).toBe('11222333000181');
            expect(dSalva.origem_leitura).toBe('QR_CODE');
            expect(dSalva.localizacao.latitude).toBe(-8.761);

            // Deletar viagem via sync deve remover também os pontos GPS órfãos
            await service.pushSync(motorista, [{ _id: vId, is_deleted: true }], []);
            expect(await PontoGps.countDocuments({ viagem_id: vId })).toBe(0);

            await Promise.all([Empresa.deleteMany({}), PontoGps.deleteMany({})]);
        });
    });
});
