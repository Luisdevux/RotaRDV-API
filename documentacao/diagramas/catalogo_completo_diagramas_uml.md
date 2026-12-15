# Catálogo Oficial dos Diagramas UML - Ecossistema RotaRDV (v2.1)

Documento mestre de **Engenharia de Software** do ecossistema **RotaRDV** (`tcc-despesas-api`, `tcc-despesas-mobile` e `tcc-despesas-painel`), atualizado para a versão **v2.1**, contemplando os **principais diagramas estruturais e comportamentais da especificação oficial OMG UML 2.5** e arquitetura **C4 Model**, prontos para renderização e exportação direta em **SVG**.

---

## 1. Visão Geral da Arquitetura de Diagramas UML

```text
tcc-despesas-api/documentacao/diagramas/
│
├── catalogo_completo_diagramas_uml.md                # Este catálogo mestre (v2.1)
│
├── 1. DIAGRAMAS ESTRUTURAIS (Parte Estática do Sistema)
│   ├── classe/
│   │   ├── diagrama_classes_dominio.puml / .mmd      # Domínio v2.1: Políticas, Metas, RDV CLT, GPS, AuditLog e Discriminators
│   │   ├── diagrama_classes_arquitetura.puml / .mmd  # API Express 5.2 v2.1: 14 Controllers, 17 Services, 5 Middlewares, Helpers
│   │   ├── diagrama_classes_mobile.puml / .mmd       # Mobile Flutter v2.1: 5 Coleções Isar, SyncBatchHelper, GPS, QR/OCR, RDV
│   │   ├── diagrama_classes_artigo.puml              # Versão congelada do artigo publicado (referência histórica)
│   │   └── diagrama_classes_completo.md              # Documentação detalhada das Classes e Relacionamentos (v2.1)
│   │
│   ├── componentes/
│   │   ├── diagrama_componentes.puml                 # Componentes em PlantUML (Mobile, Painel Web, API, S3, Mongo)
│   │   └── diagrama_componentes.mmd                  # Componentes em Mermaid
│   │
│   ├── containers/
│   │   ├── diagrama_containers.puml                  # Diagrama de Containers C4 Model (Nível 2) em PlantUML
│   │   ├── diagrama_containers.mmd                   # Diagrama de Containers C4 Model em Mermaid
│   │   ├── diagrama_containers_artigo.puml           # Versão congelada de referência do artigo publicado
│   │   └── README.md                                 # Especificação técnica dos containers
│   │
│   └── implantacao/
│       ├── diagrama_implantacao.puml                 # Nós físicos, Cluster K3s na OCI ARM64, Cloudflare e Dispositivos
│       └── diagrama_implantacao.mmd                  # Implantação em Mermaid
│
└── 2. DIAGRAMAS COMPORTAMENTAIS (Comportamento Dinâmico do Sistema)
    ├── casosdeuso/
    │   ├── diagrama_casos_de_uso.puml                # Casos de Uso v2.1 formal (Atores, Includes, Extends - UC-01 a UC-20)
    │   ├── diagrama_casos_de_uso.mmd                 # Casos de Uso v2.1 em Mermaid
    │   └── especificacao_casos_de_uso.md             # Especificação formal completa (UC-01 a UC-20 + 34 RNs)
    │
    ├── sequencia/
    │   ├── sequencia_autenticacao_e_refresh.puml / .mmd      # Autenticação JWT, Bcrypt e AuthInterceptor (Dio Refresh)
    │   ├── sequencia_ciclo_vida_viagem.puml / .mmd           # Abertura com Snapshots/Meta e Encerramento $aggregate
    │   ├── sequencia_lancamento_despesa_e_upload.puml / .mmd # Discriminators Mongoose, Chave NF-e, Sharp mozjpeg e S3
    │   └── sequencia_sincronizacao_offline_first.puml / .mmd # Push em Lotes HTTP 413, Auto-Recovery e Pull Paginado
    │
    └── atividades/
        ├── atividade_abertura_e_encerramento_viagem.puml     # Fluxo de Viagem com raias, guardas e fork/join
        ├── atividade_fluxo_despesas_e_comprovantes.puml      # Bifurcação das 5 categorias, leitura fiscal e upload
        └── atividade_motor_sincronizacao_offline.puml        # Listener de rede, fatiamento adaptativo e expurgo local
```

---

## 2. Detalhamento dos Diagramas Principais (v2.1)

### Categoria A: Diagramas Estruturais (Estáticos)

1. **Diagrama de Classes (`classe/`):**
   - **Domínio (`diagrama_classes_dominio.puml` / `.mmd`):** Modela todos os esquemas Mongoose da v2.1 — `Empresa` (com `configuracoes` de `rdv`/`combustivel`/`rastreamento` e `herdar_configuracoes_matriz`), `Usuario` (`rg`, `matricula`, `veiculos_autorizados`), `Veiculo` (`numero_frota`, `configuracao_eixos`, `capacidade_carga_m3`, `ultimo_local_abastecimento`), `Viagem` (`trechos`, `ponto_intermediario`, `regime_carga`, `rota_meta_id`, `meta_snapshot`, `valor_adiantamento`), `Despesa` com Single Collection Inheritance (`ABASTECIMENTO` com `tanque_cheio`, `ALIMENTACAO`, `MANUTENCAO`, `PEDAGIO`, `OUTROS`, além de `numero_nota`, `chave_nfe`, `cnpj_fornecedor`, `origem_leitura`, `localizacao`, `pago_pelo_motorista`, `status_auditoria`, `auditoria`) e as novas entidades `RotaMeta`, `JornadaDiaria`, `FechamentoRdv`, `PontoGps` e `AuditLog`.
   - **Arquitetura API (`diagrama_classes_arquitetura.puml` / `.mmd`):** Modela a arquitetura em camadas da API Express 5.2, destacando `NoSqlSanitizeMiddleware` (OWASP A03), `SyncPayloadLimitMiddleware` (100 KiB / HTTP 413), os 14 Controllers (`RelatorioController`, `RotaMetaController`, `JornadaController`, `FechamentoRdvController`, `AuditController`, `RotaAuditoriaController`, `AnalyticsController` e núcleo operacional), os 17 Services (`MediaMetaService`, `JornadaComplianceService`, `RelatorioEnvelopeService`, `AuditService`, `RotaAuditoriaService`, `FechamentoRdvService`, etc.), os 7 Repositories e os utilitários `ChaveNfeHelper`, `EmpresaConfigHelper`, `ViagemDomainValidator` e `DespesaDomainValidator`.
   - **Mobile Flutter (`diagrama_classes_mobile.puml` / `.mmd`):** Modela o aplicativo offline-first MVVM/Provider com isolamento IsarDB por usuário (`LocalDatabase.openForUser`), as 5 coleções (`ViagemCollection`, `DespesaCollection`, `RotaMetaCollection`, `JornadaDiariaCollection`, `PontoGpsCollection`), fatiamento adaptativo HTTP 413 (`SyncBatchHelper`), leitura fiscal on-device (`CupomFiscalParser`, `CupomOcrService`, `CupomQrScannerModal`), telemetria em segundo plano (`BackgroundLocationService`), Diário de Bordo e assinatura (`JornadaHelper`, `SignaturePadWidget`), e cards analíticos (`ViagemMetaPerformanceCard`, `ViagemAcertoCard`).
   - Documentação completa em [diagrama_classes_completo.md](./classe/diagrama_classes_completo.md).

2. **Diagrama de Componentes (`componentes/`):**
   - Modela os módulos de software e suas interfaces (`tcc-despesas-mobile`, `tcc-despesas-painel`, `tcc-despesas-api`, `MongoDB Database`, `Garage S3 Storage`, `Google Identity Platform` e `Hermes SMTP Mailer`).
   - Mapeia as portas e protocolos de comunicação: REST JSON HTTPS, S3 API SigV4, MongoDB Wire Protocol, Google OAuth 2.0 e SMTP TLS.

3. **Diagrama de Implantação (`implantacao/`):**
   - Modela a topologia de infraestrutura física e nuvem:
     - Dispositivo Móvel do Motorista (Smartphone Android/iOS com app Flutter, IsarDB embutido em C++, ML Kit on-device, GPS Foreground/Background Service e storage local de fotos) e Navegador Web do Gestor (Painel Web com mapas Leaflet).
     - Instância OCI ARM64 Ampere na Oracle Cloud (Ubuntu 22.04 LTS com cluster Kubernetes leve K3s).
     - Namespace `kube-system`: daemon `cloudflared` (Cloudflare Tunnel seguro sem portas abertas) e `traefik` (Ingress Controller v2).
     - Namespace `rotardv-prod`: container da API Node.js 22 / Express 5.2 (porta 5040) e StatefulSet MongoDB 7.0 com PVC local-path.
     - Storage Institucional: Garage Cloud S3 (`s3.fslab.dev:443`) com TLS e SigV4.

4. **Diagrama de Containers (`containers/`):**
   - Modela a arquitetura de software no padrão **C4 Model (Nível 2)** e os fluxos entre App Mobile, Painel Web, Cloudflare Edge/Tunnel, Traefik Ingress, API RESTful RotaRDV, MongoDB 7.0 e Garage Cloud S3.
   - Disponível em [diagrama_containers.puml](./containers/diagrama_containers.puml), [diagrama_containers.mmd](./containers/diagrama_containers.mmd) e [README.md](./containers/README.md).

---

### Categoria B: Diagramas Comportamentais (Dinâmicos)

5. **Diagrama de Casos de Uso (`casosdeuso/`):**
   - Apresenta as interações dos 4 atores humanos (`Motorista Rodoviário`, `Gestor de Frota`, `Administrador da Empresa`, `Super Administrador`) e 6 atores de sistema/serviços (`Google Identity OAuth`, `Hermes SMTP`, `Garage S3`, `Motor Sync & GPS Mobile`, `Google ML Kit / Scanner On-Device`, `Mapa Leaflet / OSM`).
   - Detalha os **20 casos de uso (UC-01 a UC-20)** — incluindo configuração de políticas corporativas, quadro de rotas e metas, ranking de eficiência, Diário de Bordo CLT com assinatura digital SHA-256, retificação/verificação de integridade do RDV, leitura de cupom fiscal por QR Code/OCR, auditoria de rota por GPS (Leaflet), aprovação/reprovação de despesas com trilha `AuditLog` e sincronização em lotes adaptativos (HTTP 413) com pull paginado — acompanhados do documento formal [especificacao_casos_de_uso.md](./casosdeuso/especificacao_casos_de_uso.md) com **34 Regras de Negócio normativas**.

6. **Diagramas de Sequência (`sequencia/`):**
   - **Autenticação e Refresh:** Interceptor Dio pausando requisições ao receber HTTP 401/498, renovando via `POST /refresh` com `_tokenDio` isolado e reexecutando a chamada original de forma transparente.
   - **Ciclo de Vida da Viagem:** Validação de odômetro mínimo contra retrocesso, bloqueio de condutor/veículo ocupado, congelamento de snapshots e meta oficial, encerramento com `km_final` e cálculo dinâmico via `$aggregate`.
   - **Lançamento de Despesa e Upload:** Validação de regras de domínio e chave NF-e, persistência por Discriminator, compressão via Sharp mozjpeg 80%, sanitização SVG anti-XSS via DOMPurify e envio ao Garage S3.
   - **Sincronização Offline-First:** Push em lotes adaptativos (`SyncBatchHelper` + `SyncPayloadLimitMiddleware` HTTP 413 + `bulkWrite({ ordered: false })`), upload desacoplado com auto-recovery (`resolverOuRecuperarFotoLocal`), Pull paginado por cursor e expurgo de fotos locais > 15 dias.

7. **Diagramas de Atividades (`atividades/`):**
   - Modela com precisão algorítmica os fluxos de controle através de raias (swimlanes), nós de decisão com condições de guarda e pontos de sincronização (fork/join):
     - Atividade de Abertura e Encerramento de Viagem.
     - Atividade de Lançamento de Despesa e Processamento de Mídia.
     - Atividade do Motor de Sincronização e Manutenção de Armazenamento.

---

## 3. Como Visualizar e Gerar SVG no VS Code

Todos os arquivos `.puml` seguem `@startuml` anônimo e compilam sem erros na extensão **PlantUML** do VS Code; todos os `.mmd` são compatíveis com Mermaid v10+:

1. Abra qualquer arquivo `.puml` no VS Code e pressione **`Alt + D`** para abrir a pré-visualização gráfica; clique com o botão direito e escolha **Export Current Diagram > SVG**.
2. Para arquivos `.mmd`, utilize a extensão Mermaid Preview ou execute `npx @mermaid-js/mermaid-cli -i <arquivo>.mmd -o <arquivo>.svg`.
