# Plano de Teste: Controle de Viagens (Viagem)

Esta documentação detalha os testes de integração de endpoints e testes unitários de serviços implementados para o módulo de **Controle de Viagens, Invariantes de Odômetro, Concorrência de Frota, Metas Congeladas, Trechos, Acerto/Reembolso e Resumo Financeiro**.

Arquivos correspondentes:
- **Rotas:** [`src/test/routes/viagemRoutes.test.js`](../../src/test/routes/viagemRoutes.test.js) (7 testes)
- **Serviço:** [`src/test/services/ViagemService.test.js`](../../src/test/services/ViagemService.test.js) (14 testes)

---

### POST /viagens (Abertura de Viagem e Concorrência)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Abertura com Snapshots Imutáveis** | Cria nova viagem com status `em_andamento` e congela snapshots de motorista e veículo. | Requisição `POST /viagens` e chamada a `service.criar()` enviando `{ origem, destino, km_inicial, veiculo_id }`. | Retorna HTTP `201`. O documento gerado possui `usuario_snapshot` e `veiculo_snapshot` gravados estaticamente. |
| **Concorrência de Motorista** | Impede que o motorista inicie uma segunda viagem caso já possua outra em andamento. | Abertura de viagem para motorista que já possui registro ativo com status `em_andamento`. | Retorna HTTP `409` / Lança `CustomError` (409, `businessRuleError`, `field: 'status'`) instruindo o encerramento da viagem atual. |
| **Concorrência de Veículo (Veículo em Uso)** | Impede que um veículo seja associado a duas viagens simultaneamente em trânsito. | Abertura de viagem com veículo já vinculado a outra viagem em andamento. | Retorna HTTP `409` / Lança `CustomError` (409, `businessRuleError`, `field: 'veiculo_id'`) informando que o veículo já está em uso. |
| **Regressão de Odômetro (Histórico de Viagens)** | Impede inconsistência física em que o KM inicial seja inferior ao `km_final` da última viagem concluída do veículo. | Abertura de viagem informando `km_inicial: 65000` após última viagem concluída em `70000`. | Retorna HTTP `400` / Lança `CustomError` (400, `businessRuleError`, `field: 'km_inicial'`) barrando a regressão. |
| **Piso de Odômetro da Primeira Viagem (`veiculo.km_atual`)** | Garante que a primeira viagem de um veículo não comece abaixo do odômetro base registrado no cadastro da frota. | Chamada a `service.criar()` com `km_inicial: 48000` para veículo com `km_atual: 50000`. | Lança `CustomError` (400, `businessRuleError`, `field: 'km_inicial'`). |
| **Bloqueio de Criação para Terceiros** | Impede que um motorista abra viagens em nome de outros condutores. | Motorista enviando `usuario_id` pertencente a outro usuário no payload de abertura. | Lança `CustomError` (403, `permissionError`). |

---

### PATCH & GET /viagens/:id (Encerramento, Imutabilidade e Auditoria Financeira)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Resumo Parcial e Final com Isolamento de Arla 32** | Calcula em tempo real o resumo financeiro tanto em viagens `em_andamento` quanto `concluída`, separando `total_litros` (diesel) de `total_litros_arla` (Arla 32) sem contaminar a média `km/l` nem o KM parcial. | Lançamento de 2 abastecimentos de `DIESEL_S10` (200 L), 1 de `ARLA_32` (30–40 L) e 1 alimentação (R$ 80), consulta parcial e encerramento com `km_final: 10600`. | Retorna HTTP `200` com `total_litros: 200`, `total_litros_arla` separado, `media_consumo: 2.5` (parcial) e `3.0` km/l (concluída), além dos totais por categoria. |
| **Atualização Automática do `km_atual` do Veículo** | Ao concluir a viagem com `km_final`, atualiza automaticamente o odômetro base (`km_atual`) do veículo no banco. | Chamada a `service.atualizar()` concluindo viagem de `50000` para `km_final: 52400`. | `Veiculo.findById()` retorna `km_atual: 52400`. |
| **Bloqueio de Alteração de Abertura pelo Motorista** | Motoristas são estritamente proibidos de adulterar dados de abertura (`origem`, `destino`, `km_inicial`, `data_inicio`, `veiculo_id`) ou snapshots da viagem em andamento. | Motorista enviando `PATCH /viagens/:id` com `{ origem: { cidade: 'Manaus' }, km_inicial: 40000 }`. | Retorna HTTP `403` informando bloqueio sobre dados de abertura. |
| **Edição Estrutural Permitida para Gestor / Admin** | Gestores da transportadora e Administradores possuem autorização corporativa para editar dados estruturais de abertura. | Gestor da mesma empresa enviando `PATCH /viagens/:id` com novos dados de `km_inicial` e `origem`. | Retorna HTTP `200` com os campos atualizados no MongoDB. |
| **Edição por SuperAdmin e Resumo em Lote na Listagem** | Permite que `superAdmin` edite viagens concluídas e injeta `resumo_financeiro` e `media_consumo` em lote na listagem paginada. | Chamada a `service.atualizar()` por `superAdmin` em viagem concluída e consulta `service.listar()` paginada. | Descrição atualizada com sucesso; `listagem.docs[0].resumo_financeiro` traz `total_geral` e `media_consumo` consolidados. |

---

### Metas Congeladas, Trechos, Anti-Spoofing e Acerto / Reembolso

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Congelamento de `meta_snapshot` Oficial e Anti-Spoofing** | Na abertura com origem, `ponto_intermediario`, destino, `regime_carga` e eixos do veículo, resolve e congela a meta oficial da rota (`ROTA_OFICIAL`), descartando tentativas do motorista de injetar `meta_snapshot` manual fraudulento. | Chamada a `service.criar()` por motorista enviando `meta_snapshot: { meta_km_l: 0.50, origem_meta: 'MANUAL' }` em rota com meta oficial `1.85 km/l`. | Viagem criada com `meta_snapshot.meta_km_l: 1.85` e `origem_meta: 'ROTA_OFICIAL'`. |
| **Proteção de `valor_adiantamento` pelo Motorista** | Impede que o motorista altere ou zere o adiantamento recebido ao atualizar ou encerrar a viagem. | Motorista chamando `service.atualizar()` tentando definir `{ valor_adiantamento: 0 }`. | Lança `CustomError` (403, `field: 'valor_adiantamento'`). |
| **Cálculo de Acerto e Reembolso (`REEMBOLSAR_MOTORISTA` / `DEVOLVER_EMPRESA`)** | Apura o acerto financeiro separando despesas pagas pela empresa (`pago_pelo_motorista: false`) das pagas pelo motorista (`pago_pelo_motorista: true`), ignorando lançamentos com `status_auditoria: 'reprovada'`. | Viagem 1 com adiantamento R$ 100 e despesas válidas do motorista de R$ 250 (+ R$ 90 reprovada e R$ 2.600 da empresa); Viagem 2 com adiantamento R$ 500 e despesa de R$ 120. | Viagem 1: `total_pago_empresa: 2600`, `total_pago_motorista: 250`, `saldo_acerto: 150`, `situacao: 'REEMBOLSAR_MOTORISTA'`; Viagem 2: `saldo_acerto: -380`, `situacao: 'DEVOLVER_EMPRESA'`. |
| **Multi-Trechos da Viagem (`trechos`)** | Suporta múltiplos trechos de coleta/entrega vinculados à viagem (origem, destino, capacidade utilizada e unidade de carga) para consolidação operacional. | Validado no relatório consolidado frente/verso em `RelatorioEnvelopeService.test.js` ([`auditoria_e_relatorios.md`](./auditoria_e_relatorios.md)). | Cada item em `viagem.trechos` é expandido ordenadamente no verso do relatório consolidado. |

---

### DELETE /viagens/:id (Segurança de Exclusão e Cascata)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Bloqueio de Exclusão para Motorista** | Motoristas são estritamente impedidos de deletar registros de viagens. | Requisição `DELETE /viagens/:id` e chamada a `service.deletar()` autenticados como `motorista`. | Retorna HTTP `403` / Lança `CustomError` (403). |
| **Deleção Autorizada para Administrador** | Permite que Administradores da empresa removam viagens em conformidade com as regras operacionais. | Requisição `DELETE /viagens/:id` e chamada a `service.deletar()` autenticados como `admin`. | Retorna HTTP `200`, removendo o documento do banco (`Viagem.findById()` retorna `null`). |
| **Isolamento Cross-Tenant e Cascata de Despesas** | Impede que administrador de outra empresa delete viagem alheia e remove automaticamente todas as despesas vinculadas quando um admin autorizado exclui a viagem. | Admin da Empresa B tenta deletar viagem da Empresa A; em seguida Admin da Empresa A exclui a viagem. | Empresa B recebe `CustomError` (403); exclusão pela Empresa A remove a viagem e todas as suas despesas (`Despesa.findById()` retorna `null`). |
