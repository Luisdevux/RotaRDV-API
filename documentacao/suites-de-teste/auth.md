# Plano de Teste: Autenticação e Sessão (Auth)

Esta documentação detalha os testes de integração de endpoints e testes unitários de serviços implementados para o módulo de **Autenticação, Gestão de Tokens JWT, Verificação de E-mail e Segurança de Acesso**.

Arquivos correspondentes:
- **Rotas:** [`src/test/routes/authRoutes.test.js`](../../src/test/routes/authRoutes.test.js) (16 testes)
- **Serviço:** [`src/test/services/AuthService.test.js`](../../src/test/services/AuthService.test.js) (12 testes)

---

### POST /login

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Login com Credenciais Válidas** | Realiza login, gera Access Token (30m) e emite Refresh Token (30d), omitindo o hash da senha na resposta. | Requisição `POST /login` e chamada a `service.login()` enviando `{ email, senha }` corretos de usuário ativo com e-mail verificado. | Retorna HTTP `200` com `data.user` contendo `accessToken`, `refreshtoken` e `email`, com `senha` indefinida (`undefined`). |
| **Bloqueio de Contas Inativas** | Impede acesso de usuários marcados como inativos pela administração. | Requisição `POST /login` e chamada a `service.login()` com `status: 'inativo'`. | Retorna HTTP `403` / Lança `CustomError` (403, `forbidden`, `field: 'Status'`) informando que a conta está desativada. |
| **Bloqueio de E-mail Não Verificado** | Impede login local de contas cujo e-mail ainda não passou pela confirmação transacional. | Requisição `POST /login` e chamada a `service.login()` com `email_verificado: false`. | Retorna HTTP `403` / Lança `CustomError` (403, `forbidden`, `field: 'Email'`) informando pendência de verificação de e-mail. |
| **Credenciais Inválidas (Senha)** | Rejeita autenticação com senha divergente sem expor detalhes estruturais. | Requisição `POST /login` e chamada a `service.login()` enviando senha incorreta. | Retorna HTTP `401` / Lança `CustomError` (401, `notFound`, `field: 'Senha'`). |
| **Usuário Inexistente** | Rejeita autenticação de e-mail não cadastrado na base. | Requisição `POST /login` e chamada a `service.login()` com e-mail inexistente. | Retorna HTTP `401` / Lança `CustomError` (401, `notFound`, `field: 'Email'`). |
| **Contas Google-Only** | Bloqueia tentativa de autenticação via senha em contas criadas exclusivamente via provedor Google. | Requisição `POST /login` e chamada a `service.login()` em conta com `authProvider: 'google'` e senha vazia. | Retorna HTTP `401` / Lança `CustomError` (401, `googleOnly`, `field: 'Senha'`) orientando login via Google. |

---

### POST /refresh

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Renovação com Refresh Token Válido** | Emite novo Access Token sem exigir novas credenciais quando o Refresh Token coincide com o salvo no banco. | Requisição `POST /refresh` enviando `{ refresh_token }` e chamada a `service.refresh()`. | Retorna HTTP `200` com novo `accesstoken` e o mesmo `refreshtoken`. |
| **Rejeição de Token Adulterado** | Rejeita tokens com assinatura JWT forjada ou violada. | Requisição `POST /refresh` e chamada a `service.refresh()` com token adulterado. | Retorna HTTP `401` / Lança `CustomError` (401, `invalidToken`). |
| **Ausência de Refresh Token** | Rejeita requisição quando `refresh_token` não for enviado no payload. | Requisição `POST /refresh` com corpo vazio `{}`. | Retorna HTTP `400` com erro de validação. |

---

### POST /logout

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Encerramento de Sessão e Revogação** | Revoga o Refresh Token no banco de dados e encerra a sessão ativa. | Requisição `POST /logout` enviando `{ access_token }` e chamada a `service.logout()`. | Retorna HTTP `200`. O campo `refreshtoken` do usuário no MongoDB passa a ser `null`. |
| **Ausência de Token no Logout** | Rejeita tentativa de logout quando nenhum access token for enviado. | Requisição `POST /logout` com corpo vazio `{}`. | Retorna HTTP `400` com erro de token obrigatório. |

---

### GET /verificar-email (Confirmação de E-mail)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Confirmação com Token Válido** | Confirma o e-mail do usuário e devolve resposta de sucesso ao receber token válido e não expirado. | Requisição `GET /verificar-email?token=...` e chamada a `service.verificarEmail()`. | Rota retorna HTTP `200` com HTML contendo `"Sucesso"`; serviço marca `email_verificado: true` no banco. |
| **Ausência de Token na Rota** | Rejeita requisição sem o parâmetro `token` na query string. | Requisição `GET /verificar-email` sem query params. | Retorna HTTP `400` indicando obrigatoriedade do token. |
| **Token de Verificação Inexistente** | Impede confirmação quando o token informado não existe na base. | Chamada a `service.verificarEmail('token-inexistente-xyz')`. | Lança `CustomError` (404, `notFound`). |

---

### POST /recover e Redefinição de Senha (OWASP)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Prevenção contra Enumeração de Contas** | Responde com mensagem neutra independentemente do e-mail existir na base, evitando enumeração de contas. | Requisição `POST /recover` com e-mail não cadastrado. | Retorna HTTP `200` com mensagem padrão sobre envio do link de recuperação. |
| **Revogação de Sessões ao Redefinir Senha** | Ao redefinir a senha via `atualizarSenhaToken()`, revoga imediatamente `refreshtoken` e `accesstoken` ativos (diretriz OWASP). | Chamada a `service.atualizarSenhaToken()` em usuário com sessões ativas, seguida de tentativa de `service.refresh()` com o token antigo. | `refreshtoken` e `accesstoken` passam a `null` no MongoDB e o refresh antigo falha com `CustomError` (401). |

---

### POST /signup (Onboarding Corporativo)

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Criação Atômica de Empresa e Admin Master** | Realiza o cadastro corporativo criando a entidade Empresa e o usuário Administrador Master com vínculo mútuo. | Requisição `POST /signup` enviando dados da transportadora e do administrador responsável. | Retorna HTTP `201` com `empresa` e `usuario` (`role: 'admin'`, `isAdmin: true`, `email_verificado: true`, sem `senha`). `empresa.admin_id` aponta para o usuário e `usuario.empresa_id` aponta para a empresa. |
| **Bloqueio por CNPJ Duplicado** | Impede o onboarding quando o CNPJ já estiver cadastrado na base. | Tentativa de `POST /signup` com CNPJ já existente. | Retorna HTTP `400` com mensagem indicando duplicidade de CNPJ. |
