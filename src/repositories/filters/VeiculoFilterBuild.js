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

    comEmpresaId(empresa_id) {
        if (empresa_id) {
            this.filtros.empresa_id = empresa_id;
        }
        return this;
    }

    comBusca(busca) {
        if (busca && busca.trim()) {
            const escaped = busca.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const regex = { $regex: escaped, $options: 'i' };
            this.filtros.$or = [
                { placa: regex },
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
