// src/docs/schemas/despesaSchema.js

const despesaSchemas = {
    DespesaRequest: {
        type: "object",
        discriminator: {
            propertyName: "tipo"
        },
        required: ["viagem_id", "tipo", "valor_total", "data"],
        properties: {
            viagem_id: {
                type: "string",
                description: "ID da viagem vinculada"
            },
            tipo: {
                type: "string",
                enum: ["ABASTECIMENTO", "ALIMENTACAO", "MANUTENCAO", "PEDAGIO", "OUTROS"],
                description: "Tipo da despesa"
            },
            valor_total: {
                type: "number",
                description: "Valor total da despesa (Deve bater com litros * valor_litro no caso de abastecimento)"
            },
            data: {
                type: "string",
                format: "date-time",
                description: "Data em que a despesa ocorreu"
            },
            local: {
                type: "string"
            },
            descricao: {
                type: "string"
            },
            foto_anexo: {
                type: "string",
                description: "URL da foto (S3) anexa"
            },
            // Identificação Fiscal, Leitura OCR/QR, GPS, Pagador & Auditoria
            numero_nota: { type: "string", example: "829119", description: "Número da nota ou cupom fiscal" },
            chave_nfe: { type: "string", example: "11261211222333000181650010003826331123456789", description: "Chave de acesso NF-e/NFC-e/SAT (44 dígitos validados via Módulo 11; bloqueia duplicidade na empresa)" },
            cnpj_fornecedor: { type: "string", example: "11222333000181", description: "CNPJ do emitente extraído via QR Code ou OCR" },
            origem_leitura: { type: "string", enum: ["MANUAL", "QR_CODE", "OCR"], default: "MANUAL", description: "Origem do preenchimento do lançamento" },
            localizacao: {
                type: "object",
                nullable: true,
                description: "Carimbo GPS opcional no momento do registro para cruzamento na auditoria de rota",
                properties: {
                    latitude: { type: "number", example: -8.7619 },
                    longitude: { type: "number", example: -63.9039 },
                    precisao: { type: "number", nullable: true, example: 12.0 }
                }
            },
            pago_pelo_motorista: { type: "boolean", default: false, description: "Indica se o motorista pagou com recursos próprios (entra no acerto/reembolso da viagem)" },
            status_auditoria: { type: "string", enum: ["pendente", "aprovada", "reprovada"], example: "pendente", description: "Definido exclusivamente pela auditoria (sempre nasce pendente)" },
            // Campos de Abastecimento
            litros: { type: "number", example: 450.25 },
            valor_litro: { type: "number", example: 6.3899, description: "Preço unitário com suporte a até 4 casas decimais" },
            tipo_combustivel: { type: "string", enum: ["DIESEL_S10", "DIESEL_S500", "GASOLINA", "ETANOL", "ARLA_32", "OUTRO"] },
            km_atual: { type: "number", example: 309566 },
            tanque_cheio: { type: "boolean", default: true, description: "Indica abastecimento completo (tanque cheio)" },
            // Alimentação
            tipo_refeicao: { type: "string", example: "Almoço" },
            // Manutenção
            oficina_nome: { type: "string" },
            // Pedágio
            praca_nome: { type: "string" }
        }
    },
    DespesaEdicaoRequest: {
        type: "object",
        properties: {
            valor_total: { type: "number" },
            data: { type: "string", format: "date-time" },
            local: { type: "string" },
            numero_nota: { type: "string" },
            descricao: { type: "string" },
            pago_pelo_motorista: { type: "boolean" },
            litros: { type: "number" },
            valor_litro: { type: "number" },
            km_atual: { type: "number" },
            tanque_cheio: { type: "boolean" },
            motivo_edicao: { type: "string", example: "Ajuste conforme cupom fiscal" }
        }
    },
    DespesaAuditoriaRequest: {
        type: "object",
        required: ["status_auditoria"],
        properties: {
            status_auditoria: { type: "string", enum: ["pendente", "aprovada", "reprovada"], example: "aprovada" },
            motivo_reprovacao: { type: "string", example: "Cupom fiscal ilegível" }
        }
    },
    DespesaAuditoriaLoteRequest: {
        type: "object",
        required: ["ids", "status_auditoria"],
        properties: {
            ids: { type: "array", minItems: 1, items: { type: "string" } },
            status_auditoria: { type: "string", enum: ["pendente", "aprovada", "reprovada"] },
            motivo_reprovacao: { type: "string" }
        }
    }
};

export default despesaSchemas;
