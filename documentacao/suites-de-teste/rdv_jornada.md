# Plano de Teste: Jornada Diária CLT e Fechamento RDV (RDV e Jornada)

Esta documentação detalha os testes unitários de serviços e testes de integração HTTP implementados para o módulo de **Diário de Bordo / Jornada Diária (Lei do Motorista — CLT), Motor de Compliance Parametrizado, Fechamento de Ciclo RDV com Assinatura Dupla, Selo Criptográfico SHA-256, Trava Anti-Rasura e Retificação Auditada**.

Arquivos correspondentes:
- **Motor de Compliance CLT:** [`src/test/services/JornadaComplianceService.test.js`](../../src/test/services/JornadaComplianceService.test.js) (2 testes)
- **Serviço de Jornadas Diárias:** [`src/test/services/JornadaService.test.js`](../../src/test/services/JornadaService.test.js) (2 testes)
- **Serviço de Fechamento RDV:** [`src/test/services/FechamentoRdvService.test.js`](../../src/test/services/FechamentoRdvService.test.js) (1 teste de ciclo de vida completo)
- **Rotas HTTP:** [`src/test/routes/jornadaRdvRoutes.test.js`](../../src/test/routes/jornadaRdvRoutes.test.js) (1 teste de integração completo)

---

### Motor de Compliance CLT Parametrizado (`JornadaComplianceService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Alertas CLT Parametrizados por Empresa (Zero Hardcode)** | Avalia o ciclo de jornadas respeitando os limiares definidos em `Empresa.configuracoes.rdv` (`refeicao_minima_minutos`, `interjornada_minima_minutos`, `max_dias_sem_folga`) e consolida `km_rodado_total` e `dias_trabalhados`. | `JornadaComplianceService.avaliarCiclo()` com 4 dias consecutivos contendo refeição de 30 min (< 60), descanso de 7h (< 11h) e `max_dias_sem_folga: 3`. | Gera alertas `REFEICAO_CURTA`, `INTERJORNADA_INSUFICIENTE` e `EXCESSO_DIAS_SEM_FOLGA`, além de `km_rodado_total: 1420` e `dias_trabalhados: 4`. |
| **Anomalias Operacionais e Consistência Diária** | Detecta regressão de odômetro dentro do dia, ausência de intervalo de refeição em jornada superior a 6 horas e dia de folga sem indicação de cidade. | `JornadaComplianceService.avaliarCiclo()` com `pernoite.km < inicio_jornada.km`, `refeicao` vazia em jornada de 9h e `FOLGA` com `cidade_folga: ''`. | Gera alertas `KM_REGRESSIVO_DIA`, `REFEICAO_NAO_REGISTRADA` e `FOLGA_SEM_CIDADE`. |

---

### Gestão de Jornadas Diárias (`JornadaService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Ciclo 21→20, Preservação de Eventos/Ocorrências e `data_referencia` Imutável** | Calcula automaticamente `ciclo_referencia` (`2026-11-21` → `'2026-12'`), preserva `eventos` e `ocorrencias` em atualizações parciais feitas pelo gestor e impede alteração de `data_referencia` via `atualizarPorId()`. | Criação via `salvarOuAtualizar()` com eventos e ocorrências, edição parcial pelo gestor sem reenviar arrays e chamada a `atualizarPorId()` tentando mudar a data. | `ciclo_referencia: '2026-12'`; `eventos` e `ocorrencias` permanecem preservados (1 cada); `data_referencia` permanece `'2026-11-21'`. |
| **RBAC Multi-Tenant e Validação de Query Params** | Bloqueia gestor tentando registrar jornada de motorista de outra empresa e rejeita `usuario_id` ou `ciclo` malformados. | `salvarOuAtualizar()` cross-tenant e `service.listar()` com `usuario_id: 'invalido'` e `ciclo: '2026-13'`. | Lança `CustomError` `403` no acesso cross-tenant e `400` (`field: 'usuario_id'` e `field: 'ciclo'`) para filtros inválidos. |

---

### Fechamento de Ciclo, Selo SHA-256, Anti-Rasura e Retificação (`FechamentoRdvService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Assinatura do Motorista com Confirmação de Senha e Hash SHA-256** | Valida `senha_confirmacao` (rejeitando senha errada com `401`), persiste assinatura PNG, grava `rg_snapshot` e gera selo `hash_sha256` determinístico de 64 hexadecimais. | Tentativa com senha incorreta seguida de `assinarMotorista()` com senha válida, `termo_aceite: true` e PNG base64. | Senha incorreta lança `401`; assinatura válida retorna `status: 'assinado_motorista'`, `hash_sha256` de 64 caracteres hex e `rg_snapshot`. |
| **Trava Anti-Rasura Pós-Assinatura (`409 Conflict`)** | Impede qualquer alteração ou reenvio de jornada em data pertencente a ciclo já assinado. | Chamada a `jornadaService.salvarOuAtualizar()` na data `2026-11-21` após assinatura do ciclo `2026-12`. | Lança `CustomError` (409). |
| **Contra-Assinatura da Empresa e Detecção de Adulteração no Banco** | Permite ao admin fechar formalmente o ciclo (`status: 'fechado'`), confirma integridade quando inalterado e detecta adulteração direta no MongoDB via recálculo do SHA-256. | `assinarEmpresa()`, `verificarIntegridade()`, `JornadaDiaria.updateOne()` alterando horário diretamente no banco e novo `verificarIntegridade()`. | Retorna `integro: true` antes da adulteração e `integro: false` / `banco_integro: false` após alteração direta no banco. |
| **Retificação Formal, Reassinatura Limpa e Proteção de Snapshot Interno** | Permite retificação formal incrementando `versao_retificacao` e preservando `hash_anterior` (bloqueando segunda retificação simultânea com `409`); ao reassinar após correção, limpa obrigatoriamente a `assinatura_empresa` anterior; `obterCicloCompleto()` omite `snapshot_canonico_json`. | `retificar()`, tentativa duplicada de `retificar()`, edição da jornada, nova `assinarMotorista()` e consulta `obterCicloCompleto()`. | `status: 'retificado'`, `versao_retificacao: 1`, duplicata retorna `409`; após reassinar, `assinatura_empresa.confirmado_em` é `null` e `imagem_url` é `''`; `snapshot_canonico_json` fica `undefined` na resposta. |

---

### Fluxo HTTP Completo (`jornadaRoutes` + `fechamentoRdvRoutes`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Ciclo HTTP End-to-End de Jornada e Fechamento RDV** | Valida via Supertest o fluxo completo de lançamento, assinatura, bloqueio anti-rasura, consulta consolidada do ciclo, contra-assinatura, verificação SHA-256 e retificação. | Sequência HTTP: `POST /jornadas` (201) → `POST /rdv-fechamentos/assinar-motorista` (201) → `POST /jornadas` bloqueado (409) → `GET /rdv-fechamentos/ciclo` (200) → `POST /rdv-fechamentos/:id/assinar-empresa` (200) → `GET /rdv-fechamentos/:id/verificar-integridade` (200) → `POST /rdv-fechamentos/:id/retificar` (200). | Todos os status codes, transições de estado (`assinado_motorista` → `fechado` → `retificado`), `frente_dias` e `integro: true` são validados ponta a ponta. |
