# Plano de Teste: Auditoria Imutável, Relatório Consolidado e Analytics

Esta documentação detalha os testes unitários de serviços e testes de integração HTTP implementados para os módulos de **Trilha de Auditoria Imutável (`AuditLog`), Relatório Consolidado Frente e Verso (Abastecimentos e Trechos), Configurações Corporativas, Dashboard Analítico Multi-Filial e Segurança Multi-Tenant / SaaS**.

Arquivos correspondentes:
- **Serviço de Auditoria:** [`src/test/services/AuditService.test.js`](../../src/test/services/AuditService.test.js) (2 testes)
- **Relatório Consolidado Frente/Verso:** [`src/test/services/RelatorioEnvelopeService.test.js`](../../src/test/services/RelatorioEnvelopeService.test.js) (2 testes)
- **Rotas HTTP de Auditoria, Relatório e Configurações:** [`src/test/routes/auditAndRelatorioRoutes.test.js`](../../src/test/routes/auditAndRelatorioRoutes.test.js) (1 teste de fluxo integrado)
- **Analytics e Segurança Multi-Tenant:** [`src/test/services/AnalyticsAndSecurity.test.js`](../../src/test/services/AnalyticsAndSecurity.test.js) (5 testes)

---

### Trilha de Auditoria Imutável (`AuditService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Gravação Imutável com Sanitização de Campos Sensíveis** | Registra snapshots `antes` e `depois`, IP, User-Agent e motivo, removendo automaticamente segredos como `senha` e `refreshtoken`. | Chamada a `AuditService.registrar()` passando `senha` e `refreshtoken` nos objetos `antes` e `depois`. | Log gravado com `ip` e `motivo`, enquanto `antes.senha`, `antes.refreshtoken` e `depois.senha` são `undefined`. |
| **Isolamento Multi-Tenant, RBAC e Validação de Filtros** | Isola logs por empresa, impede consulta por motoristas (`403`) e rejeita `ator_id` com formato inválido (`400`). | `service.listar()` por gestor da Empresa A (com logs em A e B), tentativa por motorista e filtro com `ator_id: 'id-invalido'`. | Gestor A recebe apenas `totalDocs: 1` da Empresa A; motorista recebe `403`; `ator_id` inválido retorna `400` (`field: 'ator_id'`). |

---

### Relatório Consolidado de Abastecimentos e Viagens — Frente e Verso (`RelatorioEnvelopeService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Consolidação Frente (Abastecimentos) e Verso (Trechos Expandidos)** | Consolida na frente os abastecimentos com `numero_nota`, `valor_litro` com 4 casas decimais e totalizadores segregados (`total_litros_combustivel` vs. `total_litros_arla`); expande no verso cada trecho registrado em `viagem.trechos`. | Chamada a `service.gerarEnvelope()` para viagem com 2 trechos e 2 abastecimentos (`DIESEL_S10` e `ARLA_32`). | `frente_abastecimentos` contém 2 itens (`numero_nota: '829119'`, `valor_litro: 6.3899`); `verso_viagens_realizadas` expande 2 trechos; `total_litros_combustivel: 23.01` e `total_litros_arla: 30`. |
| **Motorista Autônomo (Sem Empresa) e Validação de Query Params** | Permite que motorista com `empresa_id: null` gere relatório estritamente com suas próprias viagens e rejeita `veiculo_id` ou `ciclo` inválidos. | `service.gerarEnvelope()` para motorista autônomo e chamadas com `veiculo_id: 'invalido'` e `ciclo: '2026-99'`. | Retorna 1 registro próprio em `verso_viagens_realizadas`; filtros inválidos lançam `CustomError` (400) apontando os respectivos campos. |

---

### Rotas HTTP Integradas (`auditRoutes` + `relatorioRoutes` + `empresaRoutes` + `despesaRoutes`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Configurações Efetivas, Auditoria de Despesa, Trilha e Relatório Consolidado** | Integra consulta de configurações da empresa, aprovação de despesa gerando `AuditLog`, consulta de trilha com validação e RBAC, e emissão do relatório consolidado frente/verso. | Sequência HTTP: `GET /empresas/:id/configuracoes` → `PATCH /despesas/:id/auditoria` → `GET /audit-logs?entidade=Despesa` → `GET /audit-logs?ator_id=invalido` → `GET /relatorios/envelope` → `GET /audit-logs` (como motorista). | Retorna `200` para configurações (`tolerancia_bomba_reais: 0.15`), aprovação (`aprovada`), logs do gestor e relatório consolidado; retorna `400` para `ator_id` inválido e `403` para motorista em `/audit-logs`. |

---

### Analytics Consolidado e Segurança Multi-Tenant (`AnalyticsAndSecurity`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Bloqueio de IDOR Cross-Tenant** | Admin ou gestor da Empresa A não acessa dashboard, motoristas nem consegue deletar usuário da Empresa B. | Chamadas a `empresaService.obterDashboard()`, `empresaService.listarMotoristas()` e `usuarioService.deletar()` atravessando tenants. | Todas as operações rejeitadas com `CustomError` (403). |
| **Proteção contra Elevação de Privilégio de Motorista** | Motorista é barrado em dashboard, listagem de motoristas e atualização cadastral da empresa, mantendo apenas leitura básica de sua própria transportadora. | Chamadas de motorista a `obterDashboard`, `listarMotoristas`, `atualizar` e `listar({ params: { id } })`. | Operações administrativas retornam `403`; leitura básica da própria empresa retorna o documento esperado. |
| **Revogação Imediata de Sessão ao Inativar Usuário** | Ao inativar um usuário, revoga imediatamente seu `refreshtoken`; impede que o próprio motorista altere seu status. | Tentativa de motorista em `atualizarStatus()`, seguida de inativação feita por `admin`. | Motorista recebe `CustomError`; após inativação pelo admin, `status: 'inativo'` e `refreshtoken: null`. |
| **Dashboard Analítico Matriz + Filial e Filtro `sem_comprovante`** | Consolida KPIs, rankings de veículos/motoristas, top rotas, série temporal de 30 dias e alertas operacionais entre matriz e filiais (`incluir_filiais: true`), além de filtrar despesas sem comprovante com `incluir_viagem: true`. | `analyticsService.obterDashboardAnalitico({ periodo: '30d', incluir_filiais: true })` e `despesaService.listar({ sem_comprovante: true, incluir_viagem: true })`. | `escopo.modo: 'grupo'`, `empresas_incluidas: 2`, `total_despesas: 2700`, `media_consumo_frota: 4`, `compliance_comprovantes_pct: 50`, alertas `sem_comprovante`, `viagem_longa` e `motorista_sem_veiculo`, e 1 despesa sem comprovante com placa da viagem. |
| **Visão Global SaaS Exclusiva para SuperAdmin** | Restringe `analyticsService.obterVisaoSaas()` estritamente ao perfil `superAdmin`. | Chamada por `admin` comum (bloqueada) e por `superAdmin` (autorizada). | Admin recebe `403`; `superAdmin` recebe `resumo.total_empresas` e `ranking_empresas`. |
