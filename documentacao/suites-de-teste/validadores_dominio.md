# Plano de Teste: Validadores de Domínio, Helpers e Segurança OWASP

Esta documentação detalha os testes unitários aplicados sobre os **Validadores de Invariantes de Domínio** (`ViagemDomainValidator`, `DespesaDomainValidator`), **Helpers de Validação e Permissão** (`ValidationHelper`, `PermissionHelper`), **Configurações e Ciclos Operacionais** (`EmpresaConfigHelper`), **Chave Fiscal NF-e/NFC-e Módulo 11** (`ChaveNfeHelper`) e **Middlewares de Segurança OWASP e Configurações ENV** (`NoSqlSanitizeMiddleware`, `SyncPayloadLimitMiddleware`, parâmetros GPS).

Arquivos correspondentes:
- **Validadores de Domínio:** [`src/test/utils/domainValidators.test.js`](../../src/test/utils/domainValidators.test.js) (13 testes)
- **Helpers de Validação e Permissão:** [`src/test/utils/validationHelper.test.js`](../../src/test/utils/validationHelper.test.js) (10 testes)
- **Configurações Corporativas e Ciclos:** [`src/test/utils/empresaConfigHelper.test.js`](../../src/test/utils/empresaConfigHelper.test.js) (4 testes)
- **Segurança OWASP e ENV:** [`src/test/utils/securityMiddlewares.test.js`](../../src/test/utils/securityMiddlewares.test.js) (2 testes)
- **Chave Fiscal Módulo 11 (referência cruzada):** [`src/test/utils/chaveNfeHelper.test.js`](../../src/test/utils/chaveNfeHelper.test.js) (2 testes, também catalogado em [`rastreamento_gps.md`](./rastreamento_gps.md))

---

### Invariantes de Viagem (`ViagemDomainValidator`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Viagem Íntegra** | Aprova o documento de viagem quando todos os campos obrigatórios e invariantes lógicas são atendidos. | Execução de `ViagemDomainValidator.validar()` com odômetro positivo e datas coerentes. | Retorna `{ valido: true }`. |
| **Odômetro Inicial Negativo** | Rejeita viagens com quilometragem inicial negativa. | Validação de viagem com `km_inicial < 0`. | Retorna `{ valido: false, campo: 'km_inicial' }`. |
| **Inversão Temporal de Datas** | Impede que `data_fim` seja registrada cronologicamente anterior a `data_inicio`. | Validação com `data_fim` anterior a `data_inicio`. | Retorna `{ valido: false, campo: 'data_fim' }`. |
| **Status de Viagem Inválido** | Rejeita status desconhecidos fora do enum do domínio. | Validação com `status: 'status_inexistente'`. | Retorna `{ valido: false, campo: 'status' }`. |
| **Não-Regressão de KM no Encerramento** | Impede o fechamento de viagem com `km_final` menor que `km_inicial`. | Validação de viagem concluída com `km_final < km_inicial`. | Retorna `{ valido: false, campo: 'km_final' }`. |

---

### Invariantes de Despesa (`DespesaDomainValidator`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Despesa Simples em Viagem Ativa** | Aprova lançamento financeiro realizado dentro do período de vigência de uma viagem aberta. | Execução de `DespesaDomainValidator.validar()` para alimentação com valor positivo. | Retorna `{ valido: true }`. |
| **Valor Total Zerado ou Negativo** | Rejeita despesas cujo montante seja menor ou igual a zero. | Validação com `valor_total <= 0`. | Retorna `{ valido: false, campo: 'valor_total' }`. |
| **Despesa em Viagem Cancelada** | Impede o lançamento financeiro associado a viagens canceladas. | Validação de despesa vinculada a viagem com status `cancelada`. | Retorna `{ valido: false, campo: 'viagem_id' }`. |
| **Despesa Cronologicamente Prévia** | Rejeita comprovantes com data anterior à partida da viagem. | Validação com `data` anterior ao `data_inicio` da viagem. | Retorna `{ valido: false, campo: 'data' }`. |
| **Consistência de Abastecimento** | Valida integridade de `litros * valor_litro == valor_total` e `km_atual >= km_inicial`. | Validação de abastecimento com valores consistentes. | Retorna `{ valido: true }`. |
| **Divergência de Cálculo de Combustível** | Rejeita abastecimento quando `litros * valor_litro` diverge de `valor_total`. | Validação com `100 * 6.00 != 750`. | Retorna `{ valido: false, campo: 'valor_total' }`. |
| **Odômetro Menor que a Partida** | Impede registro de abastecimento com `km_atual < km_inicial`. | Validação com `km_atual: 19500` em viagem com `km_inicial: 20000`. | Retorna `{ valido: false, campo: 'km_atual' }`. |
| **Políticas Configuráveis da Transportadora** | Respeita `exigirNumeroNota`, `exigirComprovante` (aplicado apenas a `ABASTECIMENTO`), `toleranciaBombaReais` e monotonicidade via `ultimoKmAbastecimento`. | Validações combinadas passando objeto de opções parametrizadas ao `DespesaDomainValidator.validar()`. | Rejeita falta de `numero_nota`/`foto_anexo` em abastecimento, aprova alimentação sem foto, respeita tolerância configurada e barra `km_atual < ultimoKmAbastecimento`. |

---

### Helpers de Documentos e Validação (`ValidationHelper`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Validação de CPF** | Valida dígitos verificadores oficiais de CPF e rejeita sequências repetidas, formatos inválidos e valores nulos. | Execução de `ValidationHelper.isValidCpf()` com CPFs válidos e inválidos. | Retorna `true` apenas para CPFs íntegros. |
| **Validação de CNPJ Clássico** | Valida algoritmo Módulo 11 para CNPJs numéricos de 14 dígitos. | Execução de `ValidationHelper.isValidCnpj()` com CNPJ numérico válido e inválido. | Retorna `true` para formato regular e `false` para sequências zeradas ou inválidas. |
| **CNPJ Alfanumérico (IN RFB 2.229/2024)** | Suporta o novo padrão alfanumérico da Receita Federal (ASCII - 48 e pesos Módulo 11), com ou sem máscara e case-insensitive. | Execução de `ValidationHelper.isValidCnpj()` com `'12ABC345000188'`, `'12.ABC.345/0001-88'`, `'12abc345000188'` e DVs inválidos. | Retorna `true` para entradas conformes e `false` quando os dígitos verificadores divergem. |
| **Garantia de Existência (`ensureExists`)** | Retorna o documento consultado se estiver definido, ou lança `CustomError` 404 caso seja nulo/indefinido. | Execução de `ValidationHelper.ensureExists()` com objeto válido e com `null`. | Retorna o objeto se existir; lança `CustomError` (404, `resourceNotFound`, `field: 'Motorista'`) se nulo. |

---

### Controle de Acesso e Escopo (`PermissionHelper`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Autorização Irrestrita de SuperAdmin** | Concede acesso global ao `superAdmin` independentemente do tenant. | `ensurePermission()` com `superAdmin` acessando recurso de outra empresa. | Retorna `{ isSuperAdmin: true }`. |
| **Autorização de Gestor Co-Tenant** | Autoriza gestores e administradores a operarem recursos da própria empresa. | `ensurePermission()` com `usuario.empresa_id === entidade.empresa_id`. | Retorna `{ isGestor: true }`. |
| **Bloqueio de Gestor Cross-Tenant** | Veta tentativa de gestor acessar ou manipular recursos de outra transportadora. | `ensurePermission()` com identificadores de empresa distintos. | Lança `CustomError` (403, `permissionError`). |
| **Propriedade Individual do Motorista** | Autoriza condutores apenas quando são proprietários do recurso (`isOwner: true`). | `ensurePermission()` para motorista com `isOwner: true`. | Retorna `{ isDriver: true }`. |
| **Bloqueio de Motorista Não-Proprietário** | Impede motoristas de acessarem ou modificarem dados de terceiros. | `ensurePermission()` para motorista com `isOwner: false`. | Lança `CustomError` (403). |

---

### Configurações da Empresa e Ciclos Operacionais (`EmpresaConfigHelper`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Cálculo de Ciclo Operacional 21→20 (Virada de Mês e Ano)** | Calcula corretamente o ciclo operacional de fechamento mensal do dia 21 de um mês ao dia 20 do mês seguinte, inclusive na virada de ano. | Chamadas a `calcularCicloReferencia('2025-11-29', 21)`, `('2025-12-20', 21)` e `('2025-12-21', 21)`. | Retorna `2025-12` (`2025-11-21` a `2025-12-20`) para as duas primeiras datas e `2026-01` (`2025-12-21` a `2026-01-20`) para `2025-12-21`. |
| **Ciclo de Mês Civil Padrão (`dia_inicio_ciclo = 1`)** | Suporta ciclos iniciados no dia 1º respeitando fevereiro comum e anos bissextos. | Chamadas a `obterIntervaloCiclo('2025-02', 1)` e `obterIntervaloCiclo('2024-02', 1)`. | Retorna fim `2025-02-28` em ano comum e `2024-02-29` em ano bissexto. |
| **Mesclagem Profunda de Configurações (`mergeDeepConfig`)** | Aplica atualizações parciais em subárvores (`rdv`, `combustivel`) sem apagar os demais parâmetros padrão. | `mergeDeepConfig(getDefaultEmpresaConfiguracoes(), { rdv: { dia_inicio_ciclo: 10 }, combustivel: { tolerancia_bomba_reais: 0.35 } })`. | Atualiza apenas os campos fornecidos e preserva `refeicao_minima_minutos` e `casas_decimais_valor_litro: 4`. |
| **Herança de Configurações Matriz → Filial** | Resolve as configurações efetivas herdando `timezone`, regras `rdv` e `combustivel` da matriz quando `herdar_configuracoes_matriz = true`. | Criação de matriz customizada e filial com `herdar_configuracoes_matriz: true`, consultando `resolverConfiguracoesEmpresa()`. | Filial resolve `timezone: 'America/Cuiaba'`, `dia_inicio_ciclo: 15`, `max_dias_sem_folga: 6`, `exigir_numero_nota_abastecimento: true` e `tolerancia_bomba_reais: 0.25`. |

---

### Validação de Chave Fiscal NF-e / NFC-e Módulo 11 (`ChaveNfeHelper`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Validação Módulo 11 e Extração Determinística Offline** | Sanitiza formatação de espaços, valida o dígito verificador Módulo 11 da chave de 44 dígitos e extrai metadados fiscais localmente sem consulta externa. | Chamadas a `sanitizarChaveNfe()`, `isValidChaveNfe()` e `parseChaveNfe()` com chave NFC-e (modelo `65`) formatada em blocos de 4 dígitos. | Retorna `true` e extrai `{ chave_nfe, uf: 'RO', ano: 2026, mes: 12, cnpj_fornecedor: '11222333000181', modelo: '65', serie: '1', numero_nota: '382633' }`. |
| **Rejeição de Chaves Adulteradas ou Fora do Padrão** | Rejeita chaves com dígito verificador incorreto, código de UF inexistente, modelo fiscal inválido ou tamanho diferente de 44 dígitos. | Execução de `isValidChaveNfe()` e `parseChaveNfe()` com DV alterado, `cUF: '99'`, `mod: '01'` e string curta `'12345'`. | `isValidChaveNfe()` retorna `false` em todos os casos e `parseChaveNfe()` retorna `null`. |

---

### Segurança OWASP e Configurações via Variáveis de Ambiente (`securityMiddlewares`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Sanitização contra NoSQL Injection e Prototype Pollution** | Remove recursivamente operadores MongoDB iniciados com `$` (`$ne`, `$where`, `$regex`) e chaves perigosas (`constructor`) em `req.body` (incluindo arrays aninhados) e `req.query`. | Execução direta de `noSqlSanitizeMiddleware(req, res, next)` com payload malicioso contendo `$ne`, `$where`, `constructor` e `$regex`. | Chama `next()`, preserva campos legítimos (`email`, `ok`, `busca`) e expurga todas as chaves maliciosas. |
| **Parâmetros via ENV com Clamping Seguro** | Lê `SYNC_PUSH_MAX_BYTES` (com fallback para `DEFAULT_SYNC_PUSH_MAX_BYTES`) e parâmetros de auditoria GPS (`GPS_TELEPORTE_VELOCIDADE_MAX_KMH`, `GPS_RAIO_PARADA_METROS`, `GPS_RAIO_DESPESA_FORA_ROTA_KM`, `GPS_MAX_PONTOS_MAPA`). | Execução de `getSyncPushMaxBytes()` e `getGpsAuditoriaEnvConfig()` com variáveis ausentes e personalizadas. | Retorna o valor padrão quando ausente e converte/aplica clamping seguro para os valores definidos em ambiente (`65536`, `210 km/h`, `0.2 km`, `8 km`, `900` pontos). |
