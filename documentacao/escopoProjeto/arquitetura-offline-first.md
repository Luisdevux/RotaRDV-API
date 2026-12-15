# Arquitetura Offline-First: RotaRDV (v2.1)

Este documento registra as decisões arquiteturais e técnicas que fundamentam o suporte **Offline-First** do ecossistema **RotaRDV** (Mobile Flutter/IsarDB + API Express 5/MongoDB + Storage S3 MinIO/Garage). Ele serve como guia de implementação, documentação de referência do TCC e embasamento teórico para a defesa da monografia.

---

## 1. O Desafio do Offline-First

Em sistemas tradicionais (*Online-First*), o Backend e seu banco de dados central atuam como única fonte da verdade e gerador exclusivo de chaves primárias (ex.: `ObjectId` no MongoDB ou `Auto Increment` em bancos relacionais).

No RotaRDV, o aplicativo móvel (**Flutter + IsarDB**) opera rotineiramente em rodovias sem cobertura celular. Isso transforma a plataforma em um **Sistema Distribuído**: o smartphone do motorista passa a ser um nó autônomo capaz de criar viagens, lançar despesas com leitura offline de cupom fiscal (QR Code / OCR), apontar a jornada diária CLT e gravar a trilha GPS em segundo plano sem depender de conectividade.

Para garantir consistência eventual, idempotência, economia de banda móvel e integridade jurídica no retorno do sinal, o ecossistema v2.1 implementa uma arquitetura completa de persistência local e sincronização bidirecional.

### 1.1 Persistência Local no Mobile (5 Coleções no IsarDB)

O armazenamento local (`LocalDatabase`) abre uma instância Isar isolada por motorista autenticado (`user_<id>`), prevenindo vazamento de cache entre contas em aparelhos compartilhados, e mantém **5 coleções especializadas**:

| Coleção Isar | Direção de Sync | Responsabilidade Principal |
|---|---|---|
| **`ViagemCollection`** | Bidirecional (Push + Pull) | Viagens com UUID v4, snapshot do veículo (suporte a troca de caminhão), ponto intermediário, regime de carga, `trechosJson`, `valorAdiantamento`, `metaKmL`/`metaKmPadrao` e estado de sincronização. |
| **`DespesaCollection`** | Bidirecional (Push + Pull) | Despesas com UUID v4, vínculo `viagemId`, campos fiscais (`numeroNota`, `chaveNfe`, `cnpjFornecedor`, `origemLeitura`), carimbo GPS (`latitude`, `longitude`, `precisaoGps`), `pagoPeloMotorista`, status de auditoria (`pendente`/`aprovada`/`reprovada`) e caminhos de foto local/remota. |
| **`RotaMetaCollection`** | Somente Pull (Cache Local) | Tabela de rotas oficiais e metas de consumo por configuração de eixos (`metasPorEixoJson`) herdadas da empresa/matriz para consulta offline na abertura de viagens. |
| **`JornadaDiariaCollection`** | Bidirecional (Push + Pull) | Diário de bordo CLT com chave única por `dataReferencia` (`YYYY-MM-DD`), `cicloReferencia` (`YYYY-MM`), horários/odômetro, espera/eventos/ocorrências serializados e `fechamentoRdvId` (bloqueio anti-rasura). |
| **`PontoGpsCollection`** | Somente Push (Buffer Local) | Pontos de telemetria WGS84 (`latitude`, `longitude`, `precisao`, `velocidadeKmh`, `altitude`, `heading`, `capturadoEm` UTC) capturados em segundo plano durante viagens `em_andamento`; removidos do Isar assim que confirmados pelo servidor para manter o armazenamento enxuto. |

---

## 2. O Paradigma de Identificadores (UUID v4 vs ObjectId)

Para todas as entidades originadas no dispositivo móvel (**Viagens**, **Despesas**, **Jornadas Diárias** e **Pontos GPS**), o sistema substituiu a geração nativa de `ObjectId` do MongoDB por **UUID v4** no próprio campo `_id`:

* **Tipagem no Mongoose:** O campo `_id` de `Viagem`, `Despesa`, `JornadaDiaria` e `PontoGps` é tipado como `String`.
* **Fluxo Offline (Mobile):** O Flutter gera um `UUID v4` criptograficamente seguro no momento da criação local no IsarDB e envia esse identificador como `_id` no payload de sincronização.
* **Fluxo Online (Painel Web / API REST):** Caso a requisição não informe `_id`, o Mongoose utiliza `default: () => crypto.randomUUID()` para gerá-lo automaticamente no Node.js.

### Por que foi descartado o padrão "Dual ID" (`_id` do Mongo + `id_sync` do Mobile)?
Manter identificadores duplicados criaria o problema conhecido como **"ID Mapping Hell"**:
1. Uma despesa ou centenas de pontos GPS criados offline apontam para uma viagem também criada offline.
2. Se o servidor precisasse gerar um novo `ObjectId` para a viagem, teria de interromper o processamento em lote, consultar o mapeamento `id_sync -> ObjectId` e reescrever todas as chaves estrangeiras `viagem_id` em memória antes de inserir despesas, jornadas e telemetria.
3. Isso degradaria severamente o desempenho do `bulkWrite` e aumentaria o risco de referências órfãs em reenvios parciais.

**Com `_id` padronizado em UUID v4**, as relações (`despesa.viagem_id`, `ponto_gps.viagem_id`, `jornada.viagem_id`) já nascem válidas no smartphone e são aceitas diretamente pelo MongoDB com inserção instantânea.

---

## 3. Idempotência, Ordem Topológica e Imutabilidade

* **Sincronização Delta:** Somente registros criados, alterados ou marcados para exclusão trafegam na rede.
* **Idempotência via Upsert (`bulkWrite`):** Em conexões rodoviárias instáveis (2G/3G/4G intermitente), o aplicativo pode perder o ACK HTTP após o servidor já ter gravado o lote e reenviá-lo automaticamente. Como o backend utiliza `updateOne` com `{ upsert: true }` e `{ ordered: false }` indexado pelo UUID v4, reenvios nunca duplicam documentos.
* **Ordem Topológica Estrita no Push:** Para preservar integridade referencial entre entidades criadas offline na mesma janela, o cliente envia os lotes obrigatoriamente na sequência:
  ```text
  1. viagens  ──▶  2. despesas  ──▶  3. jornadas  ──▶  4. pontos_gps  ──▶  5. fotos/comprovantes (multipart)
  ```
* **Blindagem de Regras de Domínio e Segurança no Push:**
  * **Viagens (Imutabilidade de Abertura):** Campos de abertura (`origem`, `destino`, `km_inicial`, `data_inicio`, `veiculo_id`, snapshots, `valor_adiantamento`, `ponto_intermediario`, `regime_carga`) são gravados exclusivamente com `$setOnInsert`. Em viagens já existentes, o motorista só pode atualizar dados de andamento/fechamento via `$set` (`status`, `km_final`, `data_fim`, `descricao`, `trechos`). Tentativas de alterar abertura ou reabrir viagens encerradas são barradas. Além disso, o servidor **sempre descarta** qualquer `meta_snapshot` enviada pelo cliente e resolve a meta oficial server-side via `MediaMetaService`.
  * **Despesas (Imutabilidade e Antisfraude):** Gravadas exclusivamente com `$setOnInsert` (motoristas não editam despesas já lançadas), com `status_auditoria` forçado para `'pendente'`, validação completa em `DespesaDomainValidator`, validação **Módulo 11** de `chave_nfe` e verificação de duplicidade fiscal no lote e no banco por empresa.
  * **Jornadas (Trava Anti-Rasura CLT):** Validadas com `JornadaDiariaUpsertSchema` (Zod) e bloqueadas se o `ciclo_referencia` correspondente já possuir `FechamentoRdv` com status `assinado_motorista` ou `fechado`.
  * **Pontos GPS:** Inseridos de forma idempotente com `$setOnInsert`, validando posse da viagem e limites geográficos WGS84.
* **Isolamento de Erros de Validação (Sem Loop Infinito):** Registros recusados por regra de domínio retornam no array `rejeitados` (`{ id, tipo, motivo, campo }`). O cliente marca apenas esses registros no Isar com `statusSincronizacao = 'erro_validacao'` e `motivoErroValidacao`, impedindo que um registro inválido trave a fila dos demais.

---

## 4. Controle de Tempo Real, Fuso Horário e Proteção contra Clock Skew

O sistema não confia na data de inserção física no banco (`createdAt`) para fins fiscais ou trabalhistas, pois um registro pode ser criado offline na sexta-feira e sincronizado apenas no domingo:

* **Datas de Domínio Explícitas:** `data_inicio`/`data_fim` (Viagem), `data` (Despesa), `data_referencia` civil no formato `YYYY-MM-DD` (Jornada) e `capturado_em` em UTC ISO (Ponto GPS).
* **Fuso Horário Parametrizável:** Cada transportadora define `Empresa.configuracoes.timezone` (padrão `America/Porto_Velho`) e `rdv.dia_inicio_ciclo` (padrão dia `21`) para enquadramento determinístico dos ciclos mensais.
* **Timestamp Autoritativo do Servidor (`server_time`):** Para eliminar perda de registros causada por relógios desajustados nos smartphones (*clock skew*), o endpoint `GET /sync/pull` devolve `server_time` na 1ª página. O cliente armazena exatamente esse `server_time` em `last_pull_sync_date` e o utiliza como `updatedAfter` no próximo ciclo incremental.

---

## 5. Exclusão Lógica (Soft Delete) e Reconciliação

1. **Exclusão Originada no Mobile (Offline):** O app nunca executa `delete` físico imediato enquanto está offline. O registro recebe `statusSincronizacao = 'deletado'`, sobe no `POST /sync/push` com `is_deleted: true` e só é removido fisicamente do IsarDB após confirmação da API.
2. **Reconciliação de Exclusões Originadas no Backoffice:** Na 1ª página do `GET /sync/pull`, a API envia os conjuntos `viagens_ativas_ids` e `despesas_ativas_ids` do motorista. Somente após concluir o download de **todas** as páginas do cursor, o `SyncService` remove do Isar registros localmente marcados como `sincronizado` que não existem mais no servidor (e exclui do armazenamento local eventuais fotos capturadas pela câmera do app).
3. **Higienização Automática de Armazenamento:** Ao final de cada ciclo bem-sucedido de `syncAll()`, o `StorageCleanerService().purgeOldSyncedPhotos()` remove fotos locais já enviadas ao S3 pertencentes a viagens concluídas há mais de 15 dias, preservando o espaço do aparelho.

---

## 6. Implementação do Mecanismo de Sincronização (Sync Engine v2.1)

O motor de sincronização bidirecional é composto no backend por `SyncController`, `SyncService` e `SyncPayloadLimitMiddleware`, e no mobile por `SyncService` e `SyncBatchHelper`.

### 📤 6.1. Push Sync Adaptativo em Lotes <= 100 KiB (`POST /sync/push`)

Para garantir estabilidade em redes móveis congestionadas e proteger a API contra payloads abusivos, o envio opera sob controle rigoroso de tamanho de lote:

* **Teto no Servidor (`SyncPayloadLimitMiddleware`):**
  * Configurável pela variável de ambiente `SYNC_PUSH_MAX_BYTES` (padrão **`102400` bytes = 100 KiB**).
  * Toda resposta de `POST /sync/push` (e de `POST /viagens/:id/pontos-gps`) anuncia o teto ativo no header **`X-Sync-Max-Bytes`**.
  * Caso um lote exceda o limite, o middleware rejeita imediatamente com **HTTP `413 Payload Too Large`**, retornando `max_bytes` e `received_bytes` para ajuste automático pelo cliente.
* **Fatiamento e Divisão Recursiva no Mobile (`SyncBatchHelper`):**
  * Antes de transmitir, `SyncBatchHelper.chunkByByteBudget` fatia cada entidade respeitando um orçamento conservador inicial de **90 KiB** (`defaultMaxBatchBytes`), calculado em bytes UTF-8 reais.
  * Caso o servidor responda **HTTP 413** (por exemplo, se `SYNC_PUSH_MAX_BYTES` tiver sido reduzido dinamicamente), `SyncBatchHelper.sendAdaptiveChunks`:
    1. Recalibra o orçamento local para **90% do valor anunciado em `X-Sync-Max-Bytes`**;
    2. **Divide o lote atual recursivamente ao meio** (`sublist(0, mid)` e `sublist(mid)`) até que cada sublote seja aceito;
    3. Caso um único registro isolado ultrapasse o limite do servidor, marca somente aquele item em `erro_validacao` sem interromper o restante da fila.
* **Estrutura de Payload por Entidade (Ordem Topológica):**
  ```json
  {
    "viagens": [
      {
        "_id": "550e8400-e29b-41d4-a716-446655440000",
        "veiculo_id": "60d5ec49f1b2c8b1f8e4e1a1",
        "origem": { "cidade": "Porto Velho", "estado": "RO", "local_nome": "Base Central" },
        "ponto_intermediario": { "nome": "Terminal Graneleiro" },
        "destino": { "cidade": "Vilhena", "estado": "RO", "local_nome": "Unidade Sul" },
        "regime_carga": "C/C",
        "valor_adiantamento": 500.00,
        "trechos": [
          {
            "origem_cidade": "Porto Velho",
            "destino_cidade": "Vilhena",
            "produto": "Biodiesel",
            "numero_cte": "00012345"
          }
        ],
        "data_inicio": "2026-08-01T08:00:00.000Z",
        "km_inicial": 120500,
        "status": "em_andamento",
        "is_deleted": false
      }
    ],
    "despesas": [
      {
        "_id": "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
        "viagem_id": "550e8400-e29b-41d4-a716-446655440000",
        "tipo": "ABASTECIMENTO",
        "valor_total": 850.50,
        "data": "2026-08-01T12:30:00.000Z",
        "local": "Posto Trevo BR-364",
        "numero_nota": "458912",
        "chave_nfe": "11260812345678000195650010004589121000000014",
        "cnpj_fornecedor": "12345678000195",
        "origem_leitura": "QR_CODE",
        "localizacao": { "latitude": -10.8852, "longitude": -61.9517, "precisao": 12.4 },
        "litros": 150.0,
        "valor_litro": 5.6700,
        "tipo_combustivel": "DIESEL_S10",
        "km_atual": 120950,
        "tanque_cheio": true,
        "pago_pelo_motorista": false,
        "is_deleted": false
      }
    ],
    "jornadas": [
      {
        "_id": "8da7b810-9dad-11d1-80b4-00c04fd430d1",
        "data_referencia": "2026-08-01",
        "tipo_dia": "TRABALHO",
        "inicio_jornada": { "local": "Porto Velho/RO", "hora": "06:00", "km": 120500 },
        "refeicao": { "hora_inicio": "12:00", "hora_termino": "13:00" },
        "pernoite": { "local": "Ji-Paraná/RO", "hora_inicio": "18:30", "km": 120950 },
        "tempo_espera": [],
        "eventos": [],
        "ocorrencias": [],
        "is_deleted": false
      }
    ],
    "pontos_gps": [
      {
        "_id": "9ea7b810-9dad-11d1-80b4-00c04fd430e2",
        "viagem_id": "550e8400-e29b-41d4-a716-446655440000",
        "latitude": -8.76194,
        "longitude": -63.90389,
        "precisao": 8.5,
        "velocidade_kmh": 74.2,
        "altitude": 85.0,
        "heading": 142.0,
        "capturado_em": "2026-08-01T08:15:00.000Z"
      }
    ]
  }
  ```
* **Resposta:**
  ```json
  {
    "message": "Sincronização concluída com sucesso.",
    "data": {
      "viagensUpserted": 1,
      "viagensDeleted": 0,
      "despesasUpserted": 1,
      "despesasDeleted": 0,
      "jornadasUpserted": 1,
      "jornadasDeleted": 0,
      "pontosGpsUpserted": 1,
      "rejeitados": []
    }
  }
  ```

---

### 📥 6.2. Pull / Delta Sync Paginado por Cursor Keyset (`GET /sync/pull`)

Para suportar históricos extensos de motoristas sem estourar memória ou gerar timeouts em conexões móveis, o Pull Sync utiliza **paginação keyset (cursor)** em vez de `skip/offset`:

* **Parâmetros de Consulta:**
  * `updatedAfter`: Timestamp ISO-8601 (ou `DD/MM/YYYY`) correspondente ao `server_time` da última sincronização completa. Omitido na sincronização inicial ou quando o banco local está vazio.
  * `limit`: Quantidade máxima de registros por entidade nesta página (padrão `SYNC_PULL_DEFAULT_LIMIT=200`, teto `SYNC_PULL_MAX_LIMIT=500`; o cliente mobile solicita `pageSize=100`).
  * `cursor`: Token opaco Base64URL contendo o estado independente `{ v, d, j }` de viagens, despesas e jornadas (`{ t: ISOString, id: String }` ou `"DONE"`).
* **Ordenação e Filtro Determinístico:**
  * Cada entidade é ordenada por **`{ updatedAt: 1, _id: 1 }`** com consulta de `limit + 1` documentos para inferir `has_more` sem custo de `countDocuments()`.
  * A página seguinte aplica o predicado keyset `{ $or: [{ updatedAt: { $gt: cDate } }, { updatedAt: cDate, _id: { $gt: cId } }] }`, garantindo performance $O(\log N)$ constante e zero saltos/duplicações mesmo quando múltiplos documentos compartilham o mesmo milissegundo em `updatedAt`.
* **Otimização de Banda (Metadados Estáticos apenas na 1ª Página):**
  * Somente quando `is_first_page === true` (requisição sem `cursor`), o servidor anexa os metadados de contexto do motorista: `veiculo`, `veiculos_disponiveis`, `configuracoes_empresa`, `rotas_metas`, `fechamentos_rdv`, `viagens_ativas_ids` e `despesas_ativas_ids`.
  * Nas páginas seguintes (`is_first_page === false`), trafegam exclusivamente as coleções paginadas (`viagens`, `despesas`, `jornadas`), `server_time` e `pagination`.
* **Exemplo de Resposta (1ª Página):**
  ```json
  {
    "message": "Dados sincronizados com sucesso.",
    "data": {
      "viagens": [ /* até `limit` viagens */ ],
      "despesas": [ /* até `limit` despesas */ ],
      "jornadas": [ /* até `limit` jornadas */ ],
      "server_time": "2026-08-01T15:42:10.123Z",
      "pagination": {
        "limit": 100,
        "has_more": true,
        "next_cursor": "eyJ2IjoiRE9ORSIsImQiOnsidCI6IjIwMjYtMDgtMDFUMTI6MzA6MDAuMDAwWiIsImlkIjoiNmJhN2I4MTAtLi4uIn0sImoiOiJET05FIn0",
        "is_first_page": true
      },
      "veiculo": { /* veículo padrão do motorista */ },
      "veiculos_disponiveis": [ /* pool autorizado da empresa */ ],
      "configuracoes_empresa": { /* timezone, rdv, combustivel, rastreamento */ },
      "rotas_metas": [ /* rotas oficiais ativas */ ],
      "fechamentos_rdv": [ /* últimos 12 ciclos */ ],
      "viagens_ativas_ids": ["550e8400-e29b-41d4-a716-446655440000"],
      "despesas_ativas_ids": ["6ba7b810-9dad-11d1-80b4-00c04fd430c8"]
    }
  }
  ```

---

### 🛰️ 6.3. Telemetria GPS Offline-First em Segundo Plano

O serviço `BackgroundLocationService` no Flutter integra coleta geoespacial com privacidade, economia de bateria e tolerância total a desconexões:

* **Ciclo de Vida Vinculado à Viagem:** O rastreador é iniciado **exclusivamente** quando existe uma viagem `em_andamento` e `Empresa.configuracoes.rastreamento.ativo === true`, sendo encerrado imediatamente ao concluir ou cancelar a viagem.
* **Execução Nativa em Segundo Plano:**
  * **Android:** `AndroidSettings` com **Foreground Service** e notificação persistente transparente (*"RotaRDV — Auditoria de rota ativa"*).
  * **iOS:** `AppleSettings` com `ActivityType.automotiveNavigation`, `allowBackgroundLocationUpdates: true` e indicador visual do sistema operacional.
* **Filtro Inteligente de Persistência (`devePersistirLeitura`):** Descarta leituras com precisão acima de `precisao_maxima_metros` (padrão 100 m) e persiste o ponto na `PontoGpsCollection` no Isar quando o veículo percorre ao menos `distancia_minima_metros` (padrão 250 m) **ou** quando transcorre `intervalo_segundos` (padrão 60 s) — garantindo a detecção confiável de paradas prolongadas.
* **Escoamento Oportunista:** A cada 20 pontos acumulados no Isar, dispara um `syncAll(maxRetries: 1)` não-bloqueante; se estiver offline, os pontos permanecem em fila segura até o retorno da rede. A API também expõe `POST /viagens/:id/pontos-gps` (protegido pelo mesmo `SyncPayloadLimitMiddleware`) para envio direto por viagem e `GET /viagens/:id/rastreamento` para auditoria Haversine parametrizável via `.env` (`GPS_DEFAULT_*`, `GPS_TELEPORTE_VELOCIDADE_MAX_KMH`, `GPS_RAIO_PARADA_METROS`, `GPS_RAIO_DESPESA_FORA_ROTA_KM`, `GPS_MAX_PONTOS_MAPA`) e por empresa em `Empresa.configuracoes.rastreamento`.
* **Carimbo GPS nas Despesas:** `capturarPosicaoRapida()` anexa de forma não-bloqueante `{ latitude, longitude, precisao }` à despesa no momento do registro para posterior cruzamento com a trilha da rota.

---

### 📷 6.4. Leitura Offline de Cupons Fiscais (QR Code & OCR On-Device)

Para eliminar erros de digitação na estrada mesmo sem internet, o mobile executa o reconhecimento fiscal inteiramente no dispositivo:

1. **QR Code / Código de Barras (`mobile_scanner` + `CupomFiscalParser`):** Decodifica offline QR Codes de **NFC-e v1 e v2** (incluindo emissão em contingência offline), **SAT CF-e (SP)** e códigos de barras **DANFE de 44 dígitos**. Valida o dígito verificador pelo algoritmo **Módulo 11** e extrai imediatamente `chave_nfe`, `cnpj_fornecedor`, `numero_nota`, `uf`, além de valor e data quando presentes.
2. **OCR On-Device (`CupomOcrService` + Google ML Kit Text Recognition):** Ao fotografar um cupom sem QR Code legível, executa reconhecimento de texto latino localmente no aparelho e aplica heurísticas estruturadas para sugerir estabelecimento (`local`), valor total, data, litros, preço por litro, combustível e chave de acesso.
3. **Rastreabilidade:** Grava `origem_leitura` (`MANUAL`, `QR_CODE` ou `OCR`), preservando a transparência para a auditoria do backoffice.

---

### 🖼️ 6.5. Upload Desacoplado de Imagens, Comprovantes e Assinaturas

* **Separação de Canal:** Arquivos binários nunca trafegam dentro do JSON de `POST /sync/push`, evitando estourar o teto de 100 KiB. Após confirmar os registros textuais, o `SyncService` envia os comprovantes pendentes via `multipart/form-data` para `POST /despesas/:id/foto` (e foto de perfil para `POST /usuarios/:id/foto`), contando com auto-recuperação por UUID (`resolverOuRecuperarFotoLocal`).
* **Segurança e Otimização (`UploadService`):**
  * **Temp Files em Disco:** `express-fileupload` configurado com `useTempFiles: true` em `os.tmpdir()` e teto de 50 MB, prevenindo ataques de esgotamento de RAM (OOM DoS).
  * **Validação de Magic Bytes (OWASP A08):** Verifica extensão, MIME type e assinatura binária real do arquivo — JPEG (`FF D8 FF`) ou PNG (`89 50 4E 47`) — rejeitando arquivos adulterados.
  * **Processamento:** Imagens raster são rotacionadas conforme EXIF e convertidas em JPEG progressivo (`mozjpeg`, qualidade 80%) via **Sharp**; arquivos SVG passam por sanitização anti-XSS com **JSDOM + DOMPurify**.
  * **Assinaturas RDV:** Validam magic bytes PNG (limite de 2 MB) em `FechamentoRdvService` antes do upload em S3 (MinIO/Garage).
* **Deleção Resiliente:** A substituição ou remoção de mídias executa exclusão assíncrona no storage S3 com política de retry em **Exponential Backoff** (até 3 tentativas).
