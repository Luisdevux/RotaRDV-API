// src/test/utils/securityMiddlewares.test.js

import { describe, it, expect, afterEach } from 'vitest';
import noSqlSanitizeMiddleware from '../../middlewares/NoSqlSanitizeMiddleware.js';
import { getSyncPushMaxBytes, DEFAULT_SYNC_PUSH_MAX_BYTES } from '../../middlewares/SyncPayloadLimitMiddleware.js';
import { getGpsAuditoriaEnvConfig } from '../../services/RotaAuditoriaService.js';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
    for (const key of [
        'SYNC_PUSH_MAX_BYTES',
        'GPS_TELEPORTE_VELOCIDADE_MAX_KMH',
        'GPS_RAIO_PARADA_METROS',
        'GPS_RAIO_DESPESA_FORA_ROTA_KM',
        'GPS_MAX_PONTOS_MAPA',
    ]) {
        if (ORIGINAL_ENV[key] === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = ORIGINAL_ENV[key];
        }
    }
});

describe('Unitário: Segurança OWASP (NoSqlSanitizeMiddleware) e Configurações via ENV', () => {
    it('deve remover recursivamente operadores NoSQL ($gt, $where) e chaves de prototype pollution', () => {
        const req = {
            body: {
                email: 'admin@empresa.com',
                senha: { $ne: null },
                aninhado: [{ ok: true, $where: '1==1', constructor: { evil: true } }],
            },
            query: {
                busca: 'teste',
                $regex: '.*',
            },
        };
        let nextCalled = false;

        noSqlSanitizeMiddleware(req, {}, () => {
            nextCalled = true;
        });

        expect(nextCalled).toBe(true);
        expect(req.body.email).toBe('admin@empresa.com');
        expect(req.body.senha).toEqual({});
        expect(req.body.aninhado[0]).toEqual({ ok: true });
        expect(Object.prototype.hasOwnProperty.call(req.body.aninhado[0], '$where')).toBe(false);
        expect(Object.prototype.hasOwnProperty.call(req.body.aninhado[0], 'constructor')).toBe(false);
        expect(req.query).toEqual({ busca: 'teste' });
    });

    it('deve respeitar variáveis de ambiente para SYNC_PUSH_MAX_BYTES e parâmetros de auditoria GPS com clamping seguro', () => {
        delete process.env.SYNC_PUSH_MAX_BYTES;
        expect(getSyncPushMaxBytes()).toBe(DEFAULT_SYNC_PUSH_MAX_BYTES);

        process.env.SYNC_PUSH_MAX_BYTES = '65536';
        expect(getSyncPushMaxBytes()).toBe(65536);

        process.env.GPS_TELEPORTE_VELOCIDADE_MAX_KMH = '210';
        process.env.GPS_RAIO_PARADA_METROS = '200';
        process.env.GPS_RAIO_DESPESA_FORA_ROTA_KM = '8';
        process.env.GPS_MAX_PONTOS_MAPA = '900';

        const gpsCfg = getGpsAuditoriaEnvConfig();
        expect(gpsCfg).toEqual({
            velocidadeTeleporteKmh: 210,
            raioParadaKm: 0.2,
            raioDespesaForaRotaKm: 8,
            maxPontosMapa: 900,
        });
    });
});
