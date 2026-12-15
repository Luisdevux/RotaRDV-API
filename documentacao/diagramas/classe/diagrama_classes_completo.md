# Documentação e Catálogo de Diagramas de Classes - Sistema RotaRDV (v2.1)

Este documento consolida a arquitetura estrutural e orientada a objetos da versão **v2.1** do ecossistema **RotaRDV** (`tcc-despesas-api`, `tcc-despesas-mobile` e `tcc-despesas-painel`), especificando as entidades de domínio, snapshots imutáveis, herança por discriminators, camadas da API Express 5.2, coleções e motores offline-first do aplicativo Flutter e instruções para exportação direta em **SVG**.

---

## 1. Organização dos Arquivos de Diagramas

A estrutura de diagramas de Engenharia de Software encontra-se organizada nos seguintes diretórios:

```text
tcc-despesas-api/documentacao/diagramas/
├── catalogo_completo_diagramas_uml.md         (Catálogo oficial dos diagramas UML v2.1)
├── casosdeuso/
│   ├── diagrama_casos_de_uso.puml             (Casos de Uso v2.1 em PlantUML - UC-01 a UC-20)
│   ├── diagrama_casos_de_uso.mmd              (Casos de Uso v2.1 em Mermaid)
│   └── especificacao_casos_de_uso.md          (Especificação formal de UC-01 a UC-20 + 34 RNs)
├── classe/
│   ├── diagrama_classes_dominio.puml          (Classes de Domínio v2.1 em PlantUML)
│   ├── diagrama_classes_dominio.mmd           (Classes de Domínio v2.1 em Mermaid)
│   ├── diagrama_classes_arquitetura.puml      (Arquitetura em Camadas da API v2.1 em PlantUML)
│   ├── diagrama_classes_arquitetura.mmd       (Arquitetura em Camadas da API v2.1 em Mermaid)
│   ├── diagrama_classes_mobile.puml           (Arquitetura Mobile Flutter v2.1 em PlantUML)
│   ├── diagrama_classes_mobile.mmd            (Arquitetura Mobile Flutter v2.1 em Mermaid)
│   ├── diagrama_classes_artigo.puml           (Versão congelada de referência do artigo publicado)
│   └── diagrama_classes_completo.md           (Este guia mestre de documentação de classes)
├── componentes/
│   ├── diagrama_componentes.puml / .mmd       (Componentes e Interfaces)
├── containers/
│   ├── diagrama_containers.puml / .mmd        (C4 Model Nível 2)
│   └── README.md                              (Especificação técnica dos containers)
├── implantacao/
│   ├── diagrama_implantacao.puml / .mmd       (Topologia Física e Cluster K3s/OCI)
├── sequencia/
│   ├── sequencia_autenticacao_e_refresh.puml / .mmd
│   ├── sequencia_ciclo_vida_viagem.puml / .mmd
│   ├── sequencia_lancamento_despesa_e_upload.puml / .mmd
│   └── sequencia_sincronizacao_offline_first.puml / .mmd
└── atividades/
    ├── atividade_abertura_e_encerramento_viagem.puml
    ├── atividade_fluxo_despesas_e_comprovantes.puml
    └── atividade_motor_sincronizacao_offline.puml
```

---

## 2. Detalhamento do Diagrama de Classes de Domínio (v2.1)

### 2.1. Multi-Tenancy, Políticas Corporativas e Herança Matriz → Filial
- **`Empresa`:** Armazena dados cadastrais (`nome_empresa`, `cnpj`, `inscricao_estadual`, `email`, `endereco`, `matriz_id`), o flag `herdar_configuracoes_matriz` e o subdocumento `configuracoes` (`ConfiguracoesEmpresa`), dividido em:
  - `timezone`: fuso horário operacional padrão (`America/Porto_Velho`).
  - `rdv` (`ConfigRdv`): `dia_inicio_ciclo`, limites legais de jornada CLT (refeição, interjornada, direção contínua, intervalos curtos, máximo de dias sem folga), limites de velocidade (pista seca/molhada) e cabeçalho institucional.
  - `combustivel` (`ConfigCombustivel`): `tolerancia_bomba_reais`, `casas_decimais_valor_litro`, obrigatoriedade de número da nota e comprovante, permissão de troca de veículo, tabela `configuracoes_eixos` e `metas_gerais_por_regime`.
  - `rastreamento` (`ConfigRastreamento`): ativação do GPS, intervalo em segundos, distância mínima, precisão máxima, tolerância de desvio de KM (%), velocidade de alerta e tempo mínimo de parada.

### 2.2. Frota Estendida, Snapshots Imutáveis e Viagens com Trechos
- **`Usuario`:** Incorpora `rg`, `matricula` e `veiculos_autorizados` (`List<ObjectId>`) para operação multi-veículo controlada.
- **`Veiculo`:** Estendido com `numero_frota` (índice único parcial por empresa), `configuracao_eixos`, `quantidade_eixos`, capacidades (`capacidade_carga_m3`, `capacidade_carga_litros`, `capacidade_carga_kg`, `capacidade_arla`), `km_atual` e `ultimo_local_abastecimento`.
- **`Viagem`:** Além de origem, destino e odômetros, modela `ponto_intermediario`, `regime_carga` (`C/C`, `V/C`, `V/V`, `CITY`), `capacidade_utilizada`, `unidade_carga`, `local_km_anterior`, lista de `trechos` (`TrechoViagem` com CT-e e produto), vínculo `rota_meta_id` e `valor_adiantamento`.
- **Snapshots Imutáveis:**
  - `UsuarioSnapshot`: `{ nome, email, rg, cpf, matricula }`.
  - `VeiculoSnapshot`: `{ placa, modelo, numero_frota, configuracao_eixos, quantidade_eixos, capacidade_carga_m3, reboque }`.
  - `MetaSnapshot`: `{ meta_km_l, km_padrao, litros_meta, origem_meta, versao_tabela, codigo_eixo, regime_carga }`.

### 2.3. Mongoose Discriminators, Dados Fiscais e Auditoria na Coleção `despesas`
A coleção `despesas` utiliza Single Collection Inheritance com `discriminatorKey: "tipo"`:
1. **Schema Base (`Despesa`):** `_id` (UUID v4), `viagem_id`, `tipo`, `valor_total`, `data`, `local`, `numero_nota`, `chave_nfe` (44 dígitos indexada), `cnpj_fornecedor`, `origem_leitura` (`MANUAL`, `QR_CODE`, `OCR`), `localizacao` (`latitude`, `longitude`, `precisao`), `descricao`, `foto_anexo`, `pago_pelo_motorista`, `status_auditoria` (`pendente`, `aprovada`, `reprovada`) e subdocumento `auditoria` (`avaliado_por`, `avaliado_por_nome`, `avaliado_em`, `motivo_reprovacao`).
2. **Discriminator `ABASTECIMENTO` (`DespesaAbastecimento`):** `litros`, `valor_litro`, `tipo_combustivel` (`DIESEL_S10`, `DIESEL_S500`, `GASOLINA`, `ETANOL`, `ARLA_32`, `OUTRO`), `km_atual` e `tanque_cheio`.
3. **Discriminators `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO`, `OUTROS`:** `tipo_refeicao`, `oficina_nome`, `praca_nome` e base genérica.

### 2.4. Novas Entidades de Domínio v2.1
- **`RotaMeta` (`rotas_metas`):** Quadro oficial de rotas e metas de consumo por transportadora, contendo origem/destino/unidade produtora, `regime_carga`, `km_padrao`, `versao_tabela`, `vigencia_inicio` e `metas_por_eixo` (`MetaPorEixo`: `codigo_eixo`, `meta_km_l`, `litros_meta`).
- **`JornadaDiaria` (`jornadas_diarias`):** Apontamento diário do Diário de Bordo CLT (UUID v4, chave única `usuario_id + data_referencia`, sem plugin de data brasileira para preservar `YYYY-MM-DD` e `HH:mm`), com `tipo_dia`, `inicio_jornada`, `refeicao`, `pernoite`, sublistas `tempo_espera`, `eventos` e `ocorrencias`, além do vínculo anti-rasura `fechamento_rdv_id`.
- **`FechamentoRdv` (`fechamentos_rdv`):** Consolidação legal mensal por ciclo (`ciclo_referencia`), resumos de jornada e combustível, `snapshot_canonico_json`, `hash_sha256`, metadados de `assinatura_motorista` e `assinatura_empresa` (PNG no Garage S3 + IP + User-Agent + carimbo UTC) e controle versionado de retificações (`versao_retificacao`, `motivo_retificacao`, `historico_retificacoes`).
- **`PontoGps` (`pontos_gps`):** Série temporal de telemetria geoespacial por viagem (`latitude`, `longitude`, `precisao`, `velocidade_kmh`, `altitude`, `heading`, `capturado_em`), indexada por `{ viagem_id, capturado_em }`.
- **`AuditLog` (`audit_logs`):** Trilha de auditoria append-only (`createdAt` imutável, sem `updatedAt`) com ator (`ator_id`, `ator_nome`, `ator_role`), `acao`, `entidade`, `entidade_id`, snapshots sanitizados `antes`/`depois`, `motivo`, `ip` e `user_agent`.

---

## 3. Detalhamento da Arquitetura da API em Camadas (v2.1)

A API Node.js 22 / Express 5.2 segue o padrão **Separation of Concerns (SoC)**:

1. **Camada de Middlewares:**
   - `NoSqlSanitizeMiddleware`: Proteção OWASP A03 contra injeção de operadores NoSQL (`$gt`, `$where`, `$ne`), bytes nulos e prototype pollution (`__proto__`, `constructor`, `prototype`) em `req.body` e `req.query`.
   - `SyncPayloadLimitMiddleware`: Impõe o limite configurável por lote (padrão 100 KiB via `SYNC_PUSH_MAX_BYTES`) nas rotas `POST /sync/push` e `POST /viagens/:id/pontos-gps`, publicando o cabeçalho `X-Sync-Max-Bytes` e respondendo HTTP 413 `Payload Too Large` para disparo do fatiamento adaptativo no cliente mobile.
   - `AuthMiddleware`, `RateLimitMiddleware` e `LogRoutesMiddleware`: Autenticação JWT Bearer, RBAC, proteção contra força bruta/DoS e observabilidade HTTP.

2. **Camada de Controllers (14 Controllers):**
   - Núcleo operacional: `AuthController`, `UsuarioController`, `EmpresaController`, `VeiculoController`, `ViagemController`, `DespesaController`, `SyncController`.
   - Módulos v2.1: `AnalyticsController`, `RelatorioController`, `RotaMetaController`, `JornadaController`, `FechamentoRdvController`, `AuditController` e `RotaAuditoriaController`.
   - Todos executam validação de entrada via **Zod** e retornam payloads padronizados com `CommonResponse`.

3. **Camada de Services (17 Services):**
   - Núcleo: `AuthService`, `UsuarioService`, `EmpresaService`, `VeiculoService`, `ViagemService`, `DespesaService`, `SyncService` (push de 4 entidades e pull paginado por cursor Base64) e `UploadService` (`sharp` mozjpeg 80% + sanitização SVG com `DOMPurify`/`JSDOM`).
   - Inteligência, Compliance e Auditoria v2.1:
     - `AnalyticsService`: Dashboard analítico multi-filial e visão SaaS global.
     - `MediaMetaService`: Resolução automática de meta (`resolverMetaParaViagem`), cálculos de performance (`calcularPerformance`), ranking de eficiência (`obterMediaRanking`) e evolução mensal (`obterMediaMensalMotorista`).
     - `RotaMetaService`: Gestão do quadro de rotas/metas, importação em lote e catálogo de presets.
     - `JornadaService` e `JornadaComplianceService`: Apontamento diário com bloqueio anti-rasura e motor parametrizado de conformidade CLT (Leis 12.619/2012 e 13.103/2015).
     - `FechamentoRdvService`: Fechamento de ciclo, persistência de assinaturas PNG no S3, serialização determinística canônica SHA-256, retificação versionada e verificação criptográfica de integridade.
     - `RelatorioEnvelopeService`: Consolidação do relatório operacional de abastecimentos e viagens por ciclo ou período.
     - `AuditService`: Registro imutável e consulta paginada à trilha `AuditLog`.
     - `RotaAuditoriaService`: Ingestão em lote de pontos GPS e análise geoespacial automatizada (Haversine, filtro de teleporte, paradas, excessos de velocidade, desvios Odômetro/Meta e despesas fora da rota).

4. **Camada de Repositories (7 Repositories):**
   - `ViagemRepository`, `DespesaRepository`, `UsuarioRepository`, `EmpresaRepository`, `VeiculoRepository`, `RotaMetaRepository` e `UploadRepository` (Garage S3).

5. **Camada Cross-Cutting, Helpers e Validadores de Domínio:**
   - `ChaveNfeHelper`: Sanitização, validação Módulo 11 e extração 100% offline de chaves NF-e/NFC-e/CF-e (44 dígitos).
   - `EmpresaConfigHelper`: Defaults legais, mesclagem profunda, herança matriz → filial e cálculo de ciclos operacionais RDV.
   - `ViagemDomainValidator` e `DespesaDomainValidator`: Invariantes unificadas compartilhadas entre REST e Sync.
   - `ValidationHelper`, `AuthHelper` e `CustomError`.

---

## 4. Detalhamento da Arquitetura Mobile Flutter (v2.1)

O aplicativo móvel adota **MVVM + Provider** e arquitetura **Offline-First** com isolamento de banco local por motorista:

1. **Camada de Persistência Local (Isar Database - 5 Coleções):**
   - `LocalDatabase`: Abre instância Isar isolada por usuário (`openForUser(userId)` → `user_<id>`) registrando `ViagemCollection`, `DespesaCollection`, `RotaMetaCollection`, `JornadaDiariaCollection` e `PontoGpsCollection`.
   - `ViagemCollection` e `DespesaCollection`: Estendidas com campos de trechos, meta de consumo, adiantamento, chave NF-e, CNPJ do fornecedor, `origemLeitura`, coordenadas GPS, `tanqueCheio`, `pagoPeloMotorista`, `statusAuditoria` e `motivoErroValidacao`.
   - `RotaMetaCollection`: Cache offline do quadro oficial de rotas/metas com método `obterMetaParaEixo(codigoEixo)`.
   - `JornadaDiariaCollection`: Diário de bordo diário offline com sublistas JSON de espera, eventos e ocorrências e vínculo `fechamentoRdvId`.
   - `PontoGpsCollection`: Fila local de coordenadas GPS indexada por `viagemId`, `capturadoEm` e `statusSincronizacao`.

2. **Camada de Rede (`DioClient`):**
   - `DioClient`, `AuthInterceptor` (`QueuedInterceptor` com `_tokenDio` isolado e `sessionExpiredNotifier`) e `TimeLoggingInterceptor`.

3. **Camada de Serviços, Sincronização Adaptativa, GPS e Leitura Fiscal:**
   - `SyncService` + `SyncBatchHelper`: Envia pendências das 4 entidades (`viagens`, `despesas`, `jornadas`, `pontos_gps`) respeitando orçamento de **90 KiB por lote** (`chunkByByteBudget`), reagindo automaticamente a **HTTP 413** com subdivisão recursiva e ajuste por `X-Sync-Max-Bytes` (`sendAdaptiveChunks`), seguido de upload desacoplado de comprovantes e **Pull Sync paginado por cursor**.
   - `BackgroundLocationService` + `RastreamentoPolicy`: Captura de telemetria GPS em segundo plano (Android Foreground Service / iOS Background Location) vinculada à viagem ativa, com filtro Haversine de deslocamento, intervalo e precisão máxima.
   - `CupomFiscalParser` + `CupomOcrService`: Decodificação determinística 100% offline de QR Code NFC-e/SAT, código de barras DANFE 44 dígitos (Módulo 11) e OCR on-device via Google ML Kit (`TextRecognitionScript.latin`).
   - `JornadaHelper`: Validação/normalização de horários `HH:mm`, cálculo de intervalos com virada de meia-noite e apuração de ciclo RDV.
   - `StorageCleanerService`, `AuthService` e `EstadoCidadeService`.

4. **Camada de Apresentação, ViewModels e Widgets Especializados:**
   - ViewModels: `AuthViewModel` (cache de `companyConfig`, `availableVehicles` e flags de política da empresa), `HomeViewModel`, `DespesaViewModel` (com `MetricasConsumoViagem` separando combustível e Arla 32) e `ThemeProvider`.
   - Widgets v2.1:
     - `CupomQrScannerModal`: Scanner ao vivo de QR Code/DANFE integrado ao `CupomFiscalParser`.
     - `SignaturePadWidget` & `SignaturePadController`: Canvas de assinatura digital manuscrita com exportação PNG (`exportPngBytes`) para fechamento de RDV.
     - `ViagemMetaPerformanceCard`: Comparativo em tempo real de meta esperada vs média real (km/L, índice %, saldo em litros e R$).
     - `ViagemAcertoCard`: Cálculo transparente de adiantamento, despesas pagas pelo motorista (desconsiderando reprovadas) e saldo a receber ou devolver.

---

## 5. Guia de Conversão dos Diagramas para SVG

### 5.1. Conversão dos Arquivos PlantUML (`.puml`) para SVG

- **Via CLI Oficial PlantUML:**
  ```powershell
  java -jar plantuml.jar -tsvg documentacao/diagramas/classe/diagrama_classes_dominio.puml
  java -jar plantuml.jar -tsvg documentacao/diagramas/classe/diagrama_classes_arquitetura.puml
  java -jar plantuml.jar -tsvg documentacao/diagramas/classe/diagrama_classes_mobile.puml
  ```
- **Via VS Code Extension (`PlantUML`):** Abra o arquivo `.puml`, pressione `Alt + D` e selecione **Export Current Diagram > SVG**.

### 5.2. Conversão dos Arquivos Mermaid (`.mmd`) para SVG

- **Via CLI Oficial Mermaid (`@mermaid-js/mermaid-cli`):**
  ```powershell
  npx @mermaid-js/mermaid-cli -i documentacao/diagramas/classe/diagrama_classes_dominio.mmd -o documentacao/diagramas/classe/diagrama_classes_dominio.svg
  npx @mermaid-js/mermaid-cli -i documentacao/diagramas/classe/diagrama_classes_arquitetura.mmd -o documentacao/diagramas/classe/diagrama_classes_arquitetura.svg
  npx @mermaid-js/mermaid-cli -i documentacao/diagramas/classe/diagrama_classes_mobile.mmd -o documentacao/diagramas/classe/diagrama_classes_mobile.svg
  ```
- **Via Mermaid Live Editor:** Acesse [mermaid.live](https://mermaid.live), cole o conteúdo do `.mmd` e clique em **Actions > Download SVG**.
