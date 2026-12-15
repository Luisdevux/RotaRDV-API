// src/services/VeiculoService.js

import {
    CustomError,
    HttpStatusCodes,
    ensurePermission,
    ValidationHelper,
    resolverConfiguracoesEmpresa
} from '../utils/helpers/index.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import VeiculoRepository from '../repositories/VeiculoRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';

class VeiculoService {
    constructor() {
        this.repository = new VeiculoRepository();
        this.usuarioRepository = new UsuarioRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    async _motoristaPodeAcessarVeiculo(usuarioLogado, veiculo) {
        const veiculoPadraoId = usuarioLogado.veiculo_id?._id || usuarioLogado.veiculo_id;
        if (veiculoPadraoId && String(veiculoPadraoId) === String(veiculo._id)) {
            return true;
        }
        if (!usuarioLogado.empresa_id || !veiculo.empresa_id) {
            return false;
        }
        if (String(usuarioLogado.empresa_id) !== String(veiculo.empresa_id)) {
            return false;
        }
        const config = await resolverConfiguracoesEmpresa(
            usuarioLogado.empresa_id,
            this.empresaRepository.modelEmpresa
        );
        if (config?.combustivel?.permitir_motorista_trocar_veiculo === false) {
            return false;
        }
        const autorizados = (usuarioLogado.veiculos_autorizados || []).map((v) => String(v));
        return autorizados.length === 0 || autorizados.includes(String(veiculo._id));
    }

    async listar(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);
        const isGestor = usuarioLogado?.role === 'gestor';

        const { id } = req.params;

        if (id) {
            const veiculo = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Veículo');
            const isMotoristaDesteVeiculo = usuarioLogado?.role === 'motorista'
                ? await this._motoristaPodeAcessarVeiculo(usuarioLogado, veiculo)
                : false;
            let isAdminDestaEmpresa = false;
            if (isAdmin && !isSuperAdmin && veiculo.empresa_id) {
                try {
                    await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, veiculo.empresa_id);
                    isAdminDestaEmpresa = true;
                } catch {
                    isAdminDestaEmpresa = false;
                }
            }
            const temAcessoAoVeiculo = isMotoristaDesteVeiculo || isAdminDestaEmpresa;

            ensurePermission({
                usuarioLogado,
                isOwner: temAcessoAoVeiculo,
                empresaId: veiculo.empresa_id,
                field: 'Consulta de Veículo',
                customMessage: 'Você não tem permissões para acessar os dados deste veículo.',
            });
        }

        const filtrosOverride = {};
        const q = req.validatedQuery || req.query || {};

        if (!id) {
            if (isSuperAdmin || isAdmin || isGestor) {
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
            } else {
                const pedirDisponiveis = q.disponiveis === 'true' || q.disponiveis === true || q.disponiveis === '1';
                if (pedirDisponiveis && usuarioLogado.empresa_id) {
                    const config = await resolverConfiguracoesEmpresa(
                        usuarioLogado.empresa_id,
                        this.empresaRepository.modelEmpresa
                    );
                    if (config?.combustivel?.permitir_motorista_trocar_veiculo !== false) {
                        filtrosOverride.empresa_id = String(usuarioLogado.empresa_id);
                        filtrosOverride.status = 'ativo';
                        const autorizados = (usuarioLogado.veiculos_autorizados || []).map((v) => String(v));
                        if (autorizados.length > 0) {
                            const padrao = usuarioLogado.veiculo_id?._id || usuarioLogado.veiculo_id;
                            const ids = Array.from(new Set([...autorizados, ...(padrao ? [String(padrao)] : [])]));
                            filtrosOverride._id = { $in: ids };
                        }
                    } else if (usuarioLogado.veiculo_id) {
                        filtrosOverride._id = String(usuarioLogado.veiculo_id._id || usuarioLogado.veiculo_id);
                    } else {
                        throw new CustomError({
                            statusCode: HttpStatusCodes.FORBIDDEN.code,
                            errorType: 'forbidden',
                            field: 'Consulta de Veículo',
                            details: [],
                            customMessage: 'Você não possui nenhum veículo vinculado ao seu perfil. Entre em contato com a administração.',
                        });
                    }
                } else if (usuarioLogado.veiculo_id) {
                    filtrosOverride._id = String(usuarioLogado.veiculo_id._id || usuarioLogado.veiculo_id);
                } else {
                    throw new CustomError({
                        statusCode: HttpStatusCodes.FORBIDDEN.code,
                        errorType: 'forbidden',
                        field: 'Consulta de Veículo',
                        details: [],
                        customMessage: 'Você não possui nenhum veículo vinculado ao seu perfil. Entre em contato com a administração.',
                    });
                }
            }
        }

        const data = await this.repository.listar(req, filtrosOverride);
        return data;
    }

    async criar(parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);
        const isGestor = usuarioLogado?.role === 'gestor';

        if (!isAdmin && !isGestor) {
            throw new CustomError({
                statusCode: HttpStatusCodes.FORBIDDEN.code,
                errorType: 'permissionError',
                field: 'Criação de Veículo',
                customMessage: 'Apenas administradores e gestores podem cadastrar novos veículos.',
            });
        }

        // Se for admin interno ou gestor, vincula à filial informada ou à sua empresa
        if (!isSuperAdmin) {
            if (usuarioLogado?.role === 'admin' && parsedData.empresa_id) {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, parsedData.empresa_id);
            } else if (usuarioLogado.empresa_id) {
                parsedData.empresa_id = usuarioLogado.empresa_id;
            }
        }

        await ValidationHelper.validatePlaca(this.repository, parsedData.placa);
        if (parsedData.numero_frota) {
            await ValidationHelper.validateNumeroFrota(this.repository, parsedData.numero_frota, parsedData.empresa_id);
        }

        const data = await this.repository.criar(parsedData);
        return data;
    }

    async atualizar(id, parsedData, req) {
        const veiculo = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Veículo');
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || usuarioLogado?.role === 'superAdmin');

        let isOwnerAdmin = false;
        if (isAdmin && usuarioLogado?.role !== 'superAdmin' && veiculo.empresa_id) {
            try {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, veiculo.empresa_id);
                isOwnerAdmin = true;
            } catch {
                isOwnerAdmin = false;
            }
        }

        ensurePermission({
            usuarioLogado,
            isOwner: isOwnerAdmin,
            empresaId: veiculo.empresa_id,
            field: 'Atualização de Veículo',
            customMessage: 'Você não tem permissão para atualizar dados deste veículo.',
        });

        if (parsedData.placa) {
            await ValidationHelper.validatePlaca(this.repository, parsedData.placa, id);
        }
        if (parsedData.numero_frota) {
            await ValidationHelper.validateNumeroFrota(this.repository, parsedData.numero_frota, parsedData.empresa_id || veiculo.empresa_id, id);
        }

        const data = await this.repository.atualizar(id, parsedData);
        return data;
    }

    async deletar(id, req) {
        const veiculo = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Veículo');
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || usuarioLogado?.role === 'superAdmin');

        let isOwnerAdmin = false;
        if (isAdmin && usuarioLogado?.role !== 'superAdmin' && veiculo.empresa_id) {
            try {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, veiculo.empresa_id);
                isOwnerAdmin = true;
            } catch {
                isOwnerAdmin = false;
            }
        }

        ensurePermission({
            usuarioLogado,
            isOwner: isOwnerAdmin,
            empresaId: veiculo.empresa_id,
            field: 'Exclusão de Veículo',
            customMessage: 'Você não tem permissão para deletar este veículo.',
        });

        const data = await this.repository.deletar(id);
        return data;
    }
}

export default VeiculoService;
