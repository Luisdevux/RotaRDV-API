// src/docs/config/head.js

// Função para obter os servidores na ordem correta (dev/prod)
const getServersInCorrectOrder = () => {
    const prodUrl = {
        url: process.env.SWAGGER_PROD_URL || `http://localhost:5040/prod`
    };
    const devUrl = {
        url: process.env.SWAGGER_DEV_URL || "http://localhost:5040"
    };

    if (process.env.NODE_ENV === "development") return [devUrl, prodUrl];
    else return [prodUrl, devUrl];
};

const getSwaggerOptions = async () => {
    const t = process.env.NODE_ENV === 'development' ? `?t=${Date.now()}` : '';

    // Paths
    const authPaths = (await import(new URL("../paths/auth.js",
        import.meta.url).href + t)).default;
    const usuarioPaths = (await import(new URL("../paths/usuario.js",
        import.meta.url).href + t)).default;
    const empresaPaths = (await import(new URL("../paths/empresa.js",
        import.meta.url).href + t)).default;
    const veiculoPaths = (await import(new URL("../paths/veiculo.js",
        import.meta.url).href + t)).default;
    const viagemPaths = (await import(new URL("../paths/viagem.js",
        import.meta.url).href + t)).default;
    const rotaAuditoriaPaths = (await import(new URL("../paths/rotaAuditoria.js",
        import.meta.url).href + t)).default;
    const despesaPaths = (await import(new URL("../paths/despesa.js",
        import.meta.url).href + t)).default;
    const syncPaths = (await import(new URL("../paths/sync.js",
        import.meta.url).href + t)).default;
    const analyticsPaths = (await import(new URL("../paths/analytics.js",
        import.meta.url).href + t)).default;
    const auditPaths = (await import(new URL("../paths/audit.js",
        import.meta.url).href + t)).default;
    const relatorioPaths = (await import(new URL("../paths/relatorio.js",
        import.meta.url).href + t)).default;
    const rotaMetaPaths = (await import(new URL("../paths/rotaMeta.js",
        import.meta.url).href + t)).default;
    const jornadaRdvPaths = (await import(new URL("../paths/jornadaRdv.js",
        import.meta.url).href + t)).default;
    const healthPaths = (await import(new URL("../paths/health.js",
        import.meta.url).href + t)).default;

    // Schemas
    const authSchemas = (await import(new URL("../schemas/authSchema.js",
        import.meta.url).href + t)).default;
    const usuarioSchemas = (await import(new URL("../schemas/usuarioSchema.js",
        import.meta.url).href + t)).default;
    const empresaSchemas = (await import(new URL("../schemas/empresaSchema.js",
        import.meta.url).href + t)).default;
    const veiculoSchemas = (await import(new URL("../schemas/veiculoSchema.js",
        import.meta.url).href + t)).default;
    const viagemSchemas = (await import(new URL("../schemas/viagemSchema.js",
        import.meta.url).href + t)).default;
    const rotaAuditoriaSchemas = (await import(new URL("../schemas/rotaAuditoriaSchema.js",
        import.meta.url).href + t)).default;
    const despesaSchemas = (await import(new URL("../schemas/despesaSchema.js",
        import.meta.url).href + t)).default;
    const syncSchemas = (await import(new URL("../schemas/syncSchema.js",
        import.meta.url).href + t)).default;
    const analyticsSchemas = (await import(new URL("../schemas/analyticsSchema.js",
        import.meta.url).href + t)).default;
    const auditSchemas = (await import(new URL("../schemas/auditSchema.js",
        import.meta.url).href + t)).default;
    const relatorioSchemas = (await import(new URL("../schemas/relatorioSchema.js",
        import.meta.url).href + t)).default;
    const rotaMetaSchemas = (await import(new URL("../schemas/rotaMetaSchema.js",
        import.meta.url).href + t)).default;
    const jornadaRdvSchemas = (await import(new URL("../schemas/jornadaRdvSchema.js",
        import.meta.url).href + t)).default;

    return {
        swaggerDefinition: {
            openapi: "3.0.0",
            info: {
                title: "RotaRDV API",
                version: "2.1.0",
                description: `
### 📋 Visão Geral
Documentação oficial da **RotaRDV API** — plataforma SaaS multi-tenant de gestão de frotas, despesas de viagens, controle de metas de eficiência energética, Diário de Bordo legal (Leis 12.619/2012 e 13.103/2015) e acerto/reembolso de viagens para transportadoras rodoviárias.
Esta API atende o **Aplicativo Mobile Offline-First (Flutter/Isar)** e o **Painel Administrativo Web (Next.js/BFF)**.

---

### 🚀 Principais Módulos
*   **Autenticação JWT & Google OAuth:** Tokens de acesso/renovação, recuperação de senha, onboarding de empresas e RBAC multi-tenant (\`superAdmin\`, \`admin\`, \`gestor\`, \`motorista\`).
*   **Gestão Multi-Filial Parametrizável:** Herança de configurações Matriz → Filial (\`Empresa.configuracoes\`), ciclos RDV configuráveis (ex.: 21→20 ou mês civil), tolerância de bomba e eixos dinâmicos.
*   **Controle de Frota, Viagens & Despesas:** Troca de veículo em viagem, múltiplos trechos/fretes, nº da nota fiscal, preço unitário com 4 casas decimais, monotonicidade de odômetro, aprovação/reprovação individual e em lote, e acerto/reembolso simples (\`pago_pelo_motorista\` + \`valor_adiantamento\`).
*   **Motor de Metas & Ranking de Eficiência:** Cadastro de rotas oficiais com ponto de carga/usina e metas por eixo, congelamento de \`meta_snapshot\` na viagem, ranking de eficiência e planilha mensal (isolando Arla 32).
*   **RDV — Controle de Jornada CLT & Selo SHA-256:** Apontamento diário de jornada, refeição, pernoite, espera, eventos e ocorrências, motor de compliance parametrizado, assinatura digital manuscrita (PNG), trava anti-rasura (\`409 Conflict\`), verificação criptográfica SHA-256 e retificação formal versionada.
*   **Trilha de Auditoria & Sync Offline-First em Lotes:** Logs imutáveis (\`/audit-logs\`), sincronização fatiada com proteção HTTP 413 (teto configurável de 100 KiB no \`/sync/push\`) e paginação por cursor (\`limit\`, \`cursor\`, \`has_more\`, \`server_time\`) no \`/sync/pull\`.
*   **Telemetria GPS & Leitura de Cupons (QR/OCR):** Auditoria automática de rotas via trilha GPS (\`GET /viagens/:id/rastreamento\`) com Haversine, detecção de paradas, excessos de velocidade e divergência odômetro × GPS, além de validação Módulo 11 e bloqueio de duplicidade de \`chave_nfe\`.

---

### 🔐 Segurança
Todo fluxo autenticado exige Bearer Token JWT através do botão **Authorize** no topo.
                `,
                contact: {
                    name: "Suporte RotaRDV - Sistema de Registro e Despesas de Viagens",
                    email: "contatorotardv2026@gmail.com",
                },
            },
            servers: getServersInCorrectOrder(),
            tags: [
                { name: "Auth", description: "Autenticação local/Google, tokens JWT e onboarding corporativo" },
                { name: "Usuários", description: "Gestão de motoristas, equipe administrativa, RG/matrícula e pool de veículos autorizados" },
                { name: "Empresas", description: "Gestão multi-tenant, matriz/filiais e configurações operacionais parametrizáveis" },
                { name: "Veículos", description: "Gestão de frota, nº frota, configuração de eixos, capacidade e reboques" },
                { name: "Viagens", description: "Controle de viagens, trechos realizados, meta congelada e acerto/reembolso" },
                { name: "Telemetria & Auditoria GPS", description: "Ingestão de coordenadas em segundo plano e auditoria automática de desvios, paradas e velocidade" },
                { name: "Despesas", description: "Lançamento de despesas (manual, QR Code e OCR), comprovantes S3, edição auditada e aprovação/reprovação" },
                { name: "Rotas & Metas", description: "Quadro de rotas oficiais, metas de média por eixo e presets opcionais" },
                { name: "Analytics", description: "Dashboard executivo, ranking de eficiência energética e planilha mensal do motorista" },
                { name: "Relatórios", description: "Relatório consolidado de abastecimentos e viagens realizadas (Frente/Verso)" },
                { name: "RDV & Jornada CLT", description: "Diário de bordo, conformidade Lei 13.103, assinatura digital SHA-256 e retificações" },
                { name: "Auditoria", description: "Trilha imutável de auditoria (append-only)" },
                { name: "Sincronização", description: "Envio (push) e recebimento (pull) offline-first" },
                { name: "Sistema", description: "Monitoramento e healthcheck" }
            ],
            paths: {
                ...authPaths,
                ...usuarioPaths,
                ...empresaPaths,
                ...veiculoPaths,
                ...viagemPaths,
                ...rotaAuditoriaPaths,
                ...despesaPaths,
                ...rotaMetaPaths,
                ...analyticsPaths,
                ...relatorioPaths,
                ...jornadaRdvPaths,
                ...auditPaths,
                ...syncPaths,
                ...healthPaths,
            },
            components: {
                securitySchemes: {
                    bearerAuth: {
                        type: "http",
                        scheme: "bearer",
                        bearerFormat: "JWT"
                    }
                },
                schemas: {
                    ...authSchemas,
                    ...usuarioSchemas,
                    ...empresaSchemas,
                    ...veiculoSchemas,
                    ...viagemSchemas,
                    ...rotaAuditoriaSchemas,
                    ...despesaSchemas,
                    ...rotaMetaSchemas,
                    ...analyticsSchemas,
                    ...relatorioSchemas,
                    ...jornadaRdvSchemas,
                    ...auditSchemas,
                    ...syncSchemas,
                }
            },
            security: [{
                bearerAuth: []
            }]
        },
        apis: ["./src/routes/*.js"]
    };
};

export default getSwaggerOptions;
