const cds = require('@sap/cds');

module.exports = cds.service.impl(function () {
    const { RegistrosHH } = this.entities;

    this.before(['CREATE', 'UPDATE'], RegistrosHH, (req) => {
        const { data, event } = req;

        if (event === 'CREATE' || Object.prototype.hasOwnProperty.call(data, 'codigo')) {
            const codigo = typeof data.codigo === 'string' ? data.codigo.trim() : '';
            if (!codigo) {
                return req.error(400, 'El código del ticket no puede estar vacío.', 'codigo');
            }
            data.codigo = codigo;
        }

        if (event === 'CREATE' || Object.prototype.hasOwnProperty.call(data, 'hh')) {
            const hhValue = Number(data.hh);
            if (data.hh === null || data.hh === undefined || data.hh === '' || !Number.isFinite(hhValue) || hhValue <= 0) {
                return req.error(400, 'Las horas hombre (HH) deben ser mayores a 0.', 'hh');
            }
        }
    });
});
