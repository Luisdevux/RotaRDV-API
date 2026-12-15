<p align="center">
  <img src="https://img.shields.io/badge/System-Requirements_v2.1-02303A?style=for-the-badge&logo=notion&logoColor=white" alt="Requisitos"/>
  <img src="https://img.shields.io/badge/Status-Implementado-brightgreen?style=for-the-badge&logo=checkmarx&logoColor=white" alt="Status"/>
  <img src="https://img.shields.io/badge/Architecture-Offline--First-3E67B1?style=for-the-badge" alt="Offline-First"/>
  <img src="https://img.shields.io/badge/Security-OWASP_Top_10-B91C1C?style=for-the-badge" alt="OWASP"/>
</p>

# 📋 Especificação Funcional e Tecnológica (v2.1)

Este documento consolida os **Requisitos Funcionais (RF)** e **Requisitos Não Funcionais (RNF)** do ecossistema **RotaRDV (Registro de Despesas de Viagens)** — composto pela **API Express 5 + MongoDB/Mongoose**, **Painel Web Next.js 15 (BFF)** e **Aplicativo Mobile Flutter/IsarDB** sob o paradigma **Offline-First** para transportadoras rodoviárias.

---

## 🎯 Requisitos Funcionais (RF)

Os Requisitos Funcionais descrevem **o que o sistema faz**, mapeando as regras de negócio, fluxos de permissão (RBAC/ABAC), conformidade fiscal/trabalhista e integrações de cada módulo.

### 🔐 1. Autenticação e Gestão de Contas
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-01** | O sistema deve disponibilizar endpoint de **Onboarding Corporativo** (`POST /signup`) permitindo o cadastro simultâneo e atômico da Transportadora e do seu Administrador Master, com validação de CNPJ (numérico e alfanumérico), e-mail corporativo único e disparo assíncrono de e-mail transacional. | *Empresa / Admin* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-02** | O sistema deve suportar autenticação federada via **Google OAuth2** (`POST /google`), vinculando ou provisionando automaticamente o usuário na base. | *Usuário* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-03** | O sistema deve exigir a **confirmação de e-mail** (`GET /verificar-email`) antes de autorizar login local, enviando tokens com expiração temporal via e-mail transacional (Hermes Client) e suportando redirecionamento via Deep Link para o mobile. | *Sistema / Usuário* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-04** | O sistema deve autenticar usuários (`POST /login`) emitindo um **Access Token** JWT de curta duração e um **Refresh Token** de longa duração persistido no banco para controle de sessão. | *Usuário* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-05** | O sistema deve disponibilizar renovação transparente de sessão (`POST /refresh`) e encerramento de sessão (`POST /logout`), invalidando o Refresh Token persistido. | *Usuário* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-06** | O sistema deve disponibilizar recuperação de senha por código de 6 dígitos com expiração (`POST /recover` e `PATCH /password/reset`) e alteração autenticada de senha (`PATCH /password/change`). | *Usuário* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-07** | O sistema deve suportar dados documentais completos no perfil (`cpf`, `cnh`, `rg`, `matricula`, `telefone`), vinculação de veículo padrão (`veiculo_id`), pool `veiculos_autorizados` e upload/remoção de foto de perfil (`POST/DELETE /usuarios/:id/foto`) em Storage S3 (MinIO/Garage). | *Motorista / Admin / Gestor* | ![Média](https://img.shields.io/badge/Média-yellow?style=flat-square) |
| **RF-08** | Administradores (`admin`) e Gestores (`gestor`) podem ativar/inativar contas da sua transportadora (`PATCH /usuarios/:id/status`). Somente Administradores alteram papéis internos (`role: admin | gestor | motorista`), e o perfil `superAdmin` (Global) é exclusivo da operação da plataforma. | *Super Admin / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### 🏢 2. Gestão de Empresas, Filiais e Parametrização Multi-Tenant
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-09** | O sistema deve permitir o cadastro de empresas/transportadoras (`POST /empresas`) exclusivo para `superAdmin`, validando obrigatoriedade e unicidade de CNPJ nos formatos **numérico clássico e alfanumérico (IN RFB nº 2.229/2024)**, inscrição estadual, e-mail único e endereço estruturado (CEP/UF). | *Super Admin* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-10** | O cadastro de empresa pode associar um **Administrador Master** (`admin_id`), promovendo e vinculando automaticamente o usuário à empresa. | *Super Admin / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-11** | O sistema deve aplicar isolamento Multi-Tenant estrito por `empresa_id` e oferecer **visão consolidada de grupo empresarial (`incluir_filiais=true`)** para `admin` e `superAdmin` em listagens de viagens, despesas, jornadas, fechamentos, metas, relatórios e analytics. | *Super Admin / Admin / Gestor / Motorista* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-12** | O sistema deve permitir atualização parcial (`PATCH /empresas/:id`) de dados cadastrais, configurações operacionais e `herdar_configuracoes_matriz` por Administradores da empresa ou `superAdmin`. | *Super Admin / Admin* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-13** | Somente `superAdmin` pode alterar o status operacional global da empresa (`PATCH /empresas/:id/status` entre `ativo` e `inativo`). | *Super Admin* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-14** | A exclusão de empresa (`DELETE /empresas/:id`) é restrita a `superAdmin` com **trava de integridade referencial rígida**, bloqueando exclusão se houver motoristas ou veículos vinculados. | *Super Admin / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-14B** | O sistema deve permitir a **criação de filiais coligadas** (`POST /empresas/filial`) por Administradores, vinculando cada filial à matriz (`matriz_id`) e ao mesmo gestor executivo (`admin_id`). | *Admin* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-14C** | **Parametrização Multi-Tenant & Herança Matriz→Filial (`GET /empresas/:id/configuracoes`):** O sistema deve gerenciar `Empresa.configuracoes` dividido em `timezone`, `rdv` (dia início de ciclo, refeição mínima, interjornada, direção contínua, pausas, dias sem folga, limites de velocidade e cabeçalho), `combustivel` (tolerância de bomba, casas decimais do valor/litro, obrigatoriedade de nota/comprovante, permissão de troca de veículo, configurações de eixos, metas gerais por regime) e `rastreamento` (ativo, intervalo, distância mínima, precisão máxima, tolerância de desvio KM, velocidade de alerta e tempo mínimo de parada), herdando automaticamente da matriz quando `herdar_configuracoes_matriz: true`. | *Admin / Gestor / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-15** | O sistema deve prover gestão de motoristas corporativos: cadastro direto (`POST /empresas/:id/motoristas`), vínculo (`POST /empresas/:id/motoristas/vincular`), desvinculação (`DELETE /empresas/:id/motoristas/:motoristaId`) e listagem paginada (`GET /empresas/:id/motoristas`). | *Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-16** | O sistema deve permitir listar os veículos (`GET /empresas/:id/veiculos`) e auditar as viagens corporativas (`GET /empresas/:id/viagens`). | *Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-17** | O sistema deve fornecer dashboards analíticos em tempo real: `GET /empresas/:id/dashboard`, `GET /analytics/dashboard` (KPIs, deltas comparativos, evolução temporal, rankings de veículos/motoristas, top rotas, combustíveis e alertas operacionais com suporte a `incluir_filiais=true`) e `GET /analytics/saas` (visão global exclusiva de `superAdmin`). | *Super Admin / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-18** | O sistema deve suportar upload e remoção de logotipo institucional (`POST/DELETE /empresas/:id/foto`) em Storage S3 (MinIO/Garage). | *Admin / Gestor* | ![Média](https://img.shields.io/badge/Média-yellow?style=flat-square) |

---

### 🚛 3. Gestão de Frota (Veículos e Autorizações)
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-19** | O sistema deve permitir o cadastro de veículos de tração (`POST/PATCH /veiculos`) com placa única validada, `numero_frota` único por empresa (índice único parcial), `configuracao_eixos`, `quantidade_eixos`, `capacidade_carga_m3`, `capacidade_carga_litros`, `capacidade_carga_kg`, `combustivel_preferencial` (`DIESEL_S10`, `DIESEL_S500`, `GASOLINA`, `ETANOL`, `ARLA_32`, `OUTRO`), `capacidade_tanque`, `capacidade_arla`, `km_atual`, `ultimo_local_abastecimento` e `ano_fabricacao`. | *Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-20** | O veículo deve suportar o registro estruturado de implementos/reboques (`reboque.modelo`, `reboque.ano_fabricacao` e array `reboque.placas[]` para composições simples, bitrens, rodotrens ou tritrens). | *Admin / Gestor* | ![Média](https://img.shields.io/badge/Média-yellow?style=flat-square) |
| **RF-21** | Administradores e Gestores podem criar, editar, excluir e ativar/inativar veículos (`PATCH /veiculos/:id/status`); motoristas podem apenas consultar o veículo vinculado e o pool autorizado. | *Admin / Gestor / Motorista* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-21B** | **Troca de Veículo Autorizada:** O motorista pode iniciar viagem com outro caminhão ativo da mesma empresa quando `Empresa.configuracoes.combustivel.permitir_motorista_trocar_veiculo` estiver habilitado e o veículo constar em `Usuario.veiculos_autorizados` (ou qualquer ativo da empresa caso o pool esteja vazio). | *Motorista / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### 🛣️ 4. Controle de Viagens, Trechos, Acerto e Relatório Consolidado
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-22** | O sistema deve permitir abrir viagens (`POST /viagens`) informando origem e destino (cidade, UF e `local_nome`), `ponto_intermediario` (unidade produtora/terminal), `regime_carga` (`C/C`, `V/C`, `V/V`, `CITY`), `capacidade_utilizada`/`unidade_carga`, `local_km_anterior`, `valor_adiantamento`, odômetro inicial (`km_inicial`), `data_inicio` e `veiculo_id`. | *Motorista / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-23** | Na abertura da viagem, a API deve gerar **Snapshots Imutáveis** do motorista (`usuario_snapshot`) e do veículo completo (`veiculo_snapshot`, incluindo `numero_frota`, `configuracao_eixos`, `quantidade_eixos`, `capacidade_carga_m3` e reboques), além do congelamento server-side de `meta_snapshot`. | *Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-24** | A API deve bloquear (`409 Conflict`) a abertura de nova viagem caso o motorista **ou o veículo selecionado** já possua outra viagem com status `em_andamento`. | *Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-25** | A viagem deve suportar o ciclo de vida `em_andamento`, `concluída` e `cancelada`, bem como o registro de **múltiplos `trechos[]`** (data, origem/destino, produto, `numero_cte`, capacidade utilizada, unidade de carga e observação) e atualização automática de `Veiculo.km_atual` via `$max` no encerramento. | *Motorista / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-25B** | **Imutabilidade de Abertura para Motoristas:** Em `PATCH /viagens/:id` e `/sync/push`, o motorista só pode atualizar dados de andamento/encerramento (`status`, `km_final`, `data_fim`, `descricao`, `trechos`). Campos de abertura, `valor_adiantamento`, `meta_snapshot` e snapshots são imutáveis para o condutor; edições gerenciais por Gestores/Admins são auditadas em `AuditLog`. | *Sistema / Motorista / Gestor / Admin* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-26** | **Resumo Financeiro Dinâmico & Acerto/Reembolso Simples:** Em `GET /viagens` e `GET /viagens/:id`, a API deve calcular e injetar `resumo_financeiro` com `total_geral`, `por_categoria`, `metricas` (`km_percorrido`, `total_litros`, `total_litros_arla` e `media_consumo` em km/l **isolando Arla 32**) e `acerto` (`valor_adiantamento`, `total_pago_empresa`, `total_pago_motorista` excluindo despesas reprovadas, `saldo_acerto` e `situacao`: `REEMBOLSAR_MOTORISTA` / `DEVOLVER_EMPRESA` / `QUITADO`). | *Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-26B** | **Relatório Consolidado Frente/Verso (`GET /relatorios/envelope`):** O sistema deve consolidar por ciclo ou período personalizado o relatório de **Frente** (tabela de abastecimentos com data, `numero_nota`, local, KM, litros, `valor_litro` em até 4 casas, `tanque_cheio`, valor e totais separados de combustível vs. Arla 32) e **Verso** (viagens realizadas expandindo automaticamente `trechos[]`), com exportação em PDF e CSV seguro no Painel Web. | *Admin / Gestor / Motorista* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### 🧾 5. Gestão de Despesas, Cupons Fiscais (QR/OCR) e Auditoria
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-27** | O sistema deve permitir o lançamento de despesas (`POST /despesas`) vinculadas a viagens ativas, bloqueando lançamentos ou sincronizações em viagens com status `cancelada`. | *Motorista / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-28** | As despesas devem ser categorizadas via **Mongoose Discriminators** (`Single Collection Inheritance` na coleção `despesas`), suportando `numero_nota`, `pago_pelo_motorista`, carimbo GPS (`localizacao: { latitude, longitude, precisao }`) e campos específicos por tipo: | *Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| | • **ABASTECIMENTO:** `litros`, `valor_litro` (até **4 casas decimais**), `tipo_combustivel`, `km_atual` e `tanque_cheio`. | | |
| | • **ALIMENTACAO:** `tipo_refeicao`. | | |
| | • **MANUTENCAO:** `oficina_nome`. | | |
| | • **PEDAGIO:** `praca_nome`. | | |
| | • **OUTROS:** descrição detalhada no schema base. | | |
| **RF-29** | O `DespesaDomainValidator` deve validar cronologia, compatibilidade mecânica de combustível, capacidade do tanque e reservatório de Arla 32, **monotonicidade de odômetro** (`km_atual >= km_inicial`, `<= km_final` e `>= ultimoKmAbastecimento`), conferência de bomba conforme `tolerancia_bomba_reais`, políticas de nota/comprovante obrigatórios e atualizar `Veiculo.ultimo_local_abastecimento`. | *Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-30** | As despesas devem suportar anexo, substituição e exclusão de comprovantes fotográficos (`POST/DELETE /despesas/:id/foto`) em Storage S3 (`foto_anexo`). | *Motorista / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-30B** | **Leitura Offline de Cupom Fiscal (QR Code & OCR On-Device) e Anti-Duplicidade:** O mobile deve decodificar 100% offline QR Codes de **NFC-e v1/v2**, **SAT CF-e (SP)**, códigos de barras **DANFE 44 dígitos** e executar **OCR on-device (Google ML Kit)**, gravando `origem_leitura` (`MANUAL | QR_CODE | OCR`), `cnpj_fornecedor`, `numero_nota` e `chave_nfe`. A API deve validar o dígito verificador **Módulo 11** (`ChaveNfeHelper`) e bloquear duplicidade de `chave_nfe` na mesma empresa (`409 Conflict` / rejeição no sync). | *Motorista / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-30C** | **Fluxo de Auditoria de Despesas:** Toda despesa nasce com `status_auditoria: "pendente"` (protegida contra spoofing pelo motorista). Gestores e Administradores podem aprovar ou reprovar com motivo individualmente (`PATCH /despesas/:id/auditoria`) ou em lote (`PATCH /despesas/auditoria/lote`), gerando registro em `AuditLog`. | *Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-30D** | **Edição Auditada de Despesas (`PATCH /despesas/:id`):** Exclusiva para `superAdmin`, `admin` e `gestor`; revalida regras de domínio, monotonicidade e `chave_nfe`, e persiste snapshot `antes`/`depois` e `motivo_edicao` em `AuditLog`. | *Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### 📊 6. Metas de Eficiência, Ranking de Consumo & Analytics
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-31** | O sistema deve permitir CRUD completo, importação em lote (`POST /rotas-metas/importar`) e **importação de presets opcionais** (`GET /rotas-metas/presets`, `POST /rotas-metas/importar-preset`) de `RotaMeta`, definindo origem, `unidade_produtora`, destino, `regime_carga`, `km_padrao`, `versao_tabela` e `metas_por_eixo[]` (`codigo_eixo`, `meta_km_l`, `litros_meta`). | *Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-32** | **Congelamento Server-Side de `meta_snapshot`:** Na criação ou encerramento da viagem (REST ou Sync), o `MediaMetaService` deve resolver a meta no escopo da empresa/matriz (prioridade: `rota_meta_id` → correspondência em `RotaMeta` → fallback `metas_gerais_por_regime`) e congelá-la em `meta_snapshot`, descartando qualquer tentativa de envio de `meta_snapshot` pelo cliente mobile. | *Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-33** | **Ranking de Eficiência & Planilha Mensal (`GET /analytics/media-ranking` e `GET /analytics/media-mensal`):** O sistema deve calcular por motorista e pela frota `media_real`, `meta_ponderada_km_l`, `indice_pct`, `litros_meta`, `saldo_litros`, `saldo_reais` e `economia_pct`, **isolando rigorosamente o Arla 32** da média de consumo do motor. | *Admin / Gestor / Motorista* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### ⏱️ 7. Controle de Jornada CLT (Lei nº 13.103/2015) & Assinatura Digital RDV
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-34** | O sistema deve permitir o registro diário de jornada (`GET/POST /jornadas`, `PATCH/DELETE /jornadas/:id` e sync offline) em `JornadaDiaria`, abrangendo `tipo_dia` (`TRABALHO`, `FOLGA`, `ATESTADO`, `FERIAS`, `MANUTENCAO_BASE`), `cidade_folga`, início/refeição/pernoite (local, hora, KM), `tempo_espera[]`, `eventos[]` (11 categorias), `ocorrencias[]` e cálculo automático de `ciclo_referencia`. | *Motorista / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-35** | **Motor de Conformidade CLT (`JornadaComplianceService`):** O sistema deve avaliar automaticamente cada ciclo com base em `Empresa.configuracoes.rdv`, emitindo alertas estruturados de `REFEICAO_CURTA`, `REFEICAO_NAO_REGISTRADA`, `INTERJORNADA_INSUFICIENTE`, `INTERVALO_DIRECAO_INSUFICIENTE`, `EXCESSO_DIAS_SEM_FOLGA`, `FOLGA_SEM_CIDADE`, `KM_REGRESSIVO_DIA` e `KM_REGRESSIVO_ENTRE_DIAS`. | *Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-36** | **Fechamento e Assinatura Digital Manuscrita:** Disponibilizar consulta consolidada de ciclo (`GET /rdv-fechamentos` e `GET /rdv-fechamentos/ciclo`), assinatura do motorista (`POST /rdv-fechamentos/assinar-motorista` com PNG desenhado no app + confirmação autenticada) e assinatura da empresa (`POST /rdv-fechamentos/:id/assinar-empresa` com PNG desenhado via HTML5 Canvas no Painel Web), gerando **selo criptográfico SHA-256** sobre o `snapshot_canonico_json` (chaves ordenadas determinísticas) e registrando IP, User-Agent e snapshots. | *Motorista / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-37** | **Trava Anti-Rasura (`409 Conflict`) & Verificação de Integridade:** Após assinatura do motorista ou fechamento (`assinado_motorista` / `fechado`), qualquer tentativa de criar, alterar, excluir ou sincronizar jornadas daquele ciclo deve retornar `409 Conflict`. O endpoint `GET /rdv-fechamentos/:id/verificar-integridade` deve recomputar o SHA-256 tanto do snapshot congelado quanto das jornadas atuais no banco para detectar qualquer adulteração. | *Sistema / Auditor / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-38** | **Retificação Formal Versionada (`POST /rdv-fechamentos/:id/retificar`):** Restrita a `admin` e `superAdmin`, exige motivo obrigatório, incrementa `versao_retificacao`, armazena `hash_anterior` em `historico_retificacoes[]`, grava `AuditLog` e altera o status para `retificado` permitindo nova correção e re-assinatura completa. | *Admin / Super Admin* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### 🛰️ 8. Telemetria GPS em Segundo Plano & Auditoria de Rotas
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-39** | **Rastreamento em Segundo Plano (`BackgroundLocationService`):** O app mobile deve capturar coordenadas GPS via Android Foreground Service (notificação persistente) e iOS Background Location **somente enquanto houver viagem `em_andamento`** e `rastreamento.ativo === true`, filtrando leituras por `precisao_maxima_metros`, `distancia_minima_metros` e `intervalo_segundos`, persistindo offline em `PontoGpsCollection`. | *Motorista / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-40** | **Ingestão Idempotente de Telemetria (`POST /viagens/:id/pontos-gps` e `POST /sync/push`):** A API deve receber lotes de `PontoGps` com UUID v4 via `$setOnInsert`, validando posse da viagem, intervalo de coordenadas WGS84 e limite de payload por lote. | *Motorista / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-41** | **Auditoria Automática de Rotas (`GET /viagens/:id/rastreamento`) & Mapa Leaflet (OSM):** A API deve calcular distância geodésica (Haversine), descartar ruído e saltos anômalos, detectar paradas prolongadas, excessos de velocidade, divergência Odômetro×GPS (`DIVERGENCIA_ODOMETRO_GPS`), desvio Meta×GPS (`DESVIO_KM_META`) e despesas fora da trilha (`DESPESA_FORA_DA_ROTA`), com limites parametrizáveis via `.env` (`GPS_DEFAULT_*`, `GPS_TELEPORTE_VELOCIDADE_MAX_KMH`, `GPS_RAIO_PARADA_METROS`, `GPS_RAIO_DESPESA_FORA_ROTA_KM`, `GPS_MAX_PONTOS_MAPA`) e `Empresa.configuracoes.rastreamento`, classificando a viagem (`CONFORME | ATENCAO | CRITICO | SEM_DADOS`). O Painel Web deve renderizar a rota, marcadores e alertas em mapa interativo **Leaflet (OpenStreetMap)**. | *Admin / Gestor / Motorista* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### 🔄 9. Sincronização Bidirecional Offline-First (Sync Engine v2.1)
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-42** | **Push Sync Adaptativo (`POST /sync/push`):** Processar lotes respeitando teto `<= 100 KiB` (`SYNC_PUSH_MAX_BYTES`, retornando `HTTP 413 Payload Too Large` com header `X-Sync-Max-Bytes` e acatando divisão recursiva ao meio por `SyncBatchHelper`) em **ordem topológica estrita (`viagens → despesas → jornadas → pontos_gps`)**, aplicando `bulkWrite` não ordenado, UUID v4, `$setOnInsert` em dados imutáveis e isolamento de erros em `rejeitados` (`erro_validacao`). | *Motorista / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-43** | **Pull Sync Paginado por Cursor Keyset (`GET /sync/pull`):** Fornecer paginação determinística `{ updatedAt: 1, _id: 1 }` com parâmetros `updatedAfter`, `limit` e `cursor`, retornando `has_more`, `next_cursor` e `server_time`. Metadados estáticos (`veiculo`, `veiculos_disponiveis`, `configuracoes_empresa`, `rotas_metas`, `fechamentos_rdv`, `viagens_ativas_ids`, `despesas_ativas_ids`) devem ser trafegados exclusivamente na 1ª página (`is_first_page: true`). | *Motorista / Sistema* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

### 🩺 10. Auditoria Imutável, Painel Web BFF, Monitoramento e Documentação
| ID | Descrição do Requisito | Atores Envolvidos | Prioridade |
|:---:|---|:---:|:---:|
| **RF-44** | **Trilha de Auditoria (`GET /audit-logs`):** Registrar de forma *append-only* em `AuditLog` e disponibilizar consulta filtrável de ações críticas (edição/exclusão/auditoria de despesas e viagens, rotas/metas, jornadas, assinatura/fechamento/retificação RDV). | *Super Admin / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-45** | **Painel Web Gerencial BFF (Next.js 15):** Prover interface web autenticada com proxy BFF (`/api/proxy/[...path]`), bloqueio de acesso de motoristas ao painel administrativo, gerenciamento multi-tenant/filiais e exportação de relatórios em PDF (`jsPDF`) e CSV UTF-8. | *Super Admin / Admin / Gestor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-46** | O sistema deve disponibilizar endpoints de verificação de saúde (`GET /health` na API reportando status do MongoDB/uptime e `GET /api/health` no Painel Web). | *DevOps / Monitor* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |
| **RF-47** | A API deve expor documentação interativa OpenAPI 3.0 via **Swagger UI** (`GET /docs`) contemplando todos os módulos, schemas e respostas padronizadas. | *Desenvolvedores* | ![Alta](https://img.shields.io/badge/Alta-red?style=flat-square) |

---

## ⚙️ Requisitos Não Funcionais (RNF)

Os Requisitos Não Funcionais estabelecem as garantias de **segurança (OWASP Top 10), arquitetura, privacidade, resiliência offline e performance** da plataforma.

### 🛡️ 1. Segurança e Integridade (OWASP Top 10)
- **[RNF-01] Hash Criptográfico de Senhas:** Senhas locais são protegidas com `bcryptjs` utilizando salt configurável antes de qualquer persistência e excluídas por padrão das consultas (`select: false`).
- **[RNF-02] JWT Endurecido (`HS256` Fixado — OWASP A02/A07):** 100% das verificações `jwt.verify` (`AuthMiddleware`, `AuthController`, `AuthService` e `TokenUtil`) fixam explicitamente `{ algorithms: ['HS256'] }`, mitigando ataques de *algorithm confusion* (`alg: none` ou downgrades assimétricos).
- **[RNF-03] Proteção contra NoSQL Injection & Prototype Pollution (OWASP A03):** O `NoSqlSanitizeMiddleware` sanitiza recursivamente `req.body` e `req.query`, removendo chaves iniciadas com `$`, caracteres nulos (`\0`) e propriedades perigosas (`__proto__`, `constructor`, `prototype`).
- **[RNF-04] Validação Estrita em Runtime (Zod v4):** Payloads de entrada (Body, Params e Query Strings) são validados e tipados por schemas Zod antes de atingir a camada de serviço.
- **[RNF-05] Controle de Acesso Contextual (RBAC/ABAC):** `ensurePermission` e `ValidationHelper.resolverEmpresasEscopo` impõem isolamento multi-tenant e ownership estrito por recurso em todas as operações.
- **[RNF-06] Proteção contra Brute Force e DoS:** Rate Limiting em múltiplos níveis (`authRateLimit`, `strictRateLimit`), `trust proxy` limitado por `TRUST_PROXY_HOPS` (evitando spoofing de `X-Forwarded-For`), `SyncPayloadLimitMiddleware` (100 KiB por lote de sync) e `express-fileupload` gravando em `os.tmpdir()` com limite de 50 MB (evitando esgotamento de RAM).
- **[RNF-07] Validação de Magic Bytes e Sanitização XSS em Uploads (OWASP A08):** O `UploadService` valida extensão, MIME type e assinatura binária real — JPEG (`FF D8 FF`) e PNG (`89 50 4E 47`) — antes de processar imagens; SVGs são higienizados via `jsdom` + `DOMPurify`; assinaturas RDV exigem magic bytes PNG e teto de 2 MB.
- **[RNF-08] Segurança Web BFF & Cabeçalhos HTTP:** A API utiliza `helmet` (com CSP) e `CORS_ORIGINS` configurável. O Painel Web Next.js 15 adota arquitetura BFF (`/api/proxy/[...path]` com allowlist de endpoints), mantém tokens de sessão exclusivamente em cookies `HttpOnly` (`SameSite=Lax`, `Secure` em produção) com refresh transparente no servidor e aplica os headers `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` e `Permissions-Policy`.
- **[RNF-09] Mitigação de XSS em Mapas e CSV Formula Injection:** Popups renderizados pelo mapa Leaflet passam por escape HTML estrito (`escapeHtml`), e exportações CSV (`export-csv.ts`) neutralizam células iniciadas por `=`, `+`, `-`, `@`, `\t` ou `\r` prefixando apóstrofo simples.
- **[RNF-10] Imutabilidade Criptográfica e Trilha Append-Only:** `AuditLog` opera em modo somente inserção (sem `updatedAt`, com timestamps UTC ISO completos); fechamentos RDV utilizam canonicalização determinística de JSON + selagem `SHA-256`.

### 🚀 2. Arquitetura, Engenharia de Software e Observabilidade
- **[RNF-11] Arquitetura em Camadas e BFF:** API Express 5 estruturada em `Routes -> Controllers -> Services -> Repositories -> Models`, com validadores de domínio reutilizados entre REST e Sync; Painel Next.js 15 estruturado com App Router, middleware RBAC server-side e proxy BFF.
- **[RNF-12] Armazenamento Desacoplado de Mídias:** Comprovantes, fotos de perfil, logotipos e assinaturas são otimizados via `sharp` (JPEG progressivo `mozjpeg`) e armazenados em Object Storage compatível com S3 (`MinIO/Garage`), com deleção em background por *Exponential Backoff* e purga automática de fotos locais antigas no mobile (`StorageCleanerService`).
- **[RNF-13] Tratamento Centralizado de Erros:** Middleware global `errorHandler` padroniza exceções (Zod, Mongoose, duplicidade, JWT, limite de payload), associa um `errorId` UUID para rastreamento e oculta detalhes internos em produção.
- **[RNF-14] Logging Estruturado e Rotação:** `winston` com `winston-daily-rotate-file` (console, combinado e erros) e monitoramento opcional de rotas via `LogRoutesMiddleware` controlado por `DEBUGLOG`.
- **[RNF-15] Privacidade e Eficiência Energética na Telemetria:** O rastreamento GPS em segundo plano funciona exclusivamente durante viagens `em_andamento` com notificação transparente do sistema operacional e filtro de deslocamento/intervalo para preservação de bateria.
- **[RNF-16] Qualidade e Testes Automatizados:** Cobertura de testes automatizados com **Vitest + Supertest + `mongodb-memory-server`** na API, **Vitest** no Painel Web e **`flutter_test`** no aplicativo mobile.

### 📈 3. Banco de Dados, Offline-First e Performance
- **[RNF-17] Identificadores Universais Distribuídos (UUID v4):** `Viagem`, `Despesa`, `JornadaDiaria` e `PontoGps` utilizam `_id` em `String` (UUID v4), eliminando colisões e mapeamento de IDs em fluxos offline.
- **[RNF-18] Persistência Local Isolada por Motorista (IsarDB):** Banco local embarcado no Flutter com 5 coleções (`ViagemCollection`, `DespesaCollection`, `RotaMetaCollection`, `JornadaDiariaCollection`, `PontoGpsCollection`) e instância isolada `user_<id>`.
- **[RNF-19] Índices Compostos e Restrições de Unicidade:** Índices únicos em placa, e-mail, CPF, CNH, `googleId`, índice único parcial `{ empresa_id, numero_frota }`, índices compostos únicos `{ usuario_id, data_referencia }` (jornadas) e `{ empresa_id, usuario_id, ciclo_referencia }` (fechamentos RDV), além de índices de consulta em `chave_nfe`, `status_auditoria`, `pontos_gps (viagem_id, capturado_em)` e `audit_logs (empresa_id, createdAt)`.
- **[RNF-20] Paginação Keyset no Sync e Exportação Completa:** `/sync/pull` utiliza cursor keyset `{ updatedAt: 1, _id: 1 }` com complexidade previsível; listagens gerenciais usam `mongoose-paginate-v2` com suporte a `todos=true`/`limite=0` para relatórios completos.
- **[RNF-21] Downsampling Geoespacial e Compressão HTTP:** `RotaAuditoriaService` aplica downsampling uniforme (`GPS_MAX_PONTOS_MAPA=1500`) mantendo início e fim da trilha para renderização fluida no Leaflet; a API aplica compressão gzip/deflate via middleware `compression`.
- **[RNF-22] Consistência Temporal e Fusos Horários:** `mongooseBrazilianDatePlugin` padroniza datas em entidades cadastrais, enquanto `JornadaDiaria`, `FechamentoRdv` e `AuditLog` preservam datas civis `YYYY-MM-DD` e timestamps UTC ISO completos para cálculos CLT, selagem SHA-256 e auditoria, respeitando `Empresa.configuracoes.timezone`.
