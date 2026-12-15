import DespesaRepository from '../repositories/DespesaRepository.js';
import ViagemRepository from '../repositories/ViagemRepository.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import Veiculo from '../models/Veiculo.js';
import UploadService from './UploadService.js';
import AuditService from './AuditService.js';
import {
    CustomError,
    HttpStatusCodes,
    ValidationHelper,
    resolverConfiguracoesEmpresa,
    sanitizarChaveNfe,
    parseChaveNfe,
} from '../utils/helpers/index.js';

import DespesaDomainValidator from '../utils/validators/domain/DespesaDomainValidator.js';

class DespesaService {
    constructor() {
        this.repository = new DespesaRepository();
        this.viagemRepository = new ViagemRepository();
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
        this.uploadService = new UploadService();
    }

    async _buscarChaveNfeDuplicada(chaveNfe, empresaId, excludeDespesaId = null) {
        const chaveLimpa = sanitizarChaveNfe(chaveNfe);
        if (!chaveLimpa) return null;

        const filtro = { chave_nfe: chaveLimpa };
        if (excludeDespesaId) {
            filtro._id = { $ne: String(excludeDespesaId) };
        }
        const candidatas = await this.repository.modelDespesa.find(filtro).select('_id viagem_id').lean();
        if (candidatas.length === 0) return null;
        if (!empresaId) return candidatas[0];

        const viagemIds = candidatas.map((c) => c.viagem_id);
        const viagemMesmaEmpresa = await this.viagemRepository.modelViagem
            .findOne({ _id: { $in: viagemIds }, empresa_id: empresaId })
            .select('_id')
            .lean();
        return viagemMesmaEmpresa ? candidatas.find((c) => String(c.viagem_id) === String(viagemMesmaEmpresa._id)) : null;
    }

    async _verificarAcessoViagem(usuarioLogado, viagem, { field = 'Viagem', customMessage = 'Você não tem permissão para acessar esta despesa.' } = {}) {
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        if (isSuperAdmin) {
            return { isSuperAdmin: true, isAdminDestaEmpresa: true, isGestorDaEmpresa: true, isOwner: false };
        }

        const isOwner = String(viagem.usuario_id?._id || viagem.usuario_id) === String(usuarioLogado?._id);
        const isGestorDaEmpresa = Boolean(
            usuarioLogado?.role === 'gestor' &&
            viagem.empresa_id &&
            String(usuarioLogado?.empresa_id) === String(viagem.empresa_id)
        );

        let isAdminDestaEmpresa = false;
        if (usuarioLogado?.role === 'admin' && viagem.empresa_id) {
            try {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, viagem.empresa_id);
                isAdminDestaEmpresa = true;
            } catch {
                isAdminDestaEmpresa = false;
            }
        }

        if (!isOwner && !isGestorDaEmpresa && !isAdminDestaEmpresa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'forbidden',
                field,
                details: [],
                customMessage
            });
        }

        return { isSuperAdmin: false, isAdminDestaEmpresa, isGestorDaEmpresa, isOwner };
    }

    async criar(dados, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);

        // 1. Busca a Viagem
        const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(dados.viagem_id), 'Viagem');

        // 2. Checagem de permissão isolada por tenant: SuperAdmin, Dono (motorista), Gestor ou Admin da empresa da viagem
        await this._verificarAcessoViagem(usuarioLogado, viagem, {
            field: 'Viagem',
            customMessage: 'Você não tem permissão para lançar despesas na viagem de outro motorista.'
        });

        // 3. Carrega configurações parametrizadas da empresa e contexto de monotonicidade
        const empresaConfig = await resolverConfiguracoesEmpresa(
            viagem.empresa_id,
            this.empresaRepository.modelEmpresa
        );
        const ultimoKmAbastecimento = dados.tipo === 'ABASTECIMENTO'
            ? await this.repository.buscarMaiorKmAbastecimento(dados.viagem_id, dados.data)
            : null;

        // 4. Validação unificada de regras de domínio com parâmetros da empresa
        const validacao = DespesaDomainValidator.validar(dados, viagem, {
            toleranciaBombaReais: empresaConfig?.combustivel?.tolerancia_bomba_reais ?? 0.10,
            exigirNumeroNota: Boolean(empresaConfig?.combustivel?.exigir_numero_nota_abastecimento),
            exigirComprovante: Boolean(empresaConfig?.combustivel?.exigir_comprovante_abastecimento),
            ultimoKmAbastecimento,
        });
        if (!validacao.valido) {
            const campo = validacao.campo || 'despesa';
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: campo,
                details: [{ path: campo, message: validacao.motivo }],
                customMessage: validacao.motivo
            });
        }

        // Normaliza chave NF-e/NFC-e (44 dígitos), autopreenche nota/CNPJ e impede cupom duplicado na empresa
        if (dados.chave_nfe) {
            const parsedChave = parseChaveNfe(dados.chave_nfe);
            if (!parsedChave) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'validation',
                    field: 'chave_nfe',
                    details: [{ path: 'chave_nfe', message: 'Chave de acesso NF-e/NFC-e inválida (Módulo 11).' }],
                    customMessage: 'Chave de acesso NF-e/NFC-e inválida.',
                });
            }
            dados.chave_nfe = parsedChave.chave_nfe;
            if (!dados.numero_nota) dados.numero_nota = parsedChave.numero_nota;
            if (!dados.cnpj_fornecedor) dados.cnpj_fornecedor = parsedChave.cnpj_fornecedor;

            const duplicada = await this._buscarChaveNfeDuplicada(dados.chave_nfe, viagem.empresa_id, null);
            if (duplicada) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.CONFLICT.code,
                    errorType: 'duplicateEntry',
                    field: 'chave_nfe',
                    details: [{ path: 'chave_nfe', message: 'Este cupom fiscal (chave NF-e/NFC-e) já foi lançado em outra despesa.' }],
                    customMessage: 'Cupom fiscal já lançado anteriormente nesta empresa (chave NF-e duplicada).',
                });
            }
        }

        // Bloqueia spoofing de status de auditoria na criação (sempre nasce pendente)
        dados.status_auditoria = 'pendente';
        delete dados.auditoria;

        const criada = await this.repository.criar(dados);

        // Atualiza o último local de abastecimento do veículo para facilitar o próximo ciclo/relatório consolidado
        if (dados.tipo === 'ABASTECIMENTO' && dados.local && String(dados.local).trim()) {
            const veiculoId = viagem.veiculo_id?._id || viagem.veiculo_id;
            if (veiculoId) {
                await Veiculo.findByIdAndUpdate(veiculoId, {
                    ultimo_local_abastecimento: String(dados.local).trim(),
                }).catch(() => {});
            }
        }

        return criada;
    }

    async atualizar(id, parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const despesaOriginal = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Despesa');
        const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(despesaOriginal.viagem_id), 'Viagem');

        const { isSuperAdmin, isAdminDestaEmpresa, isGestorDaEmpresa } = await this._verificarAcessoViagem(usuarioLogado, viagem, {
            field: 'Despesa',
            customMessage: 'Você não tem permissão para editar esta despesa.',
        });

        if (!isSuperAdmin && !isAdminDestaEmpresa && !isGestorDaEmpresa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Despesa',
                customMessage: 'Apenas administradores e gestores podem editar despesas registradas.',
            });
        }

        const motivoEdicao = parsedData.motivo_edicao || '';
        const updates = { ...parsedData };
        delete updates.motivo_edicao;

        if (Object.keys(updates).length === 0) {
            return despesaOriginal;
        }

        const rawOriginal = despesaOriginal.toObject({ getters: false });
        const candidato = { ...rawOriginal, ...updates };

        const empresaConfig = await resolverConfiguracoesEmpresa(
            viagem.empresa_id,
            this.empresaRepository.modelEmpresa
        );

        const ultimoKmAbastecimento = candidato.tipo === 'ABASTECIMENTO'
            ? await this.repository.buscarMaiorKmAbastecimento(despesaOriginal.viagem_id, candidato.data, id)
            : null;

        const validacao = DespesaDomainValidator.validar(candidato, viagem, {
            toleranciaBombaReais: empresaConfig?.combustivel?.tolerancia_bomba_reais ?? 0.10,
            exigirNumeroNota: Boolean(empresaConfig?.combustivel?.exigir_numero_nota_abastecimento),
            exigirComprovante: false, // edição cadastral não bloqueia se foto ainda será anexada
            ultimoKmAbastecimento,
        });
        if (!validacao.valido) {
            const campo = validacao.campo || 'despesa';
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: campo,
                details: [{ path: campo, message: validacao.motivo }],
                customMessage: validacao.motivo,
            });
        }

        if (updates.chave_nfe) {
            const parsedChave = parseChaveNfe(updates.chave_nfe);
            if (!parsedChave) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'validation',
                    field: 'chave_nfe',
                    details: [{ path: 'chave_nfe', message: 'Chave de acesso NF-e/NFC-e inválida (Módulo 11).' }],
                    customMessage: 'Chave de acesso NF-e/NFC-e inválida.',
                });
            }
            updates.chave_nfe = parsedChave.chave_nfe;
            if (!updates.numero_nota && !rawOriginal.numero_nota) updates.numero_nota = parsedChave.numero_nota;
            if (!updates.cnpj_fornecedor && !rawOriginal.cnpj_fornecedor) updates.cnpj_fornecedor = parsedChave.cnpj_fornecedor;
            const duplicada = await this._buscarChaveNfeDuplicada(updates.chave_nfe, viagem.empresa_id, despesaOriginal._id);
            if (duplicada) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.CONFLICT.code,
                    errorType: 'duplicateEntry',
                    field: 'chave_nfe',
                    details: [{ path: 'chave_nfe', message: 'Este cupom fiscal (chave NF-e/NFC-e) já foi lançado em outra despesa.' }],
                    customMessage: 'Cupom fiscal já lançado anteriormente nesta empresa (chave NF-e duplicada).',
                });
            }
        } else if (updates.chave_nfe === '') {
            updates.chave_nfe = '';
        }

        // Usa coleção nativa para atualizar campos de discriminators com segurança
        await this.repository.modelDespesa.collection.updateOne(
            { _id: despesaOriginal._id },
            { $set: { ...updates, updatedAt: new Date() } }
        );
        const atualizada = await this.repository.buscarPorID(id);

        if (candidato.tipo === 'ABASTECIMENTO' && updates.local && String(updates.local).trim()) {
            const veiculoId = viagem.veiculo_id?._id || viagem.veiculo_id;
            if (veiculoId) {
                await Veiculo.findByIdAndUpdate(veiculoId, {
                    ultimo_local_abastecimento: String(updates.local).trim(),
                }).catch(() => {});
            }
        }

        await AuditService.registrar({
            empresaId: viagem.empresa_id,
            ator: usuarioLogado,
            acao: 'DESPESA_EDITADA',
            entidade: 'Despesa',
            entidadeId: id,
            antes: rawOriginal,
            depois: atualizada.toObject({ getters: false }),
            motivo: motivoEdicao,
            req,
        });

        return atualizada;
    }

    async auditar(id, parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const despesaOriginal = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Despesa');
        const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(despesaOriginal.viagem_id), 'Viagem');

        const { isSuperAdmin, isAdminDestaEmpresa, isGestorDaEmpresa } = await this._verificarAcessoViagem(usuarioLogado, viagem, {
            field: 'Despesa',
            customMessage: 'Você não tem permissão para auditar esta despesa.',
        });

        if (!isSuperAdmin && !isAdminDestaEmpresa && !isGestorDaEmpresa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Despesa',
                customMessage: 'Apenas administradores e gestores podem aprovar ou reprovar despesas.',
            });
        }

        const antes = {
            status_auditoria: despesaOriginal.status_auditoria,
            auditoria: despesaOriginal.auditoria,
        };

        const novoStatus = parsedData.status_auditoria;
        const auditoriaPayload = {
            status_auditoria: novoStatus,
            auditoria: {
                avaliado_por: usuarioLogado._id,
                avaliado_por_nome: usuarioLogado.nome || '',
                avaliado_em: new Date(),
                motivo_reprovacao: novoStatus === 'reprovada' ? (parsedData.motivo_reprovacao || '') : '',
            },
        };

        const atualizada = await this.repository.atualizar(id, auditoriaPayload);

        const acaoMap = {
            aprovada: 'DESPESA_APROVADA',
            reprovada: 'DESPESA_REPROVADA',
            pendente: 'DESPESA_PENDENTE',
        };

        await AuditService.registrar({
            empresaId: viagem.empresa_id,
            ator: usuarioLogado,
            acao: acaoMap[novoStatus] || 'DESPESA_AUDITADA',
            entidade: 'Despesa',
            entidadeId: id,
            antes,
            depois: auditoriaPayload,
            motivo: auditoriaPayload.auditoria.motivo_reprovacao,
            req,
        });

        return atualizada;
    }

    async auditarLote(parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        if (!['superAdmin', 'admin', 'gestor'].includes(usuarioLogado?.role)) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Despesa',
                customMessage: 'Apenas administradores e gestores podem auditar despesas em lote.',
            });
        }

        let atualizadas = 0;
        const ignoradas = [];
        for (const id of parsedData.ids) {
            try {
                await this.auditar(id, {
                    status_auditoria: parsedData.status_auditoria,
                    motivo_reprovacao: parsedData.motivo_reprovacao,
                }, req);
                atualizadas += 1;
            } catch (err) {
                ignoradas.push({ id, motivo: err.customMessage || err.message });
            }
        }

        return { atualizadas, ignoradas };
    }

    async listar(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);
        const isGestor = usuarioLogado?.role === 'gestor';

        const id = req.params?.id;
        if (id) {
            const despesa = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Despesa');
            const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(despesa.viagem_id), 'Viagem');
            await this._verificarAcessoViagem(usuarioLogado, viagem, {
                field: 'Despesa',
                customMessage: 'Você não tem permissão para visualizar esta despesa.'
            });
            return despesa;
        }

        const filtrosOverride = {};
        const query = req.validatedQuery || req.query || {};
        const { viagem_id, empresa_id, usuario_id, veiculo_id, busca, incluir_viagem, incluir_filiais } = query;

        const viagemFiltroBase = {};
        if (usuario_id) viagemFiltroBase.usuario_id = usuario_id;
        if (veiculo_id) viagemFiltroBase.veiculo_id = veiculo_id;

        if (isSuperAdmin) {
            if (empresa_id && !viagem_id) {
                if (incluir_filiais) {
                    const filiais = await this.empresaRepository.modelEmpresa.find({ matriz_id: empresa_id }).select('_id').lean();
                    viagemFiltroBase.empresa_id = { $in: [empresa_id, ...filiais.map((f) => f._id)] };
                } else {
                    viagemFiltroBase.empresa_id = empresa_id;
                }
            }
            if (!viagem_id && (viagemFiltroBase.empresa_id || usuario_id || veiculo_id)) {
                const viagens = await this.viagemRepository.modelViagem.find(viagemFiltroBase).select('_id').lean();
                filtrosOverride.viagem_id = { $in: viagens.map((v) => v._id) };
            }
        } else if (isAdmin || isGestor) {
            if (viagem_id) {
                const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(viagem_id), 'Viagem');
                if (isGestor && String(viagem.empresa_id) !== String(usuarioLogado.empresa_id)) {
                    throw new CustomError({
                        statusCode: HttpStatusCodes.FORBIDDEN.code,
                        errorType: 'forbidden',
                        field: 'viagem_id',
                        customMessage: 'Você não tem permissão para visualizar as despesas de uma viagem de outra empresa.'
                    });
                }
                if (isAdmin && !isSuperAdmin) {
                    await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, viagem.empresa_id);
                }
            } else {
                if (isAdmin && incluir_filiais) {
                    const orConds = [{ admin_id: usuarioLogado._id }];
                    if (usuarioLogado.empresa_id) {
                        orConds.push({ _id: usuarioLogado.empresa_id }, { matriz_id: usuarioLogado.empresa_id });
                    }
                    const empresasGrupo = await this.empresaRepository.modelEmpresa.find({ $or: orConds }).select('_id').lean();
                    viagemFiltroBase.empresa_id = { $in: empresasGrupo.map((e) => e._id) };
                } else {
                    let targetEmpresaId = usuarioLogado.empresa_id;
                    if (isAdmin && empresa_id) {
                        await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, empresa_id);
                        targetEmpresaId = empresa_id;
                    }
                    viagemFiltroBase.empresa_id = targetEmpresaId;
                }
                const viagens = await this.viagemRepository.modelViagem.find(viagemFiltroBase).select('_id').lean();
                filtrosOverride.viagem_id = { $in: viagens.map((v) => v._id) };
            }
        } else {
            // Motorista: visualiza apenas as despesas de suas próprias viagens
            if (!viagem_id) {
                const viagens = await this.viagemRepository.modelViagem.find({ usuario_id: usuarioLogado._id }).select('_id').lean();
                filtrosOverride.viagem_id = { $in: viagens.map((v) => v._id) };
            } else {
                const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(viagem_id), 'Viagem');
                if (String(viagem.usuario_id._id || viagem.usuario_id) !== String(usuarioLogado._id)) {
                    throw new CustomError({
                        statusCode: HttpStatusCodes.FORBIDDEN.code,
                        errorType: 'forbidden',
                        field: 'viagem_id',
                        customMessage: 'Você não tem permissão para visualizar as despesas desta viagem.'
                    });
                }
            }
        }

        // Se busca textual foi informada, inclui viagens cujo motorista/placa/cidade batem com o termo (escopo já restrito)
        if (busca && busca.trim()) {
            const escaped = busca.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = { $regex: escaped, $options: 'i' };
            const searchQuery = {
                ...viagemFiltroBase,
                ...(filtrosOverride.viagem_id?.$in ? { _id: { $in: filtrosOverride.viagem_id.$in } } : {}),
                ...(viagem_id ? { _id: viagem_id } : {}),
                $or: [
                    { 'usuario_snapshot.nome': regex },
                    { 'usuario_snapshot.email': regex },
                    { 'veiculo_snapshot.placa': regex },
                    { 'veiculo_snapshot.modelo': regex },
                    { 'origem.cidade': regex },
                    { 'destino.cidade': regex },
                ],
            };
            const matchedViagens = await this.viagemRepository.modelViagem.find(searchQuery).select('_id').lean();
            filtrosOverride._buscaViagemIds = matchedViagens.map((v) => v._id);
        }

        const resultado = await this.repository.listar(req, filtrosOverride);

        // Opcional: anexa resumo da viagem em 1 query em lote (evita overfetching de todas as viagens no painel web)
        if (incluir_viagem && resultado?.docs?.length > 0) {
            const uniqueViagemIds = Array.from(new Set(resultado.docs.map((d) => String(d.viagem_id)).filter(Boolean)));
            const viagensDocs = await this.viagemRepository.modelViagem
                .find({ _id: { $in: uniqueViagemIds } })
                .select('_id status data_inicio data_fim origem destino usuario_snapshot veiculo_snapshot usuario_id veiculo_id empresa_id')
                .lean();
            const mapViagens = new Map(viagensDocs.map((v) => [String(v._id), v]));
            resultado.docs = resultado.docs.map((doc) => ({
                ...doc,
                viagem_resumo: mapViagens.get(String(doc.viagem_id)) || null,
            }));
        }

        return resultado;
    }

    async deletar(id, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);

        const despesa = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Despesa');
        const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(despesa.viagem_id), 'Viagem');

        const { isSuperAdmin, isAdminDestaEmpresa, isGestorDaEmpresa } = await this._verificarAcessoViagem(usuarioLogado, viagem, {
            field: 'Viagem',
            customMessage: 'Você não tem permissão para deletar esta despesa.'
        });

        if (viagem.status !== 'em_andamento' && !isSuperAdmin && !isAdminDestaEmpresa && !isGestorDaEmpresa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: 'status',
                details: [],
                customMessage: `Não é possível deletar despesas de uma viagem ${viagem.status}.`
            });
        }

        const snapshotAntes = despesa.toObject({ getters: false });
        const deletada = await this.repository.deletar(id);

        if (isSuperAdmin || isAdminDestaEmpresa || isGestorDaEmpresa) {
            await AuditService.registrar({
                empresaId: viagem.empresa_id,
                ator: usuarioLogado,
                acao: 'DESPESA_DELETADA',
                entidade: 'Despesa',
                entidadeId: id,
                antes: snapshotAntes,
                depois: null,
                req,
            });
        }

        return deletada;
    }

    // ================================
    // UPLOAD DE FOTO
    // ================================
    async fotoUpload(id, file, req) {
        const despesa = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Despesa');
        const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(despesa.viagem_id), 'Viagem');
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);

        await this._verificarAcessoViagem(usuarioLogado, viagem, {
            field: 'Despesa',
            customMessage: 'Você não tem permissão para anexar comprovantes nesta despesa.'
        });

        // O 'substituirImagem' já trata se 'despesa.foto_anexo' for null ou se não existir
        const uploadResult = await this.uploadService.substituirImagem(
            file,
            despesa.foto_anexo,
            { width: 1920, height: 1920, fit: 'inside', quality: 80 }
        );

        // Atualiza a URL no banco de dados
        await this.repository.atualizar(id, { foto_anexo: uploadResult.url });

        return uploadResult;
    }

    async fotoDelete(id, req) {
        const despesa = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Despesa');
        const viagem = await ValidationHelper.ensureExists(await this.viagemRepository.buscarPorID(despesa.viagem_id), 'Viagem');
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);

        await this._verificarAcessoViagem(usuarioLogado, viagem, {
            field: 'Despesa',
            customMessage: 'Você não tem permissão para remover comprovantes desta despesa.'
        });

        if (!despesa.foto_anexo) {
            throw new CustomError({
                statusCode: HttpStatusCodes.NOT_FOUND.code,
                errorType: 'resourceNotFound',
                field: 'foto_anexo',
                details: [],
                customMessage: 'Esta despesa não possui foto de comprovante para remover.'
            });
        }

        const urlAntiga = despesa.foto_anexo;

        // 1. Remove a URL do banco de dados imediatamente (resposta rápida, evita carregamento desnecessário da imagem)
        await this.repository.atualizar(id, { foto_anexo: "" });

        // 2. Deleta do Garage em background com retry (se falhar, apenas loga e não impacta o usuário)
        this.uploadService.deleteImagemComRetry(urlAntiga).catch(err => {
            console.error(`Erro isolado na exclusão da foto do comprovante no storage: ${err.message}`);
        });

        return true;
    }
}

export default DespesaService;
