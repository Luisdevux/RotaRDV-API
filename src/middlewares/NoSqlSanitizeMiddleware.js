// src/middlewares/NoSqlSanitizeMiddleware.js

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(value, depth = 0) {
    if (depth > 15 || value === null || value === undefined || typeof value !== 'object') {
        return value;
    }

    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
            value[i] = sanitizeValue(value[i], depth + 1);
        }
        return value;
    }

    for (const key of Object.keys(value)) {
        if (FORBIDDEN_KEYS.has(key) || key.startsWith('$') || key.includes('\0')) {
            delete value[key];
            continue;
        }
        value[key] = sanitizeValue(value[key], depth + 1);
    }
    return value;
}

/**
 * Middleware OWASP A03: bloqueia operadores NoSQL ($where, $gt, $ne, etc.) e
 * prototype pollution (__proto__, constructor, prototype) em req.body e req.query.
 */
export default function noSqlSanitizeMiddleware(req, _res, next) {
    if (req.body && typeof req.body === 'object') {
        sanitizeValue(req.body);
    }
    if (req.query && typeof req.query === 'object') {
        sanitizeValue(req.query);
    }
    return next();
}
