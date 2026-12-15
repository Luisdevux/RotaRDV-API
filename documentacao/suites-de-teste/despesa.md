# Plano de Teste: Gestão de Despesas (Despesa)

Esta documentação detalha os testes de integração de endpoints e testes unitários de serviços implementados para o módulo de **Despesas por Categoria, Discriminators Mongoose, Isolamento Multi-Tenant/IDOR, Políticas Configuráveis, Monotonicidade de Odômetro, Auditoria e Travamento Operacional**.

Arquivos correspondentes:
- **Rotas:** [`src/test/routes/despesaRoutes.test.js`](../../src/test/routes/despesaRoutes.test.js) (8 testes)
- **Serviço:** [`src/test/services/DespesaService.test.js`](../../src/test/services/DespesaService.test.js) (10 testes)

---

### POST /despesas (Lançamento de Despesas Especializadas via Discriminators)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Lançamento de Abastecimento** | Persiste documento na coleção `despesas` aplicando o schema discriminado `DespesaAbastecimento` com validação de cálculo e odômetro. | Requisição `POST /despesas` com `{ tipo: 'ABASTECIMENTO', litros: 150, valor_litro: 6.20, valor_total: 930, tipo_combustivel: 'DIESEL_S10', km_atual: 20450 }`. | Retorna HTTP `201` com `tipo`, `litros` e `km_atual` salvos e validados. |
| **Lançamento de Alimentação** | Persiste documento com o schema discriminado `DespesaAlimentacao`. | Requisição `POST /despesas` e chamada a `service.criar()` com `{ tipo: 'ALIMENTACAO', tipo_refeicao: 'Almoço', valor_total: 55.90 }`. | Retorna HTTP `201` com `tipo_refeicao` e `valor_total` armazenados corretamente. |
| **Viagem Inexistente** | Impede lançamento de despesa em viagem que não existe no banco. | Chamada a `service.criar()` informando `viagem_id` aleatório inexistente. | Lança `CustomError` (404, `resourceNotFound`). |
| **Isolamento de Viagem (Outro Motorista)** | Impede que um motorista lance despesas na viagem de outro condutor. | Motorista autenticado tentando chamar `service.criar()` em viagem cujo `usuario_id` pertence a outro condutor. | Lança `CustomError` (403, `forbidden`). |
| **Bloqueio em Viagem Cancelada** | Impede registro de despesas em viagens marcadas como `cancelada`. | Requisição `POST /despesas` e chamada a `service.criar()` vinculadas a viagem com status `cancelada`. | Retorna HTTP `400` / Lança `CustomError` (400, `validation`, `field: 'viagem_id'`). |
| **Invariante de Odômetro de Abastecimento** | O odômetro registrado no abastecimento (`km_atual`) não pode ser inferior ao odômetro inicial da viagem (`km_inicial`). | Requisição `POST /despesas` com `km_atual: 29500` para viagem com `km_inicial: 30000`. | Retorna HTTP `400` barrando a inconsistência de odômetro. |
| **Consistência Matemática de Combustível** | Garante que o `valor_total` corresponda a `litros * valor_litro` dentro da tolerância configurada. | Requisição `POST /despesas` com `litros: 100`, `valor_litro: 6.00` e `valor_total: 800`. | Retorna HTTP `400` pelo validador Zod com erro em `valor_total`. |

---

### Isolamento Multi-Tenant e Proteção contra IDOR (GET /despesas/:id)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Bloqueio de IDOR entre Motoristas** | Impede que um motorista consulte individualmente despesa pertencente à viagem de outro motorista, liberando apenas ao titular. | Requisição `GET /despesas/:id` (e `service.listar()`) como Motorista B para despesa do Motorista A; em seguida como Motorista A. | Intruso recebe HTTP `403` / `CustomError` (403); dono recebe HTTP `200` com o documento. |
| **Isolamento Cross-Tenant para Administradores** | Impede que administrador de uma transportadora visualize, crie ou delete despesa vinculada a viagem de outra empresa. | Admin da Empresa B chamando `service.listar()`, `service.criar()` e `service.deletar()` sobre recursos da Empresa A. | Todas as três operações são rejeitadas com `CustomError` (403). |

---

### Políticas Configuráveis, Monotonicidade de KM, Anti-Spoofing e Auditoria

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Número da Nota Configurável e `ultimo_local_abastecimento`** | Quando `Empresa.configuracoes.combustivel.exigir_numero_nota_abastecimento` está ativo, exige `numero_nota` no abastecimento e atualiza `ultimo_local_abastecimento` do veículo. | Chamada a `service.criar()` primeiro sem `numero_nota` e depois com `numero_nota: '824693'` e `local: 'VHA'`. | Sem nota lança `CustomError` (400, `field: 'numero_nota'`); com nota salva a despesa e atualiza `veiculo.ultimo_local_abastecimento` para `'VHA'`. |
| **Anti-Spoofing de `status_auditoria`** | Ignora tentativas do motorista de enviar `status_auditoria: 'aprovada'` no lançamento da despesa. | Motorista chama `service.criar()` enviando `status_auditoria: 'aprovada'`. | Documento persistido obrigatoriamente com `status_auditoria: 'pendente'`. |
| **Monotonicidade de Odômetro entre Abastecimentos** | Impede registrar um segundo abastecimento com `km_atual` inferior ao odômetro do abastecimento anterior da mesma viagem. | Primeiro abastecimento em `km_atual: 307958`, seguido de segundo abastecimento em `km_atual: 307500`. | Lança `CustomError` (400, `field: 'km_atual'`). |
| **Edição Auditada e Aprovação/Reprovação Individual e em Lote** | Bloqueia edição e auditoria para motoristas (`403`); permite ao gestor editar com `motivo_edicao`, reprovar com `motivo_reprovacao` e auditar em lote (`auditarLote`), gerando trilha imutável no `AuditLog`. | Tentativas de motorista em `atualizar()`/`auditar()`, seguidas por `atualizar()`, `auditar()` (reprovação) e `auditarLote()` (aprovação) pelo gestor e consulta ao `AuditService`. | Motorista bloqueado com `403`; gestor altera valor/status com sucesso e `AuditLog` registra `DESPESA_EDITADA`, `DESPESA_REPROVADA` e `DESPESA_APROVADA`. |

---

### DELETE /despesas/:id (Travamento Operacional)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Travamento em Viagem Concluída** | Impede exclusão de despesas atreladas a viagens já concluídas. | Requisição `DELETE /despesas/:id` e chamada a `service.deletar()` com viagem no status `concluída`. | Retorna HTTP `400` / Lança `CustomError` (400, `validation`). A despesa permanece intacta no MongoDB. |
| **Exclusão em Viagem em Andamento** | Permite que o condutor exclua lançamentos incorretos enquanto a viagem estiver ativa. | Requisição `DELETE /despesas/:id` e chamada a `service.deletar()` com viagem `em_andamento`. | Retorna HTTP `200`. O documento é removido da coleção `despesas`. |
