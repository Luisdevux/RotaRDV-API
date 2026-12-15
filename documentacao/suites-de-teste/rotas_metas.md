# Plano de Teste: Rotas, Metas de Consumo e Ranking de Eficiência (Rotas e Metas)

Esta documentação detalha os testes unitários de serviços e testes de integração HTTP implementados para o módulo de **Cadastro de Rotas e Metas por Configuração de Eixos, Presets Operacionais, Resolução Hierárquica de Metas, Cálculo de Eficiência Energética e Ranking Mensal de Motoristas**.

Arquivos correspondentes:
- **Serviço de Rotas e Metas:** [`src/test/services/RotaMetaService.test.js`](../../src/test/services/RotaMetaService.test.js) (2 testes)
- **Serviço de Performance e Ranking:** [`src/test/services/MediaMetaService.test.js`](../../src/test/services/MediaMetaService.test.js) (3 testes)
- **Rotas HTTP:** [`src/test/routes/rotaMetaRoutes.test.js`](../../src/test/routes/rotaMetaRoutes.test.js) (1 teste de ciclo HTTP completo)

---

### CRUD, Presets de Rotas e Isolamento Multi-Tenant (`RotaMetaService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Listagem e Importação de Preset com AuditLog** | Lista presets de corredores rodoviários disponíveis, importa as rotas-padrão para a empresa e grava registro de auditoria. | Chamadas a `service.listarPresets()` e `service.importarPreset()` como `admin`, verificando `AuditLog`. | Importa ≥ 10 rotas e persiste 1 evento `ROTAS_METAS_IMPORTADAS` na coleção `AuditLog`. |
| **Criação de Rota com Cálculo de `litros_meta` e RBAC** | Calcula automaticamente `litros_meta = km_padrao / meta_km_l` por faixa de eixos e bloqueia criação por usuários com perfil `motorista`. | `service.criar()` como `admin` (`km_padrao: 1500`, `9_EIXOS`, `meta_km_l: 1.85`) e tentativa como `motorista`. | Admin cria rota com `litros_meta ≈ 810.81`; motorista é barrado com `CustomError` (403). |
| **Isolamento para Motorista Sem Empresa e Herança Matriz → Filial** | Motorista sem `empresa_id` nunca visualiza rotas de terceiros; motorista vinculado a filial com `herdar_configuracoes_matriz: true` enxerga rotas herdadas da matriz sem vazamento de outra transportadora. | `service.listar()` executado por motorista sem empresa e por motorista de filial com rotas cadastradas na matriz e em empresa concorrente. | Motorista sem empresa recebe `0` rotas; motorista da filial recebe apenas a rota herdada da matriz. |

---

### Fórmulas de Eficiência, Resolução de Metas e Ranking (`MediaMetaService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Cálculo de Performance e Proteção contra Divisão por Zero** | Calcula `media_real`, `preco_medio_litro`, `indice_pct`, `litros_meta`, `saldo_litros`, `saldo_reais` e `economia_pct` em cenários de economia e excedente, retornando `null` quando não há KM/litros/meta. | Execução de `MediaMetaService.calcularPerformance()` com 3 cenários (economia: 2,0 vs. 1,80 km/l; excedente: 1,6 vs. 2,00 km/l; zerado). | Economia: `indice_pct ≈ 111.1`, `saldo_litros ≈ +55.56`, `saldo_reais ≈ +361.11`; Excedente: `indice_pct: 80`, `saldo_litros: -125`, `saldo_reais: -750`; Zerado retorna campos nulos sem `NaN`/`Infinity`. |
| **Herança de Rota da Matriz, Fallback `REGRA_GERAL` e Proteção Cross-Tenant** | Filial herda meta oficial (`ROTA_OFICIAL`) da matriz; tentativa de injetar `rota_meta_id` de empresa concorrente é ignorada, aplicando a `REGRA_GERAL` da própria empresa. | Chamadas a `MediaMetaService.resolverMetaParaViagem()` para filial (rota herdada) e para matriz com `rota_meta_id` invasora. | Filial obtém `origem_meta: 'ROTA_OFICIAL'` (`meta_km_l: 2.05`); injeção cross-tenant é bloqueada e recai em `origem_meta: 'REGRA_GERAL'` (`meta_km_l: 2.35`). |
| **Ranking Multi-Filial (Isolando Arla 32) e Planilha Mensal Individual** | Consolida ranking de motoristas entre matriz e filiais (`incluir_filiais=true`) sem contaminar a média de diesel com `ARLA_32`, e restringe a consulta mensal individual estritamente ao motorista autenticado. | `obterMediaRanking()` por admin e `obterMediaMensalMotorista()` por motorista 1 passando `usuario_id` do motorista 2. | Ranking ordena corretamente com `litros_arla: 50` separado da média `2.0 km/l`; consulta mensal ignora `usuario_id` alheio e retorna exclusivamente a viagem do motorista 1. |

---

### Ciclo HTTP Completo (`rotaMetaRoutes` + `analyticsRoutes`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **CRUD HTTP de Rotas-Metas e Presets** | Expõe listagem e importação de presets, criação, edição parcial, busca textual e exclusão de rotas-meta via HTTP. | Sequência `GET /rotas-metas/presets`, `POST /rotas-metas/importar-preset`, `POST /rotas-metas`, `PATCH /rotas-metas/:id`, `GET /rotas-metas?busca=Vilhena` e `DELETE /rotas-metas/:id`. | Retorna HTTP `200`/`201` em todas as etapas, aplicando atualização de `km_padrao` e filtragem por busca. |
| **Endpoints de Ranking e Planilha Mensal de Eficiência** | Disponibiliza indicadores de eficiência consolidados por ciclo e valida formato de query string. | `GET /analytics/media-ranking?ciclo=2026-12`, `GET /analytics/media-mensal?usuario_id=...&ciclo=2026-12` e `GET /analytics/media-ranking?ciclo=invalido`. | Consultas válidas retornam HTTP `200` com `indice_pct: 100` e 1 viagem; ciclo inválido retorna HTTP `400`. |
