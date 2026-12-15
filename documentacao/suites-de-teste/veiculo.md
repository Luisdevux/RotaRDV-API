# Plano de Teste: Gestão de Veículos e Frotas (Veículo)

Esta documentação detalha os testes unitários de serviços e regras de negócio implementados para o módulo de **Veículos da Frota, Vínculo de Empresa, Multi-Filial, Número de Frota e Controles de Acesso (RBAC)**.

Arquivo correspondente:
- **Serviço:** [`src/test/services/VeiculoService.test.js`](../../src/test/services/VeiculoService.test.js) (10 testes)

---

### Criação e Cadastro de Veículos na Frota

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Bloqueio de Criação por Motorista** | Impede que usuários com perfil de motorista criem ou cadastrem novos veículos na frota da empresa. | Chamada a `VeiculoService.criar()` com credenciais de usuário com `role: 'motorista'`. | Lança `CustomError` (403, `permissionError`). O veículo não é registrado no banco. |
| **Vinculação Automática ao Tenant** | Associa compulsoriamente o `empresa_id` do gestor autenticado ao registro do novo veículo, garantindo a governança do tenant. | Chamada a `VeiculoService.criar()` autenticado como `gestor` da transportadora. | Retorna o documento do veículo criado contendo exatamente o `empresa_id` correspondente ao gestor e placa normalizada. |
| **Odômetro Inicial (`km_atual`) e Atualização** | Permite registrar o KM inicial de controle do veículo e atualizá-lo posteriormente, servindo como piso para a primeira viagem. | Chamada a `VeiculoService.criar()` com `km_atual: 125000` seguida de `VeiculoService.atualizar()` com `km_atual: 130000`. | Persiste `km_atual: 125000` na criação e atualiza para `130000` na edição. |
| **Unicidade de Placa Veicular** | Impede o cadastramento de dois veículos com a mesma placa identificadora na base de dados. | Tentativa de cadastro de veículo com placa já existente no sistema. | Lança `CustomError` (409) com `field: 'placa'`. Não permite duplicidade cadastral. |

---

### Listagem e Consulta de Veículos

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Bloqueio de Listagem sem Vínculo** | Impede a listagem de frota por motorista que não possui nenhum veículo atribuído ao seu perfil. | Chamada a `VeiculoService.listar()` por motorista com `veiculo_id: null`. | Lança `CustomError` (403, `forbidden`). |
| **Isolamento de Frota Multi-Tenant** | Garante que um gestor visualize estritamente os veículos cadastrados sob a sua própria empresa. | Consulta paginada `VeiculoService.listar()` por gestor com múltiplos veículos cadastrados em empresas distintas no banco. | A lista retornada contém exclusivamente os IDs de veículos da empresa do gestor, expurgando veículos de outros tenants. |
| **Bloqueio de Consulta a Veículo Alheio** | Impede que um motorista consulte detalhes de veículos de outros condutores ou de frotas não autorizadas. | Chamada a `VeiculoService.listar()` passando ID de veículo pertencente a outro usuário/frota. | Lança `CustomError` (403) de acesso não autorizado. |

---

### Exclusão e Modificação de Veículos

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Bloqueio de Exclusão Cross-Tenant** | Impede que gestores ou usuários de uma empresa excluam veículos cadastrados sob a titularidade de outra empresa. | Tentativa de `VeiculoService.deletar()` passando ID de veículo pertencente a outra empresa. | Lança `CustomError` (403). O registro do veículo permanece inalterado no banco de dados. |

---

### Multi-Filial (`matriz_id` + `incluir_filiais`) e Unicidade de Número de Frota

| Cenário / Funcionalidade | Comportamento Esperado | Verificações (Execução) | Critérios de Aceite |
| :--- | :--- | :--- | :--- |
| **Listagem Consolidada Matriz + Filiais** | Permite que o administrador da matriz liste de forma unificada os veículos da matriz e das filiais vinculadas (`matriz_id`), sem vazar dados de outras transportadoras. | Chamada a `VeiculoService.listar()` por admin da matriz com `query: { incluir_filiais: 'true', todos: 'true' }`. | A resposta contém os veículos da matriz e da filial, excluindo estritamente veículos pertencentes a terceiros. |
| **Unicidade de `numero_frota` por Empresa** | Impede o cadastro de `numero_frota` duplicado dentro da mesma empresa, mas permite que transportadoras distintas utilizem o mesmo número de frota. | Gestor 1 cadastra frota `'68'` e tenta repetir `'68'` na mesma empresa; Gestor 2 cadastra frota `'68'` em outra empresa. | Duplicata na mesma empresa lança `CustomError` (409, `field: 'numero_frota'`); cadastro em outra empresa conclui com sucesso. |
