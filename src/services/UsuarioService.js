// src/services/UsuarioService.js

import {
    CustomError,
    HttpStatusCodes,
    ensurePermission,
    EmailHelper,
    ValidationHelper
} from '../utils/helpers/index.js';
import AuthHelper from '../utils/AuthHelper.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import VeiculoRepository from '../repositories/VeiculoRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import UploadService from './UploadService.js';
import AuditService from './AuditService.js';

class UsuarioService {
    constructor() {
        this.repository = new UsuarioRepository();
        this.veiculoRepository = new VeiculoRepository();
        this.empresaRepository = new EmpresaRepository();
        this.uploadService = new UploadService();
    }

    async _isAdminDaEmpresaDoAlvo(usuarioLogado, targetUser) {
        if (usuarioLogado?.role !== 'admin' || !targetUser?.empresa_id) return false;
        try {
            await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, targetUser.empresa_id);
            return true;
        } catch {
            return false;
        }
    }

    async listar(req) {
        const usuarioLogado = await this.repository.buscarPorID(req.user_id);
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);
        const isGestor = usuarioLogado?.role === 'gestor';

        if (req.params?.id) {
            // Se está buscando um usuário específico, verifica permissão (Admin, Dono do Perfil, ou Gestor da mesma empresa)
            const targetUser = await this.repository.buscarPorID(req.params.id);
            let isAdminDestaEmpresa = false;
            if (usuarioLogado?.role === 'admin' && !isSuperAdmin && targetUser?.empresa_id) {
                try {
                    await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, targetUser.empresa_id);
                    isAdminDestaEmpresa = true;
                } catch {
                    isAdminDestaEmpresa = false;
                }
            }

            // Verifica se o usuário logado é o mesmo que está sendo buscado, isso resolve um bug identificado quando trocava a senha,
            // o usuário perdia as referências de permissão e não conseguia mais acessar seu próprio perfil.
            const isSelf = String(usuarioLogado?._id) === String(req.params.id);

            ensurePermission({
                usuarioLogado,
                targetId: req.params.id,
                isOwner: isSelf || isAdminDestaEmpresa,
                empresaId: targetUser?.empresa_id,
                field: 'Consulta de Usuário',
                customMessage: 'Você não tem permissões para acessar os dados deste usuário.',
            });
        } else {
            // Se está listando todos os usuários, apenas Admin ou Gestor têm permissão
            if (!isAdmin && !isGestor) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.FORBIDDEN.code,
                    errorType: 'permissionError',
                    field: 'Consulta',
                    customMessage: 'Apenas administradores e gestores podem listar usuários.',
                });
            }
        }

        const filtrosOverride = {};
        const q = req.validatedQuery || req.query || {};
        if (!req.params?.id) {
            const empresasIds = await ValidationHelper.resolverEmpresasEscopo(
                this.empresaRepository,
                usuarioLogado,
                {
                    empresa_id: q.empresa_id || null,
                    incluir_filiais: q.incluir_filiais,
                }
            );
            if (empresasIds !== null) {
                filtrosOverride.empresa_id = empresasIds.length === 1 ? empresasIds[0] : empresasIds;
            }
        }

        const data = await this.repository.listar(req, filtrosOverride);
        return data;
    }

    async criar(parsedData, req) {
        // Bloquear criação avulsa via API por usuários não administradores
        if (req && req.user_id) {
            const usuarioLogado = await this.repository.buscarPorID(req.user_id);
            const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
            const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);

            if (!usuarioLogado || !isAdmin) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.FORBIDDEN.code,
                    errorType: 'permissionError',
                    field: 'Criação de Usuário',
                    customMessage: 'Apenas administradores podem cadastrar novos usuários por esta rota.',
                });
            }

            // Apenas superAdmin pode criar outro superAdmin
            if (parsedData.role === 'superAdmin' && !isSuperAdmin) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.FORBIDDEN.code,
                    errorType: 'permissionError',
                    field: 'Criação de Usuário',
                    customMessage: 'Apenas Super Administradores podem criar contas com perfil Super Administrador.',
                });
            }

            // Admin interno só pode criar usuários vinculados à sua empresa ou à filial autorizada
            if (!isSuperAdmin) {
                if (usuarioLogado?.role === 'admin' && parsedData.empresa_id) {
                    await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, parsedData.empresa_id);
                } else if (usuarioLogado.empresa_id) {
                    parsedData.empresa_id = usuarioLogado.empresa_id;
                }
            }
        }

        // Validar email único
        await ValidationHelper.validateEmail(this.repository, parsedData.email);

        // Validar cpf único se fornecido
        if (parsedData.cpf) {
            await ValidationHelper.validateCpf(this.repository, parsedData.cpf);
        }

        // Validar cnh única se fornecida
        if (parsedData.cnh) {
            parsedData.cnh = parsedData.cnh.replace(/\D/g, '');
            await ValidationHelper.validateCnh(this.repository, parsedData.cnh);
        }

        // Validar se o veiculo_id fornecido realmente existe no BD
        if (parsedData.veiculo_id) {
            await ValidationHelper.ensureExists(await this.veiculoRepository.buscarPorID(parsedData.veiculo_id), 'Veículo');
        }

        // Hash da senha
        if (parsedData.senha) {
            parsedData.senha = await AuthHelper.hashPassword(parsedData.senha);
        }

        // Usuários cadastrados no sistema já nascem com email verificado
        parsedData.email_verificado = true;

        const data = await this.repository.criar(parsedData);

        // Busca o nome da empresa caso o usuário possua empresa_id vinculado
        let nomeEmpresa = data.empresa?.nome || '';
        if (!nomeEmpresa && data.empresa_id) {
            try {
                const emp = await this.empresaRepository.buscarPorID(data.empresa_id);
                if (emp) nomeEmpresa = emp.nome_empresa;
            } catch {
                nomeEmpresa = '';
            }
        }

        // Roteamento de e-mails de boas-vindas com base no perfil
        if (data.role === 'motorista') {
            EmailHelper.enviarEmailBoasVindasMotorista({
                usuarioId: data._id,
                email: data.email,
                nome: data.nome,
                nomeEmpresa: nomeEmpresa || 'RotaRDV'
            });
        } else {
            const cargoFinal = data.empresa?.cargo || parsedData.cargo || (data.role === 'admin' ? 'Administrador da Empresa' : 'Gestor de Frota');
            EmailHelper.enviarEmailBoasVindasEquipeAdministrativa({
                usuarioId: data._id,
                email: data.email,
                nome: data.nome,
                nomeEmpresa: nomeEmpresa || 'sua empresa',
                cargo: cargoFinal,
                role: data.role
            });
        }

        return data;
    }

    async atualizar(id, parsedData, req) {
        // Não permitir alterar senha por esta rota
        delete parsedData.senha;

        const targetUser = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Usuário');

        if (parsedData.email) {
            await ValidationHelper.validateEmail(this.repository, parsedData.email, id);
        }

        if (parsedData.cpf) {
            await ValidationHelper.validateCpf(this.repository, parsedData.cpf, id);
        }

        if (parsedData.cnh) {
            parsedData.cnh = parsedData.cnh.replace(/\D/g, '');
            await ValidationHelper.validateCnh(this.repository, parsedData.cnh, id);
        }

        // Validar se o veiculo_id fornecido realmente existe no BD (se informado)
        if (parsedData.veiculo_id) {
            await ValidationHelper.ensureExists(await this.veiculoRepository.buscarPorID(parsedData.veiculo_id), 'Veículo');
        }

        const usuarioLogado = await this.repository.buscarPorID(req.user_id);

        if (targetUser.role === 'superAdmin' && usuarioLogado?.role !== 'superAdmin') {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Apenas Super Administradores podem alterar dados de um Super Administrador.',
            });
        }

        const isSelf = String(usuarioLogado?._id) === String(id);
        const isAdminDestaEmpresa = await this._isAdminDaEmpresaDoAlvo(usuarioLogado, targetUser);

        const { isSuperAdmin, isAdmin } = ensurePermission({
            usuarioLogado,
            targetId: id,
            isOwner: isSelf || isAdminDestaEmpresa,
            empresaId: targetUser.empresa_id,
            field: 'Usuário',
            customMessage: 'Você não tem permissões para atualizar outro usuário.',
        });

        // Apenas Super Admin pode alterar perfil para 'superAdmin'
        if (parsedData.role === 'superAdmin' && !isSuperAdmin) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Apenas Super Administradores podem conceder o perfil Super Administrador.',
            });
        }

        // Apenas Admin/SuperAdmin pode alterar a role de acesso e o status isAdmin
        if (!isAdmin) {
            delete parsedData.isAdmin;
            delete parsedData.role;
        } else if (parsedData.role !== undefined) {
            parsedData.isAdmin = parsedData.role === 'admin' || parsedData.role === 'superAdmin';
        }

        const data = await this.repository.atualizar(id, parsedData);
        return data;
    }

    async atualizarStatus(id, parsedData, req) {
        const targetUser = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Usuário');

        const usuarioLogado = await this.repository.buscarPorID(req.user_id);
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdminDestaEmpresa = await this._isAdminDaEmpresaDoAlvo(usuarioLogado, targetUser);

        if (usuarioLogado?.role === 'motorista') {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Motoristas não possuem permissão para alterar status de contas.',
            });
        }

        if (targetUser.role === 'superAdmin' && !isSuperAdmin) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Você não tem permissão para alterar o status de um Super Administrador.',
            });
        }

        if (targetUser.role === 'admin' && !isSuperAdmin && !isAdminDestaEmpresa) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Apenas Administradores podem alterar o status de outros administradores.',
            });
        }

        if (usuarioLogado?.role === 'gestor' && (targetUser.role === 'admin' || targetUser.role === 'gestor')) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Gestores não possuem permissão para alterar o status de membros administrativos.',
            });
        }

        ensurePermission({
            usuarioLogado,
            isOwner: isAdminDestaEmpresa,
            empresaId: targetUser.empresa_id,
            field: 'Usuário',
            customMessage: 'Você não tem permissões para alterar o status deste usuário.',
        });

        const statusAnterior = targetUser.status;
        const data = await this.repository.atualizar(id, { status: parsedData.status });
        if (parsedData.status === 'inativo') {
            await this.repository.removerTokens(id).catch(() => undefined);
        }
        await AuditService.registrar({
            empresaId: targetUser.empresa_id,
            ator: usuarioLogado,
            acao: 'USUARIO_STATUS_ALTERADO',
            entidade: 'Usuario',
            entidadeId: id,
            antes: { status: statusAnterior },
            depois: { status: parsedData.status },
            req,
        });
        return data;
    }

    async deletar(id, req) {
        const targetUser = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Usuário');

        const usuarioLogado = await this.repository.buscarPorID(req.user_id);
        if (targetUser.role === 'superAdmin' && usuarioLogado?.role !== 'superAdmin') {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Apenas Super Administradores podem deletar um Super Administrador.',
            });
        }

        const isSelf = String(usuarioLogado?._id) === String(id);
        const isAdminDestaEmpresa = await this._isAdminDaEmpresaDoAlvo(usuarioLogado, targetUser);

        if (usuarioLogado?.role === 'gestor' && !isSelf && (targetUser.role === 'admin' || targetUser.role === 'gestor')) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Usuário',
                customMessage: 'Gestores não podem excluir contas administrativas.',
            });
        }

        ensurePermission({
            usuarioLogado,
            targetId: id,
            isOwner: isSelf || isAdminDestaEmpresa,
            empresaId: targetUser.empresa_id,
            field: 'Usuário',
            customMessage: 'Você só pode deletar sua própria conta ou contas da sua empresa.',
        });

        const data = await this.repository.deletar(id);
        return data;
    }

    // ================================
    // UPLOAD DE FOTO
    // ================================
    async fotoUpload(id, file, req) {
        const usuario = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Usuário');

        const usuarioLogado = await this.repository.buscarPorID(req.user_id);
        const isSelf = String(usuarioLogado?._id) === String(id);
        const isAdminDestaEmpresa = await this._isAdminDaEmpresaDoAlvo(usuarioLogado, usuario);

        ensurePermission({
            usuarioLogado,
            targetId: id,
            isOwner: isSelf || isAdminDestaEmpresa,
            empresaId: usuario.empresa_id,
            field: 'Usuário',
            customMessage: 'Você não tem permissões para alterar a foto deste usuário.',
        });

        // O 'substituirImagem' já trata se 'usuario.foto_perfil' for null ou se não existir
        const uploadResult = await this.uploadService.substituirImagem(
            file,
            usuario.foto_perfil,
            { width: 400, height: 400, fit: 'cover', quality: 80 }
        );

        // Atualiza a URL no banco de dados
        await this.repository.atualizar(id, { foto_perfil: uploadResult.url });

        return uploadResult;
    }

    async fotoDelete(id, req) {
        const usuario = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Usuário');

        const usuarioLogado = await this.repository.buscarPorID(req.user_id);
        const isSelf = String(usuarioLogado?._id) === String(id);
        const isAdminDestaEmpresa = await this._isAdminDaEmpresaDoAlvo(usuarioLogado, usuario);

        ensurePermission({
            usuarioLogado,
            targetId: id,
            isOwner: isSelf || isAdminDestaEmpresa,
            empresaId: usuario.empresa_id,
            field: 'Usuário',
            customMessage: 'Você não tem permissões para excluir a foto deste usuário.',
        });

        if (!usuario.foto_perfil) {
            throw new CustomError({
                statusCode: HttpStatusCodes.NOT_FOUND.code,
                errorType: 'resourceNotFound',
                field: 'foto_perfil',
                customMessage: 'Este usuário não possui uma foto de perfil para remover.'
            });
        }

        const urlAntiga = usuario.foto_perfil;

        // 1. Remove a URL do banco de dados imediatamente (resposta rápida, evita carregamento desnecessário da imagem)
        await this.repository.atualizar(id, { foto_perfil: "" });

        // 2. Deleta do Garage em background com retry (se falhar, apenas loga e não impacta o usuário)
        this.uploadService.deleteImagemComRetry(urlAntiga).catch(err => {
            console.error(`Erro isolado na exclusão da foto em background: ${err.message}`);
        });

        return true;
    }
}

export default UsuarioService;
