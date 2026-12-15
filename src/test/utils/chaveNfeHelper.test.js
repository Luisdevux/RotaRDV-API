// src/test/utils/chaveNfeHelper.test.js

import { describe, it, expect } from 'vitest';
import {
    sanitizarChaveNfe,
    isValidChaveNfe,
    parseChaveNfe,
} from '../../utils/helpers/ChaveNfeHelper.js';

function gerarChaveValida({
    cUF = '11',
    aamm = '2612',
    cnpj = '11222333000181',
    mod = '65',
    serie = '001',
    nNF = '000382633',
    tpEmis = '1',
    cNF = '12345678',
} = {}) {
    const base43 = `${cUF}${aamm}${cnpj}${mod}${serie}${nNF}${tpEmis}${cNF}`;
    let soma = 0;
    let peso = 2;
    for (let i = 42; i >= 0; i -= 1) {
        soma += Number(base43[i]) * peso;
        peso = peso === 9 ? 2 : peso + 1;
    }
    const resto = soma % 11;
    const dv = resto === 0 || resto === 1 ? 0 : 11 - resto;
    return `${base43}${dv}`;
}

describe('Unitário: ChaveNfeHelper (Validação Módulo 11 e Extração Offline)', () => {
    it('deve validar chave NFC-e de 44 dígitos válida e extrair metadados determinísticos', () => {
        const chave = gerarChaveValida({ cUF: '11', aamm: '2612', mod: '65', nNF: '000382633' });
        const formatada = chave.replace(/(\d{4})/g, '$1 ').trim();

        expect(sanitizarChaveNfe(formatada)).toBe(chave);
        expect(isValidChaveNfe(formatada)).toBe(true);

        const parsed = parseChaveNfe(formatada);
        expect(parsed).toEqual({
            chave_nfe: chave,
            uf: 'RO',
            ano: 2026,
            mes: 12,
            cnpj_fornecedor: '11222333000181',
            modelo: '65',
            serie: '1',
            numero_nota: '382633',
        });
    });

    it('deve rejeitar chave com dígito verificador adulterado, UF inexistente ou modelo inválido', () => {
        const chave = gerarChaveValida();
        const dvErrado = `${chave.slice(0, 43)}${(Number(chave[43]) + 1) % 10}`;
        expect(isValidChaveNfe(dvErrado)).toBe(false);
        expect(parseChaveNfe(dvErrado)).toBeNull();

        const ufInvalida = gerarChaveValida({ cUF: '99' });
        expect(isValidChaveNfe(ufInvalida)).toBe(false);

        const modeloInvalido = gerarChaveValida({ mod: '01' });
        expect(isValidChaveNfe(modeloInvalido)).toBe(false);

        expect(isValidChaveNfe('12345')).toBe(false);
    });
});
