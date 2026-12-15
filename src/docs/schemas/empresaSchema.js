// src/docs/schemas/empresaSchema.js

const empresaSchemas = {
    Endereco: {
        type: "object",
        properties: {
            cep: { type: "string", example: "01001-000" },
            logradouro: { type: "string", example: "Av. Paulista" },
            numero: { type: "string", example: "1000" },
            complemento: { type: "string", example: "Sala 502" },
            bairro: { type: "string", example: "Bela Vista" },
            cidade: { type: "string", example: "São Paulo" },
            estado: { type: "string", example: "SP" }
        }
    },

    EmpresaFiltro: {
        type: "object",
        properties: {
            nome_empresa: { type: "string", description: "Filtra pelo nome da empresa" },
            cnpj: { type: "string", description: "Filtra pelo CNPJ da empresa (suporta numérico clássico ou novo padrão alfanumérico IN RFB 2.229/2024)" },
            email: { type: "string", description: "Filtra pelo email corporativo" },
            status: { type: "string", enum: ["ativo", "inativo"], description: "Filtra pelo status" },
            cidade: { type: "string", description: "Filtra pela cidade" },
            estado: { type: "string", description: "Filtra pela sigla do estado (UF)" },
            todos: { type: "boolean", description: "Se true, retorna todas as empresas sem paginação" }
        }
    },

    EmpresaListagem: {
        type: "object",
        properties: {
            _id: { type: "string", example: "674fa21d79969d2172e78799" },
            nome_empresa: { type: "string", example: "Transportadora Rota Brasil" },
            cnpj: { type: "string", description: "CNPJ numérico ou alfanumérico", example: "12.345.678/0001-90" },
            inscricao_estadual: { type: "string", example: "0000000043677-1" },
            email: { type: "string", example: "contato@rotabrasil.com.br" },
            telefone: { type: "string", example: "(11) 98765-4321" },
            endereco: {
                type: "object",
                properties: {
                    cep: { type: "string", example: "01001-000" },
                    logradouro: { type: "string", example: "Av. Paulista" },
                    numero: { type: "string", example: "1000" },
                    complemento: { type: "string", example: "Sala 502" },
                    bairro: { type: "string", example: "Bela Vista" },
                    cidade: { type: "string", example: "São Paulo" },
                    estado: { type: "string", example: "SP" }
                }
            },
            status: { type: "string", enum: ["ativo", "inativo"], example: "ativo" },
            foto_logo: { type: "string", example: "https://rota-rdv.web.fslab.dev/logos/rotabrasil.png" },
            admin_id: {
                type: "object",
                properties: {
                    _id: { type: "string", example: "674fa21d79969d2172e78788" },
                    nome: { type: "string", example: "Carlos Silva" },
                    email: { type: "string", example: "carlos@rotabrasil.com.br" },
                    empresa_id: { type: "string", example: "674fa21d79969d2172e78799", description: "ID da matriz vinculada ao administrador" }
                }
            },
            matriz_id: {
                type: "object",
                properties: {
                    _id: { type: "string", example: "674fa21d79969d2172e78799" },
                    nome_empresa: { type: "string", example: "Transportadora Rota Brasil Matriz" },
                    cnpj: { type: "string", example: "12.345.678/0001-90" }
                },
                description: "Dados da matriz vinculada (null caso a empresa seja a própria matriz)",
                nullable: true
            },
            createdAt: { type: "string", format: "date-time", example: "2026-08-13T12:00:00.000Z" },
            updatedAt: { type: "string", format: "date-time", example: "2026-08-13T12:00:00.000Z" }
        },
        description: "Schema para listagem de empresa"
    },

    EmpresaCriacao: {
        type: "object",
        required: ["nome_empresa", "cnpj", "email"],
        properties: {
            nome_empresa: { type: "string", example: "Transportadora Rota Brasil" },
            cnpj: { type: "string", example: "12.345.678/0001-90" },
            email: { type: "string", example: "contato@rotabrasil.com.br" },
            telefone: { type: "string", example: "(11) 98765-4321" },
            endereco: {
                type: "object",
                properties: {
                    cep: { type: "string", example: "01001-000" },
                    logradouro: { type: "string", example: "Av. Paulista" },
                    numero: { type: "string", example: "1000" },
                    complemento: { type: "string", example: "Sala 502" },
                    bairro: { type: "string", example: "Bela Vista" },
                    cidade: { type: "string", example: "São Paulo" },
                    estado: { type: "string", example: "SP" }
                }
            },
            admin_id: { type: "string", example: "674fa21d79969d2172e78788", description: "ID do usuário administrador master (opcional)" },
            foto_logo: { type: "string", example: "https://rota-rdv.web.fslab.dev/logos/rotabrasil.png" }
        },
        description: "Schema para criação de uma nova empresa"
    },

    CadastrarFilialInput: {
        type: "object",
        required: ["nome_empresa", "cnpj"],
        properties: {
            matriz_id: {
                type: "string",
                example: "674fa21d79969d2172e78799",
                description: "ID da matriz coligada (opcional para admin logado, que vincula sua matriz automaticamente; preenchido por superAdmin)"
            },
            nome_empresa: { type: "string", example: "Transportadora Rota Brasil - Filial Porto Velho" },
            cnpj: { type: "string", description: "CNPJ numérico ou alfanumérico IN RFB 2.229/2024", example: "12.ABC.345/0001-88" },
            email: { type: "string", example: "filial.pvh@rotabrasil.com.br" },
            email_empresa: { type: "string", example: "filial.pvh@rotabrasil.com.br" },
            telefone: { type: "string", example: "(69) 3222-1100" },
            endereco: {
                type: "object",
                properties: {
                    cep: { type: "string", example: "76801-000" },
                    logradouro: { type: "string", example: "Av. Sete de Setembro" },
                    numero: { type: "string", example: "500" },
                    bairro: { type: "string", example: "Centro" },
                    cidade: { type: "string", example: "Porto Velho" },
                    estado: { type: "string", example: "RO" }
                }
            },
            foto_logo: { type: "string", example: "https://rota-rdv.web.fslab.dev/logos/rotabrasil.png" }
        },
        description: "Schema para cadastro de filial coligada vinculada ao Administrador autenticado"
    },

    EmpresaAtualizacao: {
        type: "object",
        properties: {
            nome_empresa: { type: "string", example: "Transportadora Rota Brasil" },
            cnpj: { type: "string", example: "12.345.678/0001-90" },
            email: { type: "string", example: "contato@rotabrasil.com.br" },
            telefone: { type: "string", example: "(11) 98765-4321" },
            endereco: {
                type: "object",
                properties: {
                    cep: { type: "string", example: "01001-000" },
                    logradouro: { type: "string", example: "Av. Paulista" },
                    numero: { type: "string", example: "1000" },
                    complemento: { type: "string", example: "Sala 502" },
                    bairro: { type: "string", example: "Bela Vista" },
                    cidade: { type: "string", example: "São Paulo" },
                    estado: { type: "string", example: "SP" }
                }
            },
            admin_id: { type: "string", example: "674fa21d79969d2172e78788" },
            foto_logo: { type: "string", example: "https://rota-rdv.web.fslab.dev/logos/rotabrasil.png" },
            inscricao_estadual: { type: "string", example: "0000000043677-1" },
            herdar_configuracoes_matriz: { type: "boolean", example: false },
            configuracoes: { $ref: "#/components/schemas/EmpresaConfiguracoes" }
        },
        description: "Schema para atualização de dados e configurações operacionais da empresa"
    },

    EmpresaConfiguracoes: {
        type: "object",
        properties: {
            timezone: { type: "string", example: "America/Porto_Velho" },
            rdv: {
                type: "object",
                properties: {
                    dia_inicio_ciclo: { type: "integer", minimum: 1, maximum: 28, example: 21 },
                    refeicao_minima_minutos: { type: "integer", example: 60 },
                    interjornada_minima_minutos: { type: "integer", example: 660 },
                    max_direcao_continua_minutos: { type: "integer", example: 330 },
                    intervalo_direcao_minutos: { type: "integer", example: 30 },
                    max_dias_sem_folga: { type: "integer", example: 7 },
                    velocidade_pista_seca_kmh: { type: "integer", example: 80 },
                    velocidade_pista_molhada_kmh: { type: "integer", example: 60 },
                    telefone_emergencia: { type: "string" },
                    setor_emissor: { type: "string" },
                    revisao_documento: { type: "string" }
                }
            },
            combustivel: {
                type: "object",
                properties: {
                    tolerancia_bomba_reais: { type: "number", example: 0.1 },
                    casas_decimais_valor_litro: { type: "integer", enum: [2, 3, 4], example: 4 },
                    exigir_numero_nota_abastecimento: { type: "boolean", example: false },
                    exigir_comprovante_abastecimento: { type: "boolean", example: false },
                    permitir_motorista_trocar_veiculo: { type: "boolean", example: true },
                    configuracoes_eixos: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                codigo: { type: "string", example: "9_EIXOS" },
                                label: { type: "string", example: "9 Eixos" },
                                eixos: { type: "integer", example: 9 }
                            }
                        }
                    },
                    metas_gerais_por_regime: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                codigo_eixo: { type: "string", example: "9_EIXOS" },
                                regime_carga: { type: "string", enum: ["C/C", "V/C", "V/V", "CITY", "OUTRO"] },
                                meta_km_l: { type: "number", example: 1.85 }
                            }
                        }
                    }
                }
            },
            rastreamento: {
                type: "object",
                description: "Parâmetros de geolocalização em segundo plano e tolerâncias da auditoria automática de rotas",
                properties: {
                    ativo: { type: "boolean", example: true },
                    intervalo_segundos: { type: "integer", minimum: 15, maximum: 600, example: 60 },
                    distancia_minima_metros: { type: "integer", minimum: 50, maximum: 5000, example: 250 },
                    precisao_maxima_metros: { type: "integer", minimum: 10, maximum: 500, example: 100 },
                    tolerancia_desvio_km_percentual: { type: "number", minimum: 1, maximum: 100, example: 15 },
                    velocidade_alerta_kmh: { type: "number", minimum: 30, maximum: 140, example: 85 },
                    tempo_minimo_parada_minutos: { type: "integer", minimum: 5, maximum: 180, example: 15 }
                }
            }
        }
    },

    EmpresaConfiguracoesResponse: {
        type: "object",
        properties: {
            empresa_id: { type: "string" },
            herdar_configuracoes_matriz: { type: "boolean" },
            matriz_id: { type: "string", nullable: true },
            configuracoes: { $ref: "#/components/schemas/EmpresaConfiguracoes" }
        }
    },

    EmpresaStatusAtualizacao: {
        type: "object",
        required: ["status"],
        properties: {
            status: { type: "string", enum: ["ativo", "inativo"], example: "ativo" }
        }
    },

    EmpresaCadastrarMotorista: {
        type: "object",
        required: ["nome", "email", "cpf"],
        properties: {
            nome: { type: "string", example: "João da Silva" },
            email: { type: "string", example: "joao.motorista@gmail.com" },
            cpf: { type: "string", example: "12345678901" },
            telefone: { type: "string", example: "(65) 99999-8888" },
            cargo: { type: "string", example: "Motorista Carreteiro" },
            veiculo_id: { type: "string", example: "674fa21d79969d2172e78799", description: "Veículo inicial associado" },
            senha: { type: "string", example: "SenhaForte@123", description: "Opcional: se não informada, o motorista pode acessar via Google ou redefinição de senha" }
        },
        description: "Schema para cadastrar e vincular novo motorista pela empresa"
    },

    EmpresaVincularMotorista: {
        type: "object",
        properties: {
            usuario_id: { type: "string", example: "674fa21d79969d2172e78788" },
            email: { type: "string", example: "motorista@gmail.com" },
            cpf: { type: "string", example: "12345678901" },
            cargo: { type: "string", example: "Motorista" },
            veiculo_id: { type: "string", example: "674fa21d79969d2172e78799" }
        },
        description: "Schema para vincular motorista existente à empresa"
    },

    EmpresaDashboard: {
        type: "object",
        properties: {
            empresa: {
                type: "object",
                properties: {
                    id: { type: "string", example: "674fa21d79969d2172e78799" },
                    nome_empresa: { type: "string", example: "Transportadora Rota Brasil" },
                    cnpj: { type: "string", example: "12.345.678/0001-90" },
                    status: { type: "string", example: "ativo" }
                }
            },
            resumo: {
                type: "object",
                properties: {
                    total_motoristas: { type: "number", example: 14 },
                    total_veiculos: { type: "number", example: 10 },
                    viagens_em_andamento: { type: "number", example: 5 },
                    viagens_concluidas: { type: "number", example: 120 },
                    total_km_rodado: { type: "number", example: 84500.5, description: "Quilometragem total auditada das viagens concluídas" },
                    total_litros: { type: "number", example: 35000.0, description: "Volume total de combustível abastecido pela frota (L), sem Arla 32" },
                    total_litros_arla: { type: "number", example: 1750.0, description: "Volume total de Arla 32 abastecido pela frota (L)" },
                    media_consumo_frota: { type: "number", example: 2.41, description: "Consumo médio da frota em km/l nas viagens concluídas (sem Arla 32)" },
                    total_despesas: { type: "number", example: 98450.75 },
                    despesas_por_categoria: {
                        type: "object",
                        properties: {
                            ABASTECIMENTO: { type: "number", example: 65000.00 },
                            ALIMENTACAO: { type: "number", example: 12000.00 },
                            MANUTENCAO: { type: "number", example: 14500.75 },
                            PEDAGIO: { type: "number", example: 5950.00 },
                            OUTROS: { type: "number", example: 1000.00 }
                        }
                    }
                }
            }
        },
        description: "Métricas consolidadas para Painel Web da Empresa"
    }
};

export default empresaSchemas;
