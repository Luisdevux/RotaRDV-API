# 🧪 Suítes de Teste - RotaRDV API (v2.1)

Este diretório consolida a documentação técnica, especificação de cenários e matriz de rastreabilidade de todas as **Suítes de Testes Automatizados** da API **RotaRDV**, cobrindo tanto os testes de integração (rotas HTTP) quanto os testes unitários (serviços, helpers e middlewares).

A infraestrutura de testes é executada com **[Vitest](https://vitest.dev/)** em conjunto com **[MongoDB Memory Server](https://github.com/nodkz/mongodb-memory-server)**, garantindo isolamento completo, integridade referencial real e execução rápida com dados em memória, sem dependência de serviços externos.

---

## 📁 Catálogo das Suítes de Teste

Cada arquivo de teste é contabilizado uma única vez na suíte principal; alguns documentos também citam cenários de outros arquivos como referência cruzada.

| Suíte / Documento | Arquivos de teste (contagem principal) | Testes |
| :--- | :--- | :---: |
| [**Autenticação e Sessão (`auth.md`)**](./auth.md) | `routes/authRoutes.test.js` (16)<br>`services/AuthService.test.js` (12) | 28 |
| [**Controle de Viagens (`viagem.md`)**](./viagem.md) | `routes/viagemRoutes.test.js` (7)<br>`services/ViagemService.test.js` (14) | 21 |
| [**Gestão de Despesas (`despesa.md`)**](./despesa.md) | `routes/despesaRoutes.test.js` (8)<br>`services/DespesaService.test.js` (10) | 18 |
| [**Sincronização Offline-First (`sync.md`)**](./sync.md) | `routes/syncRoutes.test.js` (7)<br>`services/SyncService.test.js` (13) | 20 |
| [**Gestão de Empresas (`empresa.md`)**](./empresa.md) | `routes/empresaRoutes.test.js` (9)<br>`services/EmpresaService.test.js` (5)<br>`utils/empresaConfigHelper.test.js` (4) | 18 |
| [**Usuários e Hierarquia (`usuario.md`)**](./usuario.md) | `services/UsuarioService.test.js` (12) | 12 |
| [**Gestão de Frotas (`veiculo.md`)**](./veiculo.md) | `services/VeiculoService.test.js` (10) | 10 |
| [**Validadores, Invariantes e Segurança (`validadores_dominio.md`)**](./validadores_dominio.md) | `utils/domainValidators.test.js` (13)<br>`utils/validationHelper.test.js` (10)<br>`utils/securityMiddlewares.test.js` (2) | 25 |
| [**Jornada Diária e Fechamento RDV (`rdv_jornada.md`)**](./rdv_jornada.md) | `routes/jornadaRdvRoutes.test.js` (1)<br>`services/JornadaService.test.js` (2)<br>`services/JornadaComplianceService.test.js` (2)<br>`services/FechamentoRdvService.test.js` (1) | 6 |
| [**Rotas, Metas e Eficiência (`rotas_metas.md`)**](./rotas_metas.md) | `routes/rotaMetaRoutes.test.js` (1)<br>`services/RotaMetaService.test.js` (2)<br>`services/MediaMetaService.test.js` (3) | 6 |
| [**Auditoria, Relatórios e Analytics (`auditoria_e_relatorios.md`)**](./auditoria_e_relatorios.md) | `routes/auditAndRelatorioRoutes.test.js` (1)<br>`services/AuditService.test.js` (2)<br>`services/RelatorioEnvelopeService.test.js` (2)<br>`services/AnalyticsAndSecurity.test.js` (5) | 10 |
| [**Rastreamento GPS, Lotes HTTP 413 e Chave NF-e (`rastreamento_gps.md`)**](./rastreamento_gps.md) | `routes/syncAndRotaAuditoriaRoutes.test.js` (2)<br>`services/RotaAuditoriaService.test.js` (3)<br>`utils/chaveNfeHelper.test.js` (2) | 7 |
| **Total Consolidado** | **30 arquivos de teste** | **181 testes** |

> Os blocos `it(...)` de rotas HTTP mais recentes (ex.: jornada/RDV, rotas-metas, auditoria) exercitam fluxos ponta a ponta com várias requisições encadeadas em um único teste, por isso a contagem é menor que a quantidade de cenários verificados.

---

## 🚀 Como Executar os Testes

Os scripts de execução estão configurados no `package.json`:

```bash
# Executa a suíte completa de testes (181 testes)
npm test

# Executa em modo interativo (watch)
npm run test:watch

# Executa apenas testes unitários das regras de negócio (Services)
npm run test:services

# Executa apenas testes de integração de endpoints (Routes)
npm run test:routes

# Executa apenas testes de validadores, helpers e middlewares
npm run test:utils

# Execução direcionada por domínio de negócio:
npm run test:auth
npm run test:viagens
npm run test:despesas
npm run test:sync
npm run test:empresas
```

---

## 🏛️ Padrões e Arquitetura de Teste Adotados

1. **Setup Global Único (`src/test/setup/`):**
   - O `MongoMemoryServer` é inicializado uma única vez através do `globalSetup` (`mongoMemoryServer.js`) e compartilha a string de conexão via `process.env.DB_URL`.
   - Como os arquivos rodam em paralelo sobre o mesmo servidor em memória, as asserções sobre coleções compartilhadas (ex.: `AuditLog`) são sempre filtradas pelo `empresa_id` criado no próprio teste, mantendo os resultados determinísticos.

2. **Padrão Factory sem Mocks Artificiais:**
   - Criação de entidades através de funções geradoras locais nos próprios arquivos de teste (`criarUsuario()`, `criarVeiculo()`, `criarViagem()`, `criarDespesa()`, `criarEmpresa()`).
   - Permite sobrescrever pontualmente apenas os atributos necessários para o cenário avaliado (`{ ...extra }`).
   - Os dados de exemplo usam nomes genéricos (ex.: "Usina Sorriso", "Transportadora Exemplo"), sem referência a clientes ou documentos reais.

3. **Validação Estrita de Exceções de Domínio:**
   - Erros lançados pelas regras de negócio são verificados diretamente contra a instância `CustomError`, validando `statusCode`, `errorType` e `field`, garantindo que os contratos de erro da API sejam respeitados (incluindo `400`, `403`, `409` e `413`).

4. **Parâmetros Externalizados:**
   - Limites de sincronização e de auditoria GPS (`SYNC_PUSH_MAX_BYTES`, `SYNC_PULL_*`, `GPS_*`) são lidos do `.env` com valores padrão seguros, e os testes validam o comportamento com os padrões documentados no `.env.example`.
