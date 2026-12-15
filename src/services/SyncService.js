// src/services/SyncService.js

import crypto from 'crypto';
import mongoose from 'mongoose';
import Viagem from '../models/Viagem.js';
import Despesa from '../models/Despesa.js';
import Usuario from '../models/Usuario.js';
import Veiculo from '../models/Veiculo.js';
import Empresa from '../models/Empresa.js';
import RotaMeta from '../models/RotaMeta.js';
import JornadaDiaria from '../models/JornadaDiaria.js';
import FechamentoRdv from '../models/FechamentoRdv.js';
import PontoGps from '../models/PontoGps.js';
import {
    CustomError,
    HttpStatusCodes,
    DateHelper,
    resolverConfiguracoesEmpresa,
    calcularCicloReferencia,
    sanitizarChaveNfe,
    parseChaveNfe,
} from '../utils/helpers/index.js';
import MediaMetaService from './MediaMetaService.js';
import ViagemDomainValidator from '../utils/validators/domain/ViagemDomainValidator.js';
import DespesaDomainValidator from '../utils/validators/domain/DespesaDomainValidator.js';
import { JornadaDiariaUpsertSchema } from '../utils/validators/schemas/zod/JornadaSchema.js';

class SyncService {
    async _obterVeiculosDisponiveis(usuarioLogado, configEmpresa) {
        const veiculoPadrao = usuarioLogado.veiculo_id && typeof usuarioLogado.veiculo_id === 'object'
            ? usuarioLogado.veiculo_id
            : null;
        if (!usuarioLogado.empresa_id) {
            return veiculoPadrao ? [veiculoPadrao] : [];
        }
        if (configEmpresa?.combustivel?.permitir_motorista_trocar_veiculo === false) {
            return veiculoPadrao ? [veiculoPadrao] : [];
        }
        const filtro = { empresa_id: usuarioLogado.empresa_id, status: 'ativo' };
        const autorizados = (usuarioLogado.veiculos_autorizados || []).map((v) => String(v));
        if (autorizados.length > 0) {
            const ids = Array.from(new Set([...autorizados, ...(veiculoPadrao?._id ? [String(veiculoPadrao._id)] : [])]));
            filtro._id = { $in: ids };
        }
        return await Veiculo.find(filtro).sort({ numero_frota: 1, placa: 1 }).lean();
    }

    async pushSync(usuarioRef, viagens, despesas, jornadas = [], pontosGps = []) {
        const userId = usuarioRef._id || usuarioRef;
        const usuarioLogado = await Usuario.findById(userId).populate('veiculo_id');

        const results = {
            viagensUpserted: 0,
            viagensDeleted: 0,
            despesasUpserted: 0,
            despesasDeleted: 0,
            jornadasUpserted: 0,
            jornadasDeleted: 0,
            pontosGpsUpserted: 0,
            rejeitados: []
        };

        if (!usuarioLogado) {
            return results;
        }

        const veiculoDoc = usuarioLogado.veiculo_id;
        const configEmpresa = await resolverConfiguracoesEmpresa(usuarioLogado.empresa_id, Empresa);

        // Mapa de viagens do motorista para validação contextual de despesas e integridade relacional
        const mapaViagens = new Map();
        const viagensDoMotorista = await Viagem.find({ usuario_id: usuarioLogado._id })
            .populate('veiculo_id', 'modelo placa numero_frota configuracao_eixos quantidade_eixos capacidade_carga_m3 capacidade_tanque capacidade_arla combustivel_preferencial')
            .lean();
        for (const v of viagensDoMotorista) {
            mapaViagens.set(String(v._id), v);
        }

        // 1. Processamento e validação de Viagens
        if (viagens && viagens.length > 0) {
            const bulkViagens = [];
            const viagensDeletadasIds = [];
            for (const v of viagens) {
                if (v.is_deleted) {
                    if (v._id && mapaViagens.has(String(v._id))) {
                        viagensDeletadasIds.push(v._id);
                    }
                    bulkViagens.push({
                        deleteOne: { filter: { _id: v._id, usuario_id: usuarioLogado._id } }
                    });
                    mapaViagens.delete(String(v._id));
                } else {
                    // Impede apropriação de viagem de outro motorista caso usuario_id divergente seja enviado
                    if (v.usuario_id && String(v.usuario_id) !== String(usuarioLogado._id)) {
                        results.rejeitados.push({
                            id: v._id,
                            tipo: 'VIAGEM',
                            motivo: 'Esta viagem pertence a outro motorista e não pode ser sincronizada nesta sessão.',
                            campo: 'usuario_id'
                        });
                        continue;
                    }

                    // Normaliza variante sem acento enviada por versões antigas do cliente
                    if (v.status === 'concluida') {
                        v.status = 'concluída';
                    }

                    // Validação de invariantes de domínio da viagem
                    const validacaoViagem = ViagemDomainValidator.validar(v);
                    if (!validacaoViagem.valido) {
                        results.rejeitados.push({
                            id: v._id,
                            tipo: 'VIAGEM',
                            motivo: validacaoViagem.motivo,
                            campo: validacaoViagem.campo
                        });
                        continue; // Rejeitado: não é incluído no lote de escrita do MongoDB
                    }

                    const viagemExistente = mapaViagens.get(String(v._id));
                    const veiculoExistenteId = viagemExistente?.veiculo_id?._id || viagemExistente?.veiculo_id;

                    // Proteção de imutabilidade: se a viagem já existe no banco, o motorista só pode encerrá-la (não pode alterar abertura/snapshots nem reabrir)
                    if (viagemExistente) {
                        const tentouMudarKmInicial = v.km_inicial !== undefined && Number(v.km_inicial) !== Number(viagemExistente.km_inicial);
                        const tentouMudarOrigem = v.origem && (
                            v.origem.cidade !== viagemExistente.origem?.cidade ||
                            v.origem.estado !== viagemExistente.origem?.estado
                        );
                        const tentouMudarDestino = v.destino && (
                            v.destino.cidade !== viagemExistente.destino?.cidade ||
                            v.destino.estado !== viagemExistente.destino?.estado
                        );
                        const tentouMudarVeiculo = v.veiculo_id && veiculoExistenteId && String(v.veiculo_id) !== String(veiculoExistenteId);

                        if (tentouMudarKmInicial || tentouMudarOrigem || tentouMudarDestino || tentouMudarVeiculo) {
                            const campoViolado = tentouMudarKmInicial
                                ? 'km_inicial'
                                : (tentouMudarOrigem ? 'origem' : (tentouMudarDestino ? 'destino' : 'veiculo_id'));
                            results.rejeitados.push({
                                id: v._id,
                                tipo: 'VIAGEM',
                                motivo: 'Os dados de abertura e snapshots da viagem são imutáveis para o motorista após o início da rota.',
                                campo: campoViolado
                            });
                            continue;
                        }

                        if (viagemExistente.status !== 'em_andamento') {
                            const statusEnviado = v.status || 'em_andamento';
                            const tentouMudarStatus = statusEnviado !== viagemExistente.status;
                            const tentouMudarKmFinal = v.km_final !== undefined && Number(v.km_final) !== Number(viagemExistente.km_final);
                            if (tentouMudarStatus || tentouMudarKmFinal) {
                                results.rejeitados.push({
                                    id: v._id,
                                    tipo: 'VIAGEM',
                                    motivo: `Esta viagem já está com status '${viagemExistente.status}' e não pode mais ser alterada pelo motorista.`,
                                    campo: 'status'
                                });
                                continue;
                            }
                        }
                    }

                    // Resolve veículo: informado no payload -> já existente na viagem -> vinculado ao motorista
                    if (!v.veiculo_id) {
                        v.veiculo_id = veiculoExistenteId || veiculoDoc?._id || null;
                    }

                    if (!v.veiculo_id) {
                        results.rejeitados.push({
                            id: v._id,
                            tipo: 'VIAGEM',
                            motivo: 'Nenhum veículo vinculado ao motorista ou informado na viagem.',
                            campo: 'veiculo_id'
                        });
                        continue;
                    }

                    // Se motorista informou veículo diferente do padrão na abertura, valida pertencimento à empresa e permissão de troca
                    let veiculoResolvido = veiculoDoc;
                    if (!veiculoResolvido || String(veiculoResolvido._id) !== String(v.veiculo_id)) {
                        veiculoResolvido = mongoose.Types.ObjectId.isValid(v.veiculo_id)
                            ? await Veiculo.findById(v.veiculo_id).lean()
                            : null;
                    }
                    if (!viagemExistente && veiculoResolvido && veiculoDoc && String(veiculoResolvido._id) !== String(veiculoDoc._id)) {
                        const mesmaEmpresa = !usuarioLogado.empresa_id || !veiculoResolvido.empresa_id ||
                            String(veiculoResolvido.empresa_id) === String(usuarioLogado.empresa_id);
                        const permiteTroca = configEmpresa?.combustivel?.permitir_motorista_trocar_veiculo !== false;
                        const autorizados = (usuarioLogado.veiculos_autorizados || []).map((id) => String(id));
                        const autorizadoNoPool = autorizados.length === 0 || autorizados.includes(String(veiculoResolvido._id));
                        if (!mesmaEmpresa || !permiteTroca || !autorizadoNoPool || veiculoResolvido.status === 'inativo') {
                            results.rejeitados.push({
                                id: v._id,
                                tipo: 'VIAGEM',
                                motivo: 'Você não tem permissão para iniciar viagem com este veículo.',
                                campo: 'veiculo_id'
                            });
                            continue;
                        }
                    }

                    v.usuario_id = usuarioLogado._id;
                    if (usuarioLogado.empresa_id && !v.empresa_id) {
                        v.empresa_id = usuarioLogado.empresa_id;
                    }

                    // Autopreenche snapshot do motorista caso não venha no payload
                    if (!v.usuario_snapshot) {
                        v.usuario_snapshot = viagemExistente?.usuario_snapshot || {
                            nome: usuarioLogado.nome,
                            email: usuarioLogado.email,
                            rg: usuarioLogado.rg || '',
                            cpf: usuarioLogado.cpf || '',
                            matricula: usuarioLogado.matricula || '',
                        };
                    }

                    // Autopreenche snapshot do caminhão caso não venha no payload
                    if (!v.veiculo_snapshot) {
                        if (viagemExistente?.veiculo_snapshot) {
                            v.veiculo_snapshot = viagemExistente.veiculo_snapshot;
                        } else if (veiculoResolvido) {
                            v.veiculo_snapshot = {
                                placa: veiculoResolvido.placa,
                                modelo: veiculoResolvido.modelo,
                                numero_frota: veiculoResolvido.numero_frota || '',
                                configuracao_eixos: veiculoResolvido.configuracao_eixos || '',
                                quantidade_eixos: veiculoResolvido.quantidade_eixos ?? null,
                                capacidade_carga_m3: veiculoResolvido.capacidade_carga_m3 ?? null,
                                reboque: {
                                    modelo: veiculoResolvido.reboque?.modelo || '',
                                    placas: veiculoResolvido.reboque?.placas || []
                                }
                            };
                        }
                    }

                    if (!v.local_km_anterior && veiculoResolvido?.ultimo_local_abastecimento) {
                        v.local_km_anterior = veiculoResolvido.ultimo_local_abastecimento;
                    }

                    // Nunca confia em meta_snapshot enviada pelo cliente mobile (evita fraude no ranking de média)
                    delete v.meta_snapshot;

                    // Resolve e congela snapshot de meta na criação (sempre server-side no escopo da empresa/matriz)
                    if (!viagemExistente && v.empresa_id) {
                        const metaResolvida = await MediaMetaService.resolverMetaParaViagem({
                            empresaId: v.empresa_id,
                            veiculo: veiculoResolvido || v.veiculo_snapshot,
                            viagem: v,
                            configEmpresa,
                        });
                        if (metaResolvida) {
                            v.rota_meta_id = metaResolvida.rota_meta_id;
                            v.meta_snapshot = metaResolvida.meta_snapshot;
                        } else {
                            delete v.rota_meta_id;
                        }
                    }

                    // Converte datas da viagem e de trechos para BSON Date com suporte a formatos flexíveis
                    if (v.data_inicio) {
                        v.data_inicio = DateHelper.parseFlexibleDate(v.data_inicio) || new Date(v.data_inicio);
                    }
                    if (v.data_fim) {
                        v.data_fim = DateHelper.parseFlexibleDate(v.data_fim) || null;
                    }
                    if (Array.isArray(v.trechos)) {
                        v.trechos = v.trechos.map((t) => ({
                            ...t,
                            data: t?.data ? (DateHelper.parseFlexibleDate(t.data) || new Date(t.data)) : null,
                        }));
                    }

                    const viagemCreatedAt = DateHelper.parseFlexibleDate(v.createdAt) || v.data_inicio || new Date();
                    delete v.createdAt;
                    delete v.is_deleted;
                    v.updatedAt = new Date();

                    // Separa estritamente os campos imutáveis de abertura/snapshot ($setOnInsert) dos campos de fechamento/andamento ($set)
                    const camposFechamento = {
                        status: v.status || 'em_andamento',
                        updatedAt: v.updatedAt,
                    };
                    if (v.km_final !== undefined) camposFechamento.km_final = v.km_final;
                    if (v.data_fim !== undefined) camposFechamento.data_fim = v.data_fim;
                    if (v.descricao !== undefined) camposFechamento.descricao = v.descricao;
                    if (Array.isArray(v.trechos)) camposFechamento.trechos = v.trechos;

                    const camposImutaveisCriacao = {
                        origem: v.origem,
                        destino: v.destino,
                        km_inicial: v.km_inicial,
                        data_inicio: v.data_inicio,
                        veiculo_id: v.veiculo_id,
                        usuario_id: v.usuario_id,
                        veiculo_snapshot: v.veiculo_snapshot,
                        usuario_snapshot: v.usuario_snapshot,
                        createdAt: viagemCreatedAt,
                    };
                    if (v.empresa_id !== undefined) camposImutaveisCriacao.empresa_id = v.empresa_id;
                    if (v.ponto_intermediario !== undefined) camposImutaveisCriacao.ponto_intermediario = v.ponto_intermediario;
                    if (v.regime_carga !== undefined) camposImutaveisCriacao.regime_carga = v.regime_carga;
                    if (v.capacidade_utilizada !== undefined) camposImutaveisCriacao.capacidade_utilizada = v.capacidade_utilizada;
                    if (v.unidade_carga !== undefined) camposImutaveisCriacao.unidade_carga = v.unidade_carga;
                    if (v.local_km_anterior !== undefined) camposImutaveisCriacao.local_km_anterior = v.local_km_anterior;
                    if (v.rota_meta_id !== undefined) camposImutaveisCriacao.rota_meta_id = v.rota_meta_id;
                    if (v.meta_snapshot !== undefined) camposImutaveisCriacao.meta_snapshot = v.meta_snapshot;
                    if (v.valor_adiantamento !== undefined) {
                        camposImutaveisCriacao.valor_adiantamento = Math.max(0, Number(v.valor_adiantamento) || 0);
                    }

                    bulkViagens.push({
                        updateOne: {
                            filter: { _id: v._id, usuario_id: usuarioLogado._id },
                            update: {
                                $set: camposFechamento,
                                $setOnInsert: camposImutaveisCriacao
                            },
                            upsert: true
                        }
                    });

                    // Disponibiliza a viagem atualizada para as despesas do lote atual
                    mapaViagens.set(String(v._id), {
                        ...v,
                        veiculo_id: (typeof v.veiculo_id === 'object' && v.veiculo_id !== null && v.veiculo_id.placa)
                            ? v.veiculo_id
                            : (viagemExistente?.veiculo_id || veiculoResolvido || veiculoDoc || v.veiculo_id)
                    });

                    // Se a viagem sincronizada estiver concluída, atualiza o KM do veículo com o maior valor
                    if (v.status === 'concluída' && v.km_final) {
                        let targetVeiculoId = (typeof v.veiculo_id === 'object' && v.veiculo_id?._id)
                            ? v.veiculo_id._id
                            : (v.veiculo_id || veiculoDoc?._id);
                        if (!targetVeiculoId && v._id) {
                            const viagemDb = await Viagem.findById(v._id).select('veiculo_id');
                            if (viagemDb?.veiculo_id) {
                                targetVeiculoId = viagemDb.veiculo_id;
                            }
                        }
                        if (targetVeiculoId && mongoose.Types.ObjectId.isValid(targetVeiculoId)) {
                            await Veiculo.findByIdAndUpdate(targetVeiculoId, {
                                $max: { km_atual: Number(v.km_final) }
                            });
                        }
                    }
                }
            }

            if (bulkViagens.length > 0) {
                const vRes = await Viagem.bulkWrite(bulkViagens, { ordered: false });
                results.viagensUpserted = (vRes.upsertedCount || 0) + (vRes.modifiedCount || 0);
                results.viagensDeleted = vRes.deletedCount || 0;
            }

            if (viagensDeletadasIds.length > 0) {
                await Promise.all([
                    Despesa.deleteMany({ viagem_id: { $in: viagensDeletadasIds } }),
                    PontoGps.deleteMany({ viagem_id: { $in: viagensDeletadasIds } }),
                ]);
            }
        }

        // 2. Processamento e validação de Despesas
        if (despesas && despesas.length > 0) {
            const bulkDespesas = [];
            const chavesNfeLote = new Set();

            for (const d of despesas) {
                // Se for exclusão física solicitada pelo cliente
                if (d.is_deleted) {
                    if (d.viagem_id && mapaViagens.has(String(d.viagem_id))) {
                        bulkDespesas.push({
                            deleteOne: { filter: { _id: d._id, viagem_id: d.viagem_id } }
                        });
                    }
                    continue;
                }

                // 2.1 Verifica se a viagem informada pertence a este motorista
                const viagemVinculada = mapaViagens.get(String(d.viagem_id));
                if (!d.viagem_id || !viagemVinculada) {
                    results.rejeitados.push({
                        id: d._id,
                        tipo: 'DESPESA',
                        motivo: 'A viagem associada a esta despesa não existe ou não pertence a este motorista.',
                        campo: 'viagem_id'
                    });
                    continue;
                }

                // 2.2 Validação unificada de invariantes de domínio da despesa contra a viagem e políticas da empresa
                const validacaoDespesa = DespesaDomainValidator.validar(d, viagemVinculada, {
                    toleranciaBombaReais: configEmpresa?.combustivel?.tolerancia_bomba_reais ?? 0.10,
                    exigirNumeroNota: Boolean(configEmpresa?.combustivel?.exigir_numero_nota_abastecimento),
                    exigirComprovante: false, // foto pode subir imediatamente após o push no ciclo de sync offline
                });
                if (!validacaoDespesa.valido) {
                    results.rejeitados.push({
                        id: d._id,
                        tipo: 'DESPESA',
                        motivo: validacaoDespesa.motivo,
                        campo: validacaoDespesa.campo
                    });
                    continue; // Rejeitado: não é incluído no lote de escrita do MongoDB
                }

                delete d.is_deleted;
                // Segurança: motorista nunca pode autoaprovar despesas via sync offline
                d.status_auditoria = 'pendente';
                delete d.auditoria;

                // Validação e deduplicação de chave NF-e/NFC-e (OCR / QR Code)
                if (d.chave_nfe) {
                    const parsedChave = parseChaveNfe(d.chave_nfe);
                    if (!parsedChave) {
                        results.rejeitados.push({
                            id: d._id,
                            tipo: 'DESPESA',
                            motivo: 'Chave de acesso NF-e/NFC-e inválida (Módulo 11).',
                            campo: 'chave_nfe',
                        });
                        continue;
                    }
                    d.chave_nfe = parsedChave.chave_nfe;
                    if (!d.numero_nota) d.numero_nota = parsedChave.numero_nota;
                    if (!d.cnpj_fornecedor) d.cnpj_fornecedor = parsedChave.cnpj_fornecedor;

                    const empresaAlvo = viagemVinculada.empresa_id || usuarioLogado.empresa_id;
                    if (chavesNfeLote.has(d.chave_nfe)) {
                        results.rejeitados.push({
                            id: d._id,
                            tipo: 'DESPESA',
                            motivo: 'Cupom fiscal duplicado dentro do mesmo lote de sincronização (chave NF-e/NFC-e).',
                            campo: 'chave_nfe',
                        });
                        continue;
                    }
                    const candidatas = await Despesa.find({
                        chave_nfe: d.chave_nfe,
                        _id: { $ne: String(d._id) },
                    }).select('_id viagem_id').lean();
                    if (candidatas.length > 0) {
                        let isDup = !empresaAlvo;
                        if (empresaAlvo) {
                            const vMesmaEmpresa = await Viagem.findOne({
                                _id: { $in: candidatas.map((c) => c.viagem_id) },
                                empresa_id: empresaAlvo,
                            }).select('_id').lean();
                            isDup = Boolean(vMesmaEmpresa);
                        }
                        if (isDup) {
                            results.rejeitados.push({
                                id: d._id,
                                tipo: 'DESPESA',
                                motivo: 'Este cupom fiscal (chave NF-e/NFC-e) já foi lançado em outra despesa da empresa.',
                                campo: 'chave_nfe',
                            });
                            continue;
                        }
                    }
                    chavesNfeLote.add(d.chave_nfe);
                } else if (d.chave_nfe !== undefined) {
                    d.chave_nfe = sanitizarChaveNfe(d.chave_nfe);
                }

                if (d.origem_leitura && !['MANUAL', 'QR_CODE', 'OCR'].includes(d.origem_leitura)) {
                    d.origem_leitura = 'MANUAL';
                }

                if (d.localizacao && typeof d.localizacao === 'object') {
                    const lat = Number(d.localizacao.latitude);
                    const lng = Number(d.localizacao.longitude);
                    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
                        d.localizacao = {
                            latitude: lat,
                            longitude: lng,
                            precisao: Number.isFinite(Number(d.localizacao.precisao)) ? Math.max(0, Number(d.localizacao.precisao)) : null,
                        };
                    } else {
                        delete d.localizacao;
                    }
                }

                // Protege contra sobrescrever uma foto_anexo já enviada caso o sync venha sem a URL
                if (!d.foto_anexo) {
                    delete d.foto_anexo;
                }

                // Converte as datas enviadas pelo app para BSON Date com parser flexível (ISO e DD/MM/YYYY)
                if (d.data) {
                    d.data = DateHelper.parseFlexibleDate(d.data) || new Date();
                }

                d.createdAt = DateHelper.parseFlexibleDate(d.createdAt) || d.data || new Date();

                d.updatedAt = new Date();

                if (d.tipo === 'ABASTECIMENTO' && d.local && String(d.local).trim()) {
                    const targetVId = viagemVinculada.veiculo_id?._id || viagemVinculada.veiculo_id;
                    if (targetVId && mongoose.Types.ObjectId.isValid(targetVId)) {
                        await Veiculo.findByIdAndUpdate(targetVId, {
                            ultimo_local_abastecimento: String(d.local).trim(),
                        }).catch(() => {});
                    }
                }

                // Despesas são imutáveis após o lançamento (motoristas não possuem permissão de edição).
                // O $setOnInsert garante a inserção inicial e impede qualquer alteração indevida de dados já persistidos.
                bulkDespesas.push({
                    updateOne: {
                        filter: { _id: d._id, viagem_id: d.viagem_id },
                        update: { $setOnInsert: d },
                        upsert: true
                    }
                });
            }

            if (bulkDespesas.length > 0) {
                // ordered: false permite que se um upsert falhar, os outros passem
                // Usa Despesa.collection.bulkWrite para não filtrar campos de discriminators (ex: litros, km_atual)
                const dRes = await Despesa.collection.bulkWrite(bulkDespesas, { ordered: false }).catch(err => err);

                const resObject = dRes.result ? dRes.result : dRes;
                results.despesasUpserted = (resObject.upsertedCount || dRes.upsertedCount || 0) + (resObject.modifiedCount || dRes.modifiedCount || 0);
                results.despesasDeleted = resObject.deletedCount || dRes.deletedCount || 0;
            }
        }

        // 3. Processamento e validação de Jornadas Diárias (Controle de Jornada CLT)
        if (Array.isArray(jornadas) && jornadas.length > 0) {
            const diaInicioCiclo = configEmpresa?.rdv?.dia_inicio_ciclo || 21;

            for (const j of jornadas) {
                try {
                    if (j.usuario_id && String(j.usuario_id) !== String(usuarioLogado._id)) {
                        results.rejeitados.push({
                            id: j._id,
                            tipo: 'JORNADA',
                            motivo: 'Esta jornada pertence a outro motorista e não pode ser sincronizada nesta sessão.',
                            campo: 'usuario_id',
                        });
                        continue;
                    }

                    if (!j.data_referencia || !/^\d{4}-\d{2}-\d{2}$/.test(String(j.data_referencia))) {
                        results.rejeitados.push({
                            id: j._id,
                            tipo: 'JORNADA',
                            motivo: 'data_referencia inválida (esperado YYYY-MM-DD).',
                            campo: 'data_referencia',
                        });
                        continue;
                    }

                    const { ciclo_referencia: ciclo } = calcularCicloReferencia(
                        String(j.data_referencia),
                        diaInicioCiclo
                    );

                    const fechamentoTrava = await FechamentoRdv.findOne({
                        usuario_id: usuarioLogado._id,
                        ciclo_referencia: ciclo,
                        status: { $in: ['assinado_motorista', 'fechado'] },
                    }).lean();

                    if (fechamentoTrava) {
                        results.rejeitados.push({
                            id: j._id,
                            tipo: 'JORNADA',
                            motivo: `O ciclo RDV ${ciclo} já está assinado/fechado e bloqueado contra alterações.`,
                            campo: 'ciclo_referencia',
                        });
                        continue;
                    }

                    if (j.is_deleted) {
                        const del = await JornadaDiaria.deleteOne({
                            usuario_id: usuarioLogado._id,
                            $or: [{ _id: j._id }, { data_referencia: j.data_referencia }],
                        });
                        results.jornadasDeleted += del.deletedCount || 0;
                        continue;
                    }

                    const parsedJornada = JornadaDiariaUpsertSchema.safeParse({
                        ...j,
                        usuario_id: String(usuarioLogado._id),
                    });
                    if (!parsedJornada.success) {
                        const firstIssue = parsedJornada.error.issues?.[0];
                        results.rejeitados.push({
                            id: j._id,
                            tipo: 'JORNADA',
                            motivo: firstIssue?.message || 'Dados da jornada diária inválidos.',
                            campo: firstIssue?.path?.join('.') || 'jornada',
                        });
                        continue;
                    }
                    const validJ = parsedJornada.data;

                    const veiculoIdJ = validJ.veiculo_id && mongoose.Types.ObjectId.isValid(validJ.veiculo_id)
                        ? validJ.veiculo_id
                        : (veiculoDoc?._id || null);
                    const veiculoSnapJ = j.veiculo_snapshot || (veiculoDoc
                        ? {
                            placa: veiculoDoc.placa || '',
                            modelo: veiculoDoc.modelo || '',
                            numero_frota: veiculoDoc.numero_frota || '',
                            configuracao_eixos: veiculoDoc.configuracao_eixos || '',
                            capacidade_carga_m3: veiculoDoc.capacidade_carga_m3 ?? null,
                        }
                        : undefined);

                    const existente = await JornadaDiaria.findOne({
                        usuario_id: usuarioLogado._id,
                        data_referencia: validJ.data_referencia,
                    });

                    const payloadJ = {
                        empresa_id: usuarioLogado.empresa_id || null,
                        usuario_id: usuarioLogado._id,
                        veiculo_id: veiculoIdJ,
                        ...(veiculoSnapJ ? { veiculo_snapshot: veiculoSnapJ } : {}),
                        viagem_id: validJ.viagem_id || null,
                        data_referencia: validJ.data_referencia,
                        ciclo_referencia: ciclo,
                        tipo_dia: validJ.tipo_dia || 'TRABALHO',
                        cidade_folga: validJ.cidade_folga || '',
                        inicio_jornada: validJ.inicio_jornada,
                        refeicao: validJ.refeicao,
                        pernoite: validJ.pernoite,
                        tempo_espera: validJ.tempo_espera || [],
                        eventos: validJ.eventos || [],
                        ocorrencias: (validJ.ocorrencias || []).map((oc) => ({
                            ...oc,
                            _id: oc._id || crypto.randomUUID(),
                            data_hora: oc.data_hora ? new Date(oc.data_hora) : new Date(),
                        })),
                        observacoes: validJ.observacoes || '',
                    };

                    if (existente) {
                        Object.assign(existente, payloadJ);
                        await existente.save();
                    } else {
                        await JornadaDiaria.create({ _id: validJ._id || crypto.randomUUID(), ...payloadJ });
                    }
                    results.jornadasUpserted += 1;
                } catch (err) {
                    results.rejeitados.push({
                        id: j._id,
                        tipo: 'JORNADA',
                        motivo: err.message || 'Erro ao sincronizar jornada diária.',
                        campo: 'jornada',
                    });
                }
            }
        }

        // 4. Processamento em lote de pontos GPS de auditoria de rota
        if (Array.isArray(pontosGps) && pontosGps.length > 0) {
            const bulkPontos = [];
            for (const p of pontosGps) {
                const viagemVinculada = mapaViagens.get(String(p.viagem_id));
                if (!p.viagem_id || !viagemVinculada) {
                    results.rejeitados.push({
                        id: p._id,
                        tipo: 'PONTO_GPS',
                        motivo: 'A viagem associada a este ponto GPS não existe ou não pertence a este motorista.',
                        campo: 'viagem_id',
                    });
                    continue;
                }

                const lat = Number(p.latitude);
                const lng = Number(p.longitude);
                if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
                    results.rejeitados.push({
                        id: p._id,
                        tipo: 'PONTO_GPS',
                        motivo: 'Coordenadas geográficas inválidas.',
                        campo: 'latitude',
                    });
                    continue;
                }

                const capturadoEm = DateHelper.parseFlexibleDate(p.capturado_em) || new Date(p.capturado_em);
                if (Number.isNaN(capturadoEm.getTime())) {
                    results.rejeitados.push({
                        id: p._id,
                        tipo: 'PONTO_GPS',
                        motivo: 'Timestamp de captura GPS inválido.',
                        campo: 'capturado_em',
                    });
                    continue;
                }

                const now = new Date();
                bulkPontos.push({
                    updateOne: {
                        filter: { _id: String(p._id) },
                        update: {
                            $setOnInsert: {
                                _id: String(p._id),
                                viagem_id: String(p.viagem_id),
                                usuario_id: usuarioLogado._id,
                                empresa_id: viagemVinculada.empresa_id || usuarioLogado.empresa_id || null,
                                latitude: lat,
                                longitude: lng,
                                precisao: p.precisao !== undefined && p.precisao !== null ? Math.max(0, Number(p.precisao)) : null,
                                velocidade_kmh: p.velocidade_kmh !== undefined && p.velocidade_kmh !== null ? Math.max(0, Number(p.velocidade_kmh)) : null,
                                altitude: p.altitude !== undefined && p.altitude !== null ? Number(p.altitude) : null,
                                heading: p.heading !== undefined && p.heading !== null ? Math.min(360, Math.max(0, Number(p.heading))) : null,
                                capturado_em: capturadoEm,
                                createdAt: now,
                                updatedAt: now,
                            },
                        },
                        upsert: true,
                    },
                });
            }

            if (bulkPontos.length > 0) {
                const pRes = await PontoGps.collection.bulkWrite(bulkPontos, { ordered: false }).catch((err) => err);
                const resObj = pRes.result ? pRes.result : pRes;
                results.pontosGpsUpserted = (resObj.upsertedCount || pRes.upsertedCount || 0) + (resObj.modifiedCount || pRes.modifiedCount || 0);
            }
        }

        return results;
    }

    _encodePullCursor(state) {
        return Buffer.from(JSON.stringify(state), 'utf8').toString('base64url');
    }

    _decodePullCursor(cursorStr) {
        if (!cursorStr) return null;
        try {
            const parsed = JSON.parse(Buffer.from(String(cursorStr), 'base64url').toString('utf8'));
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                throw new Error('Estrutura de cursor inválida');
            }
            for (const key of ['v', 'd', 'j']) {
                const entry = parsed[key];
                if (entry !== undefined && entry !== 'DONE') {
                    if (!entry || typeof entry !== 'object' || !entry.t || !entry.id) {
                        throw new Error(`Cursor inválido em ${key}`);
                    }
                    const dt = new Date(entry.t);
                    if (Number.isNaN(dt.getTime())) {
                        throw new Error(`Timestamp de cursor inválido em ${key}`);
                    }
                }
            }
            return parsed;
        } catch {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'cursor',
                customMessage: 'Cursor de paginação inválido ou corrompido.',
            });
        }
    }

    async _paginarEntidadePull(Model, baseFilter, entityCursor, limit) {
        if (entityCursor === 'DONE') {
            return { docs: [], hasMore: false, nextCursor: 'DONE' };
        }

        let queryFilter = baseFilter;
        if (entityCursor && typeof entityCursor === 'object') {
            const cDate = new Date(entityCursor.t);
            const cId = String(entityCursor.id);
            queryFilter = {
                $and: [
                    baseFilter,
                    {
                        $or: [
                            { updatedAt: { $gt: cDate } },
                            { updatedAt: cDate, _id: { $gt: cId } },
                        ],
                    },
                ],
            };
        }

        const rows = await Model.find(queryFilter)
            .sort({ updatedAt: 1, _id: 1 })
            .limit(limit + 1)
            .lean();

        if (rows.length > limit) {
            const docs = rows.slice(0, limit);
            const last = docs[docs.length - 1];
            const lastDate = new Date(last.updatedAt || last.createdAt || 0);
            return {
                docs,
                hasMore: true,
                nextCursor: { t: lastDate.toISOString(), id: String(last._id) },
            };
        }

        return { docs: rows, hasMore: false, nextCursor: 'DONE' };
    }

    async pullSync(usuarioRef, updatedAfter, { limit, cursor } = {}) {
        const serverTime = new Date().toISOString();
        const maxLimit = Math.min(1000, Math.max(10, Number.parseInt(process.env.SYNC_PULL_MAX_LIMIT || '500', 10) || 500));
        const defaultLimit = Math.min(maxLimit, Math.max(1, Number.parseInt(process.env.SYNC_PULL_DEFAULT_LIMIT || '200', 10) || 200));
        const effectiveLimit = Math.min(maxLimit, Math.max(1, Number.parseInt(limit, 10) || defaultLimit));
        const parsedCursor = this._decodePullCursor(cursor);
        const isFirstPage = !parsedCursor;

        const userId = usuarioRef._id || usuarioRef;
        const usuarioLogado = await Usuario.findById(userId).populate('veiculo_id');

        if (!usuarioLogado) {
            return {
                viagens: [],
                despesas: [],
                veiculo: null,
                veiculos_disponiveis: [],
                configuracoes_empresa: null,
                rotas_metas: [],
                jornadas: [],
                fechamentos_rdv: [],
                viagens_ativas_ids: [],
                despesas_ativas_ids: [],
                server_time: serverTime,
                pagination: {
                    limit: effectiveLimit,
                    has_more: false,
                    next_cursor: null,
                    is_first_page: isFirstPage,
                },
            };
        }

        // Pega todos os IDs de viagens ativas do motorista (necessário para filtro de despesas e reconciliação na 1ª página)
        const viagensAllMotorista = await Viagem.find({ usuario_id: usuarioLogado._id }, '_id').lean();
        const idsMotorista = viagensAllMotorista.map(v => String(v._id));

        const dateLimit = updatedAfter ? DateHelper.parseFlexibleDate(updatedAfter) : null;
        if (updatedAfter && !dateLimit) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validationError',
                field: 'updatedAfter',
                customMessage: 'Parâmetro updatedAfter inválido. Utilize ISO-8601 ou DD/MM/YYYY.',
            });
        }

        const queryViagem = { usuario_id: usuarioLogado._id };
        const queryDespesa = { viagem_id: { $in: idsMotorista } };
        const queryJornada = { usuario_id: usuarioLogado._id };

        // Delta Sync: Retornar apenas registros criados ou editados após a última sincronização
        if (dateLimit) {
            queryViagem.updatedAt = { $gt: dateLimit };
            queryDespesa.updatedAt = { $gt: dateLimit };
            queryJornada.updatedAt = { $gt: dateLimit };
        }

        const [vPage, dPage, jPage] = await Promise.all([
            this._paginarEntidadePull(Viagem, queryViagem, parsedCursor?.v, effectiveLimit),
            idsMotorista.length > 0
                ? this._paginarEntidadePull(Despesa, queryDespesa, parsedCursor?.d, effectiveLimit)
                : Promise.resolve({ docs: [], hasMore: false, nextCursor: 'DONE' }),
            this._paginarEntidadePull(JornadaDiaria, queryJornada, parsedCursor?.j, effectiveLimit),
        ]);

        const hasMore = vPage.hasMore || dPage.hasMore || jPage.hasMore;
        const nextCursor = hasMore
            ? this._encodePullCursor({
                v: vPage.nextCursor,
                d: dPage.nextCursor,
                j: jPage.nextCursor,
            })
            : null;

        const respostaBase = {
            viagens: vPage.docs,
            despesas: dPage.docs,
            jornadas: jPage.docs,
            server_time: serverTime,
            pagination: {
                limit: effectiveLimit,
                has_more: hasMore,
                next_cursor: nextCursor,
                is_first_page: isFirstPage,
            },
        };

        if (!isFirstPage) {
            return respostaBase;
        }

        const [despesasAllMotorista, fechamentosRdv, configEmpresa] = await Promise.all([
            idsMotorista.length > 0
                ? Despesa.find({ viagem_id: { $in: idsMotorista } }, '_id').lean()
                : Promise.resolve([]),
            FechamentoRdv.find({ usuario_id: usuarioLogado._id })
                .select('-snapshot_canonico_json')
                .sort({ ciclo_referencia: -1 })
                .limit(12)
                .lean(),
            resolverConfiguracoesEmpresa(usuarioLogado.empresa_id, Empresa),
        ]);

        const idsDespesasAtivas = despesasAllMotorista.map(d => String(d._id));
        const veiculosDisponiveis = await this._obterVeiculosDisponiveis(usuarioLogado, configEmpresa);

        let rotasMetas = [];
        if (usuarioLogado.empresa_id) {
            const empresaDoc = await Empresa.findById(usuarioLogado.empresa_id)
                .select('_id matriz_id herdar_configuracoes_matriz')
                .lean();
            const empresasBusca = [usuarioLogado.empresa_id];
            if (empresaDoc?.matriz_id && empresaDoc.herdar_configuracoes_matriz !== false) {
                empresasBusca.push(empresaDoc.matriz_id);
            }
            rotasMetas = await RotaMeta.find({
                empresa_id: { $in: empresasBusca },
                status: 'ativo',
            })
                .sort({ origem_cidade: 1, unidade_produtora: 1, destino_cidade: 1 })
                .lean();
        }

        return {
            ...respostaBase,
            veiculo: usuarioLogado.veiculo_id || null,
            veiculos_disponiveis: veiculosDisponiveis,
            configuracoes_empresa: configEmpresa,
            rotas_metas: rotasMetas,
            fechamentos_rdv: fechamentosRdv,
            viagens_ativas_ids: idsMotorista,
            despesas_ativas_ids: idsDespesasAtivas,
        };
    }
}

export default SyncService;
