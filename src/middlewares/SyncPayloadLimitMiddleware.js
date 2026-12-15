// src/middlewares/SyncPayloadLimitMiddleware.js

import CommonResponse from '../utils/helpers/CommonResponse.js';
import HttpStatusCodes from '../utils/helpers/HttpStatusCodes.js';

export const DEFAULT_SYNC_PUSH_MAX_BYTES = 100 * 1024; // 100 KiB

export function getSyncPushMaxBytes() {
    const parsed = Number.parseInt(process.env.SYNC_PUSH_MAX_BYTES || '', 10);
    if (Number.isFinite(parsed) && parsed >= 1024) {
        return parsed;
    }
    return DEFAULT_SYNC_PUSH_MAX_BYTES;
}

/**
 * Garante que cada lote enviado ao endpoint POST /sync/push respeite o teto configurado
 * (padrão 100 KiB), respondendo HTTP 413 Payload Too Large com metadados precisos para
 * que o cliente mobile realize o fatiamento adaptativo automático.
 */
export default function syncPayloadLimitMiddleware(req, res, next) {
    const maxBytes = getSyncPushMaxBytes();
    res.setHeader('X-Sync-Max-Bytes', String(maxBytes));

    const headerLen = Number.parseInt(req.headers?.['content-length'] || '', 10);
    let receivedBytes = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : 0;

    if (req.body !== undefined && req.body !== null) {
        try {
            const bodyBytes = Buffer.byteLength(
                typeof req.body === 'string' ? req.body : JSON.stringify(req.body),
                'utf8'
            );
            receivedBytes = Math.max(receivedBytes, bodyBytes);
        } catch {
            // Se falhar serialização, mantém headerLen
        }
    }

    if (receivedBytes > maxBytes) {
        return CommonResponse.error(
            res,
            HttpStatusCodes.PAYLOAD_TOO_LARGE.code,
            'payloadTooLarge',
            'body',
            [{
                path: 'body',
                max_bytes: maxBytes,
                received_bytes: receivedBytes,
                message: `Lote de sincronização (${receivedBytes} bytes) excede o limite de ${maxBytes} bytes (${Math.round(maxBytes / 1024)} KiB). Divida o envio em lotes menores.`,
            }],
            `Payload de sincronização excede o limite de ${Math.round(maxBytes / 1024)} KiB. Fatie o lote e tente novamente.`
        );
    }

    return next();
}
