// src/repositories/filters/UsuarioFilterBuild.js

import mongoose from "mongoose";

class UsuarioFilterBuild {
    constructor() {
        this.filtros = {};
    }

    comNome(nome) {
        if (nome) {
            const normalizeString = (str) => {
                return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
            };
            const normalizedNome = normalizeString(nome);
            const escapeRegex = (string) => string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const pattern = escapeRegex(normalizedNome).replace(/a/g, '[aàáâãäå]')
                                                        .replace(/e/g, '[eèéêë]')
                                                        .replace(/i/g, '[iìíîï]')
                                                        .replace(/o/g, '[oòóôõö]')
                                                        .replace(/u/g, '[uùúûü]')
                                                        .replace(/c/g, '[cç]')
                                                        .replace(/n/g, '[nñ]');

            this.filtros.nome = {
                $regex: pattern,
                $options: "i"
            };
        }
        return this;
    }

    comEmail(email) {
        if (email) {
            this.filtros.email = {
                $regex: email,
                $options: "i"
            };
        }
        return this;
    }

    comStatus(status) {
        if (status !== undefined) {
            this.filtros.status = status;
        }
        return this;
    }

    comIsAdmin(isAdmin) {
        if (isAdmin !== undefined) {
            const valor =
                isAdmin === true || isAdmin === "true" || isAdmin === 1 || isAdmin === "1";
            this.filtros.isAdmin = valor;
        }
        return this;
    }

    comCpf(cpf) {
        if (cpf) {
            this.filtros.cpf = {
                $regex: cpf,
                $options: "i"
            };
        }
        return this;
    }

    comCnh(cnh) {
        if (cnh) {
            this.filtros.cnh = {
                $regex: cnh,
                $options: "i"
            };
        }
        return this;
    }

    comRg(rg) {
        if (rg && String(rg).trim()) {
            const escaped = String(rg).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            this.filtros.rg = { $regex: escaped, $options: 'i' };
        }
        return this;
    }

    comMatricula(matricula) {
        if (matricula && String(matricula).trim()) {
            const escaped = String(matricula).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            this.filtros.matricula = { $regex: escaped, $options: 'i' };
        }
        return this;
    }

    comVeiculoId(veiculoId) {
        if (veiculoId && mongoose.isValidObjectId(veiculoId)) {
            this.filtros.veiculo_id = veiculoId;
        }
        return this;
    }

    comEmpresaNome(empresaNome) {
        if (empresaNome) {
            this.filtros["empresa.nome"] = {
                $regex: empresaNome,
                $options: "i"
            };
        }
        return this;
    }

    comEmpresaId(empresaId) {
        if (Array.isArray(empresaId)) {
            this.filtros.empresa_id = { $in: empresaId };
        } else if (empresaId && mongoose.isValidObjectId(empresaId)) {
            this.filtros.empresa_id = empresaId;
        }
        return this;
    }

    comRole(role) {
        if (role) {
            if (Array.isArray(role)) {
                this.filtros.role = { $in: role };
            } else if (typeof role === 'string' && role.includes(',')) {
                this.filtros.role = { $in: role.split(',').map(r => r.trim()) };
            } else {
                this.filtros.role = role;
            }
        }
        return this;
    }

    comBusca(busca) {
        if (busca && busca.trim()) {
            const trimmed = busca.trim();
            const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = { $regex: escaped, $options: 'i' };
            const digits = trimmed.replace(/\D/g, '');
            const orClause = [
                { nome: regex },
                { email: regex },
                { telefone: regex },
                { rg: regex },
                { matricula: regex },
                { 'empresa.cargo': regex },
            ];
            if (digits.length >= 2) {
                const digitsRegex = { $regex: digits, $options: 'i' };
                orClause.push({ cpf: digitsRegex }, { cnh: digitsRegex });
            } else {
                orClause.push({ cpf: regex }, { cnh: regex });
            }
            this.filtros.$or = orClause;
        }
        return this;
    }

    build() {
        return this.filtros;
    }
}

export default UsuarioFilterBuild;
