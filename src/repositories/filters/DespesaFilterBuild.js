// src/repositories/filters/DespesaFilterBuild.js

import { DateHelper } from '../../utils/helpers/index.js';

function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class DespesaFilterBuild {
    constructor() {
        this.filtros = {};
        this.andClauses = [];
    }

    comViagemId(viagemId) {
        if (viagemId !== undefined && viagemId !== null) {
            if (Array.isArray(viagemId)) {
                this.filtros.viagem_id = { $in: viagemId };
            } else if (typeof viagemId === 'object' && '$in' in viagemId) {
                this.filtros.viagem_id = viagemId;
            } else if (viagemId) {
                this.filtros.viagem_id = viagemId;
            }
        }
        return this;
    }

    comTipo(tipo) {
        if (tipo) {
            this.filtros.tipo = tipo;
        }
        return this;
    }

    comTipoCombustivel(tipoCombustivel) {
        if (tipoCombustivel) {
            this.filtros.tipo_combustivel = tipoCombustivel;
        }
        return this;
    }

    comStatusAuditoria(statusAuditoria) {
        if (statusAuditoria) {
            this.filtros.status_auditoria = statusAuditoria;
        }
        return this;
    }

    comNumeroNota(numeroNota) {
        if (numeroNota && String(numeroNota).trim()) {
            this.filtros.numero_nota = {
                $regex: escapeRegex(String(numeroNota).trim()),
                $options: 'i',
            };
        }
        return this;
    }

    comSemComprovante(semComprovante) {
        if (semComprovante === true) {
            this.andClauses.push({
                $or: [
                    { foto_anexo: { $exists: false } },
                    { foto_anexo: null },
                    { foto_anexo: '' },
                ],
            });
        } else if (semComprovante === false) {
            this.andClauses.push({
                foto_anexo: { $exists: true, $nin: [null, ''] },
            });
        }
        return this;
    }

    comValorEntre(valorMin, valorMax) {
        if (valorMin !== undefined || valorMax !== undefined) {
            this.filtros.valor_total = {};
            if (valorMin !== undefined) this.filtros.valor_total.$gte = Number(valorMin);
            if (valorMax !== undefined) this.filtros.valor_total.$lte = Number(valorMax);
        }
        return this;
    }

    comBusca(busca, matchingViagemIds = []) {
        if (busca && busca.trim()) {
            const regex = { $regex: escapeRegex(busca.trim()), $options: 'i' };
            const orClause = [
                { local: regex },
                { numero_nota: regex },
                { descricao: regex },
                { oficina_nome: regex },
                { praca_nome: regex },
                { tipo_refeicao: regex },
                { tipo_combustivel: regex },
            ];
            if (Array.isArray(matchingViagemIds) && matchingViagemIds.length > 0) {
                orClause.push({ viagem_id: { $in: matchingViagemIds } });
            }
            this.andClauses.push({ $or: orClause });
        }
        return this;
    }

    comDataEntre(dataInicio, dataFim) {
        const inicio = DateHelper.parseFlexibleDate(dataInicio);
        const fim = DateHelper.parseFlexibleDate(dataFim);
        if (inicio || fim) {
            this.filtros.data = {};
            if (inicio) this.filtros.data.$gte = inicio;
            if (fim) {
                if (typeof dataFim === 'string' && !dataFim.includes('T') && !dataFim.includes(':')) {
                    fim.setHours(23, 59, 59, 999);
                }
                this.filtros.data.$lte = fim;
            }
        }
        return this;
    }

    build() {
        if (this.andClauses.length > 0) {
            return {
                ...this.filtros,
                $and: this.andClauses,
            };
        }
        return this.filtros;
    }
}

export default DespesaFilterBuild;
