// src/repositories/filters/VeiculoFilterBuild.js

class VeiculoFilterBuild {
    constructor() {
        this.filtros = {};
    }

    comId(id) {
        if (id) {
            this.filtros._id = id;
        }
        return this;
    }

    comPlaca(placa) {
        if (placa) {
            this.filtros.placa = {
                $regex: placa,
                $options: "i"
            };
        }
        return this;
    }

    comModelo(modelo) {
        if (modelo) {
            this.filtros.modelo = {
                $regex: modelo,
                $options: "i"
            };
        }
        return this;
    }

    comReboquePlaca(placa) {
        if (placa) {
            this.filtros["reboque.placas"] = {
                $regex: placa,
                $options: "i"
            };
        }
        return this;
    }

    comReboqueModelo(modelo) {
        if (modelo) {
            this.filtros["reboque.modelo"] = {
                $regex: modelo,
                $options: "i"
            };
        }
        return this;
    }

    comStatus(status) {
        if (status) {
            this.filtros.status = status;
        }
        return this;
    }

    comNumeroFrota(numeroFrota) {
        if (numeroFrota && String(numeroFrota).trim()) {
            const escaped = String(numeroFrota).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            this.filtros.numero_frota = { $regex: escaped, $options: 'i' };
        }
        return this;
    }

    comConfiguracaoEixos(configuracaoEixos) {
        if (configuracaoEixos && String(configuracaoEixos).trim()) {
            this.filtros.configuracao_eixos = String(configuracaoEixos).trim();
        }
        return this;
    }

    comEmpresaId(empresa_id) {
        if (empresa_id) {
            if (Array.isArray(empresa_id)) {
                this.filtros.empresa_id = { $in: empresa_id };
            } else {
                this.filtros.empresa_id = empresa_id;
            }
        }
        return this;
    }

    comBusca(busca) {
        if (busca && busca.trim()) {
            const escaped = busca.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = { $regex: escaped, $options: 'i' };
            this.filtros.$or = [
                { placa: regex },
                { numero_frota: regex },
                { configuracao_eixos: regex },
                { modelo: regex },
                { combustivel_preferencial: regex },
                { 'reboque.modelo': regex },
                { 'reboque.placas': regex },
            ];
        }
        return this;
    }

    build() {
        return this.filtros;
    }
}

export default VeiculoFilterBuild;
