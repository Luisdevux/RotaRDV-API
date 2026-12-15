<div align="center">

# 🧾 RotaRDV API — Gestão Operacional, Metas & RDV Legal para Frotas

**API RESTful SaaS Multi-Tenant para gestão completa de viagens, despesas, eficiência energética, Diário de Bordo legal (Lei 13.103/2015) e acerto/reembolso de motoristas.**

Atende simultaneamente o **App Mobile Offline-First (Flutter/Isar)** e o **Painel Administrativo Web (Next.js/BFF)** com sincronização bidirecional delta, trilha imutável de auditoria e assinatura digital selada por SHA-256.

![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5.2-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-8+-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)

![JWT](https://img.shields.io/badge/JWT-Auth-000000?style=flat-square&logo=jsonwebtokens&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-4-3E67B1?style=flat-square&logo=zod&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?style=flat-square&logo=vitest&logoColor=white)
![ESLint](https://img.shields.io/badge/ESLint-10-4B32C3?style=flat-square&logo=eslint&logoColor=white)
![Swagger](https://img.shields.io/badge/Swagger-OpenAPI_3.0-85EA2D?style=flat-square&logo=swagger&logoColor=black)

</div>

---

## 📋 Sumário

- [Tecnologias](#-tecnologias)
- [Módulos e Evolução SaaS](#-módulos-e-evolução-saas)
- [Estrutura do Projeto](#-estrutura-do-projeto)
- [Instalação e Execução](#-instalação-e-execução)
- [Variáveis de Ambiente](#-variáveis-de-ambiente)
- [Scripts npm](#-scripts-npm)
- [Mecanismo de Sincronização Offline-First](#-mecanismo-de-sincronização-offline-first)
- [Catálogo de Endpoints](#-catálogo-de-endpoints)
- [Testes Automatizados](#-testes-automatizados)
- [Documentação OpenAPI (Swagger)](#-documentação-openapi-swagger)
- [Licença](#-licença)

---

## 🛠 Tecnologias

| Camada | Tecnologias |
| :--- | :--- |
| **Runtime & Web** | Node.js 22+ (ES Modules), Express 5.2, Helmet, CORS, Compression |
| **Banco de Dados** | MongoDB 8+, Mongoose 9 (Discriminators, Paginate v2) |
| **Segurança & Auth** | JWT (Access/Refresh/Recovery), `bcryptjs`, Google Auth Library (OAuth2), `express-rate-limit` |
| **Validação & Sanitização** | Zod 4, `cpf-cnpj-validator` (CPF + CNPJ numérico e alfanumérico IN RFB 2.229/2024), DOMPurify |
| **Storage & Imagens** | MinIO / Garage S3 (`minio`), `express-fileupload`, `sharp` |
| **Observabilidade & E-mail** | Winston (`winston-daily-rotate-file`), `@ruanlopes1350/hermes-client` |
| **Qualidade & Docs** | Vitest 5, Supertest 7, `mongodb-memory-server`, ESLint 10, Prettier 3, Swagger OpenAPI 3.0 |

---

## 🚀 Módulos e Evolução SaaS

1. **Multi-Tenant Parametrizável (Zero Hardcode):**
   - `Empresa.configuracoes` centraliza fuso horário (IANA), dia de início do ciclo RDV (ex.: `21→20` ou `1→31`), parâmetros CLT, tolerância de bomba, casas decimais de `valor_litro` (até 4), obrigatoriedade de nº de nota/comprovante em abastecimentos, permissão de troca de veículo, configurações dinâmicas de eixos e metas gerais fallback.
   - Herança automática **Matriz → Filial** (`herdar_configuracoes_matriz`) e visão consolidada multi-filial (`incluir_filiais=true`).
2. **Operação Completa de Frota, Viagens & Despesas:**
   - Veículos com `numero_frota` único por empresa, `configuracao_eixos`, `capacidade_carga_m3/litros` e `ultimo_local_abastecimento`.
   - Viagens com múltiplos `trechos[]`, UP/usina intermediária, regime de carga (`C/C`, `V/C`, `V/V`, `CITY`, `OUTRO`), troca de veículo autorizada e relatório consolidado **Envelope Frente/Verso** (`GET /relatorios/envelope`).
   - Despesas com `numero_nota`, `valor_litro` em 4 casas, `tanque_cheio`, monotonicidade de KM, edição auditada (`PATCH /despesas/:id`) e fluxo de auditoria individual/lote (`aprovada`/`reprovada`/`pendente`).
3. **Motor de Metas & Ranking de Eficiência:**
   - Quadro oficial de rotas e metas por eixo (`RotaMeta`) com presets opcionais e importação em lote.
   - Congelamento automático de `meta_snapshot` no servidor (com proteção anti-spoofing para motoristas e isolamento multi-tenant de `rota_meta_id`).
   - Ranking de eficiência e planilha mensal viagem-a-viagem (`/analytics/media-ranking` e `/analytics/media-mensal`), isolando Arla 32 da média do motor.
4. **RDV — Controle de Jornada CLT & Assinatura Digital SHA-256:**
   - Apontamento diário (`JornadaDiaria`) com início, refeição, pernoite, tempo de espera, eventos diários e ocorrências.
   - Motor `JornadaComplianceService` 100% parametrizado pelas regras da empresa (Leis 12.619/2012 e 13.103/2015).
   - Fechamento de ciclo (`FechamentoRdv`) com validação de assinatura manuscrita PNG (`89 50 4E 47`), confirmação autenticada, selo canônico **SHA-256**, trava anti-rasura (`HTTP 409 Conflict`), auditoria de integridade (`/verificar-integridade`) e retificação formal versionada (`/retificar`).
5. **Acerto / Reembolso Simples da Viagem:**
   - Marcação `pago_pelo_motorista` nas despesas e `valor_adiantamento` opcional na viagem.
   - Cálculo automático em `resumo_financeiro.acerto` (`REEMBOLSAR_MOTORISTA` | `DEVOLVER_EMPRESA` | `QUITADO`), excluindo despesas pagas pela empresa e reprovadas.
6. **Trilha Imutável de Auditoria:**
   - Coleção `AuditLog` (append-only, com sanitização de campos sensíveis) registrando aprovações, reprovações, edições, exclusões, configurações, metas e fechamentos RDV.
7. **Telemetria GPS & Auditoria Automática de Rotas:**
   - Coleção `PontoGps` alimentada em lotes via `POST /sync/push` (`pontos_gps`) ou `POST /viagens/:id/pontos-gps`, parametrizada por empresa em `Empresa.configuracoes.rastreamento`.
   - `GET /viagens/:id/rastreamento` calcula distância geodésica via **Haversine** (com descarte automático de saltos > 180 km/h e ruído de precisão), detecta paradas prolongadas, excessos de velocidade, divergências **Odômetro × GPS** e **Meta × GPS**, além de verificar se despesas geolocalizadas ocorreram fora da trilha da viagem.
8. **Anti-Fraude Fiscal de Cupons (OCR / QR Code):**
   - `ChaveNfeHelper` valida chaves NF-e/NFC-e/SAT de 44 dígitos pelo **Módulo 11** (`chave_nfe`), extrai `cnpj_fornecedor` e `numero_nota` offline e impede lançamento duplicado do mesmo cupom na mesma empresa (`HTTP 409` / `rejeitados[]` no Sync).

---

## 📁 Estrutura do Projeto

```text
tcc-despesas-api/
├── server.js
└── src/
    ├── app.js
    ├── config/                   # Conexão MongoDB, Storage S3
    ├── controllers/              # Auth, Usuario, Empresa, Veiculo, Viagem, Despesa, Sync,
    │                             # Analytics, Audit, Relatorio, RotaMeta, Jornada, FechamentoRdv
    ├── docs/                     # OpenAPI 3.0 (config/head.js, paths/*, schemas/*)
    ├── middlewares/              # AuthMiddleware, RateLimitMiddleware, AsyncWrapper
    ├── models/                   # Usuario, Empresa, Veiculo, Viagem, Despesa (+ discriminators),
    │                             # AuditLog, RotaMeta, JornadaDiaria, FechamentoRdv
    ├── repositories/             # Acesso a dados + Query Filter Builders
    ├── routes/                   # Roteamento Express 5 com validação e rate limit
    ├── seeds/                    # Seeds iniciais para desenvolvimento
    ├── services/                 # Regras de negócio, MediaMetaService, JornadaComplianceService,
    │                             # RelatorioEnvelopeService, AuditService, SyncService
    ├── test/
    │   ├── globalSetup.js        # MongoMemoryServer compartilhado entre suítes
    │   ├── utils/                # Testes unitários de validadores e helpers
    │   ├── services/             # Testes unitários/integração por serviço
    │   └── routes/               # Testes HTTP ponta-a-ponta com Supertest
    └── utils/
        ├── helpers/              # CommonResponse, CustomError, EmpresaConfigHelper, ValidationHelper, etc.
        ├── presets/              # Presets opcionais de tabelas de rotas/metas
        └── validators/           # Schemas Zod + Domain Validators (Viagem e Despesa)
```

---

## 🚀 Instalação e Execução

```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis de ambiente
cp .env.example .env

# 3. Executar em desenvolvimento (local com nodemon)
npm run dev:local

# 4. Ou executar via Docker Compose
npm run dev
```

---

## 🔐 Variáveis de Ambiente

Consulte `.env.example` para a lista completa. Principais variáveis:

| Variável | Descrição |
| :--- | :--- |
| `PORT` / `NODE_ENV` | Porta HTTP (padrão `5040`) e ambiente (`development` / `production`) |
| `DB_URL` | URI de conexão com MongoDB |
| `JWT_SECRET_ACCESS_TOKEN` / `JWT_SECRET_REFRESH_TOKEN` / `JWT_SECRET_PASSWORD_RECOVERY` | Segredos JWT |
| `GOOGLE_CLIENT_ID` | Client ID OAuth2 para login com Google |
| `STORAGE_ENDPOINT` / `STORAGE_BUCKET` / `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | Bucket S3 (Garage / MinIO) |
| `HERMES_API_URL` / `HERMES_API_KEY` | Envio de e-mails transacionais |
| `SYNC_PUSH_MAX_BYTES` | Teto em bytes por lote no `POST /sync/push` e `/pontos-gps` (padrão `102400` = `100 KiB`) |

---

## 📜 Scripts npm

| Script | Descrição |
| :--- | :--- |
| `npm run dev:local` | Inicia servidor local com `nodemon` |
| `npm run start:local` | Inicia servidor em produção (`node server.js`) |
| `npm test` | Executa toda a suíte Vitest (utils, services e routes) |
| `npm run test:utils` | Executa apenas testes de helpers/validadores |
| `npm run test:services` | Executa apenas testes de serviços |
| `npm run test:routes` | Executa apenas testes HTTP Supertest |
| `npm run lint` | Verifica qualidade e estilo com ESLint |
| `npm run format` | Formata código com Prettier |

---

## 🔄 Mecanismo de Sincronização Offline-First

- **`POST /sync/push`** *(limite configurável de **100 KiB** por lote via `SYNC_PUSH_MAX_BYTES`)*:
  - Recebe lotes `{ viagens, despesas, jornadas, pontos_gps }` gerados offline com UUID v4.
  - Retorna **`HTTP 413 Payload Too Large`** (com header `X-Sync-Max-Bytes` e metadados `max_bytes` / `received_bytes`) quando o lote excede 100 KiB, orientando o fatiamento adaptativo no cliente.
  - Aplica imutabilidade de abertura de viagem (`$setOnInsert`), bloqueia spoofing de `status_auditoria` e `meta_snapshot`, valida Módulo 11 + deduplicação de `chave_nfe`, valida jornadas com Zod e devolve em `rejeitados[]` qualquer item que viole domínio ou tente alterar ciclo RDV já fechado.
- **`GET /sync/pull?updatedAfter=...&limit=100&cursor=...`**:
  - Paginação por cursor **keyset** (`{ updatedAt: 1, _id: 1 }`) com `limit` (1..500), cursor opaco `base64url` (`pagination.has_more` e `pagination.next_cursor`) e `server_time` autoritativo (eliminando risco de perda por clock skew).
  - Metadados estáticos (`veiculo`, `veiculos_disponiveis`, `configuracoes_empresa`, `rotas_metas`, `fechamentos_rdv` e IDs ativos de reconciliação) são enviados apenas na 1ª página para economizar banda móvel.

---

## 📚 Catálogo de Endpoints

| Grupo | Endpoints Principais |
| :--- | :--- |
| **Auth** | `POST /login`, `POST /auth/google`, `POST /signup`, `POST /refresh`, `POST /logout`, `POST /recover`, `PATCH /password/reset/token` |
| **Empresas** | `GET/POST /empresas`, `POST /empresas/filial`, `GET/PATCH/DELETE /empresas/:id`, `GET /empresas/:id/configuracoes`, `GET /empresas/:id/dashboard`, `POST/DELETE /empresas/:id/foto` |
| **Usuários** | `GET/POST /usuarios`, `GET/PATCH/DELETE /usuarios/:id`, `PATCH /usuarios/:id/status`, `POST/DELETE /usuarios/:id/foto` |
| **Veículos** | `GET/POST /veiculos`, `GET/PATCH/DELETE /veiculos/:id`, `PATCH /veiculos/:id/status` |
| **Viagens & GPS** | `GET/POST /viagens`, `GET/PATCH/DELETE /viagens/:id`, `POST /viagens/:id/pontos-gps`, `GET /viagens/:id/rastreamento` |
| **Despesas** | `GET/POST /despesas`, `GET/PATCH/DELETE /despesas/:id`, `PATCH /despesas/:id/auditoria`, `PATCH /despesas/auditoria/lote`, `POST/DELETE /despesas/:id/foto` |
| **Rotas & Metas** | `GET/POST /rotas-metas`, `GET /rotas-metas/presets`, `POST /rotas-metas/importar`, `POST /rotas-metas/importar-preset`, `GET/PATCH/DELETE /rotas-metas/:id` |
| **Analytics & Relatórios** | `GET /analytics/dashboard`, `GET /analytics/media-ranking`, `GET /analytics/media-mensal`, `GET /relatorios/envelope` |
| **RDV Legal & Jornada** | `GET/POST /jornadas`, `PATCH/DELETE /jornadas/:id`, `GET /rdv-fechamentos`, `GET /rdv-fechamentos/ciclo`, `POST /rdv-fechamentos/assinar-motorista`, `POST /rdv-fechamentos/:id/assinar-empresa`, `POST /rdv-fechamentos/:id/retificar`, `GET /rdv-fechamentos/:id/verificar-integridade` |
| **Auditoria & Sync** | `GET /audit-logs`, `POST /sync/push`, `GET /sync/pull`, `GET /health` |

---

## 🧪 Testes Automatizados

Os testes são organizados por responsabilidade em `src/test/utils/`, `src/test/services/` e `src/test/routes/` (HTTP Supertest), compartilhando uma instância única em memória do MongoDB (`globalSetup.js`):

```bash
npm run lint
npm test
```

---

## 📖 Documentação OpenAPI (Swagger)

Com a API em execução, acesse a interface interativa Swagger em:

```text
http://localhost:5040/docs
```

---

## 📄 Licença

Distribuído sob a licença MIT — desenvolvido por **Luis Felipe Lopes**.
