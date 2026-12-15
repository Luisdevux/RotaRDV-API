<div align="center">

# 🚛 Projeto RotaRDV
**Registro de Despesas de Viagens — TCC (v2.1)**

*Transformação digital da logística rodoviária através de uma arquitetura Offline-First, auditoria fiscal automatizada, conformidade trabalhista e telemetria de rotas.*

![Versão](https://img.shields.io/badge/Versão-2.1-0F766E?style=for-the-badge)
![Ecosystem](https://img.shields.io/badge/Ecossistema-Mobile_%2B_Painel_Web_%2B_API-47A248?style=for-the-badge)
![Architecture](https://img.shields.io/badge/Arquitetura-Offline--First-3E67B1?style=for-the-badge)
![Security](https://img.shields.io/badge/Segurança-OWASP_Top_10-B91C1C?style=for-the-badge)

</div>

---

## 📖 O Coração do TCC

O **RotaRDV** nasce com o foco na **transformação digital da logística rodoviária**, resolvendo um gargalo operacional crítico nas transportadoras: a substituição integral do processo analógico e fragmentado de prestação de contas, controle de jornada e monitoramento de eficiência de motoristas em estrada.

### 🚨 O Problema Central
A dependência excessiva do **papel** para o RDV (Registro de Despesas de Viagens), envelopes de abastecimento e diários manuais de bordo gera um severo "efeito dominó":
- **Perdas Financeiras e Fraudes:** Rasuras, perda ou degradação térmica de cupons fiscais, duplicidade de notas e dificuldade de conferir volume abastecido versus odômetro e rota percorrida.
- **Falta de Transparência Operacional:** Ausência de visão consolidada para a transportadora sobre custos por veículo, média real de consumo versus meta por rota/eixos, acertos de reembolso e desvios de trajeto.
- **Passivo Trabalhista e Insegurança Jurídica:** Controle de jornada da Lei do Motorista (Lei nº 13.103/2015) sujeito a rasuras, ausência de evidências criptográficas de assinatura e dificuldade de auditar interjornadas e pausas obrigatórias.
- **Sobrecarga Administrativa:** Esforço manual elevado da equipe de backoffice para digitar cupons amassados, cruzar médias mensais em planilhas paralelas e fechar o caixa de matriz e filiais.

### 💡 A Solução Técnica (Ecossistema Completo v2.1)
Uma plataforma multi-tenant integrada composta por três pilares sincronizados e fundamentados no paradigma **Offline-First**:

1. **API Central (`Node.js + Express 5 + MongoDB/Mongoose + Storage S3 MinIO/Garage`):**
   - Motor de regras de negócio, governança multi-tenant parametrizável (Matriz→Filial), validação de domínio unificada, Sync Engine bidirecional adaptativo, conformidade CLT (Lei nº 13.103/2015), selagem criptográfica SHA-256, auditoria geoespacial Haversine e trilha de auditoria append-only (`AuditLog`).
2. **Aplicativo Mobile (`Flutter + IsarDB` — Android/iOS):**
   - Projetado para operar integralmente em zonas de "sombra" de sinal rodoviário. Persiste viagens, despesas, rotas/metas, jornadas diárias e pontos GPS em **5 coleções locais no IsarDB**, realiza **leitura 100% offline de QR Code fiscal e OCR on-device (Google ML Kit)**, coleta assinatura manuscrita PNG do motorista, executa telemetria GPS em segundo plano exclusivamente durante viagens em andamento e sincroniza automaticamente em lotes adaptativos assim que a conectividade retorna.
3. **Painel Web Gerencial (`Next.js 15 + React 19 + BFF Proxy + Leaflet/OpenStreetMap`):**
   - Interface de gestão e auditoria corporativa com arquitetura **BFF (Backend for Frontend)** protegida por cookies `HttpOnly`, dashboard analítico consolidado por grupo empresarial (`incluir_filiais=true`), auditoria individual e em lote de despesas, edição auditada, gestão de metas e ranking de eficiência, fechamento e assinatura digital de RDV via HTML5 Canvas, geração de relatórios Frente/Verso (PDF/CSV seguro) e mapa interativo Leaflet para auditoria de rotas GPS.

### 🎯 O Diferencial de Usabilidade (UX/UI)
O público-alvo do aplicativo móvel (motoristas rodoviários) possui rotina desgastante e perfis variados de proficiência digital. Isso orienta diretamente o desenho do app:
- **Interface Limpa e Direta:** Sem menus profundos, com navegação centrada na viagem ativa e no diário de bordo.
- **Captura Assistida sem Digitação Repetitiva:** Scanner de QR Code fiscal (NFC-e v1/v2, SAT CF-e, DANFE 44 dígitos) e OCR on-device preenchem automaticamente número da nota, CNPJ do fornecedor, valor, data e litros.
- **Acessibilidade em Cabine:** Botões superdimensionados, alto contraste, máscaras inteligentes (odômetro, litros, 4 casas decimais no valor por litro) e feedback claro sobre pendências de sincronização.

> **O Objetivo Final Científico**: Não se trata apenas de "*fazer um app*", mas de **validar** como um ecossistema *off-grid* integrado automatiza a prestação de contas, garante integridade fiscal e trabalhista com provas criptográficas e geoespaciais, e gera inteligência analítica confiável para tomada de decisão logística, estancando perdas financeiras e elevando a segurança jurídica para transportadoras e motoristas.

---

## ⚙️ Regras de Negócios Robustas (Arquitetura do Ecossistema)

O ecossistema RotaRDV foi engenheirado para suportar operação real em múltiplas transportadoras e filiais, blindando o fluxo financeiro, fiscal e trabalhista contra falhas de conectividade e tentativas de fraude:

1. **Multi-Tenancy Parametrizável e Herança Matriz→Filial:** Cada transportadora configura suas próprias regras operacionais em `Empresa.configuracoes` (`timezone`, `rdv`, `combustivel`, `rastreamento`). Filiais vinculadas via `matriz_id` podem herdar automaticamente as políticas da matriz (`herdar_configuracoes_matriz: true`), enquanto administradores contam com visão consolidada de grupo (`incluir_filiais=true`) e suporte completo a CNPJ numérico clássico e **CNPJ alfanumérico (IN RFB nº 2.229/2024)**.
2. **Padrão Snapshot Atemporal (Veículo, Motorista e Meta):** Caminhões mudam de placa/implemento, motoristas trocam de frota e tabelas de consumo são revisadas periodicamente. Na abertura da viagem, a API congela *Snapshots* imutáveis do motorista (`usuario_snapshot`), do conjunto veicular (`veiculo_snapshot` com `numero_frota`, `configuracao_eixos`, `quantidade_eixos`, `capacidade_carga_m3` e reboques) e da meta de consumo (`meta_snapshot`, resolvida exclusivamente no servidor para impedir manipulação no ranking).
3. **Autorizações Contextuais (RBAC/ABAC & Ownership):** Além da autenticação JWT com algoritmo `HS256` fixado, a camada de serviço aplica controle de papéis (`superAdmin`, `admin`, `gestor`, `motorista`) e validação contextual de propriedade (`ensurePermission` + escopo de tenant). A troca de veículo pelo motorista é governada por política da empresa (`permitir_motorista_trocar_veiculo`) e lista de autorização (`veiculos_autorizados`).
4. **Categorização Fechada, Integridade Fiscal e Auditoria:** Despesas operam sobre Enums travados via **Mongoose Discriminators** (`ABASTECIMENTO`, `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO`, `OUTROS`), com preço unitário em até **4 casas decimais**, checagem de monotonicidade de odômetro, validação matemática **Módulo 11** + bloqueio anti-duplicidade de `chave_nfe` por empresa, fluxo de conferência (`pendente`/`aprovada`/`reprovada`) e trilha imutável `AuditLog`.
5. **Conformidade Trabalhista CLT (Lei nº 13.103/2015) & Selo SHA-256:** O motor `JornadaComplianceService` avalia automaticamente refeição mínima, interjornada, direção contínua e dias consecutivos sem folga. O fechamento do ciclo RDV coleta assinaturas manuscritas PNG (motorista no app + gestor via HTML5 Canvas no Painel Web), gera um **hash SHA-256 canônico**, aplica **trava anti-rasura (`409 Conflict`)** e suporta verificação criptográfica de integridade e retificação formal versionada.
6. **Telemetria GPS & Auditoria Automática de Rotas:** O `BackgroundLocationService` captura pontos GPS apenas durante viagens `em_andamento`. O motor `RotaAuditoriaService` calcula a distância geodésica (Haversine), descarta saltos/ruído, identifica paradas prolongadas, excessos de velocidade, divergências Odômetro/Meta×GPS e despesas lançadas fora da rota, renderizando tudo em mapa interativo Leaflet (OpenStreetMap).
7. **Segurança OWASP Top 10 e Upload Resiliente:** Comprovantes e logotipos trafegam desacoplados do JSON de sincronização, passam por validação de **magic bytes** (JPEG/PNG), otimização via **Sharp** e sanitização de SVG via **DOMPurify** antes de serem persistidos em S3 (MinIO/Garage). A plataforma adota sanitização anti-NoSQL Injection (`NoSqlSanitizeMiddleware`), proxy BFF com cookies `HttpOnly` e cabeçalhos de segurança (`HSTS`, `X-Frame-Options: DENY`, `nosniff`), escape HTML em popups de mapa e proteção contra CSV Formula Injection.

---

## 🗄️ Modelagem de Dados (Ecossistema)

### MongoDB (Persistência Central — API)
O banco central do RotaRDV organiza o domínio em **10 coleções principais** (além da coleção técnica auxiliar `hermes_api_keys` para rotação de chaves de e-mail transacional):

- 🏢 **`empresas`**: Gestão corporativa multi-tenant com CNPJ (numérico e alfanumérico), inscrição estadual, endereço estruturado, vínculo com `admin_id`, hierarquia `matriz_id`, flag `herdar_configuracoes_matriz`, logotipo S3 e subdocumento parametrizável `configuracoes` (`timezone`, `rdv`, `combustivel`, `rastreamento`).
- 👥 **`usuarios`**: Contas de `superAdmin`, `admin`, `gestor` e `motorista`, credenciais `bcryptjs`, Google OAuth2, dados documentais (`cpf`, `cnh`, `rg`, `matricula`, `telefone`), veículo padrão (`veiculo_id`), pool de `veiculos_autorizados`, sessões JWT e foto de perfil S3.
- 🚛 **`veiculos`**: Frota corporativa com placa única, `numero_frota` (único por empresa via índice parcial), `configuracao_eixos`, `quantidade_eixos`, capacidades de carga (`m³`, litros, kg), tanques de combustível e Arla 32, `km_atual`, `ultimo_local_abastecimento` e array de implementos/reboques.
- 🛣️ **`viagens`**: `_id` em UUID v4, snapshots imutáveis (`usuario_snapshot`, `veiculo_snapshot`, `meta_snapshot`), origem/destino com `local_nome`, `ponto_intermediario` (unidade produtora/terminal), `regime_carga` (`C/C`, `V/C`, `V/V`, `CITY`), múltiplos `trechos[]`, `valor_adiantamento`, odometria e status cíclico (`em_andamento`, `concluída`, `cancelada`).
- 🧾 **`despesas`**: `_id` em UUID v4 com **Mongoose Discriminators** (`ABASTECIMENTO`, `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO`, `OUTROS`), `numero_nota`, `chave_nfe` (44 dígitos), `cnpj_fornecedor`, `origem_leitura` (`MANUAL|QR_CODE|OCR`), carimbo GPS (`localizacao`), `tanque_cheio`, `valor_litro` (4 casas), `pago_pelo_motorista`, `foto_anexo` S3 e governança `status_auditoria`/`auditoria`.
- 🎯 **`rotas_metas`**: Catálogo multi-tenant de rotas oficiais com origem, `unidade_produtora`, destino, `regime_carga`, `km_padrao`, `metas_por_eixo[]` (`codigo_eixo`, `meta_km_l`, `litros_meta`) e versionamento (`versao_tabela`, `vigencia_inicio`).
- ⏱️ **`jornadas_diarias`**: `_id` em UUID v4, diário de bordo CLT com chave única `(usuario_id, data_referencia)`, `ciclo_referencia`, `tipo_dia`, horários/odômetro de início, refeição e pernoite, `tempo_espera[]`, `eventos[]` (11 categorias), `ocorrencias[]` e vínculo `fechamento_rdv_id` (trava anti-rasura).
- 🔏 **`fechamentos_rdv`**: Fechamento legal de ciclo RDV por motorista/empresa/ciclo com snapshots de motorista e veículo, resumos de jornada e combustível, `snapshot_canonico_json`, `hash_sha256`, assinaturas manuscritas PNG (`assinatura_motorista` e `assinatura_empresa` com IP, User-Agent e timestamp) e `historico_retificacoes[]`.
- 🛰️ **`pontos_gps`**: `_id` em UUID v4, trilha de telemetria WGS84 (`latitude`, `longitude`, `precisao`, `velocidade_kmh`, `altitude`, `heading`, `capturado_em`) indexada por `(viagem_id, capturado_em)` e `(empresa_id, capturado_em)`.
- 📜 **`audit_logs`**: Trilha de auditoria imutável (*append-only*, somente `createdAt` em UTC ISO) registrando ator, ação, entidade, snapshots `antes`/`depois`, motivo, IP e User-Agent.

### IsarDB (Persistência Local Offline-First — Mobile)
No aplicativo Flutter, o banco local é isolado por usuário (`user_<id>`) em **5 coleções otimizadas**:
- `ViagemCollection` • `DespesaCollection` • `RotaMetaCollection` • `JornadaDiariaCollection` • `PontoGpsCollection`.

---

## ✅ Status de Maturidade dos Módulos (v2.1)

Acompanhamento consolidado das capacidades implementadas e disponíveis em produção no ecossistema.

### 🏢 Gestão de Empresas, Filiais e Parametrização *(Status: ✅ Implementado)*
- [x] `POST /empresas` e `POST /empresas/filial`: Cadastro de matriz e filiais coligadas (`matriz_id`) com validação matemática de CNPJ numérico e alfanumérico (IN RFB nº 2.229/2024), inscrição estadual e endereço estruturado.
- [x] `GET /empresas/:id/configuracoes` e `PATCH /empresas/:id`: Gestão completa de `Empresa.configuracoes` (`timezone`, `rdv`, `combustivel`, `rastreamento`) e herança automática Matriz→Filial (`herdar_configuracoes_matriz`).
- [x] Visão consolidada de grupo empresarial via `incluir_filiais=true` em listagens, dashboards, relatórios, metas e jornadas.
- [x] `PATCH /empresas/:id/status`, `DELETE /empresas/:id` (com trava de integridade referencial), gestão de motoristas (`/empresas/:id/motoristas`, `/vincular`), `GET /empresas/:id/dashboard` e logotipo S3 (`/empresas/:id/foto`).

### 👤 Autenticação, Perfis e Segurança OWASP *(Status: ✅ Implementado)*
- [x] Onboarding corporativo (`POST /signup`), login local (`POST /login`), Google OAuth2 (`POST /google`), verificação de e-mail (`GET /verificar-email`), renovação (`POST /refresh`), logout (`POST /logout`), recuperação (`POST /recover`, `PATCH /password/reset`) e troca autenticada de senha (`PATCH /password/change`).
- [x] Algoritmo `HS256` fixado em 100% das chamadas `jwt.verify`, `NoSqlSanitizeMiddleware`, Rate Limiting em níveis e controle hierárquico de perfis (`superAdmin`, `admin`, `gestor`, `motorista`).
- [x] Dados trabalhistas completos no perfil (`cpf`, `cnh`, `rg`, `matricula`, `telefone`), gestão de `veiculos_autorizados` e foto de perfil S3 (`POST/DELETE /usuarios/:id/foto`).

### 🚛 Frota de Veículos e Implementos *(Status: ✅ Implementado)*
- [x] Cadastro e gestão (`GET/POST/PATCH/DELETE /veiculos`, `PATCH /veiculos/:id/status`) com placa única Mercosul/Nacional, `numero_frota` único por empresa, `configuracao_eixos`, `quantidade_eixos`, capacidades de carga (`m³`, litros, kg), capacidade de tanque e Arla 32, `km_atual` e `ultimo_local_abastecimento`.
- [x] Suporte estruturado a implementos e múltiplas carretas (`reboque.modelo`, `reboque.ano_fabricacao`, `reboque.placas[]`).
- [x] Controle de troca de veículo pelo condutor governado por `permitir_motorista_trocar_veiculo` e `veiculos_autorizados`, com bloqueio contra uso simultâneo do mesmo caminhão em viagens ativas.

### 🛣️ Controle de Viagens, Trechos, Acerto e Relatório Consolidado *(Status: ✅ Implementado)*
- [x] `POST /viagens` e `PATCH /viagens/:id`: Snapshots imutáveis, `ponto_intermediario` (unidade produtora/terminal), `regime_carga` (`C/C`, `V/C`, `V/V`, `CITY`), múltiplos `trechos[]` (CT-e, produto, capacidade), `valor_adiantamento` e trava de imutabilidade de abertura para motoristas.
- [x] `GET /viagens` e `GET /viagens/:id`: Resumo financeiro dinâmico em lote e individual com `por_categoria`, `metricas` (isolando Arla 32 da média `km/l`) e `acerto` (`REEMBOLSAR_MOTORISTA` / `DEVOLVER_EMPRESA` / `QUITADO`).
- [x] `GET /relatorios/envelope`: Relatório Consolidado Frente/Verso (Frente: abastecimentos com nº nota, valor/litro em 4 casas, `tanque_cheio` e totais separados combustível/Arla; Verso: viagens realizadas com expansão de `trechos[]`), exportável em PDF e CSV seguro no Painel Web.

### 🧾 Caixa, Despesas, Cupons Fiscais (QR/OCR) e Auditoria *(Status: ✅ Implementado)*
- [x] Discriminators (`ABASTECIMENTO`, `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO`, `OUTROS`) com `numero_nota`, `valor_litro` em 4 casas decimais, `tanque_cheio`, `pago_pelo_motorista`, monotonicidade de odômetro e carimbo GPS (`localizacao`).
- [x] Leitura 100% offline no app via QR Code (NFC-e v1/v2, SAT CF-e SP, DANFE 44 dígitos) e OCR on-device (Google ML Kit), com validação **Módulo 11**, preenchimento automático de `cnpj_fornecedor`/`numero_nota`, marcação de `origem_leitura` (`MANUAL|QR_CODE|OCR`) e trava anti-duplicidade de `chave_nfe` por empresa.
- [x] Auditoria de despesas (`pendente`/`aprovada`/`reprovada`) individual (`PATCH /despesas/:id/auditoria`) e em lote (`PATCH /despesas/auditoria/lote`), edição auditada (`PATCH /despesas/:id`) com registro em `AuditLog` e comprovantes S3 (`POST/DELETE /despesas/:id/foto`).

### 📊 Metas de Eficiência, Ranking e Analytics *(Status: ✅ Implementado)*
- [x] CRUD, importação em lote e presets opcionais de `RotaMeta` (`/rotas-metas`, `/rotas-metas/presets`, `/rotas-metas/importar`, `/rotas-metas/importar-preset`).
- [x] Congelamento server-side de `meta_snapshot` na criação/fechamento da viagem (Rota Oficial → Regra Geral da Empresa).
- [x] `GET /analytics/dashboard`, `GET /analytics/saas`, `GET /analytics/media-ranking` e `GET /analytics/media-mensal`: KPIs executivos, ranking ponderado de eficiência e saldo em litros/reais isolando Arla 32 da média do motor.

### ⏱️ Controle de Jornada CLT & Assinatura Digital RDV *(Status: ✅ Implementado)*
- [x] `GET/POST /jornadas` e `PATCH/DELETE /jornadas/:id`: Registro diário completo de jornada, refeição, pernoite, espera, eventos e ocorrências com motor `JornadaComplianceService` (alertas CLT configuráveis).
- [x] `GET /rdv-fechamentos`, `/ciclo`, `POST /rdv-fechamentos/assinar-motorista` e `POST /rdv-fechamentos/:id/assinar-empresa`: Assinatura manuscrita PNG (mobile + HTML5 Canvas web), selo criptográfico **SHA-256 canônico** e **trava anti-rasura (`409 Conflict`)**.
- [x] `GET /rdv-fechamentos/:id/verificar-integridade` e `POST /rdv-fechamentos/:id/retificar`: Auditoria criptográfica dupla e abertura de retificação formal versionada preservando histórico de hashes anteriores.

### 🛰️ Telemetria GPS & Auditoria de Rotas *(Status: ✅ Implementado)*
- [x] `BackgroundLocationService` (Android Foreground Service / iOS Background Location) ativo somente em viagem `em_andamento` e persistido offline em `PontoGpsCollection`.
- [x] `POST /viagens/:id/pontos-gps` e `GET /viagens/:id/rastreamento`: Cálculo Haversine, descarte de saltos/ruído, paradas prolongadas, excessos de velocidade, divergência odômetro/meta×GPS, despesas fora da rota e downsampling para o mapa.
- [x] Mapa interativo **Leaflet (OpenStreetMap)** no Painel Web exibindo polilinha da trilha, marcadores de início/fim, paradas, excessos e despesas geolocalizadas com popups escapados contra XSS.

### 🔄 Sincronização Bidirecional Offline-First *(Status: ✅ Implementado)*
- [x] `POST /sync/push`: Lotes `<= 100 KiB` (`SYNC_PUSH_MAX_BYTES`, HTTP 413 com `X-Sync-Max-Bytes` e divisão recursiva ao meio em `SyncBatchHelper`) em ordem topológica estrita (`viagens → despesas → jornadas → pontos_gps`), `bulkWrite` idempotente e isolamento de rejeitados (`erro_validacao`).
- [x] `GET /sync/pull`: Paginação determinística por cursor keyset (`{ updatedAt: 1, _id: 1 }`), parâmetros `updatedAfter`, `limit`, `cursor`, retorno de `has_more`, `next_cursor`, `server_time` e metadados estáticos enviados apenas na 1ª página.

---

## 🏗️ Estruturas e Padrões do Ecossistema

### Backend API (`Express 5 + Mongoose 9 + Zod 4`)
- **Layered Architecture:** Fluxo vertical limpo `Router -> Controller -> Service -> Repository -> Model`, com validadores de domínio compartilhados (`ViagemDomainValidator`, `DespesaDomainValidator`) entre REST e Sync.
- **Middlewares de Proteção e Observabilidade:** `helmet` (CSP), `cors` com allowlist (`CORS_ORIGINS`), `compression`, `NoSqlSanitizeMiddleware`, `AuthMiddleware` (`HS256`), `SyncPayloadLimitMiddleware`, `RateLimitMiddleware`, `LogRoutesMiddleware` (Winston com rotação diária) e `errorHandler` centralizado com `errorId` UUID.
- **Documentação OpenAPI 3.0:** Swagger modularizado em `src/docs` disponível em `GET /docs`, além de endpoint de monitoramento `GET /health`.

### Painel Web Gerencial (`Next.js 15 + React 19 + NextAuth BFF`)
- **Arquitetura BFF Segura:** Todas as chamadas autenticadas trafegam pelo proxy server-side `/api/proxy/[...path]` (com allowlist de prefixos), mantendo Access/Refresh Tokens restritos a cookies `HttpOnly`/`SameSite=Lax` com renovação transparente sem exposição ao JavaScript do navegador.
- **Cabeçalhos e Exportações Seguras:** `next.config.ts` aplica `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Permissions-Policy`; exportações usam `jsPDF` e utilitário CSV com proteção contra Formula Injection (`export-csv.ts`).

### Aplicativo Mobile (`Flutter + IsarDB`)
- **Isolamento e Resiliência Local:** Instância IsarDB segregada por motorista (`LocalDatabase.openForUser`), sincronização automática orientada a conectividade (`connectivity_plus`) com retry e limpeza programada de fotos antigas (`StorageCleanerService`).
- **Processamento On-Device:** Leitura de cupons fiscais (`CupomFiscalParser` + `CupomOcrService` com Google ML Kit) e captura de telemetria (`BackgroundLocationService` via `geolocator`) operando integralmente sem dependência de rede.
