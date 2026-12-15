// src/services/ViagemService.js

import mongoose from 'mongoose';
import {
    CustomError,
    HttpStatusCodes,
    ensurePermission,
    ValidationHelper,
    resolverConfiguracoesEmpresa,
} from '../utils/helpers/index.js';
import UsuarioRepository from '../repositories/UsuarioRepository.js';
import ViagemRepository from '../repositories/ViagemRepository.js';
import VeiculoRepository from '../repositories/VeiculoRepository.js';
import EmpresaRepository from '../repositories/EmpresaRepository.js';
import AuditService from './AuditService.js';
import MediaMetaService from './MediaMetaService.js';
import ViagemDomainValidator from '../utils/validators/domain/ViagemDomainValidator.js';
import '../models/Despesa.js';
import PontoGps from '../models/PontoGps.js';

class ViagemService {
    constructor() {
        this.repository = new ViagemRepository();
        this.usuarioRepository = new UsuarioRepository();
        this.veiculoRepository = new VeiculoRepository();
        this.empresaRepository = new EmpresaRepository();
    }

    _montarResumoFinanceiro(resultados, viagem) {
        const resumo = {
            total_geral: 0,
            por_categoria: {
                ABASTECIMENTO: 0,
                ALIMENTACAO: 0,
                MANUTENCAO: 0,
                PEDAGIO: 0,
                OUTROS: 0,
            },
            metricas: {
                km_percorrido: 0,
                total_litros: 0,
                total_litros_arla: 0,
                media_consumo: 0 // km/l (apenas combustível do motor, sem Arla 32)
            },
            acerto: {
                valor_adiantamento: Number(viagem?.valor_adiantamento) || 0,
                total_pago_empresa: 0,
                total_pago_motorista: 0,
                saldo_acerto: 0, // positivo = empresa reembolsa motorista; negativo = motorista devolve troco
                situacao: 'QUITADO',
            }
        };

        let maxKmRegistrado = 0;
        let maxKmCombustivel = 0;

        (resultados || []).forEach((res) => {
            if (res._id in resumo.por_categoria) {
                resumo.por_categoria[res._id] = res.total;
                resumo.total_geral += res.total;
            }
            resumo.acerto.total_pago_motorista += Number(res.total_pago_motorista) || 0;
            resumo.acerto.total_pago_empresa += Number(res.total_pago_empresa) || 0;
            if (res._id === 'ABASTECIMENTO') {
                resumo.metricas.total_litros = res.litros_combustivel || 0;
                resumo.metricas.total_litros_arla = res.litros_arla || 0;
                if (res.max_km_atual) {
                    maxKmRegistrado = res.max_km_atual;
                }
                if (res.max_km_combustivel) {
                    maxKmCombustivel = res.max_km_combustivel;
                }
            }
        });

        // Calcula distância e média de consumo (km/l) exclusivamente sobre o combustível (excluindo Arla 32)
        if (viagem) {
            const kmInicial = viagem.km_inicial || 0;
            let kmParaConsumo = 0;

            if (viagem.km_final && viagem.km_final > kmInicial) {
                resumo.metricas.km_percorrido = viagem.km_final - kmInicial;
                kmParaConsumo = resumo.metricas.km_percorrido;
            } else {
                if (maxKmRegistrado > kmInicial) {
                    resumo.metricas.km_percorrido = maxKmRegistrado - kmInicial;
                }
                if (maxKmCombustivel > kmInicial) {
                    kmParaConsumo = maxKmCombustivel - kmInicial;
                }
            }

            if (resumo.metricas.total_litros > 0 && kmParaConsumo > 0) {
                resumo.metricas.media_consumo = parseFloat(
                    (kmParaConsumo / resumo.metricas.total_litros).toFixed(2)
                );
            }
        }

        resumo.acerto.total_pago_empresa = Number(resumo.acerto.total_pago_empresa.toFixed(2));
        resumo.acerto.total_pago_motorista = Number(resumo.acerto.total_pago_motorista.toFixed(2));
        resumo.acerto.saldo_acerto = Number(
            (resumo.acerto.total_pago_motorista - resumo.acerto.valor_adiantamento).toFixed(2)
        );
        if (resumo.acerto.saldo_acerto > 0.005) {
            resumo.acerto.situacao = 'REEMBOLSAR_MOTORISTA';
        } else if (resumo.acerto.saldo_acerto < -0.005) {
            resumo.acerto.situacao = 'DEVOLVER_EMPRESA';
        } else {
            resumo.acerto.situacao = 'QUITADO';
            resumo.acerto.saldo_acerto = 0;
        }

        return resumo;
    }

    async _calcularResumoFinanceiro(viagemId, viagemDoc = null) {
        const Despesa = mongoose.model('despesas');
        const Viagem = mongoose.model('viagens');

        // Se não passarem o doc da viagem, buscamos os dados básicos de KM e adiantamento
        const viagem = viagemDoc || await Viagem.findById(viagemId).select('km_inicial km_final valor_adiantamento');
        const matchIds = [String(viagemId)];
        if (mongoose.Types.ObjectId.isValid(viagemId) && String(new mongoose.Types.ObjectId(viagemId)) === String(viagemId)) {
            matchIds.push(new mongoose.Types.ObjectId(viagemId));
        }

        const pipeline = [
            { $match: { viagem_id: { $in: matchIds } } },
            {
                $group: {
                    _id: '$tipo',
                    total: { $sum: '$valor_total' },
                    total_pago_motorista: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$pago_pelo_motorista', true] },
                                        { $ne: ['$status_auditoria', 'reprovada'] }
                                    ]
                                },
                                { $ifNull: ['$valor_total', 0] },
                                0
                            ]
                        }
                    },
                    total_pago_empresa: {
                        $sum: {
                            $cond: [
                                { $ne: ['$pago_pelo_motorista', true] },
                                { $ifNull: ['$valor_total', 0] },
                                0
                            ]
                        }
                    },
                    litros_combustivel: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$tipo', 'ABASTECIMENTO'] },
                                        { $ne: ['$tipo_combustivel', 'ARLA_32'] }
                                    ]
                                },
                                { $ifNull: ['$litros', 0] },
                                0
                            ]
                        }
                    },
                    litros_arla: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$tipo', 'ABASTECIMENTO'] },
                                        { $eq: ['$tipo_combustivel', 'ARLA_32'] }
                                    ]
                                },
                                { $ifNull: ['$litros', 0] },
                                0
                            ]
                        }
                    },
                    max_km_combustivel: {
                        $max: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$tipo', 'ABASTECIMENTO'] },
                                        { $ne: ['$tipo_combustivel', 'ARLA_32'] }
                                    ]
                                },
                                { $ifNull: ['$km_atual', 0] },
                                0
                            ]
                        }
                    },
                    max_km_atual: {
                        $max: {
                            $cond: [{ $eq: ['$tipo', 'ABASTECIMENTO'] }, { $ifNull: ['$km_atual', 0] }, 0]
                        }
                    }
                },
            },
        ];

        const resultados = await Despesa.aggregate(pipeline);
        return this._montarResumoFinanceiro(resultados, viagem);
    }

    async _calcularResumoFinanceiroEmLote(viagensDocs) {
        const mapaResumos = new Map();
        if (!Array.isArray(viagensDocs) || viagensDocs.length === 0) {
            return mapaResumos;
        }

        const Despesa = mongoose.model('despesas');
        const matchIds = [];

        for (const doc of viagensDocs) {
            const idStr = String(doc._id);
            matchIds.push(idStr);
            if (mongoose.Types.ObjectId.isValid(idStr) && String(new mongoose.Types.ObjectId(idStr)) === idStr) {
                matchIds.push(new mongoose.Types.ObjectId(idStr));
            }
        }

        const pipeline = [
            { $match: { viagem_id: { $in: matchIds } } },
            {
                $group: {
                    _id: {
                        viagem_id: { $toString: '$viagem_id' },
                        tipo: '$tipo',
                    },
                    total: { $sum: '$valor_total' },
                    total_pago_motorista: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$pago_pelo_motorista', true] },
                                        { $ne: ['$status_auditoria', 'reprovada'] }
                                    ]
                                },
                                { $ifNull: ['$valor_total', 0] },
                                0
                            ]
                        }
                    },
                    total_pago_empresa: {
                        $sum: {
                            $cond: [
                                { $ne: ['$pago_pelo_motorista', true] },
                                { $ifNull: ['$valor_total', 0] },
                                0
                            ]
                        }
                    },
                    litros_combustivel: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$tipo', 'ABASTECIMENTO'] },
                                        { $ne: ['$tipo_combustivel', 'ARLA_32'] }
                                    ]
                                },
                                { $ifNull: ['$litros', 0] },
                                0
                            ]
                        }
                    },
                    litros_arla: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$tipo', 'ABASTECIMENTO'] },
                                        { $eq: ['$tipo_combustivel', 'ARLA_32'] }
                                    ]
                                },
                                { $ifNull: ['$litros', 0] },
                                0
                            ]
                        }
                    },
                    max_km_combustivel: {
                        $max: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ['$tipo', 'ABASTECIMENTO'] },
                                        { $ne: ['$tipo_combustivel', 'ARLA_32'] }
                                    ]
                                },
                                { $ifNull: ['$km_atual', 0] },
                                0
                            ]
                        }
                    },
                    max_km_atual: {
                        $max: {
                            $cond: [{ $eq: ['$tipo', 'ABASTECIMENTO'] }, { $ifNull: ['$km_atual', 0] }, 0]
                        }
                    }
                },
            },
        ];

        const resultadosLote = await Despesa.aggregate(pipeline);
        const agrupadoPorViagem = new Map();

        for (const item of resultadosLote) {
            const vId = item._id.viagem_id;
            if (!agrupadoPorViagem.has(vId)) {
                agrupadoPorViagem.set(vId, []);
            }
            agrupadoPorViagem.get(vId).push({
                _id: item._id.tipo,
                total: item.total,
                total_pago_motorista: item.total_pago_motorista,
                total_pago_empresa: item.total_pago_empresa,
                litros_combustivel: item.litros_combustivel,
                litros_arla: item.litros_arla,
                max_km_combustivel: item.max_km_combustivel,
                max_km_atual: item.max_km_atual,
            });
        }

        for (const doc of viagensDocs) {
            const vId = String(doc._id);
            const resultadosViagem = agrupadoPorViagem.get(vId) || [];
            mapaResumos.set(vId, this._montarResumoFinanceiro(resultadosViagem, doc));
        }

        return mapaResumos;
    }

    async listar(req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);
        const isGestor = usuarioLogado?.role === 'gestor';
        const { id } = req.params;

        if (id) {
            const viagem = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Viagem');

            const isMotoristaDestaViagem = String(viagem.usuario_id._id || viagem.usuario_id) === String(usuarioLogado._id);
            let isAdminDestaEmpresa = false;
            if (isAdmin && !isSuperAdmin && viagem.empresa_id) {
                try {
                    await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, viagem.empresa_id);
                    isAdminDestaEmpresa = true;
                } catch {
                    isAdminDestaEmpresa = false;
                }
            }
            const temAcessoAViagem = isMotoristaDestaViagem || isAdminDestaEmpresa;

            ensurePermission({
                usuarioLogado,
                isOwner: temAcessoAViagem,
                empresaId: viagem.empresa_id,
                field: 'Consulta de Viagem',
                customMessage: 'Você não tem permissão para acessar os dados desta viagem.',
            });

            // Converter para objeto plano para injetar o resumo dinâmico
            const viagemObj = viagem.toObject ? viagem.toObject() : viagem;
            viagemObj.resumo_financeiro = await this._calcularResumoFinanceiro(id, viagem);

            return viagemObj;
        }

        const filtrosOverride = {};
        const q = req.validatedQuery || req.query || {};
        const incluirFiliais = q.incluir_filiais === true || q.incluir_filiais === 'true' || q.incluir_filiais === '1';

        if (!isSuperAdmin) {
            if (isAdmin) {
                if (incluirFiliais) {
                    const orConds = [{ admin_id: usuarioLogado._id }];
                    if (usuarioLogado.empresa_id) {
                        orConds.push({ _id: usuarioLogado.empresa_id }, { matriz_id: usuarioLogado.empresa_id });
                    }
                    const grupo = await this.empresaRepository.modelEmpresa.find({ $or: orConds }).select('_id').lean();
                    filtrosOverride.empresa_id = grupo.map((e) => String(e._id));
                } else {
                    const targetEmpresaId = req.query?.empresa_id || req.validatedQuery?.empresa_id;
                    if (targetEmpresaId) {
                        await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, targetEmpresaId);
                        filtrosOverride.empresa_id = String(targetEmpresaId);
                    } else {
                        filtrosOverride.empresa_id = String(usuarioLogado.empresa_id);
                    }
                }
            } else if (isGestor) {
                filtrosOverride.empresa_id = String(usuarioLogado.empresa_id);
            } else {
                filtrosOverride.usuario_id = String(usuarioLogado._id);
            }
        } else {
            const { empresa_id } = q;
            if (empresa_id) {
                if (incluirFiliais) {
                    const filiais = await this.empresaRepository.modelEmpresa.find({ matriz_id: empresa_id }).select('_id').lean();
                    filtrosOverride.empresa_id = [String(empresa_id), ...filiais.map((f) => String(f._id))];
                } else {
                    filtrosOverride.empresa_id = String(empresa_id);
                }
            }
        }

        const data = await this.repository.listar(req, filtrosOverride);
        if (data && data.docs && Array.isArray(data.docs) && data.docs.length > 0) {
            const mapaResumos = await this._calcularResumoFinanceiroEmLote(data.docs);
            for (const doc of data.docs) {
                doc.resumo_financeiro = mapaResumos.get(String(doc._id)) || this._montarResumoFinanceiro([], doc);
            }
        }
        return data;
    }

    async criar(parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const motoristaAlvo = await this.usuarioRepository.buscarPorID(parsedData.usuario_id);
        const targetEmpresaId = parsedData.empresa_id || motoristaAlvo.empresa_id || usuarioLogado.empresa_id || null;

        const isOwner = String(parsedData.usuario_id) === String(usuarioLogado._id);
        let isAdminDestaEmpresa = false;
        if (usuarioLogado?.role === 'admin' && targetEmpresaId) {
            try {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, targetEmpresaId);
                isAdminDestaEmpresa = true;
            } catch {
                isAdminDestaEmpresa = false;
            }
        }

        ensurePermission({
            usuarioLogado,
            isOwner: isOwner || isAdminDestaEmpresa,
            empresaId: targetEmpresaId,
            field: 'Criação de Viagem',
            customMessage: 'Você não tem permissão para criar uma viagem para outro usuário.',
        });

        // Verificar se já existe viagem em andamento para este usuário
        const viagemAtivaUsuario = await this.repository.modelViagem.findOne({
            usuario_id: parsedData.usuario_id,
            status: 'em_andamento'
        });

        if (viagemAtivaUsuario) {
            throw new CustomError({
                statusCode: HttpStatusCodes.CONFLICT.code,
                errorType: 'businessRuleError',
                field: 'status',
                customMessage: 'Já existe uma viagem em andamento para este usuário. Finalize-a antes de iniciar uma nova.',
            });
        }

        // Verificar se o VEÍCULO já está em uso por outro motorista
        const viagemAtivaVeiculo = await this.repository.modelViagem.findOne({
            veiculo_id: parsedData.veiculo_id,
            status: 'em_andamento'
        });

        if (viagemAtivaVeiculo) {
            throw new CustomError({
                statusCode: HttpStatusCodes.CONFLICT.code,
                errorType: 'businessRuleError',
                field: 'veiculo_id',
                customMessage: 'Este veículo já está sendo utilizado em outra viagem em andamento.',
            });
        }

        if (parsedData.status === 'concluida') {
            parsedData.status = 'concluída';
        }

        // Validação unificada de regras de negócio da viagem
        const ultimaKm = await this.repository.buscarUltimaKmDoVeiculo(parsedData.veiculo_id);
        const validacao = ViagemDomainValidator.validar(parsedData, ultimaKm);
        if (!validacao.valido) {
            throw new CustomError({
                statusCode: HttpStatusCodes.BAD_REQUEST.code,
                errorType: 'businessRuleError',
                field: validacao.campo || 'km_inicial',
                customMessage: validacao.motivo,
            });
        }

        // Snapshot do veículo e validação de troca de veículo por motorista
        const veiculo = await this.veiculoRepository.buscarPorID(parsedData.veiculo_id);
        const motorista = await this.usuarioRepository.buscarPorID(parsedData.usuario_id);
        const empresaFinalId = parsedData.empresa_id || motorista.empresa_id || veiculo.empresa_id || null;

        if (usuarioLogado?.role === 'motorista') {
            if (veiculo.status === 'inativo') {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'businessRuleError',
                    field: 'veiculo_id',
                    customMessage: 'Não é possível iniciar viagem com um veículo inativo.',
                });
            }
            const veiculoPadraoId = motorista.veiculo_id?._id || motorista.veiculo_id;
            const trocouVeiculo = veiculoPadraoId && String(veiculoPadraoId) !== String(veiculo._id);
            if (trocouVeiculo) {
                if (empresaFinalId && veiculo.empresa_id && String(veiculo.empresa_id) !== String(empresaFinalId)) {
                    throw new CustomError({
                        statusCode: HttpStatusCodes.FORBIDDEN.code,
                        errorType: 'permissionError',
                        field: 'veiculo_id',
                        customMessage: 'O veículo selecionado não pertence à sua empresa.',
                    });
                }
                const configEmpresa = await resolverConfiguracoesEmpresa(
                    empresaFinalId,
                    this.empresaRepository.modelEmpresa
                );
                const permiteTroca = configEmpresa?.combustivel?.permitir_motorista_trocar_veiculo !== false;
                const listaAutorizados = (motorista.veiculos_autorizados || []).map((v) => String(v));
                const autorizadoNoPool = listaAutorizados.length === 0 || listaAutorizados.includes(String(veiculo._id));

                if (!permiteTroca || !autorizadoNoPool) {
                    throw new CustomError({
                        statusCode: HttpStatusCodes.FORBIDDEN.code,
                        errorType: 'permissionError',
                        field: 'veiculo_id',
                        customMessage: 'Você não tem permissão para iniciar viagem com este veículo.',
                    });
                }
            }
        }

        parsedData.veiculo_snapshot = {
            placa: veiculo.placa,
            modelo: veiculo.modelo,
            numero_frota: veiculo.numero_frota || '',
            configuracao_eixos: veiculo.configuracao_eixos || '',
            quantidade_eixos: veiculo.quantidade_eixos ?? null,
            capacidade_carga_m3: veiculo.capacidade_carga_m3 ?? null,
            reboque: {
                modelo: veiculo.reboque?.modelo,
                placas: veiculo.reboque?.placas
            }
        };

        // Preenche automaticamente local do último abastecimento do veículo caso não informado
        if (!parsedData.local_km_anterior && veiculo.ultimo_local_abastecimento) {
            parsedData.local_km_anterior = veiculo.ultimo_local_abastecimento;
        }

        // Snapshot do motorista (Usuário)
        parsedData.usuario_snapshot = {
            nome: motorista.nome,
            email: motorista.email,
            rg: motorista.rg || '',
            cpf: motorista.cpf || '',
            matricula: motorista.matricula || '',
        };

        // Associação automática com a empresa do motorista ou do veículo
        parsedData.empresa_id = empresaFinalId;

        // Motoristas nunca podem injetar meta_snapshot manual (evita adulteração de ranking de média)
        if (usuarioLogado?.role === 'motorista') {
            delete parsedData.meta_snapshot;
        }

        // Resolve e congela snapshot de meta oficial (RotaMeta ou regra geral da empresa)
        if (!parsedData.meta_snapshot && empresaFinalId) {
            const metaResolvida = await MediaMetaService.resolverMetaParaViagem({
                empresaId: empresaFinalId,
                veiculo,
                viagem: parsedData,
            });
            if (metaResolvida) {
                parsedData.rota_meta_id = metaResolvida.rota_meta_id;
                parsedData.meta_snapshot = metaResolvida.meta_snapshot;
            } else if (usuarioLogado?.role === 'motorista') {
                delete parsedData.rota_meta_id;
            }
        }

        const data = await this.repository.criar(parsedData);

        if (data && data.status === 'concluída' && data.km_final) {
            const veiculoId = data.veiculo_id?._id || data.veiculo_id || parsedData.veiculo_id;
            if (veiculoId && mongoose.Types.ObjectId.isValid(veiculoId)) {
                await this.veiculoRepository.modelVeiculo.findByIdAndUpdate(veiculoId, {
                    $max: { km_atual: Number(data.km_final) }
                });
            }
        }

        return data;
    }

    async atualizar(id, parsedData, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);
        const viagemOriginal = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Viagem');

        const isMotoristaDestaViagem = String(viagemOriginal.usuario_id._id || viagemOriginal.usuario_id) === String(usuarioLogado._id);
        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);
        const isGestorDestaEmpresa = Boolean(
            usuarioLogado?.role === 'gestor' &&
            viagemOriginal.empresa_id &&
            String(usuarioLogado.empresa_id) === String(viagemOriginal.empresa_id)
        );

        let isAdminDestaEmpresa = false;
        if (isAdmin && !isSuperAdmin && viagemOriginal.empresa_id) {
            try {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, viagemOriginal.empresa_id);
                isAdminDestaEmpresa = true;
            } catch {
                isAdminDestaEmpresa = false;
            }
        }
        const podeAtualizarViagem = isMotoristaDestaViagem || isAdminDestaEmpresa || isGestorDestaEmpresa;

        ensurePermission({
            usuarioLogado,
            isOwner: podeAtualizarViagem,
            empresaId: viagemOriginal.empresa_id,
            field: 'Atualização de Viagem',
            customMessage: 'Você não tem permissão para atualizar esta viagem.',
        });

        // Gestores, administradores da empresa e superAdmin podem editar qualquer campo (inclusive viagens finalizadas)
        const temPrivilegioGestao = Boolean(
            isSuperAdmin ||
            isAdminDestaEmpresa ||
            isGestorDestaEmpresa ||
            (isAdmin && !viagemOriginal.empresa_id) ||
            usuarioLogado?.isAdmin
        );

        if (!temPrivilegioGestao) {
            if (viagemOriginal.status !== 'em_andamento') {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'businessRuleError',
                    field: 'status',
                    customMessage: `Esta viagem já está com status '${viagemOriginal.status}' e não pode mais ser alterada.`,
                });
            }

            // Motorista só pode enviar os campos de fechamento (status, km_final, data_fim, descricao)
            const camposImutaveisMotorista = [
                'origem',
                'destino',
                'km_inicial',
                'data_inicio',
                'veiculo_id',
                'usuario_id',
                'empresa_id',
                'veiculo_snapshot',
                'usuario_snapshot',
                'meta_snapshot',
                'rota_meta_id',
                'valor_adiantamento',
                'ponto_intermediario',
                'regime_carga',
                'capacidade_utilizada',
                'unidade_carga',
            ];
            const corpoBruto = req?.body || {};
            const campoProibido = camposImutaveisMotorista.find(
                (campo) => parsedData[campo] !== undefined || corpoBruto[campo] !== undefined
            );

            if (campoProibido) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.FORBIDDEN.code,
                    errorType: 'permissionError',
                    field: campoProibido,
                    customMessage: 'Motoristas não possuem permissão para alterar os dados de abertura ou snapshots da viagem. Apenas o encerramento (status e KM final) é permitido.',
                });
            }
        }

        if (parsedData.status === 'concluida') {
            parsedData.status = 'concluída';
        }

        // Validação unificada para Fechamento (Status: concluída)
        if (parsedData.status === 'concluída') {
            const kmFinal = parsedData.km_final || viagemOriginal.km_final;
            const viagemParaValidar = {
                ...(viagemOriginal.toObject ? viagemOriginal.toObject({ getters: false }) : viagemOriginal),
                ...parsedData,
                km_final: kmFinal
            };

            const validacao = ViagemDomainValidator.validar(viagemParaValidar);
            if (!validacao.valido) {
                throw new CustomError({
                    statusCode: HttpStatusCodes.BAD_REQUEST.code,
                    errorType: 'businessRuleError',
                    field: validacao.campo || 'km_final',
                    customMessage: validacao.motivo,
                });
            }

            // Preencher data_fim automaticamente se não enviada
            if (!parsedData.data_fim) {
                parsedData.data_fim = new Date();
            }

            // Se a viagem ainda não possui meta_snapshot congelada, tenta resolver no fechamento
            if (!viagemOriginal.meta_snapshot?.meta_km_l && !parsedData.meta_snapshot && viagemOriginal.empresa_id) {
                const metaResolvida = await MediaMetaService.resolverMetaParaViagem({
                    empresaId: viagemOriginal.empresa_id,
                    veiculo: viagemOriginal.veiculo_snapshot,
                    viagem: viagemParaValidar,
                });
                if (metaResolvida) {
                    parsedData.rota_meta_id = metaResolvida.rota_meta_id;
                    parsedData.meta_snapshot = metaResolvida.meta_snapshot;
                }
            }
        }

        if (parsedData.status === 'cancelada') {
            if (!parsedData.data_fim) {
                parsedData.data_fim = new Date();
            }
        }

        const antesViagem = viagemOriginal.toObject ? viagemOriginal.toObject({ getters: false }) : viagemOriginal;
        const data = await this.repository.atualizar(id, parsedData);

        if (temPrivilegioGestao) {
            await AuditService.registrar({
                empresaId: viagemOriginal.empresa_id,
                ator: usuarioLogado,
                acao: 'VIAGEM_EDITADA',
                entidade: 'Viagem',
                entidadeId: id,
                antes: antesViagem,
                depois: data?.toObject ? data.toObject({ getters: false }) : data,
                req,
            });
        }

        if (data && data.status === 'concluída' && data.km_final) {
            const veiculoId = data.veiculo_id?._id || data.veiculo_id || viagemOriginal?.veiculo_id?._id || viagemOriginal?.veiculo_id;
            if (veiculoId && mongoose.Types.ObjectId.isValid(veiculoId)) {
                await this.veiculoRepository.modelVeiculo.findByIdAndUpdate(veiculoId, {
                    $max: { km_atual: Number(data.km_final) }
                });
            }
        }

        return data;
    }
    async deletar(id, req) {
        const usuarioLogado = await this.usuarioRepository.buscarPorID(req.user_id);

        const viagem = await ValidationHelper.ensureExists(await this.repository.buscarPorID(id), 'Viagem');

        const isSuperAdmin = usuarioLogado?.role === 'superAdmin';
        const isAdmin = Boolean(usuarioLogado?.role === 'admin' || isSuperAdmin);

        let isAdminDestaEmpresa = false;
        if (isAdmin && !isSuperAdmin && viagem.empresa_id) {
            try {
                await ValidationHelper.validarAcessoEmpresaAdmin(this.empresaRepository, usuarioLogado, viagem.empresa_id);
                isAdminDestaEmpresa = true;
            } catch {
                isAdminDestaEmpresa = false;
            }
        }

        ensurePermission({
            usuarioLogado,
            isOwner: isAdminDestaEmpresa,
            empresaId: viagem.empresa_id,
            field: 'Exclusão de Viagem',
            customMessage: 'Apenas administradores podem deletar viagens.',
        });

        const antesDelecao = viagem.toObject ? viagem.toObject({ getters: false }) : viagem;
        await Promise.all([
            mongoose.model('despesas').deleteMany({ viagem_id: id }),
            PontoGps.deleteMany({ viagem_id: id }),
        ]);
        const data = await this.repository.deletar(id);

        await AuditService.registrar({
            empresaId: viagem.empresa_id,
            ator: usuarioLogado,
            acao: 'VIAGEM_DELETADA',
            entidade: 'Viagem',
            entidadeId: id,
            antes: antesDelecao,
            depois: null,
            req,
        });

        return data;
    }
}

export default ViagemService;
