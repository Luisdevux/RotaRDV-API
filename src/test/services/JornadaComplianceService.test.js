// src/test/services/JornadaComplianceService.test.js

import { describe, it, expect } from 'vitest';
import JornadaComplianceService from '../../services/JornadaComplianceService.js';

describe('JornadaComplianceService (src/test/services/JornadaComplianceService)', () => {
    it('deve avaliar alertas CLT parametrizados via Empresa.configuracoes.rdv sem hardcode', () => {
        const configEmpresa = {
            timezone: 'America/Porto_Velho',
            rdv: {
                dia_inicio_ciclo: 21,
                refeicao_minima_minutos: 60,
                interjornada_minima_minutos: 660,
                max_direcao_continua_minutos: 330,
                intervalo_direcao_minutos: 30,
                max_dias_sem_folga: 3, // limite diferente de 7 para provar zero hardcode
            },
        };

        const dias = [
            {
                data_referencia: '2026-11-21',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'PVH', hora: '06:00', km: 100000 },
                refeicao: { hora_inicio: '12:00', hora_termino: '12:30' }, // 30 min (< 60)
                pernoite: { local: 'JPR', hora_inicio: '22:00', km: 100400 },
            },
            {
                data_referencia: '2026-11-22',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'JPR', hora: '05:00', km: 100400 }, // 7h descanso (< 11h)
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'VHA', hora_inicio: '18:00', km: 100750 },
            },
            {
                data_referencia: '2026-11-23',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'VHA', hora: '07:00', km: 100750 },
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'CGB', hora_inicio: '18:00', km: 101200 },
            },
            {
                data_referencia: '2026-11-24',
                tipo_dia: 'TRABALHO', // 4º dia seguido > limite 3
                inicio_jornada: { local: 'CGB', hora: '07:00', km: 101200 },
                refeicao: { hora_inicio: '12:00', hora_termino: '13:00' },
                pernoite: { local: 'RND', hora_inicio: '18:00', km: 101420 },
            },
        ];

        const aval = JornadaComplianceService.avaliarCiclo(dias, configEmpresa);
        const codigos = aval.alertas.map((a) => a.codigo);
        expect(codigos).toContain('REFEICAO_CURTA');
        expect(codigos).toContain('INTERJORNADA_INSUFICIENTE');
        expect(codigos).toContain('EXCESSO_DIAS_SEM_FOLGA');
        expect(aval.resumo.km_rodado_total).toBe(1420);
        expect(aval.resumo.dias_trabalhados).toBe(4);
    });

    it('deve detectar folga sem cidade, KM regressivo e ausência de refeição em jornada > 6h', () => {
        const dias = [
            {
                data_referencia: '2026-11-21',
                tipo_dia: 'TRABALHO',
                inicio_jornada: { local: 'PVH', hora: '06:00', km: 100500 },
                refeicao: { hora_inicio: '', hora_termino: '' },
                pernoite: { local: 'JPR', hora_inicio: '15:00', km: 100200 }, // KM regressivo
            },
            {
                data_referencia: '2026-11-22',
                tipo_dia: 'FOLGA',
                cidade_folga: '',
            },
        ];

        const aval = JornadaComplianceService.avaliarCiclo(dias, null);
        const codigos = aval.alertas.map((a) => a.codigo);
        expect(codigos).toContain('KM_REGRESSIVO_DIA');
        expect(codigos).toContain('REFEICAO_NAO_REGISTRADA');
        expect(codigos).toContain('FOLGA_SEM_CIDADE');
    });
});
