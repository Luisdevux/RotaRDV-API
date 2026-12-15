// src/docs/schemas/viagemSchema.js

const viagemSchemas = {
    ViagemFiltro: {
        type: "object",
        properties: {
            empresa_id: { type: "string", description: "Filtra por ID da empresa (SuperAdmin / Admin)" },
            usuario_id: { type: "string", description: "Filtra por ID do usuário" },
            veiculo_id: { type: "string", description: "Filtra por ID do veículo" },
            status: { type: "string", enum: ["em_andamento", "concluída", "cancelada"], description: "Filtra pelo status da viagem" },
            data_inicio: { type: "string", format: "date", description: "Data de início (filtro range)" },
            data_fim: { type: "string", format: "date", description: "Data de fim (filtro range)" },
            todos: { type: "boolean", description: "Se true, retorna todas as viagens sem paginação" }
        }
    },

    ViagemListagem: {
        type: "object",
        properties: {
            _id: { type: "string", example: "550e8400-e29b-41d4-a716-446655440000" },
            usuario_id: { type: "string", example: "674fa21d79969d2172e78799" },
            usuario_snapshot: {
                type: "object",
                properties: {
                    nome: { type: "string", example: "João Silva" },
                    email: { type: "string", example: "joao@exemplo.com" }
                }
            },
            veiculo_id: { type: "string", example: "674fa21d79969d2172e78800" },
            veiculo_snapshot: {
                type: "object",
                properties: {
                    placa: { type: "string", example: "ABC1D23" },
                    modelo: { type: "string", example: "Volvo FH 540" },
                    reboque: {
                        type: "object",
                        properties: {
                            modelo: { type: "string", example: "Randon Graneleiro" },
                            placas: { type: "array", items: { type: "string" }, example: ["XYZ9A87"] }
                        }
                    }
                }
            },
            origem: {
                type: "object",
                properties: {
                    local_nome: { type: "string", example: "Base Ipiranga" },
                    cidade: { type: "string", example: "Porto Velho" },
                    estado: { type: "string", example: "RO" }
                }
            },
            ponto_intermediario: {
                type: "object",
                nullable: true,
                properties: {
                    nome: { type: "string", example: "FS Sorriso" },
                    cidade: { type: "string" },
                    estado: { type: "string" }
                }
            },
            destino: {
                type: "object",
                properties: {
                    local_nome: { type: "string", example: "M1 Posto" },
                    cidade: { type: "string", example: "Vilhena" },
                    estado: { type: "string", example: "RO" }
                }
            },
            regime_carga: { type: "string", enum: ["", "C/C", "V/C", "V/V", "CITY", "OUTRO"], example: "C/C" },
            capacidade_utilizada: { type: "number", nullable: true, example: 63000 },
            unidade_carga: { type: "string", enum: ["", "L", "M3", "KG", "TON"], example: "L" },
            valor_adiantamento: { type: "number", example: 500, description: "Adiantamento opcional entregue ao motorista para despesas de viagem" },
            rota_meta_id: { type: "string", nullable: true },
            meta_snapshot: {
                type: "object",
                nullable: true,
                description: "Meta congelada automaticamente no servidor no momento da abertura/fechamento",
                properties: {
                    meta_km_l: { type: "number", example: 1.85 },
                    km_padrao: { type: "number", nullable: true, example: 1500 },
                    litros_meta: { type: "number", nullable: true, example: 810.81 },
                    origem_meta: { type: "string", enum: ["ROTA_OFICIAL", "REGRA_GERAL", "MANUAL"] },
                    versao_tabela: { type: "string", example: "2026-Q4" },
                    codigo_eixo: { type: "string", example: "9_EIXOS" },
                    regime_carga: { type: "string", example: "C/C" }
                }
            },
            trechos: {
                type: "array",
                description: "Múltiplos trechos/fretes realizados dentro do ciclo (Verso Doc 38)",
                items: { type: "object" }
            },
            data_inicio: { type: "string", format: "date-time", example: "2025-01-16T08:00:00.000Z" },
            data_fim: { type: "string", format: "date-time", example: "2025-01-17T18:00:00.000Z" },
            km_inicial: { type: "number", example: 10000 },
            km_final: { type: "number", example: 10500 },
            descricao: { type: "string", example: "Viagem de transporte de carga seca" },
            status: { type: "string", enum: ["em_andamento", "concluída", "cancelada"], example: "em_andamento" },
            resumo_financeiro: {
                type: "object",
                properties: {
                    total_geral: { type: "number", example: 1500.50 },
                    por_categoria: {
                        type: "object",
                        properties: {
                            ABASTECIMENTO: { type: "number", example: 1000 },
                            ALIMENTACAO: { type: "number", example: 250.50 },
                            MANUTENCAO: { type: "number", example: 250 },
                            PEDAGIO: { type: "number", example: 0 },
                            OUTROS: { type: "number", example: 0 }
                        }
                    },
                    metricas: {
                        type: "object",
                        properties: {
                            km_percorrido: { type: "number", example: 500 },
                            total_litros: { type: "number", example: 100, description: "Volume de combustível do motor (sem Arla 32)" },
                            total_litros_arla: { type: "number", example: 20, description: "Volume de Arla 32 contabilizado separadamente" },
                            media_consumo: { type: "number", example: 5.0, description: "Consumo médio em km/l (apenas combustível)" }
                        }
                    },
                    acerto: {
                        type: "object",
                        description: "Resumo de acerto e reembolso simples da viagem (exclui despesas pagas pela empresa e reprovadas)",
                        properties: {
                            valor_adiantamento: { type: "number", example: 100 },
                            total_pago_empresa: { type: "number", example: 2600 },
                            total_pago_motorista: { type: "number", example: 250 },
                            saldo_acerto: { type: "number", example: 150 },
                            situacao: { type: "string", enum: ["REEMBOLSAR_MOTORISTA", "DEVOLVER_EMPRESA", "QUITADO"], example: "REEMBOLSAR_MOTORISTA" }
                        }
                    }
                }
            },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" }
        }
    },

    ViagemCriacao: {
        type: "object",
        required: ["usuario_id", "veiculo_id", "origem", "destino", "data_inicio", "km_inicial"],
        properties: {
            _id: { type: "string", format: "uuid", description: "Opcional. UUID para sincronização offline." },
            usuario_id: { type: "string", example: "674fa21d79969d2172e78799" },
            veiculo_id: { type: "string", example: "674fa21d79969d2172e78800" },
            origem: {
                type: "object",
                required: ["cidade", "estado"],
                properties: {
                    cidade: { type: "string", example: "São Paulo" },
                    estado: { type: "string", example: "SP" }
                }
            },
            destino: {
                type: "object",
                required: ["cidade", "estado"],
                properties: {
                    cidade: { type: "string", example: "Rio de Janeiro" },
                    estado: { type: "string", example: "RJ" }
                }
            },
            data_inicio: { type: "string", format: "date-time", example: "2025-01-16T08:00:00.000Z" },
            km_inicial: { type: "number", example: 10000 },
            valor_adiantamento: { type: "number", default: 0, example: 250 },
            regime_carga: { type: "string", enum: ["", "C/C", "V/C", "V/V", "CITY", "OUTRO"] },
            capacidade_utilizada: { type: "number", nullable: true },
            unidade_carga: { type: "string", enum: ["", "L", "M3", "KG", "TON"] },
            rota_meta_id: { type: "string", nullable: true },
            descricao: { type: "string", example: "Carga de combustíveis" },
            status: { type: "string", enum: ["em_andamento", "concluída", "cancelada"], default: "em_andamento" }
        }
    },

    ViagemAtualizacao: {
        type: "object",
        properties: {
            origem: {
                type: "object",
                properties: {
                    cidade: { type: "string" },
                    estado: { type: "string" }
                }
            },
            destino: {
                type: "object",
                properties: {
                    cidade: { type: "string" },
                    estado: { type: "string" }
                }
            },
            data_inicio: { type: "string", format: "date-time" },
            data_fim: { type: "string", format: "date-time" },
            km_inicial: { type: "number" },
            km_final: { type: "number" },
            descricao: { type: "string" },
            status: { type: "string", enum: ["em_andamento", "concluída", "cancelada"] }
        }
    }
};

export default viagemSchemas;
