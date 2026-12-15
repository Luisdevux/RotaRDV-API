# Diagrama de Containers (C4 Model - Nível 2)

O **Diagrama de Containers** do modelo **C4 (C4 Model for Software Architecture)** descreve a arquitetura de software em alto nível, mapeando as unidades executáveis e armazenamentos independentes que compõem o ecossistema **RotaRDV**, suas responsabilidades, tecnologias utilizadas e protocolos de comunicação.

> [!NOTE]
> No modelo C4, o termo **"Container"** representa qualquer unidade executável ou repositório de dados independente (aplicativo móvel, painel web BFF, API backend, banco de dados, object storage). Na camada de servidor do RotaRDV, os containers de aplicação e persistência operam também como containers Docker orquestrados em Kubernetes (K3s).

---

## Containers do Sistema RotaRDV

1. **Aplicativo Móvel (`mobile_app`):**
   - **Tecnologia:** Flutter / Dart / Dio / `geolocator` / `mobile_scanner` / Google ML Kit OCR.
   - **Responsabilidade:** Interface **100% Offline-First** sob arquitetura MVVM (Provider), permitindo aos motoristas abrir e encerrar viagens, capturar telemetria GPS em segundo plano (`BackgroundLocationService`), ler cupons fiscais via QR Code/OCR com validação Módulo 11, lançar despesas e apontar a jornada diária RDV com assinatura manuscrita PNG (`SignaturePadWidget`).
   - **Sincronização:** `SyncService` + `SyncBatchHelper` (lotes `<= 90 KiB`, divisão recursiva em HTTP 413 via `X-Sync-Max-Bytes`, ordem topológica `viagens → despesas → jornadas → pontos_gps`, Pull paginado por cursor keyset e limpeza local > 15 dias).
   - **Protocolo:** HTTPS / JSON REST + Multipart (Porta 443 via Cloudflare Edge, Bearer JWT `HS256`).

2. **Banco de Dados Embarcado (`isar_db`):**
   - **Tecnologia:** Isar Database (NoSQL nativo em C++/Rust, isolado por usuário `user_<id>`).
   - **Responsabilidade:** Fonte da verdade local com latência zero no dispositivo móvel, persistindo 5 coleções (`ViagemCollection`, `DespesaCollection`, `RotaMetaCollection`, `JornadaDiariaCollection` e `PontoGpsCollection`).

3. **Navegador Web Gerencial (`web_browser`):**
   - **Tecnologia:** SPA/SSR React 19 + TanStack Query + Recharts + Leaflet 1.9.4 + jsPDF.
   - **Responsabilidade:** Operação administrativa de gestores e administradores (dashboards de KPIs, auditoria de despesas, metas de média por rota, controle de jornada CLT e fechamento RDV, exportação PDF/CSV e mapa interativo de auditoria de rotas via OpenStreetMap).
   - **Segurança:** Autenticação via cookie `HttpOnly` / `SameSite=Lax` / `Secure`; tokens JWT nunca são expostos ao JavaScript do navegador.

4. **Cloudflare Edge & Tunnel (`cf_edge` / `cf_tunnel`):**
   - **Tecnologia:** Cloudflare Anycast WAF/DNS/TLS + daemon `cloudflared` em Pod K3s (`kube-system`).
   - **Responsabilidade:** Proteção DDoS, terminação SSL/TLS e túnel outbound criptografado Zero Trust até o cluster K3s na Oracle Cloud, dispensando portas públicas abertas no firewall da OCI.

5. **Traefik Ingress Controller (`traefik`):**
   - **Tecnologia:** Traefik v2 em Pod K3s (`kube-system`).
   - **Responsabilidade:** Roteamento interno HTTP/HTTPS por Host Header para os serviços do cluster (`rotardv.luisfelipe.dpdns.org` → Painel Web; `rotardv-api.luisfelipe.dpdns.org` → API RESTful; `luisfelipe.dpdns.org` → monitoramento `vmcontrol`).

6. **Painel Web & BFF (`painel_web`):**
   - **Tecnologia:** Next.js 15 / React 19 / NextAuth.js / Node.js 20 Alpine (Pod K3s em `rotardv-prod`, Porta 3000 via `rotardv-painel-service:80`).
   - **Responsabilidade:** Renderização do painel corporativo, gestão de sessão server-side em cookie criptografado `HttpOnly`, guarda RBAC de rotas (`superAdmin`, `admin`, `gestor`) e proxy BFF `/api/proxy/[...path]` com allowlist de endpoints e renovação silenciosa de access token diretamente pela rede interna do cluster (`http://rotardv-api-service.rotardv-prod.svc.cluster.local`).

7. **API Gateway & Backend (`backend_api`):**
   - **Tecnologia:** Node.js 22 / Express 5.2 / Mongoose 9 / Zod v4 (Pod K3s em `rotardv-prod`, Porta 5040 via `rotardv-api-service:80`).
   - **Responsabilidade:** Regras de negócio multi-tenant (`empresa_id`), autorização RBAC/ABAC, JWT com algoritmo `HS256` fixado, sanitização NoSQL, `SyncPayloadLimitMiddleware` (`100 KiB` + `X-Sync-Max-Bytes`), congelamento de `meta_snapshot`, auditoria de rotas GPS (Haversine), validação Módulo 11 e anti-duplicidade `chave_nfe`, compliance de jornada CLT, selo criptográfico SHA-256 de fechamento RDV, trilha `AuditLog`, e pipeline de mídia com validação de magic bytes + Sharp `mozjpeg` 80% + DOMPurify SVG.

8. **Banco de Dados de Aplicação (`mongodb`):**
   - **Tecnologia:** MongoDB 8 (StatefulSet `mongodb-0` em `rotardv-prod` com PVC `mongodb-rotardv-pvc` `local-path` SSD).
   - **Responsabilidade:** Armazenamento persistente das coleções `empresas`, `usuarios`, `veiculos`, `viagens`, `despesas` (Single Collection Inheritance via Discriminators), `rotas_metas`, `jornadas_diarias`, `fechamentos_rdv`, `pontos_gps`, `audit_logs` e `hermes_api_keys`.
   - **Protocolo:** MongoDB Wire Protocol (Service `mongodb-rotardv:27017`).

9. **Object Storage Nuvem (`garage_s3`):**
   - **Tecnologia:** Garage Cloud S3 (`s3.fslab.dev:443`, Bucket `rota-rdv`).
   - **Responsabilidade:** Armazenamento durável de fotos de comprovantes fiscais, fotos de perfil, logotipos de transportadoras e assinaturas manuscritas PNG dos fechamentos RDV.
   - **Protocolo:** S3 API / SigV4 com TLS (via MinIO SDK).

---

## Sistemas Externos Integrados

- **Google Identity Platform (OAuth 2.0):** Provedor federado de identidade para login social no App Mobile (`google_sign_in`) e no Painel Web (NextAuth `GoogleProvider`), validado no backend via `google-auth-library`.
- **Serviço Hermes Mailer:** API HTTPS institucional (`@ruanlopes1350/hermes-client`) para disparo de e-mails de verificação de conta, boas-vindas e recuperação de senha, com rotação automática de API Key via webhook `/webhook/hermes`.
- **OpenStreetMap Tile Server:** Fornecimento de tiles cartográficos HTTPS consumidos diretamente pelo componente `RouteAuditMap` (Leaflet 1.9.4) no navegador do gestor.
