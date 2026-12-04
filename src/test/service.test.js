const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const srcRoot = path.resolve(__dirname, '..');
if (process.cwd() !== srcRoot) {
    process.chdir(srcRoot);
}

const cds = require('@sap/cds');
const server = require('../srv/server');

const SERVICE_PATH = '/odata/v4/tracker';

describe('TrackerService & /health', () => {
    let httpServer;
    let baseUrl;

    /**
     * Realiza una petición HTTP JSON contra el servidor CAP de pruebas.
     * @param {string} urlPath Ruta relativa al servidor de pruebas.
     * @param {RequestInit} [options] Opciones adicionales para fetch.
     * @returns {Promise<{ status: number, headers: Headers, body: any }>}
     */
    async function requestJson(urlPath, options = {}) {
        const headers = {
            Accept: 'application/json',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers
        };

        const response = await fetch(`${baseUrl}${urlPath}`, {
            ...options,
            headers
        });

        const text = await response.text();
        let body = null;
        if (text) {
            try {
                body = JSON.parse(text);
            } catch {
                body = text;
            }
        }

        return {
            status: response.status,
            headers: response.headers,
            body
        };
    }

    before(async () => {
        httpServer = await server({ port: 0, in_memory: true });
        const address = httpServer.address();
        assert.ok(address && typeof address === 'object', 'El servidor debe exponer una dirección de red válida.');
        baseUrl = `http://127.0.0.1:${address.port}`;
    });

    after(async () => {
        if (httpServer) {
            await new Promise((resolve, reject) => {
                httpServer.close((err) => (err ? reject(err) : resolve()));
            });
        }
        if (cds.db && typeof cds.db.disconnect === 'function') {
            await cds.db.disconnect();
        }
    });

    it('GET /health responde HTTP 200 con estado ok', async () => {
        const res = await requestJson('/health');

        assert.equal(res.status, 200);
        assert.deepEqual(res.body, {
            status: 'ok',
            service: 'fiori-cap-hours-tracker'
        });
        assert.equal(res.headers.get('cache-control'), 'no-store');
        assert.ok(res.headers.get('access-control-allow-origin'));
    });

    it('GET /odata/v4/tracker/RegistrosHH responde HTTP 200 y retorna un arreglo válido', async () => {
        const res = await requestJson(`${SERVICE_PATH}/RegistrosHH`);

        assert.equal(res.status, 200);
        assert.ok(res.body && Array.isArray(res.body.value), 'La respuesta OData debe contener un arreglo en value.');
        assert.ok(res.body.value.length > 0, 'Debe retornar registros iniciales cargados desde CSV.');
        assert.equal(typeof res.body.value[0].codigo, 'string');
    });

    it('POST /odata/v4/tracker/RegistrosHH con datos válidos crea el registro', async () => {
        const payload = {
            codigo: '  INC-9901  ',
            cliente_ID: 'CLI-01',
            tipo_code: 'INC',
            descripcion: 'Prueba automatizada de creación de horas',
            fecha: '2026-12-04',
            funcional: 'Analista QA',
            serviceManager_ID: 'SM-01',
            hh: 3.5
        };

        const createRes = await requestJson(`${SERVICE_PATH}/RegistrosHH`, {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        assert.equal(createRes.status, 201);
        assert.ok(createRes.body.ID, 'El registro creado debe incluir un ID generado.');
        assert.equal(createRes.body.codigo, 'INC-9901');
        assert.equal(Number(createRes.body.hh), 3.5);

        const getRes = await requestJson(`${SERVICE_PATH}/RegistrosHH(${createRes.body.ID})`);
        assert.equal(getRes.status, 200);
        assert.equal(getRes.body.codigo, 'INC-9901');
    });

    it('PATCH /odata/v4/tracker/RegistrosHH conserva cliente_ID, tipo_code y serviceManager_ID intactos', async () => {
        const listRes = await requestJson(
            `${SERVICE_PATH}/RegistrosHH?$top=1&$select=ID,codigo,cliente_ID,tipo_code,descripcion,fecha,funcional,serviceManager_ID,hh&$expand=cliente,tipo,serviceManager`
        );
        assert.equal(listRes.status, 200);
        const existing = listRes.body.value[0];
        assert.ok(existing.cliente_ID);
        assert.ok(existing.tipo_code);
        assert.ok(existing.serviceManager_ID);

        const patchRes = await requestJson(`${SERVICE_PATH}/RegistrosHH(${existing.ID})`, {
            method: 'PATCH',
            body: JSON.stringify({
                codigo: existing.codigo,
                cliente_ID: existing.cliente_ID,
                tipo_code: existing.tipo_code,
                descripcion: existing.descripcion,
                fecha: existing.fecha,
                funcional: existing.funcional,
                serviceManager_ID: existing.serviceManager_ID,
                hh: 6.75
            })
        });

        assert.equal(patchRes.status, 200);
        assert.equal(patchRes.body.cliente_ID, existing.cliente_ID);
        assert.equal(patchRes.body.tipo_code, existing.tipo_code);
        assert.equal(patchRes.body.serviceManager_ID, existing.serviceManager_ID);
        assert.equal(Number(patchRes.body.hh), 6.75);
    });

    it('POST /odata/v4/tracker/RegistrosHH rechaza datos inválidos con HTTP 400', async () => {
        const invalidCases = [
            {
                name: 'hh igual a 0',
                payload: {
                    codigo: 'INC-9902',
                    cliente_ID: 'CLI-01',
                    tipo_code: 'INC',
                    fecha: '2026-12-04',
                    serviceManager_ID: 'SM-01',
                    hh: 0
                }
            },
            {
                name: 'hh negativo',
                payload: {
                    codigo: 'INC-9903',
                    cliente_ID: 'CLI-01',
                    tipo_code: 'INC',
                    fecha: '2026-12-04',
                    serviceManager_ID: 'SM-01',
                    hh: -2
                }
            },
            {
                name: 'codigo faltante',
                payload: {
                    cliente_ID: 'CLI-01',
                    tipo_code: 'INC',
                    fecha: '2026-12-04',
                    serviceManager_ID: 'SM-01',
                    hh: 2
                }
            },
            {
                name: 'codigo solo con espacios',
                payload: {
                    codigo: '   ',
                    cliente_ID: 'CLI-01',
                    tipo_code: 'INC',
                    fecha: '2026-12-04',
                    serviceManager_ID: 'SM-01',
                    hh: 2
                }
            },
            {
                name: 'hh faltante',
                payload: {
                    codigo: 'INC-9904',
                    cliente_ID: 'CLI-01',
                    tipo_code: 'INC',
                    fecha: '2026-12-04',
                    serviceManager_ID: 'SM-01'
                }
            }
        ];

        for (const testCase of invalidCases) {
            const res = await requestJson(`${SERVICE_PATH}/RegistrosHH`, {
                method: 'POST',
                body: JSON.stringify(testCase.payload)
            });

            assert.equal(res.status, 400, `Se esperaba HTTP 400 para caso inválido: ${testCase.name}`);
            assert.ok(res.body && res.body.error && res.body.error.message, `Debe retornar mensaje de error OData para: ${testCase.name}`);
        }
    });
});
