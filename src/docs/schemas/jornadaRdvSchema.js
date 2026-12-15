// src/docs/schemas/jornadaRdvSchema.js

const jornadaRdvSchemas = {
    JornadaDiariaUpsert: {
        type: "object",
        required: ["data_referencia"],
        properties: {
            _id: { type: "string", format: "uuid", description: "UUID opcional para sincronização offline-first" },
            usuario_id: { type: "string", description: "Opcional para motorista (usa o próprio ID); gestores/admins podem lançar para motoristas da empresa" },
            veiculo_id: { type: "string", nullable: true },
            viagem_id: { type: "string", nullable: true },
            data_referencia: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", example: "2026-11-21" },
            tipo_dia: { type: "string", enum: ["TRABALHO", "FOLGA", "ATESTADO", "FERIAS", "MANUTENCAO_BASE", "OUTRO"], default: "TRABALHO" },
            cidade_folga: { type: "string", example: "Porto Velho/RO" },
            inicio_jornada: {
                type: "object",
                properties: {
                    local: { type: "string", example: "Porto Velho/RO" },
                    hora: { type: "string", example: "06:00" },
                    km: { type: "number", nullable: true, example: 100000 }
                }
            },
            refeicao: {
                type: "object",
                properties: {
                    hora_inicio: { type: "string", example: "12:00" },
                    hora_termino: { type: "string", example: "13:00" }
                }
            },
            pernoite: {
                type: "object",
                properties: {
                    local: { type: "string", example: "Ji-Paraná/RO" },
                    hora_inicio: { type: "string", example: "18:00" },
                    km: { type: "number", nullable: true, example: 100375 }
                }
            },
            tempo_espera: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        hora_inicio: { type: "string", example: "08:00" },
                        hora_termino: { type: "string", example: "09:30" },
                        local: { type: "string", example: "Terminal de Carregamento" },
                        observacao: { type: "string" }
                    }
                }
            },
            eventos: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        local: { type: "string", example: "Base Porto Velho" },
                        hora_inicio: { type: "string", example: "06:15" },
                        hora_termino: { type: "string", example: "08:00" },
                        categoria: {
                            type: "string",
                            enum: [
                                "CARREGAMENTO",
                                "DESCARREGAMENTO",
                                "INTERVALO_DIRECAO",
                                "ABASTECIMENTO",
                                "AGUARDANDO_CARGA",
                                "AGUARDANDO_CARREGAMENTO",
                                "AGUARDANDO_DOCUMENTO",
                                "POSTO_FISCAL",
                                "TROCA_NOTA",
                                "INTERRUPCAO_RODOVIA",
                                "OUTROS"
                            ]
                        },
                        motivo: { type: "string" }
                    }
                }
            },
            ocorrencias: {
                type: "array",
                items: {
                    type: "object",
                    properties: {
                        local: { type: "string", example: "BR-364 KM 210" },
                        descricao: { type: "string", example: "Abordagem fiscalização PRF de rotina" },
                        autorizado_por: { type: "string", example: "Central SSMA" }
                    }
                }
            },
            observacoes: { type: "string" }
        }
    },

    AssinarMotoristaRdvInput: {
        type: "object",
        required: ["ciclo_referencia", "assinatura_base64", "termo_aceite"],
        properties: {
            ciclo_referencia: { type: "string", pattern: "^\\d{4}-\\d{2}$", example: "2026-12" },
            assinatura_base64: { type: "string", description: "Imagem PNG manuscrita em base64 (validada pela assinatura mágica 89 50 4E 47, máx 2MB)" },
            termo_aceite: { type: "boolean", enum: [true], description: "Confirmação obrigatória da declaração de veracidade (Leis 12.619/2012 e 13.103/2015)" },
            senha_confirmacao: { type: "string", description: "Opcional (para contas locais que desejam reforço de autenticação na assinatura)" }
        }
    },

    AssinarEmpresaRdvInput: {
        type: "object",
        required: ["assinatura_base64"],
        properties: {
            assinatura_base64: { type: "string", description: "Imagem PNG da assinatura da empresa/digitador em base64" }
        }
    },

    RetificarRdvInput: {
        type: "object",
        required: ["motivo_retificacao"],
        properties: {
            motivo_retificacao: { type: "string", minLength: 5, example: "Correção de horário de saída conforme disco tacógrafo." }
        }
    },

    RdvIntegridadeResponse: {
        type: "object",
        properties: {
            fechamento_id: { type: "string" },
            ciclo_referencia: { type: "string", example: "2026-12" },
            status: { type: "string", example: "fechado" },
            versao_retificacao: { type: "integer", example: 0 },
            integro: { type: "boolean", example: true },
            snapshot_integro: { type: "boolean", example: true },
            banco_integro: { type: "boolean", example: true },
            hash_armazenado: { type: "string" },
            hash_snapshot_calculado: { type: "string" },
            hash_banco_atual: { type: "string" }
        }
    }
};

export default jornadaRdvSchemas;
