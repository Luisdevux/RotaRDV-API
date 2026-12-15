# Plano de Teste: Gestão Corporativa e Multi-Tenancy (Empresa)

Esta documentação detalha os testes de integração de endpoints e testes unitários de serviços implementados para o módulo de **Empresas, Permissões de SuperAdmin, Hierarquia Matriz-Filial, Dashboard Corporativo, Governança Multilocatária e Integridade Referencial**.

Arquivos correspondentes:
- **Rotas:** [`src/test/routes/empresaRoutes.test.js`](../../src/test/routes/empresaRoutes.test.js) (9 testes)
- **Serviço:** [`src/test/services/EmpresaService.test.js`](../../src/test/services/EmpresaService.test.js) (5 testes)

---

### POST /empresas (Cadastro Corporativo) e Dashboard da Frota

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Criação Exclusiva por SuperAdmin** | Permite o cadastro de novas transportadoras apenas para contas com a role `superAdmin`. | Requisição `POST /empresas` e chamada a `service.criar()` autenticado como `superAdmin` com CNPJ e contato válidos. | Retorna HTTP `201` / Documento criado com dados cadastrados e status ativo. |
| **Dashboard Corporativo e Isolamento de Arla 32** | Agrega KPIs da empresa separando litros de combustível (`total_litros`) de Arla 32 (`total_litros_arla`), ignorando viagens `cancelada` e calculando `media_consumo_frota` estritamente sobre viagens `concluída` (sem contaminação por viagens `em_andamento`). | Chamada a `service.obterDashboard()` com viagens concluída, em andamento e cancelada contendo abastecimentos de `DIESEL_S10` e `ARLA_32`. | `total_km_rodado: 1000`, `total_litros: 350`, `total_litros_arla: 60` e `media_consumo_frota: 4` (1000 km / 250 L). |
| **Bloqueio para Admin Comum** | Impede que administradores internos ou gestores de empresas criem novas empresas na plataforma. | Requisição `POST /empresas` e chamada a `service.criar()` autenticado como `admin` comum. | Retorna HTTP `403` / Lança `CustomError` (403, `permissionError`) informando restrição a Super Administradores. |

---

### DELETE /empresas/:id (Integridade Referencial e Exclusão)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Trava Referencial: Motoristas Vinculados** | Impede a exclusão de uma transportadora caso ainda existam motoristas associados ao seu `empresa_id`. | Requisição `DELETE /empresas/:id` e chamada a `service.deletar()` para empresa que possui motoristas cadastrados. | Retorna HTTP `409` / Lança `CustomError` (409) informando existência de motoristas vinculados. A empresa permanece intacta no banco. |
| **Trava Referencial: Veículos na Frota** | Impede a exclusão caso ainda existam caminhões ou carretas cadastrados na frota da empresa. | Requisição `DELETE /empresas/:id` e chamada a `service.deletar()` para empresa com veículos ativos no banco. | Retorna HTTP `409` / Lança `CustomError` (409) informando existência de veículos vinculados. |
| **Exclusão Segura sem Vínculos** | Permite a exclusão física do registro quando não houver motoristas nem veículos dependentes. | Requisição `DELETE /empresas/:id` e chamada a `service.deletar()` por `superAdmin` em empresa sem vínculos. | Retorna HTTP `200` / Registro removido do MongoDB (`Empresa.findById()` retorna `null`). |

---

### POST /empresas/filial (Cadastro de Filiais Coligadas e Hierarquia Matriz-Filial)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Criação de Filial por Administrador** | Permite que Administradores criem novas filiais associadas ao seu `admin_id`, vinculando automaticamente `matriz_id` à sua empresa matriz e garantindo visibilidade unificada no `GET /empresas`. | Requisição `POST /empresas/filial` autenticado como `admin`, seguida de `GET /empresas`. | Retorna HTTP `201` com `admin_id` e `matriz_id` corretos; `GET /empresas` retorna matriz e filial (2 registros). |
| **Criação de Filial por SuperAdmin com `matriz_id`** | Permite que Super Administradores criem filiais vinculando-as a uma matriz informada no body, herdando o `admin_id` da matriz e populando `matriz_id` na consulta individual. | Requisição `POST /empresas/filial` como `superAdmin` com `matriz_id`, seguida de `GET /empresas/:id`. | Retorna HTTP `201` com `matriz_id` e `admin_id` herdados; `GET /empresas/:id` retorna `matriz_id.nome_empresa` populado. |
| **Bloqueio de Criação por Motorista** | Impede que motoristas cadastrem filiais. | Requisição `POST /empresas/filial` autenticado como `motorista`. | Retorna HTTP `403` informando restrição a Administradores. |

---

### Filtros e Validação de CNPJ Alfanumérico (IN RFB 2.229/2024)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Cadastro, Busca Flexível e Unicidade de CNPJ Alfanumérico** | Permite cadastrar empresa com CNPJ alfanumérico (`12.ABC.345/0001-88`), normalizando-o sem máscara (`12ABC345000188`), localiza-o via filtros formatado, limpo ou parcial case-insensitive (`12abc`) e bloqueia duplicatas. | Sequência `POST /empresas`, `GET /empresas?cnpj=...` (formatado, limpo e parcial) e segundo `POST /empresas` duplicado. | Cadastro retorna HTTP `201` com CNPJ normalizado; todas as buscas retornam HTTP `200` com 1 resultado; duplicata retorna HTTP `400` informando CNPJ já cadastrado. |

> **Referências cruzadas:** A rota `GET /empresas/:id/configuracoes` é validada em `auditAndRelatorioRoutes.test.js` ([`auditoria_e_relatorios.md`](./auditoria_e_relatorios.md)) e a herança de configurações Matriz → Filial (`herdar_configuracoes_matriz`) é coberta em `empresaConfigHelper.test.js` ([`validadores_dominio.md`](./validadores_dominio.md)).
