# Plano de Teste: Motor de Sincronização Offline-First (Sync)

Esta documentação detalha os testes de integração de endpoints e testes unitários de serviços implementados para o **Motor de Sincronização Bidirecional Offline-First**, cobrindo idempotência via UUID v4, lotes sob limite de 100 KiB (`HTTP 413`), tolerância a falhas parciais, jornadas diárias, rastreamento GPS (`pontos_gps`), anti-duplicidade de chave fiscal (`chave_nfe`), anti-spoofing e Pull paginado por cursor.

Arquivos correspondentes:
- **Rotas Base:** [`src/test/routes/syncRoutes.test.js`](../../src/test/routes/syncRoutes.test.js) (7 testes)
- **Serviço:** [`src/test/services/SyncService.test.js`](../../src/test/services/SyncService.test.js) (13 testes)
- **Rotas de Lotes HTTP 413, Pull por Cursor e GPS:** [`src/test/routes/syncAndRotaAuditoriaRoutes.test.js`](../../src/test/routes/syncAndRotaAuditoriaRoutes.test.js) (ver detalhamento completo também em [`rastreamento_gps.md`](./rastreamento_gps.md))

---

### Autenticação e Segurança do Sync

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Bloqueio por Ausência de Token** | Impede requisição de sincronização sem credenciais JWT válidas. | Requisição `POST /sync/push` sem cabeçalho `Authorization`. | Retorna HTTP `498` (`AuthenticationError`). |
| **Token Forjado / Inválido** | Rejeita tokens com assinatura expirada ou adulterada. | Requisição `GET /sync/pull` enviando `Bearer token_invalido`. | Retorna HTTP `498` (`AuthenticationError`). |

---

### POST /sync/push (Processamento em Lote, Limite HTTP 413 e Regras de Domínio)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Sincronização em Lote com Sucesso** | Processa viagens e despesas offline aplicando Upsert e autopreenchendo snapshots quando omitidos. | Envio de lote com 1 viagem e 2 despesas válidas (`ABASTECIMENTO` e `ALIMENTACAO`). | Retorna HTTP `200` com `viagensUpserted: 1`, `despesasUpserted: 2` e `rejeitados: []`. Documentos gravados no banco contêm `usuario_snapshot` e discriminadores corretos. |
| **Limite de Lote HTTP 413 (> 100 KiB) com `X-Sync-Max-Bytes`** | O middleware `SyncPayloadLimitMiddleware` aplica limite padrão de 100 KiB (`102400` bytes, configurável via `SYNC_PUSH_MAX_BYTES`) para prevenir estouro de memória e sinalizar fatiamento adaptativo ao app mobile. | Envio de `POST /sync/push` com payload > 110 KiB (`syncAndRotaAuditoriaRoutes.test.js`). | Retorna HTTP `413 Payload Too Large`, header `X-Sync-Max-Bytes: 102400` e corpo com `{ max_bytes: 102400, received_bytes > 102400 }`. |
| **Atualização de `km_atual` do Veículo no Push** | Ao sincronizar uma viagem já com status `concluída`, atualiza o `km_atual` do veículo na base. | `service.pushSync()` enviando viagem concluída com `km_final: 12500`. | `viagensUpserted: 1` e `Veiculo.findById()` atualizado com `km_atual: 12500`. |
| **Imutabilidade de Abertura de Viagem (`$setOnInsert`) e Trava Pós-Conclusão** | Mantém imutáveis os dados de abertura (`km_inicial`, `origem`, `destino`) para o motorista, permite apenas encerramento válido e rejeita reabertura ou edição após `concluída`. | Motorista tenta alterar `km_inicial`/`origem` em viagem aberta, depois envia encerramento válido e por fim tenta mudar `km_final` pós-conclusão. | Adulteração de abertura rejeitada (`campo: 'km_inicial'`); encerramento aceito; alteração pós-conclusão rejeitada (`campo: 'status'`). |
| **Tolerância a Falhas Parciais** | Isola itens inválidos (ex.: data futura ou `viagem_id` inexistente) em `rejeitados` sem abortar os registros válidos do mesmo lote. | Lote contendo viagem válida + despesa válida + despesa inválida (`data` futura na rota ou `viagem_id` desconhecido no serviço). | Retorna HTTP `200` com registros válidos persistidos e 1 item em `rejeitados` contendo `id` e `campo`. |
| **Rejeição de Viagem sem Veículo ou de Outro Motorista** | Bloqueia viagens sem veículo associado e tentativas de sincronizar viagem pertencente a outro motorista. | `service.pushSync()` com viagem sem `veiculo_id` e viagem com `usuario_id` de terceiro. | `viagensUpserted: 0` e 2 itens em `rejeitados` (`campo: 'veiculo_id'` e `campo: 'usuario_id'`). |
| **Normalização de Status e Datas Brasileiras (`DD/MM/YYYY`)** | Normaliza status `'concluida'` (sem acento) para `'concluída'` e converte datas no padrão `DD/MM/YYYY` para instâncias `Date`. | `service.pushSync()` enviando `status: 'concluida'` e datas `'10/10/2026'`. | Persistido com `status: 'concluída'` e campos `data_inicio`, `data` e `createdAt` como `Date`. |
| **Imutabilidade de Despesas (`$setOnInsert`)** | Impede adulteração retroativa de valores em despesas já sincronizadas. | Primeiro push envia despesa de R$ 50; segundo push reenvia mesmo UUID com valor R$ 999. | No MongoDB, `valor_total` permanece inalterado em R$ 50. |
| **Exclusão Sincronizada (`is_deleted: true`) e Limpeza de GPS** | Processa deleções offline de despesas e, ao deletar viagem via sync, remove também os `pontos_gps` órfãos vinculados. | Push com `{ _id, is_deleted: true }` para despesa e para viagem com pontos GPS gravados. | `despesasDeleted: 1` com registro removido; deleção da viagem zera `PontoGps.countDocuments({ viagem_id })`. |

---

### Evolução Offline-First: Troca de Veículo, Metas, Jornadas, Chave NF-e e Pontos GPS

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Troca de Veículo, Meta Oficial e Anti-Spoofing** | Permite abrir viagem offline com veículo reserva da frota, preenche `local_km_anterior` a partir de `ultimo_local_abastecimento`, aplica meta oficial da rota ignorando `meta_snapshot` forjado e mantém `status_auditoria: 'pendente'` ignorando autoaprovação. | `service.pushSync()` com veículo reserva, `meta_snapshot: { meta_km_l: 0.40, origem_meta: 'MANUAL' }` e despesa com `status_auditoria: 'aprovada'`. | Viagem salva com `numero_frota: '18'`, `local_km_anterior: 'C. do Jamari'` e `meta_snapshot.meta_km_l: 1.9`; despesa salva como `'pendente'`. |
| **Sincronização de Jornadas Diárias e Trava de Ciclo RDV** | Valida horários `HH:mm`, sincroniza jornadas válidas no push/pull e rejeita alterações em datas pertencentes a ciclo RDV já assinado sem abortar o lote. | `service.pushSync()` com hora `'29:99'`, depois jornada válida, assinatura do ciclo via `FechamentoRdvService` e nova tentativa de push na mesma data. | Hora inválida e tentativa pós-assinatura entram em `rejeitados` (`tipo: 'JORNADA'`); jornada válida sobe (`jornadasUpserted: 1`) e retorna no `pullSync`. |
| **Validação e Anti-Duplicidade de `chave_nfe` (Módulo 11)** | Valida chave NFC-e/NF-e de 44 dígitos, extrai automaticamente `numero_nota` e `cnpj_fornecedor`, grava `origem_leitura` (`QR_CODE`/`OCR`) e `localizacao` GPS, e rejeita duplicidade da mesma `chave_nfe` no mesmo lote ou entre lotes. | `service.pushSync()` enviando 2 despesas com a mesma `chave_nfe` válida no mesmo lote. | 1ª despesa gravada com `numero_nota: '382633'`, `cnpj_fornecedor: '11222333000181'`, `origem_leitura: 'QR_CODE'` e `localizacao`; 2ª isolada em `rejeitados` (`campo: 'chave_nfe'`). |
| **Sincronização de `pontos_gps` em Lote** | Persiste telemetria GPS coletada offline (`latitude`, `longitude`, `precisao`, `velocidade_kmh`, `capturado_em`) associada à viagem. | Envio do array `pontos_gps` em `POST /sync/push` e `service.pushSync()`. | Retorna `pontosGpsUpserted` correspondente e habilita auditoria de rota em `GET /viagens/:id/rastreamento`. |

---

### GET /sync/pull (Download Incremental, Metadados e Paginação por Cursor)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Isolamento de Dados por Motorista** | Cada motorista recebe estritamente suas próprias viagens, despesas e jornadas. | Motorista A consulta `GET /sync/pull` / `service.pullSync()` com registros existentes de Motorista B. | Retorna exclusivamente os registros pertencentes ao motorista autenticado. |
| **Delta Sync por Timestamp (`updatedAfter`) e Reconciliação** | Retorna apenas registros atualizados após `updatedAfter`, mantendo a lista `viagens_ativas_ids` na primeira página para reconciliação de exclusões. | Requisição `GET /sync/pull?updatedAfter=...` com 1 viagem antiga e 1 recente. | Retorna apenas a viagem recente em `viagens` e ambos os IDs em `viagens_ativas_ids`. |
| **Sincronização Inicial Completa e Metadados Corporativos** | Quando chamado sem `updatedAfter`, retorna histórico completo junto com `veiculos_disponiveis`, `configuracoes_empresa`, `rotas_metas` e `jornadas`. | Chamada a `service.pullSync()` sem cursor nem corte temporal. | Retorna viagens, despesas, jornadas, veículos disponíveis da empresa, configurações RDV/combustível e rotas com meta. |
| **Pull Paginado por Cursor (`limit` + `cursor`)** | Suporta paginação determinística em blocos para evitar respostas volumosas em redes móveis instáveis; rejeita cursores corrompidos. | Sequência `GET /sync/pull?limit=2` (Página 1), `GET /sync/pull?limit=2&cursor=<next_cursor>` (Página 2) e `cursor` malformado (`syncAndRotaAuditoriaRoutes.test.js`). | Página 1 retorna `is_first_page: true`, `has_more: true`, `next_cursor`, `server_time` e `viagens_ativas_ids`; Página 2 retorna restante com `has_more: false`, `next_cursor: null` e omite metadados estáticos; cursor inválido retorna HTTP `400`. |
