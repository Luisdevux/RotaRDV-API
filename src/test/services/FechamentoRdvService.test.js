// src/test/services/FechamentoRdvService.test.js

import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import mongoose from 'mongoose';
import { cnpj as cnpjUtil, cpf as cpfUtil } from 'cpf-cnpj-validator';

import Empresa from '../../models/Empresa.js';
import Usuario from '../../models/Usuario.js';
import Veiculo from '../../models/Veiculo.js';
import JornadaDiaria from '../../models/JornadaDiaria.js';
import FechamentoRdv from '../../models/FechamentoRdv.js';
import AuditLog from '../../models/AuditLog.js';
import AuthHelper from '../../utils/AuthHelper.js';
import JornadaService from '../../services/JornadaService.js';
import FechamentoRdvService from '../../services/FechamentoRdvService.js';

const VALID_PNG_BASE64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

let jornadaService;
let fechamentoService;

beforeAll(async () => {
    await mongoose.connect(process.env.DB_URL);
    jornadaService = new JornadaService();
    fechamentoService = new FechamentoRdvService();
});

afterEach(async () => {
    if (mongoose.connection.readyState === 1) {
        await Promise.all([
            JornadaDiaria.deleteMany({}),
            FechamentoRdv.deleteMany({}),
            AuditLog.deleteMany({}),
            Veiculo.deleteMany({}),
            Usuario.deleteMany({}),
            Empresa.deleteMany({}),
        ]);
    }
});

afterAll(async () => {
    await mongoose.disconnect();
});

describe('FechamentoRdvService (src/test/services/FechamentoRdvService)', () => {
    it('deve assinar motorista (SHA-256 + senha), bloquear rasura (409), fechar empresa, detectar adulteração, retificar e limpar assinatura anterior da empresa ao reassinar', async () => {
        const senhaHash = await AuthHelper.hashPassword('SenhaSegura@123');
        const admin = await Usuario.create({
            nome: 'Admin RDV',
            email: `adm_rdv_${Date.now()}@teste.com`,
            senha: senhaHash,
            cpf: cpfUtil.generate(false),
            role: 'admin',
            status: 'ativo',
            email_verificado: true,
        });
        const empresa = await Empresa.create({
            nome_empresa: 'Transportadora RDV Legal Ltda',
            email: `emp_rdv_${Date.now()}@teste.com`,
            cnpj: cnpjUtil.generate(false),
            admin_id: admin._id,
            status: 'ativo',
            configuracoes: { rdv: { dia_inicio_ciclo: 21 } },
        });
        admin.empresa_id = empresa._id;
        await admin.save();

        const veiculo = await Veiculo.create({
            placa: 'RDV9A01',
            modelo: 'Scania R500',
            numero_frota: '18',
            capacidade_carga_m3: 70,
            combustivel_preferencial: 'DIESEL_S10',
            empresa_id: empresa._id,
            status: 'ativo',
        });
        const motorista = await Usuario.create({
            nome: 'João Estrada',
            email: `mot_rdv_${Date.now()}@teste.com`,
            senha: senhaHash,
            cpf: cpfUtil.generate(false),
            rg: '1234567 SSP/RO',
            matricula: 'MAT-18',
            role: 'motorista',
            empresa_id: empresa._id,
            veiculo_id: veiculo._id,
            status: 'ativo',
            email_verificado: true,
        });

        const j1 = await jornadaService.salvarOuAtualizar(
            {
                data_referencia: '2026-11-21',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'Porto Velho/RO', hora: '06:00', km: 100000 },
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'Ji-Paraná/RO', hora_inicio: '18:00', km: 100375 },
                eventos: [{ local: 'Base PVH', hora_inicio: '06:15', hora_termino: '08:00', categoria: 'CARREGAMENTO' }],
                ocorrencias: [{ local: 'BR-364', descricao: 'Parada PRF de rotina', autorizado_por: 'SSMA' }],
            },
            { user_id: motorista._id }
        );

        // Senha incorreta -> 401
        await expect(
            fechamentoService.assinarMotorista(
                { ciclo_referencia: '2026-12', assinatura_base64: VALID_PNG_BASE64, termo_aceite: true, senha_confirmacao: 'Errada' },
                { user_id: motorista._id, ip: '127.0.0.1', headers: { 'user-agent': 'vitest' } }
            )
        ).rejects.toMatchObject({ statusCode: 401 });

        // Assinatura válida do motorista
        const fechamento = await fechamentoService.assinarMotorista(
            { ciclo_referencia: '2026-12', assinatura_base64: VALID_PNG_BASE64, termo_aceite: true, senha_confirmacao: 'SenhaSegura@123' },
            { user_id: motorista._id, ip: '127.0.0.1', headers: { 'user-agent': 'vitest' } }
        );
        expect(fechamento.status).toBe('assinado_motorista');
        expect(fechamento.hash_sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(fechamento.assinatura_motorista.rg_snapshot).toBe('1234567 SSP/RO');

        // Anti-rasura 409
        await expect(
            jornadaService.salvarOuAtualizar(
                { data_referencia: '2026-11-21', tipo_dia: 'TRABALHO', inicio_jornada: { local: 'X', hora: '07:00', km: 100000 } },
                { user_id: motorista._id }
            )
        ).rejects.toMatchObject({ statusCode: 409 });

        // Assinatura da empresa -> fechado
        const fechado = await fechamentoService.assinarEmpresa(
            String(fechamento._id),
            { assinatura_base64: VALID_PNG_BASE64 },
            { user_id: admin._id, ip: '127.0.0.1', headers: { 'user-agent': 'vitest' } }
        );
        expect(fechado.status).toBe('fechado');
        expect(fechado.assinatura_empresa.nome_snapshot).toBe('Admin RDV');

        // Integridade íntegra
        const verifOk = await fechamentoService.verificarIntegridade(String(fechamento._id), { user_id: admin._id });
        expect(verifOk.integro).toBe(true);

        // Adulteração direta no banco detectada
        await JornadaDiaria.updateOne({ _id: j1._id }, { $set: { 'inicio_jornada.hora': '09:00' } });
        const verifAdulterado = await fechamentoService.verificarIntegridade(String(fechamento._id), { user_id: admin._id });
        expect(verifAdulterado.integro).toBe(false);
        expect(verifAdulterado.banco_integro).toBe(false);

        // Retificação formal
        const retificado = await fechamentoService.retificar(
            String(fechamento._id),
            { motivo_retificacao: 'Correção de horário de saída conforme disco tacógrafo.' },
            { user_id: admin._id }
        );
        expect(retificado.status).toBe('retificado');
        expect(retificado.versao_retificacao).toBe(1);
        expect(retificado.historico_retificacoes[0].hash_anterior).toBe(fechamento.hash_sha256);

        // Retificar novamente quando já está 'retificado' -> 409
        await expect(
            fechamentoService.retificar(String(fechamento._id), { motivo_retificacao: 'Duplicada' }, { user_id: admin._id })
        ).rejects.toMatchObject({ statusCode: 409 });

        // Edição liberada após retificação + nova assinatura do motorista DEVE limpar assinatura_empresa antiga
        await jornadaService.salvarOuAtualizar(
            {
                data_referencia: '2026-11-21',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'Porto Velho/RO', hora: '06:30', km: 100000 },
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'Ji-Paraná/RO', hora_inicio: '18:00', km: 100375 },
            },
            { user_id: motorista._id }
        );
        const reAssinado = await fechamentoService.assinarMotorista(
            { ciclo_referencia: '2026-12', assinatura_base64: VALID_PNG_BASE64, termo_aceite: true },
            { user_id: motorista._id, ip: '127.0.0.1', headers: { 'user-agent': 'vitest' } }
        );
        expect(reAssinado.status).toBe('assinado_motorista');
        expect(reAssinado.assinatura_empresa?.confirmado_em).toBeNull();
        expect(reAssinado.assinatura_empresa?.imagem_url).toBe('');

        // obterCicloCompleto não deve vazar snapshot_canonico_json
        const cicloCompleto = await fechamentoService.obterCicloCompleto({
            user_id: admin._id,
            query: { usuario_id: String(motorista._id), ciclo: '2026-12' },
        });
        expect(cicloCompleto.fechamento.snapshot_canonico_json).toBeUndefined();
        expect(cicloCompleto.ocorrencias).toHaveLength(1);
    });
});
