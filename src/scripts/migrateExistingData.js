// src/scripts/migrateExistingData.js
// Script idempotente de migração em massa para adaptar dados legados do MongoDB ao schema completo da plataforma RotaRDV v2.1.
// Uso:
//   node src/scripts/migrateExistingData.js --dry-run
//   node src/scripts/migrateExistingData.js --backup-dir=<pasta>

import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import {
    getDefaultEmpresaConfiguracoes,
    mergeDeepConfig,
} from '../utils/helpers/EmpresaConfigHelper.js';
import '../models/Despesa.js';
import '../models/PontoGps.js';
import '../models/RotaMeta.js';
import '../models/JornadaDiaria.js';
import '../models/FechamentoRdv.js';
import '../models/AuditLog.js';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const backupArg = args.find((a) => a.startsWith('--backup-dir='));
const backupDir = backupArg ? backupArg.split('=').slice(1).join('=') : null;

async function run() {
    if (!process.env.DB_URL) {
        throw new Error('Variável DB_URL não definida no .env');
    }

    await mongoose.connect(process.env.DB_URL, { serverSelectionTimeoutMS: 15000 });
    const db = mongoose.connection.db;

    const empresasCol = db.collection('empresas');
    const usuariosCol = db.collection('usuarios');
    const veiculosCol = db.collection('veiculos');
    const viagensCol = db.collection('viagens');
    const despesasCol = db.collection('despesas');

    const [empresas, usuarios, veiculos, viagens, despesas] = await Promise.all([
        empresasCol.find({}).toArray(),
        usuariosCol.find({}).toArray(),
        veiculosCol.find({}).toArray(),
        viagensCol.find({}).toArray(),
        despesasCol.find({}).toArray(),
    ]);

    if (!dryRun && backupDir) {
        fs.mkdirSync(backupDir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const backupFile = path.join(backupDir, `mongo_backup_${stamp}.json`);
        fs.writeFileSync(
            backupFile,
            JSON.stringify({
                generated_at: new Date().toISOString(),
                counts: {
                    empresas: empresas.length,
                    usuarios: usuarios.length,
                    veiculos: veiculos.length,
                    viagens: viagens.length,
                    despesas: despesas.length,
                },
                empresas,
                usuarios,
                veiculos,
                viagens,
                despesas,
            }),
            'utf8'
        );
        console.log(`[BACKUP] Snapshot salvo em: ${backupFile}`);
    }

    const summary = {
        mode: dryRun ? 'DRY_RUN' : 'APPLY',
        empresasAtualizadas: 0,
        usuariosAtualizados: 0,
        veiculosAtualizados: 0,
        viagensAtualizadas: 0,
        despesasAtualizadas: 0,
        despesasComComprovanteMigrado: 0,
        despesasValorLitroCalculado: 0,
    };

    const defaults = getDefaultEmpresaConfiguracoes();

    // Mapas auxiliares para enriquecimento de snapshots e auditoria
    const mapaUsuarios = new Map(usuarios.map((u) => [String(u._id), u]));
    const mapaVeiculos = new Map(veiculos.map((v) => [String(v._id), v]));
    const mapaViagens = new Map(viagens.map((v) => [String(v._id), v]));

    // 1. EMPRESAS
    const bulkEmpresas = [];
    for (const emp of empresas) {
        const mergedConfig = mergeDeepConfig(defaults, emp.configuracoes || {});
        const setFields = {};

        if (!emp.configuracoes || JSON.stringify(emp.configuracoes) !== JSON.stringify(mergedConfig)) {
            setFields.configuracoes = mergedConfig;
        }
        if (emp.herdar_configuracoes_matriz === undefined) setFields.herdar_configuracoes_matriz = false;
        if (emp.inscricao_estadual === undefined) setFields.inscricao_estadual = '';
        if (emp.matriz_id === undefined) setFields.matriz_id = null;
        if (!emp.updatedAt) setFields.updatedAt = emp.createdAt || new Date();

        if (Object.keys(setFields).length > 0) {
            summary.empresasAtualizadas += 1;
            bulkEmpresas.push({
                updateOne: { filter: { _id: emp._id }, update: { $set: setFields } },
            });
        }
    }

    // 2. USUARIOS
    const bulkUsuarios = [];
    for (const usr of usuarios) {
        const setFields = {};
        if (usr.rg === undefined) setFields.rg = '';
        if (usr.matricula === undefined) setFields.matricula = '';
        if (!Array.isArray(usr.veiculos_autorizados)) setFields.veiculos_autorizados = [];
        if (!usr.status) setFields.status = 'ativo';
        if (!usr.updatedAt) setFields.updatedAt = usr.createdAt || new Date();

        if (Object.keys(setFields).length > 0) {
            summary.usuariosAtualizados += 1;
            bulkUsuarios.push({
                updateOne: { filter: { _id: usr._id }, update: { $set: setFields } },
            });
        }
    }

    // Calcula último local de abastecimento e maior KM por veículo a partir das viagens/despesas reais
    const ultimoLocalPorVeiculo = new Map();
    const maiorKmPorVeiculo = new Map();
    for (const v of viagens) {
        const vId = v.veiculo_id ? String(v.veiculo_id) : null;
        if (!vId) continue;
        const kmRef = Math.max(Number(v.km_inicial || 0), Number(v.km_final || 0));
        if (kmRef > (maiorKmPorVeiculo.get(vId) || 0)) {
            maiorKmPorVeiculo.set(vId, kmRef);
        }
    }
    const abastecimentosOrdenados = despesas
        .filter((d) => d.tipo === 'ABASTECIMENTO')
        .sort((a, b) => new Date(a.data || a.createdAt || 0) - new Date(b.data || b.createdAt || 0));
    for (const ab of abastecimentosOrdenados) {
        const viagem = mapaViagens.get(String(ab.viagem_id));
        const vId = viagem?.veiculo_id ? String(viagem.veiculo_id) : null;
        if (!vId) continue;
        if (ab.local && String(ab.local).trim()) {
            ultimoLocalPorVeiculo.set(vId, String(ab.local).trim());
        }
        const kmAb = Number(ab.km_atual || 0);
        if (kmAb > (maiorKmPorVeiculo.get(vId) || 0)) {
            maiorKmPorVeiculo.set(vId, kmAb);
        }
    }

    // 3. VEICULOS
    const bulkVeiculos = [];
    for (const veic of veiculos) {
        const vId = String(veic._id);
        const setFields = {};
        if (veic.numero_frota === undefined) setFields.numero_frota = '';
        if (veic.configuracao_eixos === undefined) setFields.configuracao_eixos = '';
        if (veic.quantidade_eixos === undefined) setFields.quantidade_eixos = null;
        if (veic.capacidade_carga_m3 === undefined) setFields.capacidade_carga_m3 = null;
        if (veic.capacidade_carga_litros === undefined) setFields.capacidade_carga_litros = null;
        if (veic.capacidade_carga_kg === undefined) setFields.capacidade_carga_kg = null;
        if (veic.capacidade_arla === undefined) setFields.capacidade_arla = null;

        const ultimoLocal = ultimoLocalPorVeiculo.get(vId) || '';
        if (veic.ultimo_local_abastecimento === undefined || (!veic.ultimo_local_abastecimento && ultimoLocal)) {
            setFields.ultimo_local_abastecimento = ultimoLocal;
        }
        const kmMax = maiorKmPorVeiculo.get(vId) || 0;
        if (veic.km_atual === undefined || Number(veic.km_atual || 0) < kmMax) {
            setFields.km_atual = kmMax;
        }
        if (!veic.updatedAt) setFields.updatedAt = veic.createdAt || new Date();

        if (Object.keys(setFields).length > 0) {
            summary.veiculosAtualizados += 1;
            bulkVeiculos.push({
                updateOne: { filter: { _id: veic._id }, update: { $set: setFields } },
            });
        }
    }

    // 4. VIAGENS
    const bulkViagens = [];
    for (const vig of viagens) {
        const setFields = {};
        if (vig.status === 'concluida') setFields.status = 'concluída';
        if (vig.valor_adiantamento === undefined || vig.valor_adiantamento === null) setFields.valor_adiantamento = 0;
        if (!Array.isArray(vig.trechos)) setFields.trechos = [];
        if (vig.regime_carga === undefined) setFields.regime_carga = '';
        if (vig.capacidade_utilizada === undefined) setFields.capacidade_utilizada = null;
        if (vig.unidade_carga === undefined) setFields.unidade_carga = '';
        if (vig.local_km_anterior === undefined) setFields.local_km_anterior = '';
        if (vig.ponto_intermediario === undefined) setFields.ponto_intermediario = null;
        if (vig.rota_meta_id === undefined) setFields.rota_meta_id = null;
        if (vig.meta_snapshot === undefined) setFields.meta_snapshot = null;
        if (vig.origem && vig.origem.local_nome === undefined) setFields['origem.local_nome'] = '';
        if (vig.destino && vig.destino.local_nome === undefined) setFields['destino.local_nome'] = '';

        // Enriquece snapshots preservando dados originais
        const usr = vig.usuario_id ? mapaUsuarios.get(String(vig.usuario_id)) : null;
        if (vig.usuario_snapshot) {
            if (vig.usuario_snapshot.rg === undefined) setFields['usuario_snapshot.rg'] = usr?.rg || '';
            if (vig.usuario_snapshot.cpf === undefined) setFields['usuario_snapshot.cpf'] = usr?.cpf || '';
            if (vig.usuario_snapshot.matricula === undefined) setFields['usuario_snapshot.matricula'] = usr?.matricula || '';
        }
        const veic = vig.veiculo_id ? mapaVeiculos.get(String(vig.veiculo_id)) : null;
        if (vig.veiculo_snapshot) {
            if (vig.veiculo_snapshot.numero_frota === undefined) setFields['veiculo_snapshot.numero_frota'] = veic?.numero_frota || '';
            if (vig.veiculo_snapshot.configuracao_eixos === undefined) setFields['veiculo_snapshot.configuracao_eixos'] = veic?.configuracao_eixos || '';
            if (vig.veiculo_snapshot.quantidade_eixos === undefined) setFields['veiculo_snapshot.quantidade_eixos'] = veic?.quantidade_eixos ?? null;
            if (vig.veiculo_snapshot.capacidade_carga_m3 === undefined) setFields['veiculo_snapshot.capacidade_carga_m3'] = veic?.capacidade_carga_m3 ?? null;
        }
        if (!vig.updatedAt) setFields.updatedAt = vig.data_fim || vig.createdAt || vig.data_inicio || new Date();

        if (Object.keys(setFields).length > 0) {
            summary.viagensAtualizadas += 1;
            bulkViagens.push({
                updateOne: { filter: { _id: vig._id }, update: { $set: setFields } },
            });
        }
    }

    // 5. DESPESAS
    const bulkDespesas = [];
    for (const desp of despesas) {
        const setFields = {};
        const unsetFields = {};
        const viagem = mapaViagens.get(String(desp.viagem_id));
        const viagemConcluida = viagem && (viagem.status === 'concluída' || viagem.status === 'concluida');

        // Migra campo legado `comprovante` -> `foto_anexo` se aplicável
        if (desp.comprovante !== undefined) {
            if (!desp.foto_anexo && typeof desp.comprovante === 'string' && desp.comprovante.trim() !== '') {
                setFields.foto_anexo = desp.comprovante.trim();
                summary.despesasComComprovanteMigrado += 1;
            }
            unsetFields.comprovante = '';
        }

        if (desp.numero_nota === undefined) setFields.numero_nota = '';
        if (desp.chave_nfe === undefined) setFields.chave_nfe = '';
        if (desp.cnpj_fornecedor === undefined) setFields.cnpj_fornecedor = '';
        if (!desp.origem_leitura) setFields.origem_leitura = 'MANUAL';
        if (desp.pago_pelo_motorista === undefined) setFields.pago_pelo_motorista = false;
        if (desp.localizacao === undefined) setFields.localizacao = null;

        if (!desp.status_auditoria) {
            if (viagemConcluida) {
                setFields.status_auditoria = 'aprovada';
                setFields.auditoria = {
                    avaliado_por: null,
                    avaliado_por_nome: 'Migração Histórica',
                    avaliado_em: desp.updatedAt || desp.data || new Date(),
                    motivo_reprovacao: '',
                };
            } else {
                setFields.status_auditoria = 'pendente';
                setFields.auditoria = {
                    avaliado_por: null,
                    avaliado_por_nome: '',
                    avaliado_em: null,
                    motivo_reprovacao: '',
                };
            }
        }

        if (desp.tipo === 'ABASTECIMENTO') {
            if (desp.tanque_cheio === undefined) setFields.tanque_cheio = true;
            const litrosNum = Number(desp.litros || 0);
            const totalNum = Number(desp.valor_total || 0);
            const vlNum = Number(desp.valor_litro || 0);
            if ((!vlNum || vlNum <= 0) && litrosNum > 0 && totalNum > 0) {
                setFields.valor_litro = Number((totalNum / litrosNum).toFixed(4));
                summary.despesasValorLitroCalculado += 1;
            }
        }

        if (!desp.updatedAt) setFields.updatedAt = desp.createdAt || desp.data || new Date();

        const updateDoc = {};
        if (Object.keys(setFields).length > 0) updateDoc.$set = setFields;
        if (Object.keys(unsetFields).length > 0) updateDoc.$unset = unsetFields;

        if (Object.keys(updateDoc).length > 0) {
            summary.despesasAtualizadas += 1;
            bulkDespesas.push({
                updateOne: { filter: { _id: desp._id }, update: updateDoc },
            });
        }
    }

    if (!dryRun) {
        if (bulkEmpresas.length > 0) await empresasCol.bulkWrite(bulkEmpresas, { ordered: false });
        if (bulkUsuarios.length > 0) await usuariosCol.bulkWrite(bulkUsuarios, { ordered: false });
        if (bulkVeiculos.length > 0) await veiculosCol.bulkWrite(bulkVeiculos, { ordered: false });
        if (bulkViagens.length > 0) await viagensCol.bulkWrite(bulkViagens, { ordered: false });
        if (bulkDespesas.length > 0) await despesasCol.bulkWrite(bulkDespesas, { ordered: false });

        // Garante índices das novas coleções e campos (chave_nfe, status_auditoria, pontos_gps, etc.)
        await Promise.all([
            mongoose.model('despesas').createIndexes(),
            mongoose.model('pontos_gps').createIndexes(),
            mongoose.model('rotas_metas').createIndexes(),
            mongoose.model('jornadas_diarias').createIndexes(),
            mongoose.model('fechamentos_rdv').createIndexes(),
            mongoose.model('audit_logs').createIndexes(),
        ]);
    }

    console.log(JSON.stringify(summary, null, 2));
    await mongoose.disconnect();
}

run().catch((err) => {
    console.error('[MIGRATION ERROR]', err);
    process.exit(1);
});
