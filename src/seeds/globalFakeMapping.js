// src/seeds/globalFakeMapping.js

import { faker } from '@faker-js/faker/locale/pt_BR';
import mongoose from 'mongoose';
import loadModels from './loadModels.js';
import TokenUtil from '../utils/TokenUtil.js';

const baseDespesa = {
  viagem_id: () => new mongoose.Types.ObjectId(),
  tipo: () => faker.helpers.arrayElement(['ABASTECIMENTO', 'ALIMENTACAO', 'MANUTENCAO', 'PEDAGIO', 'OUTROS']),
  valor_total: () => faker.finance.amount(10, 1000, 2),
  data: () => faker.date.recent(),
  local: () => faker.company.name(),
  numero_nota: () => faker.string.numeric(6),
  foto_anexo: () => faker.image.url(),
  pago_pelo_motorista: () => false,
  status_auditoria: () => 'pendente',
  auditoria: () => ({
    avaliado_por: null,
    avaliado_por_nome: '',
    avaliado_em: null,
    motivo_reprovacao: '',
  }),
};

export const fakeMappings = {
  common: {
    descricao: () => faker.lorem.sentence(),
    created_at: () => new Date().toISOString(),
    updated_at: () => new Date().toISOString(),
  },

  Empresa: {
    nome_empresa: () => `${faker.company.name()} Transportes`,
    cnpj: () => faker.string.numeric(14),
    inscricao_estadual: () => faker.string.numeric(12),
    email: () => faker.internet.email().toLowerCase(),
    telefone: () => faker.phone.number(),
    endereco: () => ({
      cep: faker.location.zipCode('#####-###'),
      logradouro: faker.location.street(),
      numero: faker.location.buildingNumber(),
      complemento: faker.location.secondaryAddress(),
      bairro: faker.location.county(),
      cidade: faker.location.city(),
      estado: faker.location.state({ abbreviated: true }),
    }),
    status: () => faker.helpers.arrayElement(['ativo', 'inativo']),
    foto_logo: () => faker.image.url(),
    admin_id: () => new mongoose.Types.ObjectId(),
    matriz_id: () => null,
    herdar_configuracoes_matriz: () => false,
    configuracoes: () => ({}),
  },

  Usuario: {
    nome: () =>
    `${faker.person.firstName()} ${faker.person.lastName()} ${faker.person.lastName()}`,
    email: () => faker.internet.email().toLowerCase(),
    cpf: () => faker.string.numeric(11),
    cnh: () => faker.string.numeric(11),
    rg: () => faker.string.numeric(7),
    matricula: () => faker.string.numeric(5),
    telefone: () => faker.phone.number('(##) 9####-####'),
    senha: () => faker.internet.password(),
    status: () => faker.helpers.arrayElement(['ativo', 'inativo']),
    isAdmin: () => faker.datatype.boolean(),
    role: () => faker.helpers.arrayElement(['admin', 'gestor', 'motorista']),
    foto_perfil: () => faker.image.avatar(),
    empresa_id: () => new mongoose.Types.ObjectId(),
    email_verificado: () => faker.datatype.boolean(),
    token_verificacao_email: () => null,
    exp_token_verificacao_email: () => null,
    googleId: () => faker.string.uuid(),
    authProvider: () => faker.helpers.arrayElement(['local', 'google']),
    empresa: () => ({
      nome: faker.company.name(),
      cargo: faker.person.jobTitle(),
    }),
    veiculo_id: () => new mongoose.Types.ObjectId(),
    veiculos_autorizados: () => [],
    refreshtoken: () => TokenUtil.generateAccessToken(new mongoose.Types.ObjectId().toString()),
    accesstoken: () => TokenUtil.generateAccessToken(new mongoose.Types.ObjectId().toString()),
    tokenUnico: () => TokenUtil.generateAccessToken(new mongoose.Types.ObjectId().toString()),
    codigo_recupera_senha: () => null,
    exp_codigo_recupera_senha: () => null,
  },

  Veiculo: {
    modelo: () => faker.vehicle.model(),
    placa: () => faker.vehicle.vrm(),
    numero_frota: () => faker.string.numeric(2),
    configuracao_eixos: () => faker.helpers.arrayElement(['7_EIXOS', '9_EIXOS']),
    quantidade_eixos: () => faker.helpers.arrayElement([7, 9]),
    capacidade_carga_m3: () => 70,
    capacidade_carga_litros: () => 66000,
    capacidade_carga_kg: () => 50000,
    ultimo_local_abastecimento: () => faker.location.city(),
    status: () => faker.helpers.arrayElement(['ativo', 'inativo']),
    capacidade_tanque: () => faker.helpers.arrayElement([300, 400, 500, 600, 800, 1000]),
    capacidade_arla: () => 100,
    ano_fabricacao: () => faker.number.int({ min: 2015, max: 2025 }),
    km_atual: () => faker.number.int({ min: 10000, max: 350000 }),
    empresa_id: () => new mongoose.Types.ObjectId(),
    combustivel_preferencial: () => faker.helpers.arrayElement(['DIESEL_S10', 'DIESEL_S500', 'GASOLINA']),
    reboque: () => ({
      modelo: faker.helpers.arrayElement(['Bitrem Graneleiro 9 Eixos', 'Rodotrem Basculante', 'Sider Librelato', 'Carreta Baú Facchini']),
      placas: [faker.vehicle.vrm(), faker.vehicle.vrm()],
      ano_fabricacao: faker.date.past({ years: 20 }).getFullYear(),
    }),
  },

  Viagem: {
    usuario_id: () => new mongoose.Types.ObjectId(),
    empresa_id: () => new mongoose.Types.ObjectId(),
    usuario_snapshot: () => ({
      nome: faker.person.fullName(),
      email: faker.internet.email(),
      rg: faker.string.numeric(7),
      cpf: faker.string.numeric(11),
      matricula: faker.string.numeric(5),
    }),
    veiculo_id: () => new mongoose.Types.ObjectId(),
    veiculo_snapshot: () => ({
      placa: faker.vehicle.vrm(),
      modelo: faker.vehicle.model(),
      numero_frota: faker.string.numeric(2),
      configuracao_eixos: '9_EIXOS',
      quantidade_eixos: 9,
      capacidade_carga_m3: 70,
      reboque: {
        modelo: faker.helpers.arrayElement(['Randon', 'Guerra', 'Librelato']),
        placas: [faker.vehicle.vrm()]
      }
    }),
    origem: () => ({ local_nome: '', cidade: faker.location.city(), estado: faker.location.state({ abbreviated: true }) }),
    ponto_intermediario: () => null,
    destino: () => ({ local_nome: '', cidade: faker.location.city(), estado: faker.location.state({ abbreviated: true }) }),
    regime_carga: () => faker.helpers.arrayElement(['C/C', 'V/C', 'V/V', 'CITY']),
    capacidade_utilizada: () => 63000,
    unidade_carga: () => 'L',
    local_km_anterior: () => faker.location.city(),
    trechos: () => [],
    rota_meta_id: () => null,
    meta_snapshot: () => null,
    data_inicio: () => faker.date.recent(),
    data_fim: () => faker.date.future(),
    km_inicial: () => faker.number.int({ min: 10000, max: 50000 }),
    km_final: () => faker.number.int({ min: 50100, max: 80000 }),
    valor_adiantamento: () => 0,
    status: () => faker.helpers.arrayElement(['em_andamento', 'concluída', 'cancelada']),
    resumo_financeiro: () => ({
      total_geral: 0,
      por_categoria: {
        ABASTECIMENTO: 0,
        ALIMENTACAO: 0,
        MANUTENCAO: 0,
        PEDAGIO: 0,
        OUTROS: 0
      }
    })
  },

  Despesa: { ...baseDespesa },

  DespesaAbastecimento: {
    ...baseDespesa,
    tipo: () => 'ABASTECIMENTO',
    litros: () => parseFloat(faker.finance.amount({ min: 10, max: 200, dec: 2 })),
    valor_litro: () => parseFloat(faker.finance.amount({ min: 5, max: 8, dec: 4 })),
    tipo_combustivel: () => faker.helpers.arrayElement(['DIESEL_S10', 'DIESEL_S500', 'GASOLINA', 'ARLA_32']),
    km_atual: () => faker.number.int({ min: 10000, max: 80000 }),
    tanque_cheio: () => true,
  },

  AuditLog: {
    empresa_id: () => new mongoose.Types.ObjectId(),
    ator_id: () => new mongoose.Types.ObjectId(),
    ator_nome: () => faker.person.fullName(),
    ator_role: () => 'admin',
    acao: () => 'DESPESA_EDITADA',
    entidade: () => 'Despesa',
    entidade_id: () => faker.string.uuid(),
    antes: () => null,
    depois: () => null,
    motivo: () => faker.lorem.sentence(),
    ip: () => '127.0.0.1',
    user_agent: () => 'vitest',
  },

  RotaMeta: {
    empresa_id: () => new mongoose.Types.ObjectId(),
    origem_cidade: () => 'Porto Velho',
    origem_estado: () => 'RO',
    origem_local: () => 'Base PVH',
    unidade_produtora: () => 'Terminal de Carga Norte',
    destino_cidade: () => 'Vilhena',
    destino_estado: () => 'RO',
    destino_local: () => '',
    regime_carga: () => 'V/C',
    km_padrao: () => 1620,
    metas_por_eixo: () => [
      { codigo_eixo: '7_EIXOS', meta_km_l: 2.1, litros_meta: 771.43 },
      { codigo_eixo: '9_EIXOS', meta_km_l: 1.9, litros_meta: 852.63 },
    ],
    versao_tabela: () => 'v1',
    vigencia_inicio: () => new Date(),
    observacoes: () => '',
    status: () => 'ativo',
  },

  JornadaDiaria: {
    empresa_id: () => new mongoose.Types.ObjectId(),
    usuario_id: () => new mongoose.Types.ObjectId(),
    veiculo_id: () => new mongoose.Types.ObjectId(),
    veiculo_snapshot: () => ({ placa: 'ABC1D23', modelo: 'Volvo FH', numero_frota: '68', configuracao_eixos: '9_EIXOS', capacidade_carga_m3: 70 }),
    viagem_id: () => null,
    data_referencia: () => '2026-11-25',
    ciclo_referencia: () => '2026-12',
    tipo_dia: () => 'TRABALHO',
    cidade_folga: () => '',
    inicio_jornada: () => ({ local: 'Porto Velho/RO', hora: '06:00', km: 100000 }),
    refeicao: () => ({ hora_inicio: '12:00', hora_termino: '13:00' }),
    pernoite: () => ({ local: 'Ji-Paraná/RO', hora_inicio: '19:00', km: 100375 }),
    tempo_espera: () => [],
    eventos: () => [],
    ocorrencias: () => [],
    observacoes: () => '',
    fechamento_rdv_id: () => null,
  },

  FechamentoRdv: {
    empresa_id: () => new mongoose.Types.ObjectId(),
    usuario_id: () => new mongoose.Types.ObjectId(),
    usuario_snapshot: () => ({ nome: 'Motorista Teste', rg: '123456', cpf: '12345678901', cnh: '12345678901', matricula: 'M-1', email: 'm@test.com' }),
    veiculo_snapshot: () => ({ placa: 'ABC1D23', modelo: 'Volvo FH', numero_frota: '68', capacidade_carga_m3: 70 }),
    ciclo_referencia: () => '2026-12',
    data_inicio_ciclo: () => new Date('2026-11-21T00:00:00Z'),
    data_fim_ciclo: () => new Date('2026-12-20T23:59:59Z'),
    status: () => 'aberto',
    resumo_jornada: () => ({}),
    resumo_combustivel: () => ({}),
    hash_sha256: () => '',
    snapshot_canonico_json: () => '',
    assinatura_motorista: () => ({}),
    assinatura_empresa: () => ({}),
    versao_retificacao: () => 0,
    motivo_retificacao: () => '',
    historico_retificacoes: () => [],
  },

  HermesApiKey: {
    apiKey: () => faker.string.alphanumeric(32),
    serviceId: () => 'rotardv-api',
    credentialId: () => faker.string.uuid(),
    active: () => true,
    rotatedAt: () => new Date(),
    expiresAt: () => null,
  },

  DespesaAlimentacao: {
    ...baseDespesa,
    tipo: () => 'ALIMENTACAO',
    tipo_refeicao: () => faker.helpers.arrayElement(['CAFE_DA_MANHA', 'ALMOCO', 'JANTA', 'LANCHE']),
  },

  DespesaManutencao: {
    ...baseDespesa,
    tipo: () => 'MANUTENCAO',
    oficina_nome: () => faker.company.name(),
    servico_realizado: () => faker.helpers.arrayElement(['Troca de óleo', 'Alinhamento', 'Balanceamento', 'Troca de pneu']),
    pecas_trocadas: () => faker.helpers.arrayElements(['Óleo', 'Filtro', 'Pneu', 'Pastilha de freio'], 2),
  },

  DespesaPedagio: {
    ...baseDespesa,
    tipo: () => 'PEDAGIO',
    praca_nome: () => `Praça ${faker.location.city()}`,
  },
};

// Retorna o mapping global, consolidando os mappings comuns e específicos.
// Nesta versão automatizada, carregamos os models e combinamos o mapping comum com o mapping específico de cada model.

export async function getGlobalFakeMapping() {
  const models = await loadModels();
  let globalMapping = { ...fakeMappings.common };

  models.forEach(({ name }) => {
    if (fakeMappings[name]) {
      globalMapping = {
        ...globalMapping,
        ...fakeMappings[name],
      };
    }
  });

  return globalMapping;
}

// Função auxiliar para extrair os nomes dos campos de um schema, considerando apenas os níveis superiores (campos aninhados são verificados pela parte antes do ponto).

function getSchemaFieldNames(schema) {
  const fieldNames = new Set();

  Object.keys(schema.paths).forEach((key) => {
    if (['_id', '__v', 'createdAt', 'updatedAt'].includes(key)) return;
    const topLevel = key.split('.')[0];
    fieldNames.add(topLevel);
  });

  return Array.from(fieldNames);
}

// Valida se o mapping fornecido cobre todos os campos do model.
// Retorna um array com os nomes dos campos que estiverem faltando.

function validateModelMapping(model, modelName, mapping) {
  const fields = getSchemaFieldNames(model.schema);
  const missing = fields.filter((field) => !(field in mapping));

  if (missing.length > 0) {
    console.error(
      `Model ${modelName} está faltando mapeamento para os campos: ${missing.join(', ')}`,
    );
  } else {
    console.log(`Model ${modelName} possui mapeamento para todos os campos.`);
  }

  return missing;
}

// Executa a validação para os models fornecidos, utilizando o mapping específico de cada um.

async function validateAllMappings() {
  const models = await loadModels();
  const totalMissing = {};

  models.forEach(({ model, name }) => {
    // Combina os campos comuns com os específicos de cada model.
    const mapping = {
      ...fakeMappings.common,
      ...(fakeMappings[name] || {}),
    };
    const missing = validateModelMapping(model, name, mapping);
    if (missing.length > 0) {
      totalMissing[name] = missing;
    }
  });

  if (Object.keys(totalMissing).length === 0) {
    console.log('globalFakeMapping cobre todos os campos de todos os models.');
    return true;
  } else {
    console.warn('Faltam mapeamentos para os seguintes models:', totalMissing);
    return false;
  }
}

// Executa a validação antes de prosseguir com o seeding ou outras operações.

validateAllMappings()
  .then((valid) => {
    if (valid) {
      console.log('Podemos acessar globalFakeMapping com segurança.');
      // Prossegue com o seeding ou outras operações.
    } else {
      throw new Error(
        'globalFakeMapping não possui todos os mapeamentos necessários.',
      );
    }
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });

export default getGlobalFakeMapping;
