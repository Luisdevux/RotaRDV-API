// src/utils/helpers/ChaveNfeHelper.js

const UF_BY_IBGE = {
    '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
    '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL',
    '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR',
    '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF',
};

/**
 * Remove caracteres não numéricos de uma chave de acesso NF-e/NFC-e/CF-e.
 */
export function sanitizarChaveNfe(valor) {
    if (!valor) return '';
    return String(valor).replace(/\D/g, '');
}

/**
 * Valida uma chave de acesso fiscal brasileira de 44 dígitos (NF-e mod 55, NFC-e mod 65, CF-e SAT mod 59)
 * verificando código UF IBGE, mês (01..12), modelo fiscal e dígito verificador Módulo 11.
 */
export function isValidChaveNfe(valor) {
    const chave = sanitizarChaveNfe(valor);
    if (!/^\d{44}$/.test(chave)) return false;

    const cUF = chave.slice(0, 2);
    if (!UF_BY_IBGE[cUF]) return false;

    const mes = Number.parseInt(chave.slice(4, 6), 10);
    if (mes < 1 || mes > 12) return false;

    const modelo = chave.slice(20, 22);
    if (!['55', '59', '65'].includes(modelo)) return false;

    // Cálculo Módulo 11 (pesos 2..9 da direita para esquerda nos 43 primeiros dígitos)
    let soma = 0;
    let peso = 2;
    for (let i = 42; i >= 0; i -= 1) {
        soma += Number(chave[i]) * peso;
        peso = peso === 9 ? 2 : peso + 1;
    }
    const resto = soma % 11;
    const dv = resto === 0 || resto === 1 ? 0 : 11 - resto;

    return dv === Number(chave[43]);
}

/**
 * Extrai metadados determinísticos (100% offline) de uma chave de acesso fiscal de 44 dígitos.
 */
export function parseChaveNfe(valor) {
    const chave = sanitizarChaveNfe(valor);
    if (!isValidChaveNfe(chave)) return null;

    const cUF = chave.slice(0, 2);
    const ano = 2000 + Number.parseInt(chave.slice(2, 4), 10);
    const mes = Number.parseInt(chave.slice(4, 6), 10);
    const cnpj = chave.slice(6, 20);
    const modelo = chave.slice(20, 22);
    const serie = String(Number.parseInt(chave.slice(22, 25), 10));
    const numeroNota = String(Number.parseInt(chave.slice(25, 34), 10));

    return {
        chave_nfe: chave,
        uf: UF_BY_IBGE[cUF],
        ano,
        mes,
        cnpj_fornecedor: cnpj,
        modelo,
        serie,
        numero_nota: numeroNota,
    };
}
