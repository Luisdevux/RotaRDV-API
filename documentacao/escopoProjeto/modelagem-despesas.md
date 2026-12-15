# Modelagem das Despesas no Sistema (v2.1)

## Visão geral

No RotaRDV, todas as despesas de viagem são armazenadas em uma coleção centralizada chamada `despesas` no MongoDB (espelhada offline no aplicativo mobile pela coleção `DespesaCollection` do IsarDB). Essa coleção unifica os atributos compartilhados por qualquer lançamento — identificação em **UUID v4**, vínculo com a viagem, categoria, valor, data, local, dados fiscais, carimbo GPS, comprovante em S3, marcador de reembolso e metadados de auditoria — enquanto preserva regras específicas de cada tipo de gasto.

Para os tipos fixos com atributos próprios (`ABASTECIMENTO`, `ALIMENTACAO`, `MANUTENCAO` e `PEDAGIO`), o backend emprega **Mongoose Discriminators**, permitindo validação rigorosa por categoria sem fragmentar o banco em múltiplas coleções físicas.

---

## Técnica utilizada (`Single Collection Inheritance`)

Os *discriminators* do Mongoose permitem derivar modelos especializados a partir de um schema base único, mantendo todos os documentos na mesma coleção física no MongoDB.

Na prática, o padrão funciona da seguinte forma:

1. Existe um schema pai (`src/models/Despesa.js`) com os campos comuns a todas as despesas e o identificador `_id` tipado como `String` (UUID v4).
2. Esse schema pai define `discriminatorKey: "tipo"` e `collection: "despesas"`.
3. Cada tipo especializado define um schema filho apenas com os atributos exclusivos daquele formulário:
   - `src/models/DespesaAbastecimento.js` (`ABASTECIMENTO`)
   - `src/models/DespesaAlimentacao.js` (`ALIMENTACAO`)
   - `src/models/DespesaManutencao.js` (`MANUTENCAO`)
   - `src/models/DespesaPedagio.js` (`PEDAGIO`)
4. O Mongoose persiste todos os documentos na coleção `despesas` e discrimina cada registro pelo valor fechado de `tipo`.

---

## Estrutura Detalhada dos Campos (v2.1)

### 1. Schema Base (`Despesa.js`)

| Bloco | Campos | Descrição e Regras |
|---|---|---|
| **Identificação & Vínculo** | `_id` (UUID v4), `viagem_id` (UUID v4), `tipo` | Chave primária gerada offline no mobile (ou `crypto.randomUUID()` online) e Enum fechado: `ABASTECIMENTO`, `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO`, `OUTROS`. |
| **Dados Financeiros e Temporais** | `valor_total`, `data`, `local`, `descricao`, `foto_anexo` | Valor estritamente positivo, data da ocorrência real na estrada, estabelecimento, observações livres e URL do comprovante no storage S3 (MinIO/Garage). |
| **Rastreabilidade Fiscal (QR / OCR)** | `numero_nota`, `chave_nfe` *(indexado)*, `cnpj_fornecedor`, `origem_leitura` | Suporte nativo à leitura 100% offline no mobile de **QR Code** (NFC-e v1/v2, SAT CF-e SP, código de barras DANFE 44 dígitos) e **OCR on-device (Google ML Kit)**. `origem_leitura` registra `MANUAL`, `QR_CODE` ou `OCR`. A `chave_nfe` passa por validação **Módulo 11** (`ChaveNfeHelper`), autopreenche `numero_nota`/`cnpj_fornecedor` e possui bloqueio **anti-duplicidade por empresa**. |
| **Carimbo Geográfico (GPS)** | `localizacao: { latitude, longitude, precisao }` | Coordenadas WGS84 capturadas de forma não-bloqueante no lançamento, cruzadas posteriormente contra a trilha GPS da viagem pelo `RotaAuditoriaService` para sinalizar despesas fora da rota (`DESPESA_FORA_DA_ROTA`). |
| **Acerto / Reembolso Simples** | `pago_pelo_motorista` (`Boolean`, default `false`) | Distingue gastos custeados diretamente pela transportadora (cartão/faturado) daqueles pagos do bolso do motorista com dinheiro próprio ou adiantamento, alimentando automaticamente o cálculo de acerto da viagem. |
| **Fluxo de Auditoria** | `status_auditoria` *(indexado)*, `auditoria: { avaliado_por, avaliado_por_nome, avaliado_em, motivo_reprovacao }` | Enum `pendente` (padrão obrigatório na criação/sync), `aprovada` e `reprovada`. Motoristas jamais podem autoaprovar despesas; apenas Gestores e Administradores avaliam individualmente (`PATCH /despesas/:id/auditoria`) ou em lote (`PATCH /despesas/auditoria/lote`). |

### 2. Discriminators Específicos

* **`ABASTECIMENTO` (`DespesaAbastecimento.js`):**
  * `litros` (`Number`, obrigatório): volume abastecido.
  * `valor_litro` (`Number`, obrigatório): preço unitário com suporte a até **4 casas decimais** (ex.: `R$ 5,8990`, conforme `Empresa.configuracoes.combustivel.casas_decimais_valor_litro`, padrão `4`).
  * `tipo_combustivel` (`Enum`, obrigatório): `DIESEL_S10`, `DIESEL_S500`, `GASOLINA`, `ETANOL`, `ARLA_32`, `OUTRO`.
  * `km_atual` (`Number`, obrigatório): odômetro do veículo no instante do abastecimento.
  * `tanque_cheio` (`Boolean`, default `true`): sinaliza completamento de tanque para precisão na apuração de consumo.
* **`ALIMENTACAO` (`DespesaAlimentacao.js`):** `tipo_refeicao` (café, almoço, jantar, lanche).
* **`MANUTENCAO` (`DespesaManutencao.js`):** `oficina_nome` (razão social ou nome da oficina/borracharia).
* **`PEDAGIO` (`DespesaPedagio.js`):** `praca_nome` (praça ou concessionária de pedágio).

### Caso do tipo `OUTROS`

O tipo `OUTROS` não exige um discriminator dedicado porque não possui campos estruturados exclusivos. Ele utiliza diretamente os campos do schema base (`descricao`, `local`, `numero_nota`, `pago_pelo_motorista`, `foto_anexo`, `localizacao` e auditoria), evitando redundância e mantendo o modelo enxuto.

---

## Regras de Integridade e Validação Unificada (`DespesaDomainValidator`)

Todas as entradas de despesas — sejam via API REST (`POST /despesas` e `PATCH /despesas/:id`) ou via sincronização em lote (`POST /sync/push`) — passam pelo mesmo motor `DespesaDomainValidator`, parametrizado pelas configurações efetivas da transportadora (incluindo herança Matriz→Filial):

1. **Coerência com a Viagem:** Não permite lançar ou sincronizar despesas em viagens `cancelada`; rejeita datas futuras (tolerância de 10 minutos para desvios de relógio) ou anteriores à `data_inicio` da viagem (tolerância de 60 segundos).
2. **Compatibilidade Mecânica e Limites de Capacidade:** Veículos a diesel aceitam apenas seu `combustivel_preferencial` ou `ARLA_32` (rejeitando gasolina/etanol), e veículos leves rejeitam diesel/Arla. O volume de combustível não pode exceder `capacidade_tanque` e o volume de Arla 32 não pode ultrapassar `capacidade_arla` (ou o teto padrão de 150 L).
3. **Monotonicidade de Odômetro:** Em `ABASTECIMENTO`, exige `km_atual >= viagem.km_inicial`, `km_atual <= viagem.km_final` (quando a viagem já possui fechamento) e **`km_atual >= ultimoKmAbastecimento`** cronologicamente anterior na mesma viagem.
4. **Conferência de Bomba Parametrizável:** Verifica $| \text{valor\_total} - (\text{litros} \times \text{valor\_litro}) | \le \text{tolerancia\_bomba\_reais}$ (padrão `R$ 0,10`, configurável por empresa).
5. **Políticas Corporativas de Compliance:** Quando ativadas em `Empresa.configuracoes.combustivel`, torna obrigatórios `numero_nota` (`exigir_numero_nota_abastecimento`) e/ou `foto_anexo` (`exigir_comprovante_abastecimento`).
6. **Validação Fiscal Módulo 11 e Anti-Duplicidade:** Quando `chave_nfe` está presente, `ChaveNfeHelper` valida código UF IBGE, mês (`01..12`), modelo (`55`, `59` ou `65`) e dígito verificador Módulo 11. O sistema bloqueia lançamento duplicado da mesma `chave_nfe` dentro da mesma empresa (`HTTP 409 Conflict` no REST ou rejeição isolada no Sync).
7. **Atualização Automática da Frota:** Cada abastecimento com `local` preenchido atualiza automaticamente `Veiculo.ultimo_local_abastecimento` para pré-preenchimento do próximo ciclo e do Relatório Consolidado Frente/Verso.

---

## Governança: Auditoria e Edição Auditada

* **Imutabilidade para Motoristas:** Após o envio, o motorista não altera despesas já persistidas (no `/sync/push`, despesas são gravadas exclusivamente via `$setOnInsert`).
* **Auditoria Individual e em Lote:** Gestores e Administradores conferem comprovantes, dados de QR/OCR e posição no mapa, alterando `status_auditoria` via `PATCH /despesas/:id/auditoria` ou em massa via `PATCH /despesas/auditoria/lote` (retornando `{ atualizadas, ignoradas }`). Despesas marcadas como `reprovada` são automaticamente excluídas do reembolso ao motorista.
* **Edição Auditada (`PATCH /despesas/:id`):** Exclusiva para `gestor`, `admin` e `superAdmin`. Reexecuta toda a validação de domínio, monotonicidade e anti-duplicidade fiscal, atualiza campos inclusive de discriminators e grava obrigatoriamente um registro append-only em `AuditLog` (`acao: "DESPESA_EDITADA"`) contendo o snapshot `antes`, o snapshot `depois`, ator, IP, User-Agent e `motivo_edicao`.

---

## Por que essa abordagem é melhor

1. **Mantém o banco organizado:** Todos os lançamentos permanecem em uma única coleção, eliminando consultas cruzadas complexas entre tabelas isoladas.
2. **Facilita listagens, auditoria em lote e sync offline:** O app mobile, o painel web e os relatórios consolidados consultam todo o histórico financeiro de uma viagem ou de um grupo de filiais em uma única query.
3. **Preserva validação rigorosa por tipo:** Cada discriminator e o `DespesaDomainValidator` aplicam regras especializadas sem perder a uniformidade da coleção.
4. **Escalabilidade e evolução limpa:** A introdução futura de novas categorias exige apenas um novo discriminator, sem quebrar endpoints de agregação, sync ou relatórios.

### Diferença para o método anterior

Em abordagens tradicionais com coleções separadas por tipo de gasto, montar o resumo de uma viagem, auditar lotes mistos ou gerar o envelope de abastecimentos exigia múltiplas queries e junções manuais na camada de aplicação. Com `Single Collection Inheritance`, a API lê, agrega, audita e sincroniza uma única coleção mantendo a semântica estrita de cada categoria.

---

## Cálculo Dinâmico do Resumo Financeiro, Acerto e Isolamento de Arla 32

Diferente de sistemas convencionais onde totais são gravados em colunas estáticas sujeitas a dessincronização, o RotaRDV utiliza **Cálculo Dinâmico (*On-the-fly*)** centralizado em `ViagemService`:

* **Na consulta individual (`GET /viagens/:id`):** executa `_calcularResumoFinanceiro`.
* **Nas listagens paginadas (`GET /viagens`):** executa `_calcularResumoFinanceiroEmLote` em um único pipeline `$aggregate` agrupado por `{ viagem_id, tipo }`, eliminando o problema de queries $N+1$.

### Por que não persistir totais estáticos na viagem?

1. **Integridade na Sincronização em Lote:** Motoristas sincronizam dezenas de despesas simultaneamente via `bulkWrite`; manter contadores desnormalizados geraria alto risco de condições de corrida e divergência contábil.
2. **Verdade Única (Single Source of Truth):** Edições auditadas, exclusões ou reprovações de despesas refletem imediatamente no resumo financeiro e no saldo de acerto sem depender de triggers assíncronos.
3. **Desacoplamento de Modelos:** `Despesa` permanece desacoplada de `Viagem`, preservando responsabilidade única.

### Estrutura do Objeto `resumo_financeiro`

Ao consultar uma viagem, a API injeta dinamicamente:

1. **Totais Financeiros:**
   * `total_geral`: soma de todas as despesas da viagem.
   * `por_categoria`: subtotais para `ABASTECIMENTO`, `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO` e `OUTROS`.
2. **Métricas Operacionais (com Isolamento de Arla 32):**
   * `km_percorrido`: diferença `km_final - km_inicial` (ou, enquanto a viagem está `em_andamento`, `max_km_atual - km_inicial`).
   * `total_litros`: soma dos litros **exclusivamente de combustível do motor** (`tipo_combustivel !== 'ARLA_32'`).
   * `total_litros_arla`: soma dos litros de `ARLA_32`, mantida separadamente para controle de aditivo sem distorcer a eficiência energética do caminhão.
   * `media_consumo`: razão $\text{km\_para\_consumo} / \text{total\_litros}$ ($\text{km/l}$), arredondada para 2 casas decimais e **isolando completamente o Arla 32** do denominador e do cálculo de KM de combustível.
3. **Acerto e Reembolso Simples (`resumo_financeiro.acerto`):**
   * `valor_adiantamento`: valor adiantado à viagem (`Viagem.valor_adiantamento`).
   * `total_pago_empresa`: soma das despesas onde `pago_pelo_motorista !== true`.
   * `total_pago_motorista`: soma das despesas onde `pago_pelo_motorista === true` **e** `status_auditoria !== 'reprovada'`.
   * `saldo_acerto`: $\text{total\_pago\_motorista} - \text{valor\_adiantamento}$ (com zona morta de `R$ 0,005` para arredondamento).
   * `situacao`:
     * **`REEMBOLSAR_MOTORISTA`** (`saldo_acerto > 0`): a transportadora deve reembolsar o saldo ao motorista.
     * **`DEVOLVER_EMPRESA`** (`saldo_acerto < 0`): o motorista gastou menos que o adiantamento recebido e devolve o troco.
     * **`QUITADO`** (`saldo_acerto == 0`): contas zeradas.

### Integração com Metas de Eficiência e Relatório Consolidado

A mesma regra de isolamento do Arla 32 alimenta o motor analítico `MediaMetaService` (`GET /analytics/media-ranking` e `GET /analytics/media-mensal`), comparando a média real do motor contra a `meta_snapshot` congelada na viagem (`media_real`, `meta_km_l`, `indice_pct`, `litros_meta`, `saldo_litros`, `saldo_reais` e `economia_pct`), bem como o **Relatório Consolidado Frente/Verso** (`GET /relatorios/envelope`), que separa na frente os abastecimentos com `numero_nota`, `valor_litro` em até 4 casas, `tanque_cheio` e totais independentes de combustível e Arla 32.

---

## Conclusão

A combinação de **Mongoose Discriminators**, **validação unificada de domínio com integridade fiscal Módulo 11**, **auditoria formal em `AuditLog`** e **agregação dinâmica com isolamento de Arla 32 e cálculo de acerto** fornece uma base sólida, auditável e de alta performance para o ecossistema Offline-First do RotaRDV v2.1.
