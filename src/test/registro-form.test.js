const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const registroForm = require('../app/webapp/util/registroForm');

describe('registroForm helper', () => {
    it('createEmptyFormData inicializa el formulario en modo creación', () => {
        const formData = registroForm.createEmptyFormData('2026-12-04');

        assert.equal(formData.mode, 'create');
        assert.equal(formData.ID, '');
        assert.equal(formData.codigo, '');
        assert.equal(formData.cliente_ID, '');
        assert.equal(formData.tipo_code, '');
        assert.equal(formData.serviceManager_ID, '');
        assert.equal(formData.fecha, '2026-12-04');
        assert.equal(formData.hh, '');
        assert.equal(formData.saving, false);
    });

    it('mapRegistroToFormData precarga cliente_ID, tipo_code y serviceManager_ID desde FKs directas', () => {
        const record = {
            ID: 'a1b2c3d4-0001-4000-8000-000000000001',
            codigo: 'INC-4021',
            cliente_ID: 'CLI-01',
            tipo_code: 'INC',
            descripcion: 'Corrección de dump',
            fecha: '2026-11-04',
            funcional: 'Camila Soto',
            serviceManager_ID: 'SM-01',
            hh: '4.5'
        };

        const formData = registroForm.mapRegistroToFormData(record);

        assert.equal(formData.mode, 'edit');
        assert.equal(formData.ID, record.ID);
        assert.equal(formData.codigo, 'INC-4021');
        assert.equal(formData.cliente_ID, 'CLI-01');
        assert.equal(formData.tipo_code, 'INC');
        assert.equal(formData.serviceManager_ID, 'SM-01');
        assert.equal(formData.hh, '4.50');
    });

    it('mapRegistroToFormData resuelve claves foráneas desde asociaciones expandidas cuando faltan en el nivel raíz', () => {
        const record = {
            ID: 'a1b2c3d4-0002-4000-8000-000000000002',
            codigo: 'EVO-1180',
            tipo_code: 'EVO',
            descripcion: 'Ampliación ALV',
            fecha: '2026-11-06',
            funcional: 'Matías Herrera',
            hh: 12,
            cliente: {
                ID: 'CLI-02',
                nombre: 'Minera Cerro Dorado Ltda.'
            },
            tipo: {
                code: 'EVO',
                name: 'Evolutivo'
            },
            serviceManager: {
                ID: 'SM-02',
                nombre: 'Rodrigo Valenzuela'
            }
        };

        const formData = registroForm.mapRegistroToFormData(record);

        assert.equal(formData.cliente_ID, 'CLI-02');
        assert.equal(formData.tipo_code, 'EVO');
        assert.equal(formData.serviceManager_ID, 'SM-02');
        assert.equal(formData.hh, '12.00');
    });

    it('buildRegistroPayload conserva cliente_ID, tipo_code y serviceManager_ID intactos al guardar en edición', () => {
        const record = {
            ID: 'a1b2c3d4-0003-4000-8000-000000000003',
            codigo: 'REQ-2095',
            cliente: { ID: 'CLI-03', nombre: 'Universidad del Pacífico Sur' },
            tipo: { code: 'REQ', name: 'Requerimiento' },
            serviceManager: { ID: 'SM-03', nombre: 'Fernanda Rojas' },
            descripcion: 'SmartForm matrícula',
            fecha: '2026-11-09',
            funcional: 'Valentina Díaz',
            hh: 8.5
        };

        const formData = registroForm.mapRegistroToFormData(record);
        formData.hh = '9.25';

        const payload = registroForm.buildRegistroPayload(formData);

        assert.deepEqual(payload, {
            codigo: 'REQ-2095',
            cliente_ID: 'CLI-03',
            tipo_code: 'REQ',
            descripcion: 'SmartForm matrícula',
            fecha: '2026-11-09',
            funcional: 'Valentina Díaz',
            serviceManager_ID: 'SM-03',
            hh: 9.25
        });
    });
});
