# Especificação Detalhada de Casos de Uso - Sistema RotaRDV (v2.1)

Documento formal de Engenharia de Software para o ecossistema **RotaRDV** (`tcc-despesas-api`, `tcc-despesas-mobile` e `tcc-despesas-painel`), contemplando os 20 casos de uso da versão **v2.1**, fluxos funcionais, catálogo completo de 34 regras de negócio normativas, fluxos alternativos e fluxos de exceção.

---

## Matriz de Rastreabilidade de Casos de Uso

| ID | Nome do Caso de Uso | Atores Primários | Complexidade |
| :--- | :--- | :--- | :--- |
| **UC-01** | Autenticar Usuário e Gerenciar Sessão JWT | Motorista, Gestor, Admin, SuperAdmin | Alta |
| **UC-02** | Registrar Conta de Usuário e Ativação por E-mail | Visitante / Usuário | Média |
| **UC-03** | Recuperar Senha com Token Temporário | Usuário Cadastrado | Média |
| **UC-04** | Iniciar Viagem Rodoviária, Trechos e Gerar Snapshots/Meta | Motorista | Alta |
| **UC-05** | Lançar Despesa Especializada com Discriminators | Motorista | Alta |
| **UC-06** | Anexar Comprovante Fiscal e Otimizar Mídia | Motorista | Média |
| **UC-07** | Sincronizar em Lotes Adaptativos (HTTP 413) e Pull Paginado | Motorista (Mobile Engine) | Muito Alta |
| **UC-08** | Encerrar Viagem e Calcular Resumo Financeiro, Meta e Acerto | Motorista | Alta |
| **UC-09** | Gerenciar Transportadoras e Multi-Tenancy (Matriz/Filiais) | SuperAdmin, Admin | Alta |
| **UC-10** | Gerenciar Frota, Eixos, Capacidades e Alocação de Condutores | Gestor, Admin | Alta |
| **UC-11** | Consultar Dashboards Analíticos e Relatório Envelope | Gestor, Admin, SuperAdmin | Alta |
| **UC-12** | Excluir Fotos Locais Antigas de Comprovantes (Storage Cleaner) | Sistema Mobile Background | Baixa |
| **UC-13** | Configurar Políticas Corporativas da Empresa | Admin, Gestor, SuperAdmin | Alta |
| **UC-14** | Gerenciar Quadro de Rotas e Metas de Consumo | Admin, Gestor, SuperAdmin | Alta |
| **UC-15** | Consultar Ranking de Eficiência e Média Mensal | Gestor, Admin, SuperAdmin, Motorista | Alta |
| **UC-16** | Apontar Diário de Bordo CLT e Assinar RDV Digitalmente (SHA-256) | Motorista, Gestor, Admin | Muito Alta |
| **UC-17** | Retificar e Verificar Integridade Criptográfica do RDV | Admin, SuperAdmin, Gestor, Motorista | Alta |
| **UC-18** | Ler Cupom Fiscal por QR Code e OCR On-Device | Motorista | Alta |
| **UC-19** | Rastrear e Auditar Rota por GPS (Mapa Leaflet) | Motorista (Background), Gestor, Admin, SuperAdmin | Muito Alta |
| **UC-20** | Aprovar/Reprovar Despesas e Consultar Trilha de Auditoria | Gestor, Admin, SuperAdmin | Alta |

---

## Catálogo de Regras de Negócio (RN)

- **RN-01 (RBAC Hierárquico):** Perfis de acesso:
  - `superAdmin`: Acesso global ilimitado; cadastra empresas, ativa/inativa tenants e consulta visão SaaS.
  - `admin`: Administrador master da transportadora associada e de suas filiais coligadas; autorizado a retificar RDVs fechados.
  - `gestor`: Gerencia veículos, rotas/metas, viagens, auditoria de despesas/rotas, contrassinatura de RDV e motoristas do seu `empresa_id`.
  - `motorista`: Opera exclusivamente suas próprias viagens, despesas, diário de bordo, telemetria GPS e assinatura de RDV via Mobile.
- **RN-02 (Vida Útil de Tokens JWT):** Access Token expira em 30 minutos; Refresh Token expira em 30 dias. Token de verificação de conta tem validade de 24 horas; Token de recuperação de senha tem validade de 1 hora.
- **RN-03 (Unicidade de Viagem Ativa por Condutor):** Um motorista não pode iniciar uma nova viagem se já possuir uma com status `em_andamento`.
- **RN-04 (Exclusividade de Veículo em Trânsito):** Um veículo não pode ser alocado em uma nova viagem se já estiver associado a outra viagem com status `em_andamento`.
- **RN-05 (Integridade do Odômetro Inicial):** O odômetro inicial (`km_inicial`) da nova viagem deve ser estritamente maior ou igual ao último odômetro registrado para o veículo (`ultimaKmDoVeiculo`).
- **RN-06 (Imutabilidade de Snapshots Estendidos):** Ao abrir uma viagem, o sistema congela `usuario_snapshot` (`nome`, `email`, `rg`, `cpf`, `matricula`), `veiculo_snapshot` (`placa`, `modelo`, `numero_frota`, `configuracao_eixos`, `quantidade_eixos`, `capacidade_carga_m3`, `reboque`) e `meta_snapshot` (`meta_km_l`, `km_padrao`, `litros_meta`, `origem_meta`, `versao_tabela`, `codigo_eixo`, `regime_carga`) para preservar integridade histórica.
- **RN-07 (Consistência Cronológica de Despesas):** A data de realização da despesa (`data`) não pode ser anterior à data de início da viagem (`viagem.data_inicio`, com tolerância de 60 segundos para concorrência) nem estar no futuro (tolerância de 10 minutos).
- **RN-08 (Despesas Apenas em Viagens Válidas):** Não é permitido lançar ou sincronizar despesas em viagens com status `cancelada`; via REST, novos lançamentos exigem viagem `em_andamento`.
- **RN-09 (Odômetro Mínimo e Monotônico em Abastecimentos):** Para `ABASTECIMENTO`, o `km_atual` deve ser maior ou igual ao `km_inicial` da viagem, menor ou igual ao `km_final` (se encerrada) e não regressivo em relação ao abastecimento anterior da mesma viagem.
- **RN-10 (Integridade do Odômetro Final):** Ao encerrar a viagem, `km_final` é obrigatório e deve ser maior ou igual (estritamente maior no encerramento padrão) ao `km_inicial`.
- **RN-11 (Auditoria Financeira Dinâmica):** O Resumo Financeiro da viagem (`total_despesas`, `total_abastecimento`, `litros_combustivel`, `consumo_medio_kml`, `custo_medio_km`, `saldo_acerto`) é calculado sob demanda via MongoDB Aggregation Pipeline (`$aggregate`).
- **RN-12 (Isolamento Multi-Tenant em Camadas):** Consultas de leitura e escrita executadas por `gestor` ou `admin` têm escopo estritamente resolvido por `ValidationHelper.resolverEmpresasEscopo` (própria empresa ou matriz + filiais para `admin`), impedindo vazamento cross-tenant.
- **RN-13 (Validação Universal de CNPJ):** O CNPJ da transportadora é validado pelo algoritmo clássico de 14 dígitos numéricos e pelo formato alfanumérico da Instrução Normativa RFB nº 2.229/2024.
- **RN-14 (Integridade Referencial na Exclusão de Empresas):** Uma empresa só pode ser excluída pelo `superAdmin` se não houver motoristas (`contarMotoristas === 0`) nem veículos (`contarVeiculos === 0`) vinculados.
- **RN-15 (Autonomia Offline com UUIDs v4):** O aplicativo móvel gera UUID v4 localmente no IsarDB (com instância isolada por `user_<id>`) para viagens, despesas, jornadas diárias e pontos GPS, sem necessidade de round-trip prévio.
- **RN-16 (Sincronização em Lote Desordenada):** O Push Sync utiliza `bulkWrite({ ordered: false })` no MongoDB, garantindo que falhas de domínio em um registro isolado sejam reportadas em `rejeitados` sem abortar os demais itens válidos do lote.
- **RN-17 (Preservação dos Campos Especializados em Sync):** O `bulkWrite` de despesas opera sobre a collection nativa do Mongoose (`Despesa.collection.bulkWrite`) para preservar todos os atributos específicos dos Discriminators (`litros`, `valor_litro`, `km_atual`, `tanque_cheio`, `oficina_nome`, `praca_nome`, `tipo_refeicao`).
- **RN-18 (Upload Desacoplado de Comprovantes):** O envio binário de fotos é desacoplado do JSON de sincronização, com fila própria, retentativas e auto-recuperação determinística por UUID (`resolverOuRecuperarFotoLocal`).
- **RN-19 (Otimização e Sanitização de Mídia):** Toda imagem rasterizada é convertida via `sharp` para `mozjpeg` (qualidade 80%, máx. 1920px). Arquivos SVG são sanitizados contra XSS via `DOMPurify` + `JSDOM`. Uploads são limitados a 50 MB usando arquivos temporários em disco (prevenção de OOM DoS).
- **RN-20 (Exclusão Automática de Fotos Locais):** Fotos de comprovantes sincronizadas há mais de 15 dias com URL remota válida no Garage S3 são expurgadas do armazenamento local pelo `StorageCleanerService`.
- **RN-21 (Imutabilidade de Abertura de Viagens para Motoristas):** Em `PATCH /viagens/:id` e `POST /sync/push`, o motorista só pode atualizar campos de fechamento e evolução operacional (`status`, `km_final`, `data_fim`, `descricao`, `trechos`). Dados de abertura e snapshots são imutáveis para o condutor; viagens já concluídas ou canceladas não podem ser reabertas pelo motorista.
- **RN-22 (Dimensionamento de Carga HTTP e Limite Adaptativo de Sync):** O parser Express aceita corpo JSON até 1 MB (`express.json({ limit: '1mb' })`), enquanto o middleware `SyncPayloadLimitMiddleware` aplica teto configurável por lote de 100 KiB (`SYNC_PUSH_MAX_BYTES`) nos endpoints `/sync/push` e `/viagens/:id/pontos-gps`, expondo o header `X-Sync-Max-Bytes` e respondendo HTTP 413 `Payload Too Large` quando excedido.
- **RN-23 (Herança de Configurações Matriz → Filial):** `EmpresaConfigHelper.resolverConfiguracoesEmpresa` aplica mesclagem profunda sobre os defaults legais (Lei 13.103/2015); quando `herdar_configuracoes_matriz === true` em uma filial, as políticas efetivas de `rdv`, `combustivel`, `rastreamento` e `timezone` são herdadas dinamicamente da matriz.
- **RN-24 (Resolução Automática de Meta de Consumo):** `MediaMetaService.resolverMetaParaViagem` busca a meta aplicável priorizando `rota_meta_id` explícita, depois correspondência ativa no quadro `RotaMeta` (origem, destino, unidade produtora, regime de carga e `codigo_eixo` da filial ou matriz) e, em último caso, fallback em `Empresa.configuracoes.combustivel.metas_gerais_por_regime`.
- **RN-25 (Ciclo Operacional RDV e Conformidade CLT):** O ciclo mensal RDV (`YYYY-MM`) é delimitado pelo `dia_inicio_ciclo` da transportadora (padrão dia 21). `JornadaComplianceService` audita automaticamente refeição mínima, interjornada (11h / 660 min), direção contínua (5h30 / 330 min), pausa curta (15 min a cada 2h), intervalo de direção (30 min) e máximo de dias consecutivos sem folga (7 dias).
- **RN-26 (Bloqueio Anti-Rasura e Selo Criptográfico SHA-256 no RDV):** Uma vez assinado pelo motorista (`assinado_motorista`) ou contrassinado pela empresa (`fechado`), o ciclo RDV bloqueia qualquer criação, edição ou exclusão nas `JornadaDiaria` vinculadas (HTTP 409 Conflict). O fechamento congela o payload canônico determinístico (`ROTARDV_RDV_LEGAL_V1`) e persiste seu `hash_sha256` verificável a qualquer momento.
- **RN-27 (Retificação Formal Versionada do RDV):** Apenas `admin` ou `superAdmin` podem abrir retificação de um RDV `assinado_motorista` ou `fechado`, mediante `motivo_retificacao` obrigatório; o sistema incrementa `versao_retificacao`, grava `hash_anterior` em `historico_retificacoes`, transita o status para `retificado` e registra `AuditLog`.
- **RN-28 (Validação Offline e Unicidade de Chave NF-e/NFC-e):** Chaves de acesso fiscais de 44 dígitos (modelos 55, 59 e 65) lidas via QR Code ou OCR têm UF IBGE, mês, modelo e dígito verificador validados pelo Módulo 11 (`CupomFiscalParser` no mobile e `ChaveNfeHelper` na API). A API bloqueia cadastro duplicado da mesma `chave_nfe` na transportadora.
- **RN-29 (Auditoria de Despesas e Cálculo de Acerto/Reembolso):** Toda despesa inicia com `status_auditoria: 'pendente'`. Gestores/admins podem aprovar ou reprovar (exigindo `motivo_reprovacao` quando `reprovada`). No acerto da viagem (`ViagemAcertoCard` e resumo da API), o saldo de reembolso considera exclusivamente despesas marcadas com `pago_pelo_motorista === true` e `status_auditoria !== 'reprovada'` contra `valor_adiantamento`.
- **RN-30 (Consistência de Bomba, Tanque e Políticas de Abastecimento):** `DespesaDomainValidator` valida capacidade do tanque/reservatório de Arla 32, compatibilidade do tipo de combustível com o veículo, diferença entre `valor_total` e `litros * valor_litro` dentro de `tolerancia_bomba_reais`, além de exigir `numero_nota` e `foto_anexo` quando habilitados nas políticas da empresa.
- **RN-31 (Rastreamento GPS Vinculado à Viagem Ativa e Detecção de Anomalias):** `BackgroundLocationService` captura telemetria somente durante viagem `em_andamento` quando `rastreamento.ativo === true`, filtrando por precisão máxima, intervalo e deslocamento mínimo. `RotaAuditoriaService` descarta saltos anômalos ("teleporte" > 180 km/h), calcula distância via Haversine e emite alertas de divergência Odômetro x GPS, desvio de KM vs Meta, excesso de velocidade, paradas prolongadas e despesas geolocalizadas fora da rota.
- **RN-32 (Fatiamento Adaptativo HTTP 413 e Pull Paginado por Cursor):** No push offline, `SyncBatchHelper` empacota lotes de até 90 KiB e, caso receba HTTP 413, divide o lote recursivamente ao meio ajustando o orçamento para 90% de `X-Sync-Max-Bytes`. No pull, `GET /sync/pull` pagina `viagens`, `despesas` e `jornadas` via `cursor` Base64 e `limit`, além de entregar catálogo de `rotas_metas`, `veiculos_disponiveis` e `configuracoes_empresa`.
- **RN-33 (Trilha de Auditoria Imutável e Proteção OWASP A03):** Ações críticas (auditoria de despesas, alterações de políticas, rotas/metas, fechamento/retificação de RDV) são registradas em `AuditLog` (append-only, somente `createdAt`) com snapshots `antes`/`depois` sanitizados (sem senhas/tokens), IP e User-Agent. `NoSqlSanitizeMiddleware` remove recursivamente operadores `$`, bytes nulos e chaves de prototype pollution de `req.body` e `req.query`.
- **RN-34 (Média de Consumo por Tanque Cheio e Relatório Envelope):** O cálculo de eficiência de combustível separa Arla 32 do combustível motriz e considera sinalização de `tanque_cheio`. `RelatorioEnvelopeService` agrega automaticamente viagens, trechos e abastecimentos por ciclo operacional ou período customizado em `GET /relatorios/envelope`.

---

## Especificações Detalhadas dos Casos de Uso

---

### UC-01: Autenticar Usuário e Gerenciar Sessão JWT
- **Atores:** Motorista, Gestor, Administrador da Empresa, SuperAdmin.
- **Pré-condições:** Usuário cadastrado no banco de dados e conta ativada (`email_verificado: true` ou login federado Google).
- **Fluxo Principal (Autenticação Local):**
  1. O usuário informa e-mail e senha (`POST /login`).
  2. O controller valida o payload via `LoginSchema` do Zod e o middleware `NoSqlSanitizeMiddleware` higieniza operadores NoSQL.
  3. O `AuthService` localiza o usuário pelo e-mail com projeção do campo `+senha` e valida `status === 'ativo'` e `email_verificado === true`.
  4. Compara a senha via `bcrypt.compare` e emite o par `accessToken` (30 min) e `refreshToken` (30 dias), persistindo o refresh token no documento do usuário.
  5. Retorna HTTP 200 com tokens, perfil, `empresa_id`, configurações efetivas da empresa e veículo vinculado.
- **Fluxo Alternativo 1A (Google OAuth):** `POST /google` valida `idToken` via `google-auth-library` (`OAuth2Client`) e provisiona/autentica o usuário com `email_verificado: true`.
- **Fluxo Alternativo 1B (Refresh Transparente):** Ao receber HTTP 401/498, o `AuthInterceptor` (`QueuedInterceptor`) do app pausa requisições concorrentes e chama `POST /refresh` com instância isolada `_tokenDio`, preservando os dados locais caso a sessão expire (`sessionExpiredNotifier`).
- **Fluxos de Exceção:**
  - **FE-01.1:** Credenciais inválidas → HTTP 401.
  - **FE-01.2:** Conta inativa ou e-mail pendente → HTTP 403.
  - **FE-01.3:** Refresh token revogado/expirado → HTTP 401.

---

### UC-02: Registrar Conta de Usuário e Ativação por E-mail
- **Atores:** Visitante / Usuário; Hermes Mailer (SMTP).
- **Pré-condições:** E-mail e CNPJ/CPF ainda não cadastrados.
- **Fluxo Principal:**
  1. Usuário solicita cadastro individual (`POST /registro`) ou onboarding corporativo (`POST /signup`, criando simultaneamente Empresa + Administrador Master).
  2. API gera token temporário de verificação (24h) e dispara e-mail assíncrono via `HermesClient`.
  3. Usuário acessa o link de confirmação (`GET /confirmar-email/:token`), ativando `email_verificado: true`.
- **Fluxo de Exceção:** Token expirado ou inválido → HTTP 400.

---

### UC-03: Recuperar Senha com Token Temporário
- **Atores:** Usuário Cadastrado; Hermes Mailer (SMTP).
- **Fluxo Principal:**
  1. Usuário solicita recuperação (`POST /recuperar-senha`), gerando código com validade de 1 hora enviado por e-mail.
  2. Usuário informa código e nova senha (`POST /redefinir-senha`), redefinindo o hash `bcrypt` e revogando sessões antigas.

---

### UC-04: Iniciar Viagem Rodoviária, Trechos e Gerar Snapshots/Meta
- **Atores:** Motorista Rodoviário.
- **Pré-condições:** Motorista autenticado, sem viagem `em_andamento`, veículo ativo e autorizado.
- **Fluxo Principal:**
  1. O motorista inicia nova viagem informando origem, destino, ponto intermediário opcional, regime de carga (`C/C`, `V/C`, `V/V`, `CITY`), capacidade utilizada, `valor_adiantamento`, `km_inicial`, eventual seleção de rota oficial (`rota_meta_id`) e lista inicial de `trechos`.
  2. Caso `permitir_motorista_trocar_veiculo` esteja ativo na empresa, pode escolher entre os veículos autorizados (`veiculos_autorizados` / frota da empresa).
  3. O app persiste a viagem no IsarDB (`ViagemCollection`, UUID v4) com `status: 'em_andamento'` e inicia o rastreamento GPS em segundo plano (`BackgroundLocationService`) se habilitado pela política da empresa.
  4. Na API (`POST /viagens` ou `/sync/push`), `ViagemService` valida ausência de viagem ativa do condutor e do veículo, verifica `km_inicial >= ultimaKmDoVeiculo` (`ViagemDomainValidator`), resolve a meta via `MediaMetaService.resolverMetaParaViagem` e congela `usuario_snapshot`, `veiculo_snapshot` e `meta_snapshot`.
  5. Retorna HTTP 201 Created com a viagem e meta resolvida.
- **Fluxos de Exceção:**
  - **FE-04.1:** Motorista já possui viagem ativa → HTTP 409.
  - **FE-04.2:** Veículo já em trânsito → HTTP 409.
  - **FE-04.3:** Odômetro inicial retrocedido → HTTP 400.

---

### UC-05: Lançar Despesa Especializada com Discriminators
- **Atores:** Motorista Rodoviário.
- **Pré-condições:** Viagem ativa (`em_andamento`).
- **Fluxo Principal:**
  1. O motorista escolhe a categoria (`ABASTECIMENTO`, `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO`, `OUTROS`), preenche valor, data, local, número da nota, descrição, flag `pago_pelo_motorista` e campos especializados (em `ABASTECIMENTO`: `litros`, `valor_litro`, `tipo_combustivel`, `km_atual`, `tanque_cheio`).
  2. Opcionalmente aciona `UC-18` (QR Code/OCR) para preenchimento automático de `chave_nfe`, `cnpj_fornecedor`, `numero_nota`, `valor_total` e `litros` e `UC-06` para anexar foto.
  3. O app captura automaticamente a coordenada GPS atual (`localizacao: { latitude, longitude, precisao }`) quando disponível e persiste no IsarDB (`DespesaCollection`).
  4. A API (`POST /despesas` ou `/sync/push`) aplica `DespesaDomainValidator` com as políticas da empresa (`tolerancia_bomba_reais`, `exigir_numero_nota_abastecimento`, `exigir_comprovante_abastecimento`), valida `chave_nfe` via `ChaveNfeHelper` (Módulo 11 e anti-duplicidade), instancia o Discriminator Mongoose e salva com `status_auditoria: 'pendente'`.
  5. Em abastecimentos, atualiza `veiculo.ultimo_local_abastecimento` e `veiculo.km_atual`.
- **Fluxos de Exceção:**
  - **FE-05.1:** Viagem encerrada/cancelada → HTTP 400.
  - **FE-05.2:** Inconsistência de bomba (`|valor_total - litros * valor_litro| > tolerancia`) ou litros acima da capacidade do tanque/Arla → HTTP 400.
  - **FE-05.3:** Chave NF-e inválida ou duplicada na transportadora → HTTP 400 / HTTP 409.

---

### UC-06: Anexar Comprovante Fiscal e Otimizar Mídia
- **Atores:** Motorista Rodoviário; Garage S3 Storage.
- **Pré-condições:** Despesa registrada local ou remotamente.
- **Fluxo Principal:**
  1. O motorista captura foto da nota ou seleciona imagem da galeria (salva localmente em `/comprovantes/comprovante_{uuid}.jpg`).
  2. Envia `POST /despesas/:id/foto` via `multipart/form-data`.
  3. O `UploadService` valida extensão (`.jpg`, `.jpeg`, `.png`, `.svg`), MIME real e limite de 50 MB; otimiza imagens raster com `sharp` (`mozjpeg` 80%, máx. 1920px) ou sanitiza SVG com `DOMPurify + JSDOM`.
  4. Persiste no Garage S3 e grava a URL em `despesa.foto_anexo`.
- **Fluxo Alternativo 6A:** `DELETE /despesas/:id/foto` limpa `foto_anexo` e executa `deleteImagemComRetry` no Garage S3 com backoff exponencial.

---

### UC-07: Sincronizar em Lotes Adaptativos (HTTP 413) e Pull Paginado
- **Atores:** Motorista (Motor Mobile `SyncService` + `SyncBatchHelper`).
- **Pré-condições:** Conectividade restabelecida ou acionamento manual/periódico.
- **Fluxo Principal:**
  1. `ConnectivityListener` detecta rede ativa, aguarda 1 segundo e inicia `SyncService.syncAll(maxRetries: 3)`.
  2. **Fase Push em Lotes Adaptativos:**
     - Coleta pendências do IsarDB em todas as coleções mutáveis: `viagens`, `despesas`, `jornadas` (`JornadaDiariaCollection`) e `pontos_gps` (`PontoGpsCollection`).
     - `SyncBatchHelper.chunkByByteBudget` fatia cada entidade em lotes de até **90 KiB** (margem segura abaixo do teto padrão de 100 KiB do servidor).
     - Envia cada lote para `POST /sync/push`. O `SyncPayloadLimitMiddleware` valida o tamanho e injeta o header `X-Sync-Max-Bytes`.
     - **Recuperação automática HTTP 413:** Caso o servidor responda HTTP 413 `Payload Too Large`, `SyncBatchHelper.sendAdaptiveChunks` ajusta o orçamento para 90% de `X-Sync-Max-Bytes` e subdivide recursivamente o lote pela metade até concluir o envio; registros unitários acima do teto são isolados em `erro_validacao` sem travar a fila.
     - Na API, `SyncService.pushSync` aplica validadores de domínio, bloqueio anti-rasura de RDV fechado e `bulkWrite({ ordered: false })`, retornando contadores e array `rejeitados`.
     - O app efetua commit imediato no IsarDB por lote aceito (`sincronizado`, remoção física de `is_deleted` ou marcação `erro_validacao` com `motivoErroValidacao`).
  3. **Fase Upload Desacoplado de Comprovantes:** Itera despesas com foto pendente usando `resolverOuRecuperarFotoLocal` e envia via `POST /despesas/:id/foto`.
  4. **Fase Pull Incremental Paginado:**
     - Solicita `GET /sync/pull?updatedAfter={timestamp}&limit={N}&cursor={cursor}` em loop enquanto `hasMore === true`.
     - A API pagina atomicamente `viagens`, `despesas` e `jornadas` via cursor opaco Base64, retornando também o veículo padrão, `veiculos_disponiveis`, `configuracoes_empresa` e o catálogo de `rotas_metas` (`RotaMetaCollection`).
     - O app atualiza o IsarDB e persiste o novo `last_sync_timestamp`.
  5. Aciona `UC-12` (`StorageCleanerService`) ao término bem-sucedido.
- **Fluxos de Exceção:**
  - **FE-07.1:** Queda intermitente de rede → até 3 retentativas com backoff; dados permanecem íntegros no IsarDB.
  - **FE-07.2:** Sessão expirada durante sync → `AuthInterceptor` dispara `sessionExpiredNotifier`, preservando dados locais para reautenticação.

---

### UC-08: Encerrar Viagem e Calcular Resumo Financeiro, Meta e Acerto
- **Atores:** Motorista Rodoviário.
- **Pré-condições:** Viagem em andamento pertencente ao motorista.
- **Fluxo Principal:**
  1. O motorista informa `km_final` e observações finais no app (`EncerrarViagemPage`).
  2. O app atualiza a viagem para `concluída`, encerra o rastreamento GPS (`BackgroundLocationService.stopTracking()`) e envia `PATCH /viagens/:id` (ou enfileira no Sync).
  3. `ViagemService` valida `km_final >= km_inicial`, atualiza `veiculo.km_atual` e calcula via `$aggregate`: distância percorrida, total de despesas por categoria, litros de combustível (separando Arla 32), consumo médio real (`km/L`), performance contra `meta_snapshot` (`indice_pct`, `saldo_litros`, `saldo_reais`) e saldo de acerto financeiro (`pago_pelo_motorista` aprovado/pendente menos `valor_adiantamento`).
  4. O app renderiza os indicadores no `ViagemMetaPerformanceCard` e no `ViagemAcertoCard`.
- **Fluxo de Exceção:** `km_final < km_inicial` → HTTP 400.

---

### UC-09: Gerenciar Transportadoras e Multi-Tenancy (Matriz/Filiais)
- **Atores:** Super Administrador, Administrador da Empresa.
- **Fluxo Principal:**
  1. `superAdmin` cadastra transportadoras (`POST /empresas`), altera status (`PATCH /empresas/:id/status`) e remove tenants sem vínculos (`DELETE /empresas/:id`).
  2. `admin` gerencia matriz e cadastra filiais coligadas (`POST /empresas/filial` com `matriz_id`).
  3. `EmpresaService` valida CNPJ (clássico e IN RFB 2.229/2024), unicidade de e-mail e integridade referencial na exclusão.

---

### UC-10: Gerenciar Frota, Eixos, Capacidades e Alocação de Condutores
- **Atores:** Gestor de Frota, Administrador da Empresa.
- **Fluxo Principal:**
  1. Cadastra e atualiza veículos (`POST/PATCH /veiculos`) com placa, modelo, `numero_frota` (único por empresa), `configuracao_eixos` (ex.: `7_EIXOS`, `9_EIXOS`), `quantidade_eixos`, `capacidade_carga_m3` / litros / kg, `capacidade_tanque`, `capacidade_arla`, `combustivel_preferencial` e conjunto de `reboque`.
  2. Aloca veículo padrão (`veiculo_id`) e lista de `veiculos_autorizados` ao motorista da mesma transportadora.

---

### UC-11: Consultar Dashboards Analíticos e Relatório Envelope
- **Atores:** Gestor de Frota, Administrador da Empresa, Super Administrador.
- **Fluxo Principal:**
  1. **Dashboards Analíticos:** Consulta `GET /analytics/dashboard` (com suporte a `incluir_filiais`, período, veículo e motorista) ou `GET /analytics/saas` (exclusivo `superAdmin`), consolidando KPIs de custos, consumo, viagens ativas/concluídas e distribuição por categoria.
  2. **Relatório Envelope Operacional:** Solicita `GET /relatorios/envelope` filtrando por `ciclo` (`YYYY-MM`) ou intervalo de datas, motorista, veículo e empresa.
  3. `RelatorioEnvelopeService` resolve o ciclo conforme `dia_inicio_ciclo` da transportadora e agrega automaticamente o quadro de abastecimentos (frente) e viagens/trechos realizados (verso) para impressão ou exportação no Painel Web.

---

### UC-12: Excluir Fotos Locais Antigas de Comprovantes (Storage Cleaner)
- **Atores:** Sistema Mobile Background (`StorageCleanerService`).
- **Fluxo Principal:** Após `syncAll()` bem-sucedido, varre `/comprovantes/` e remove arquivos físicos cujas despesas no IsarDB possuam `statusSincronizacao == 'sincronizado'`, `fotoAnexoUrl` válida no Garage S3 e idade superior a 15 dias.

---

### UC-13: Configurar Políticas Corporativas da Empresa
- **Atores:** Administrador da Empresa, Gestor de Frota, Super Administrador.
- **Pré-condições:** Usuário autenticado com permissão sobre a empresa alvo.
- **Fluxo Principal:**
  1. O gestor/admin acessa as configurações da empresa no Painel Web (`GET /empresas/:id/configuracoes`).
  2. Define ou ajusta os blocos de `Empresa.configuracoes`:
     - `timezone`: fuso horário operacional (padrão `America/Porto_Velho`).
     - `rdv`: `dia_inicio_ciclo` (1..28), tempos mínimos/máximos CLT (refeição, interjornada, direção contínua, pausas curtas, dias sem folga), limites de velocidade pista seca/molhada e metadados de cabeçalho (`setor_emissor`, `revisao_documento`, `telefone_emergencia`).
     - `combustivel`: `tolerancia_bomba_reais`, `casas_decimais_valor_litro`, flags `exigir_numero_nota_abastecimento`, `exigir_comprovante_abastecimento`, `permitir_motorista_trocar_veiculo`, tabela `configuracoes_eixos` e `metas_gerais_por_regime`.
     - `rastreamento`: `ativo`, `intervalo_segundos`, `distancia_minima_metros`, `precisao_maxima_metros`, `tolerancia_desvio_km_percentual`, `velocidade_alerta_kmh`, `tempo_minimo_parada_minutos`.
  3. Para filiais, pode ativar `herdar_configuracoes_matriz: true` para espelhar automaticamente as políticas da matriz (`EmpresaConfigHelper`).
  4. Envia `PATCH /empresas/:id`. O `EmpresaService` persiste as políticas, grava entrada em `AuditLog` e propaga as novas regras no próximo `pullSync` do mobile.
- **Pós-condições:** Políticas ativas imediatamente para validações REST, motor CLT, auditoria GPS e app móvel.

---

### UC-14: Gerenciar Quadro de Rotas e Metas de Consumo
- **Atores:** Administrador da Empresa, Gestor de Frota, Super Administrador.
- **Pré-condições:** Empresa cadastrada e configurações de eixos definidas.
- **Fluxo Principal:**
  1. O gestor cadastra uma rota padrão (`POST /rotas-metas`) informando origem (cidade/UF/local), unidade produtora, destino (cidade/UF/local), `regime_carga` (`C/C`, `V/C`, `V/V`, `CITY`), `km_padrao`, `versao_tabela`, `vigencia_inicio` e array `metas_por_eixo` (`codigo_eixo`, `meta_km_l`).
  2. `RotaMetaService` calcula automaticamente `litros_meta = km_padrao / meta_km_l` quando omitido, persiste em `rotas_metas` e registra `AuditLog`.
  3. As rotas ativas ficam disponíveis no pull do app móvel (`RotaMetaCollection`) e na resolução automática de `meta_snapshot` ao iniciar viagens.
- **Fluxo Alternativo 14A (Importação em Lote / Presets):** Gestor consulta modelos em `GET /rotas-metas/presets` e executa carga massiva via `POST /rotas-metas/importar` ou `POST /rotas-metas/importar-preset`.

---

### UC-15: Consultar Ranking de Eficiência e Média Mensal
- **Atores:** Gestor de Frota, Administrador da Empresa, Super Administrador, Motorista Rodoviário.
- **Fluxo Principal:**
  1. O gestor solicita o ranking comparativo de eficiência via `GET /analytics/media-ranking` filtrando por `ciclo` ou período, empresa/filiais, veículo ou configuração de eixos.
  2. `MediaMetaService.obterMediaRanking` agrega viagens concluídas e abastecimentos de combustível (excluindo Arla 32), calcula via `calcularPerformance`: `media_real` (km/L), `meta_km_l`, `indice_pct` (`media_real / meta * 100`), `litros_meta`, `saldo_litros`, `saldo_reais` e `economia_pct`, ordenando os motoristas por eficiência.
  3. Para visão individual, o motorista ou gestor consulta `GET /analytics/media-mensal`, exibindo a evolução mensal de performance frente às metas; no app mobile, cada viagem exibe em tempo real o `ViagemMetaPerformanceCard`.

---

### UC-16: Apontar Diário de Bordo CLT e Assinar RDV Digitalmente (SHA-256)
- **Atores:** Motorista Rodoviário, Gestor de Frota, Administrador da Empresa; Garage S3 Storage.
- **Pré-condições:** Motorista vinculado a uma transportadora com política `rdv` configurada.
- **Fluxo Principal (Apontamento Diário — Mobile/Web):**
  1. Na tela `DiarioBordoPage`, o motorista seleciona a data civil (`YYYY-MM-DD`) e o tipo do dia (`TRABALHO`, `FOLGA`, `ATESTADO`, `FERIAS`, `MANUTENCAO_BASE`).
  2. `JornadaHelper` valida e normaliza horários `HH:mm` e calcula automaticamente o `ciclo_referencia` conforme `dia_inicio_ciclo`.
  3. Informa início da jornada (local/hora/km), intervalo de refeição, pernoite (local/hora/km), períodos de `tempo_espera`, `eventos` operacionais (carregamento, descarregamento, intervalo de direção, posto fiscal, etc.) e `ocorrencias`.
  4. Persiste offline em `JornadaDiariaCollection` e sincroniza via `POST /jornadas` ou `POST /sync/push`.
  5. `JornadaService` verifica bloqueio anti-rasura (RN-26) e `JornadaComplianceService.avaliarCiclo` gera resumo de horas e alertas CLT.
- **Fluxo Principal (Assinatura e Fechamento Criptográfico do Ciclo):**
  6. Ao encerrar o ciclo operacional, o motorista revisa o espelho (`GET /rdv-fechamentos/ciclo`), marca o termo de aceite e desenha sua assinatura manuscrita no `SignaturePadWidget` (exportada como PNG em base64).
  7. Envia `POST /rdv-fechamentos/assinar-motorista`. `FechamentoRdvService` salva a assinatura PNG no Garage S3, calcula resumos de jornada e combustível, gera a serialização determinística canônica (`ROTARDV_RDV_LEGAL_V1`) e calcula `hash_sha256`, gravando o `FechamentoRdv` com status `assinado_motorista` e vinculando `fechamento_rdv_id` a todas as jornadas do ciclo.
  8. No Painel Web, o gestor/admin revisa os alertas CLT e aplica a contrassinatura da empresa (`POST /rdv-fechamentos/:id/assinar-empresa`), transitando o status para `fechado` e registrando `AuditLog`.
- **Fluxos de Exceção:**
  - **FE-16.1:** Tentativa de editar/deletar jornada de ciclo já `assinado_motorista` ou `fechado` → HTTP 409 Conflict (bloqueio anti-rasura).
  - **FE-16.2:** Tentativa de assinatura pela empresa antes da assinatura do motorista → HTTP 409 Conflict.

---

### UC-17: Retificar e Verificar Integridade Criptográfica do RDV
- **Atores:** Administrador da Empresa, Super Administrador (retificação); Gestor, Motorista (verificação).
- **Fluxo Principal (Verificação de Integridade):**
  1. O usuário solicita auditoria criptográfica do fechamento via `GET /rdv-fechamentos/:id/verificar-integridade`.
  2. `FechamentoRdvService.verificarIntegridade` recalcula o SHA-256 sobre `snapshot_canonico_json` (`snapshot_integro`) e reconstrói a serialização canônica a partir das `JornadaDiaria` atuais no MongoDB (`banco_integro`), comparando ambos com `hash_sha256` armazenado.
  3. Retorna laudo objetivo indicando `integro: true/false`, hashes comparados, versão de retificação e carimbos de assinatura.
- **Fluxo Alternativo 17A (Retificação Formal Versionada):**
  1. Apenas `admin` ou `superAdmin` envia `POST /rdv-fechamentos/:id/retificar` informando `motivo_retificacao` obrigatório.
  2. O sistema incrementa `versao_retificacao`, arquiva `hash_anterior`, autor e data em `historico_retificacoes`, altera o status para `retificado` (liberando correção das jornadas e nova assinatura) e grava `AuditLog` (`RDV_RETIFICADO`).
- **Fluxo de Exceção:** `gestor` ou `motorista` tentando retificar → HTTP 403 Forbidden.

---

### UC-18: Ler Cupom Fiscal por QR Code e OCR On-Device
- **Atores:** Motorista Rodoviário; Google ML Kit / Scanner On-Device.
- **Pré-condições:** Motorista na tela de lançamento de despesa (`UC-05`) no app mobile.
- **Fluxo Principal (Leitura por QR Code / DANFE):**
  1. Motorista abre o `CupomQrScannerModal` e aponta a câmera para o QR Code da NFC-e / SAT CF-e ou código de barras Code128 (44 dígitos) da DANFE.
  2. `CupomFiscalParser.parseQrCode` decodifica 100% offline o payload, valida a chave de acesso pelo Módulo 11 (`isValidChaveNfe`) e extrai UF, CNPJ do fornecedor, número da nota, data de emissão e valor total (quando presentes na URL).
  3. O formulário é preenchido automaticamente com `origemLeitura = 'QR_CODE'`.
- **Fluxo Alternativo 18A (OCR On-Device da Foto do Comprovante):**
  1. Ao fotografar um cupom sem QR Code legível, o app aciona `CupomOcrService.extrairDeImagem` via Google ML Kit (`TextRecognitionScript.latin`) totalmente offline.
  2. `CupomFiscalParser.parseOcrText` extrai valor total, litros, preço por litro, combustível, CNPJ, número/chave da nota e nome do estabelecimento, preenchendo o formulário com `origemLeitura = 'OCR'`.
- **Fluxo de Exceção:** QR Code fora do padrão fiscal brasileiro → exibe orientação sem travar a câmera e permite captura manual/OCR.

---

### UC-19: Rastrear e Auditar Rota por GPS (Mapa Leaflet)
- **Atores:** Motorista (Engine Mobile `BackgroundLocationService`), Gestor de Frota, Administrador da Empresa, Super Administrador; Mapa Leaflet / OpenStreetMap.
- **Pré-condições:** Política `Empresa.configuracoes.rastreamento.ativo === true` e permissão de localização concedida no dispositivo.
- **Fluxo Principal (Coleta Offline-First no Mobile):**
  1. Ao iniciar uma viagem (`UC-04`), `BackgroundLocationService` ativa o stream GPS (Android Foreground Service / iOS Background Location) usando os parâmetros da transportadora (`intervalo_segundos`, `distancia_minima_metros`, `precisao_maxima_metros`).
  2. Cada leitura válida (`devePersistirLeitura`) é gravada em `PontoGpsCollection` no IsarDB e sincronizada em lotes via `POST /viagens/:id/pontos-gps` ou `POST /sync/push` (sujeito ao `SyncPayloadLimitMiddleware` de 100 KiB).
  3. Ao encerrar a viagem (`UC-08`), o serviço encerra imediatamente o rastreamento (`stopTracking`).
- **Fluxo Principal (Auditoria Geoespacial no Painel Web):**
  4. O gestor acessa a aba de auditoria da viagem no Painel Web (`GET /viagens/:id/rastreamento`).
  5. `RotaAuditoriaService.obterAuditoriaRota` executa `analisarTrilhaGps`: ordena cronologicamente, filtra ruído e saltos de teleporte (> 180 km/h), calcula distância real por fórmula de Haversine, detecta paradas prolongadas, identifica excessos de velocidade, cruza coordenadas de despesas geolocalizadas contra a trilha (sinalizando despesas fora da rota > 5 km) e confronta distância GPS x Odômetro x Meta oficial.
  6. Aplica downsampling uniforme (até 1.500 pontos) e retorna o relatório com status (`CONFORME`, `ATENCAO`, `CRITICO`, `SEM_DADOS`), alertas e pontos para plotagem no mapa interativo **Leaflet**.

---

### UC-20: Aprovar/Reprovar Despesas e Consultar Trilha de Auditoria
- **Atores:** Gestor de Frota, Administrador da Empresa, Super Administrador.
- **Pré-condições:** Usuário autenticado com permissão de gestão sobre a empresa da viagem/despesa.
- **Fluxo Principal (Conferência Individual e em Lote de Despesas):**
  1. O gestor visualiza as despesas pendentes de conferência no Painel Web com seus respectivos comprovantes fiscais, chaves NF-e e coordenadas GPS.
  2. Aprova ou reprova individualmente (`PATCH /despesas/:id/auditoria`) ou em lote (`PATCH /despesas/auditoria/lote`), informando `motivo_reprovacao` obrigatório em caso de reprovação.
  3. `DespesaService` atualiza `status_auditoria` e o subdocumento `auditoria` (`avaliado_por`, `avaliado_por_nome`, `avaliado_em`, `motivo_reprovacao`) e invoca `AuditService.registrar` gravando snapshots `antes`/`depois` em `AuditLog`.
  4. O status atualizado é refletido no app do motorista no próximo pull sync, recalculando automaticamente o `ViagemAcertoCard`.
- **Fluxo Alternativo 20A (Consulta à Trilha de Auditoria Imutável):**
  1. O gestor/admin acessa o módulo de Auditoria (`GET /audit-logs`) filtrando por entidade, ação, ator, empresa/filiais e período.
  2. `AuditService.listar` retorna a trilha paginada e imutável (`AuditLog`) em ordem cronológica decrescente com diffs `antes`/`depois`, motivo, IP e User-Agent.
- **Fluxo de Exceção:** Reprovação sem informar `motivo_reprovacao` → HTTP 400; `motorista` tentando auditar ou listar `audit-logs` → HTTP 403 Forbidden.
