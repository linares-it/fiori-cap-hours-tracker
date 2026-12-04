const cds = require('@sap/cds');

const DEFAULT_CORS_ORIGIN = 'https://linares-it.github.io';

/**
 * Configura los encabezados CORS y de caché para el endpoint /health.
 * @param {import('express').Response} res Respuesta HTTP de Express.
 */
function setHealthHeaders(res) {
    res.set({
        'Access-Control-Allow-Origin': process.env.CORS_ORIGIN || DEFAULT_CORS_ORIGIN,
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Cache-Control': 'no-store'
    });
}

cds.on('bootstrap', (app) => {
    app.options('/health', (_req, res) => {
        setHealthHeaders(res);
        res.status(204).end();
    });

    app.get('/health', (_req, res) => {
        setHealthHeaders(res);
        res.status(200).json({
            status: 'ok',
            service: 'fiori-cap-hours-tracker'
        });
    });
});

module.exports = cds.server;
