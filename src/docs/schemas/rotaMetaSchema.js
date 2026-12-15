// src/docs/schemas/rotaMetaSchema.js

const rotaMetaSchemas = {
    MetaPorEixo: {
        type: "object",
        required: ["codigo_eixo", "meta_km_l"],
        properties: {
            codigo_eixo: { type: "string", example: "9_EIXOS", description: "Código dinâmico configurado em Empresa.configuracoes.combustivel.configuracoes_eixos" },
            meta_km_l: { type: "number", example: 1.85 },
            litros_meta: { type: "number", nullable: true, example: 810.81, description: "Calculado automaticamente via km_padrao / meta_km_l quando omitido" }
        }
    },

    RotaMetaItem: {
        type: "object",
        properties: {
            _id: { type: "string" },
            empresa_id: { type: "string" },
            origem_cidade: { type: "string", example: "Porto Velho" },
            origem_estado: { type: "string", example: "RO" },
            origem_local: { type: "string", example: "Base Porto Velho" },
            unidade_produtora: { type: "string", example: "Terminal Sorriso" },
            destino_cidade: { type: "string", example: "Vilhena" },
            destino_estado: { type: "string", example: "RO" },
            destino_local: { type: "string", example: "M1 Posto" },
            regime_carga: { type: "string", enum: ["", "C/C", "V/C", "V/V", "CITY", "OUTRO"], example: "C/C" },
            km_padrao: { type: "number", nullable: true, example: 1500 },
            metas_por_eixo: { type: "array", items: { $ref: "#/components/schemas/MetaPorEixo" } },
            versao_tabela: { type: "string", example: "2026-Q4" },
            status: { type: "string", enum: ["ativo", "inativo"], example: "ativo" },
            observacoes: { type: "string" }
        }
    },

    RotaMetaCriacao: {
        type: "object",
        required: ["origem_cidade", "destino_cidade", "metas_por_eixo"],
        properties: {
            empresa_id: { type: "string" },
            origem_cidade: { type: "string", example: "Porto Velho" },
            origem_estado: { type: "string", example: "RO" },
            origem_local: { type: "string" },
            unidade_produtora: { type: "string", example: "Usina Sinop" },
            destino_cidade: { type: "string", example: "Vilhena" },
            destino_estado: { type: "string", example: "RO" },
            destino_local: { type: "string" },
            regime_carga: { type: "string", enum: ["", "C/C", "V/C", "V/V", "CITY", "OUTRO"], example: "C/C" },
            km_padrao: { type: "number", nullable: true, example: 1500 },
            metas_por_eixo: { type: "array", minItems: 1, items: { $ref: "#/components/schemas/MetaPorEixo" } },
            versao_tabela: { type: "string", example: "v1" },
            observacoes: { type: "string" },
            status: { type: "string", enum: ["ativo", "inativo"], default: "ativo" }
        }
    },

    RotaMetaImportacaoLote: {
        type: "object",
        required: ["rotas"],
        properties: {
            empresa_id: { type: "string" },
            versao_tabela: { type: "string", example: "2026-Q4" },
            substituir_existentes: { type: "boolean", default: false },
            rotas: { type: "array", minItems: 1, items: { $ref: "#/components/schemas/RotaMetaCriacao" } }
        }
    },

    RotaMetaImportarPresetInput: {
        type: "object",
        properties: {
            preset: { type: "string", example: "combustiveis_norte_co", description: "Código do preset obtido em GET /rotas-metas/presets" },
            empresa_id: { type: "string" },
            substituir_existentes: { type: "boolean", default: false }
        }
    }
};

export default rotaMetaSchemas;
