import DespesaRepository from '../repositories/DespesaRepository.js';
import ViagemRepository from '../repositories/ViagemRepository.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import UploadService from './UploadService.js';
import { CustomError, HttpStatusCodes, ValidationHelper } from '../utils/helpers/index.js';

import DespesaDomainValidator from '../utils/validators/domain/DespesaDomainValidator.js';

class DespesaService {
    constructor() {
        this.repository = new DespesaRepository();
        this.viagemRepository = new ViagemRepository();
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
        this.uploadService = new UploadService();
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
            } catch (_) {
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

        // 3. Validação unificada de validações de domínio
        const validacao = DespesaDomainValidator.validar(dados, viagem);
        if (!validacao.valido) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'validation',
                field: validacao.campo || 'despesa',
                details: [],
                customMessage: validacao.motivo
            });
        }

        return await this.repository.criar(dados);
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

        return await this.repository.deletar(id);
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
