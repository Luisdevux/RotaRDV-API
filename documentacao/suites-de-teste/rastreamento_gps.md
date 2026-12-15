# Plano de Teste: Rastreamento GPS, Auditoria de Rotas, Lotes HTTP 413 e Chave Fiscal

Esta documentação detalha os testes unitários e de integração HTTP implementados para os módulos de **Rastreamento GPS Offline-First, Cálculo Geodésico Haversine, Detecção de Anomalias de Rota (Velocidade, Paradas, Desvios e Saltos GPS), Limite de Lotes de Sincronização (HTTP 413 > 100 KiB), Pull Paginado por Cursor e Validação Offline de Chave NF-e / NFC-e (Módulo 11)**.

Arquivos correspondentes:
- **Serviço de Auditoria de Rotas GPS:** [`src/test/services/RotaAuditoriaService.test.js`](../../src/test/services/RotaAuditoriaService.test.js) (3 testes)
- **Rotas HTTP de Sync em Lotes e Rastreamento:** [`src/test/routes/syncAndRotaAuditoriaRoutes.test.js`](../../src/test/routes/syncAndRotaAuditoriaRoutes.test.js) (2 testes)
- **Validador Offline de Chave NF-e / NFC-e:** [`src/test/utils/chaveNfeHelper.test.js`](../../src/test/utils/chaveNfeHelper.test.js) (2 testes)

---

### Cálculo Geodésico, Filtragem de Ruído e Detecção de Anomalias (`RotaAuditoriaService`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Cálculo de Distância Haversine** | Calcula a distância geodésica entre duas coordenadas (latitude/longitude) com precisão compatível com a curvatura terrestre. | `calcularDistanciaHaversineKm(-8.7619, -63.9039, -9.9133, -63.0408)` (Porto Velho → Ariquemes). | Retorna distância entre `150` km e `170` km (~159 km em linha reta). |
| **Análise Completa de Trilha GPS e Detecção de Anomalias** | Filtra pontos com precisão ruim (> `precisao_maxima_metros`), descarta saltos anômalos (> 180 km/h) da distância acumulada e detecta excesso de velocidade, parada prolongada, divergência entre odômetro e GPS e despesa geolocalizada fora da rota. | `analisarTrilhaGps()` com trilha contendo deslocamento normal, pico de `108 km/h` (> 85 km/h), parada de `25 min` (>= 15 min), salto de teleporte (> 1000 km), ponto ruidoso (`precisao: 450m`), odômetro `80 km` vs. GPS `~22 km` e abastecimento a `~33 km` da trilha. | Classifica `status_auditoria_rota: 'CRITICO'`, mantém `distancia_gps_km` entre `20` e `30` km, contabiliza `1` excesso de velocidade, `1` parada (`25 min`), marca `fora_da_rota: true` na despesa e emite alertas `DIVERGENCIA_ODOMETRO_GPS`, `EXCESSO_VELOCIDADE`, `DESPESA_FORA_DA_ROTA` e `SALTO_GPS_SUSPEITO`. |
| **Persistência Idempotente em Lote e Isolamento Multi-Tenant** | Persiste lotes de pontos GPS por UUID v4 sem duplicação em reenvios, retorna auditoria `CONFORME` para trilha regular e bloqueia consulta cross-tenant. | `service.registrarPontosLote()` chamado 2 vezes com os mesmos UUIDs, `service.obterAuditoriaRota()` pelo motorista e tentativa pelo admin de outra empresa. | 1º envio insere `2` pontos; 2º envio insere `0`; auditoria retorna `status_auditoria_rota: 'CONFORME'` com `total_pontos_validos: 2`; admin de outro tenant recebe `CustomError` (403). |

---

### Rotas HTTP: Lotes HTTP 413, Pull Paginado por Cursor e Auditoria de Rota (`syncAndRotaAuditoriaRoutes`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Limite de Payload de Lote HTTP 413 (> 100 KiB)** | Bloqueia requisições `POST /sync/push` acima de `102400` bytes (100 KiB), informando o teto via header `X-Sync-Max-Bytes` e metadados no payload de erro para particionamento adaptativo pelo cliente móvel. | Requisição `POST /sync/push` autenticada com payload de ~115 KiB. | Retorna HTTP `413 Payload Too Large`, header `X-Sync-Max-Bytes: 102400` e `errors[0]` contendo `max_bytes: 102400` e `received_bytes > 102400`. |
| **Push em Lote com `pontos_gps`, Pull Paginado por Cursor e `GET /viagens/:id/rastreamento`** | Processa viagens e `pontos_gps` em lote válido (< 100 KiB), pagina `GET /sync/pull` via `limit` e `cursor` omitindo metadados estáticos após a página 1, rejeita cursores malformados e expõe auditoria GPS respeitando isolamento multi-tenant. | `POST /sync/push` (3 viagens + 2 pontos GPS) → `GET /sync/pull?limit=2` (P1) → `GET /sync/pull?limit=2&cursor=...` (P2) → `cursor` corrompido → `GET /viagens/:id/rastreamento` (dono e admin de outra empresa). | Push retorna `viagensUpserted: 3`, `pontosGpsUpserted: 2`; P1 retorna `2` viagens, `has_more: true`, `is_first_page: true`, `server_time` e `viagens_ativas_ids`; P2 retorna `1` viagem, `has_more: false`, `next_cursor: null` sem `viagens_ativas_ids`; cursor inválido retorna `400`; rastreamento retorna `200` (`CONFORME`) para o titular e `403` para outra empresa. |

---

### Validação e Extração Determinística de Chave Fiscal (`ChaveNfeHelper`)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Validação Módulo 11 e Extração Offline** | Remove espaços de formatação, valida o dígito verificador Módulo 11 de chaves de acesso de 44 dígitos (NF-e modelo 55 / NFC-e modelo 65) e extrai metadados fiscais deterministicamente offline. | `sanitizarChaveNfe()`, `isValidChaveNfe()` e `parseChaveNfe()` com chave NFC-e formatada em blocos de 4 dígitos. | Retorna `true` e objeto `{ chave_nfe, uf: 'RO', ano: 2026, mes: 12, cnpj_fornecedor: '11222333000181', modelo: '65', serie: '1', numero_nota: '382633' }`. |
| **Rejeição de Chave Adulterada, UF ou Modelo Inválido** | Rejeita chaves com dígito verificador corrompido, código de UF inexistente (`99`), modelo fiscal fora do padrão (`01`) ou comprimento incorreto. | `isValidChaveNfe()` e `parseChaveNfe()` com chave adulterada, `cUF: '99'`, `mod: '01'` e `'12345'`. | `isValidChaveNfe()` retorna `false` em todos os cenários e `parseChaveNfe()` retorna `null`. |
