const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const backendWakeup = require('../app/webapp/util/backendWakeup');

/**
 * Crea un reloj y planificador de timers determinístico para pruebas unitarias
 * sin depender de tiempos reales ni dejar handles abiertos en Node.
 */
function createFakeClock(initialTime = 1_000_000) {
    let currentTime = initialTime;
    let nextId = 1;
    const timers = new Map();

    async function flushMicrotasks() {
        for (let i = 0; i < 10; i += 1) {
            await Promise.resolve();
        }
    }

    return {
        now() {
            return currentTime;
        },
        setTimeout(fn, ms) {
            const id = nextId++;
            timers.set(id, {
                id,
                runAt: currentTime + Math.max(0, ms || 0),
                fn
            });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        },
        pendingCount() {
            return timers.size;
        },
        async advanceBy(ms) {
            const targetTime = currentTime + ms;
            await flushMicrotasks();

            while (true) {
                let earliest = null;
                for (const timer of timers.values()) {
                    if (timer.runAt <= targetTime && (!earliest || timer.runAt < earliest.runAt || (timer.runAt === earliest.runAt && timer.id < earliest.id))) {
                        earliest = timer;
                    }
                }
                if (!earliest) {
                    break;
                }
                timers.delete(earliest.id);
                currentTime = earliest.runAt;
                earliest.fn();
                await flushMicrotasks();
            }

            currentTime = targetTime;
            await flushMicrotasks();
        }
    };
}

describe('backendWakeup helper', () => {
    it('regreso antes de 10 minutos no dispara /health ni abre BusyDialog', async () => {
        const clock = createFakeClock();
        let fetchCalls = 0;
        let showBusyCalls = 0;

        const monitor = backendWakeup.createMonitor({
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: async () => {
                fetchCalls += 1;
                return { ok: true, status: 200 };
            },
            onShowBusy: () => {
                showBusyCalls += 1;
            }
        });

        await clock.advanceBy(9 * 60 * 1000 + 59 * 1000);
        const resultBefore = await monitor.handleVisibilityReturn();

        assert.equal(resultBefore.status, 'skipped');
        assert.equal(fetchCalls, 0);
        assert.equal(showBusyCalls, 0);

        // Si hubo actividad exitosa a los 9m59s, 5 minutos después tampoco supera los 10m
        monitor.markActivity();
        await clock.advanceBy(5 * 60 * 1000);
        const resultAfterActivity = await monitor.handleVisibilityReturn();

        assert.equal(resultAfterActivity.status, 'skipped');
        assert.equal(fetchCalls, 0);
        assert.equal(showBusyCalls, 0);
        assert.equal(clock.pendingCount(), 0);
        monitor.destroy();
    });

    it('regreso después de 10 minutos con /health rápido responde 200 sin abrir BusyDialog', async () => {
        const clock = createFakeClock();
        const fetchRequests = [];
        let showBusyCalls = 0;
        let hideBusyCalls = 0;
        let recoveredCalls = 0;

        const monitor = backendWakeup.createMonitor({
            healthUrl: '/health',
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: (url, opts) => {
                fetchRequests.push({ url, opts });
                return new Promise((resolve) => {
                    clock.setTimeout(() => resolve({ ok: true, status: 200 }), 250);
                });
            },
            onShowBusy: () => {
                showBusyCalls += 1;
            },
            onHideBusy: () => {
                hideBusyCalls += 1;
            },
            onRecovered: () => {
                recoveredCalls += 1;
            }
        });

        await clock.advanceBy(10 * 60 * 1000 + 1);
        const initialActivity = monitor.getLastActivityAt();

        const pending = monitor.handleVisibilityReturn();
        await clock.advanceBy(300);
        const result = await pending;

        assert.equal(result.status, 'ok');
        assert.equal(result.wokeUp, false);
        assert.equal(fetchRequests.length, 1);
        assert.equal(fetchRequests[0].url, '/health');
        assert.equal(fetchRequests[0].opts.cache, 'no-store');
        assert.equal(showBusyCalls, 0);
        assert.equal(hideBusyCalls, 0);
        assert.equal(recoveredCalls, 0);
        assert.ok(monitor.getLastActivityAt() > initialActivity);
        assert.equal(clock.pendingCount(), 0);
        monitor.destroy();
    });

    it('/health lento (> 2s) abre BusyDialog y al responder 200 cierra y refresca', async () => {
        const clock = createFakeClock();
        let showBusyCalls = 0;
        let hideBusyCalls = 0;
        let recoveredCalls = 0;

        const monitor = backendWakeup.createMonitor({
            slowThresholdMs: 2000,
            requestTimeoutMs: 5000,
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: () => new Promise((resolve) => {
                clock.setTimeout(() => resolve({ ok: true, status: 200 }), 2600);
            }),
            onShowBusy: () => {
                showBusyCalls += 1;
            },
            onHideBusy: () => {
                hideBusyCalls += 1;
            },
            onRecovered: () => {
                recoveredCalls += 1;
            }
        });

        await clock.advanceBy(11 * 60 * 1000);
        const pending = monitor.handleVisibilityReturn();

        await clock.advanceBy(1999);
        assert.equal(showBusyCalls, 0);

        await clock.advanceBy(1);
        assert.equal(showBusyCalls, 1);
        assert.equal(monitor.isBusyVisible(), true);

        await clock.advanceBy(700);
        const result = await pending;

        assert.equal(result.status, 'recovered');
        assert.equal(result.wokeUp, true);
        assert.equal(showBusyCalls, 1);
        assert.equal(hideBusyCalls, 1);
        assert.equal(recoveredCalls, 1);
        assert.equal(monitor.isBusyVisible(), false);
        assert.equal(clock.pendingCount(), 0);
        monitor.destroy();
    });

    it('/health con fallos temporales 502/503 y error de red reintenta y se recupera', async () => {
        const clock = createFakeClock();
        const responses = [
            () => Promise.resolve({ ok: false, status: 502 }),
            () => Promise.resolve({ ok: false, status: 503 }),
            () => Promise.reject(new TypeError('Failed to fetch')),
            () => Promise.resolve({ ok: true, status: 200 })
        ];
        let fetchCalls = 0;
        let showBusyCalls = 0;
        let hideBusyCalls = 0;
        let recoveredPayload = null;

        const monitor = backendWakeup.createMonitor({
            pollIntervalMs: 3500,
            maxRetries: 5,
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: () => {
                const handler = responses[fetchCalls];
                fetchCalls += 1;
                return handler();
            },
            onShowBusy: () => {
                showBusyCalls += 1;
            },
            onHideBusy: () => {
                hideBusyCalls += 1;
            },
            onRecovered: (info) => {
                recoveredPayload = info;
            }
        });

        await clock.advanceBy(12 * 60 * 1000);
        const pending = monitor.handleVisibilityReturn();

        // Intento inicial (502) -> abre BusyDialog
        await clock.advanceBy(0);
        assert.equal(fetchCalls, 1);
        assert.equal(showBusyCalls, 1);

        // Reintento 1 tras 3.5s (503)
        await clock.advanceBy(3500);
        assert.equal(fetchCalls, 2);
        assert.equal(showBusyCalls, 1);

        // Reintento 2 tras 3.5s (TypeError)
        await clock.advanceBy(3500);
        assert.equal(fetchCalls, 3);
        assert.equal(hideBusyCalls, 0);

        // Reintento 3 tras 3.5s (200) -> cierra BusyDialog y dispara onRecovered
        await clock.advanceBy(3500);
        const result = await pending;

        assert.equal(fetchCalls, 4);
        assert.equal(result.status, 'recovered');
        assert.equal(result.wokeUp, true);
        assert.equal(result.attempts, 4);
        assert.equal(showBusyCalls, 1);
        assert.equal(hideBusyCalls, 1);
        assert.deepEqual(recoveredPayload, { attempts: 4 });
        assert.equal(clock.pendingCount(), 0);
        monitor.destroy();
    });

    it('maneja timeout de /health y se recupera en el reintento siguiente', async () => {
        const clock = createFakeClock();
        let fetchCalls = 0;
        let abortedCalls = 0;
        let showBusyCalls = 0;
        let hideBusyCalls = 0;
        let recoveredCalls = 0;

        const monitor = backendWakeup.createMonitor({
            slowThresholdMs: 2000,
            requestTimeoutMs: 5000,
            pollIntervalMs: 3500,
            maxRetries: 3,
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: (_url, opts) => {
                fetchCalls += 1;
                if (fetchCalls === 1) {
                    return new Promise((_resolve, reject) => {
                        if (opts && opts.signal) {
                            opts.signal.addEventListener('abort', () => {
                                abortedCalls += 1;
                                const err = new Error('Aborted');
                                err.name = 'AbortError';
                                reject(err);
                            });
                        }
                    });
                }
                return Promise.resolve({ ok: true, status: 200 });
            },
            onShowBusy: () => {
                showBusyCalls += 1;
            },
            onHideBusy: () => {
                hideBusyCalls += 1;
            },
            onRecovered: () => {
                recoveredCalls += 1;
            }
        });

        await clock.advanceBy(11 * 60 * 1000);
        const pending = monitor.handleVisibilityReturn();

        await clock.advanceBy(2000);
        assert.equal(showBusyCalls, 1);

        // A los 5000ms dispara timeout y aborta la petición colgada
        await clock.advanceBy(3000);
        assert.equal(abortedCalls, 1);
        assert.equal(fetchCalls, 1);

        // Tras 3500ms ejecuta el reintento y responde 200
        await clock.advanceBy(3500);
        const result = await pending;

        assert.equal(fetchCalls, 2);
        assert.equal(result.status, 'recovered');
        assert.equal(hideBusyCalls, 1);
        assert.equal(recoveredCalls, 1);
        assert.equal(clock.pendingCount(), 0);
        monitor.destroy();
    });

    it('agotamiento del límite máximo de reintentos cierra BusyDialog y dispara onExhausted', async () => {
        const clock = createFakeClock();
        let fetchCalls = 0;
        let showBusyCalls = 0;
        let hideBusyCalls = 0;
        let recoveredCalls = 0;
        let exhaustedPayload = null;
        let shouldFail = true;

        const monitor = backendWakeup.createMonitor({
            pollIntervalMs: 3000,
            maxRetries: 2,
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: async () => {
                fetchCalls += 1;
                if (shouldFail) {
                    return { ok: false, status: 503 };
                }
                return { ok: true, status: 200 };
            },
            onShowBusy: () => {
                showBusyCalls += 1;
            },
            onHideBusy: () => {
                hideBusyCalls += 1;
            },
            onRecovered: () => {
                recoveredCalls += 1;
            },
            onExhausted: (info) => {
                exhaustedPayload = info;
            }
        });

        await clock.advanceBy(15 * 60 * 1000);
        const pending = monitor.handleVisibilityReturn();

        // Intento inicial + 2 reintentos = 3 llamadas a /health
        await clock.advanceBy(6000);
        const result = await pending;

        assert.equal(fetchCalls, 3);
        assert.equal(result.status, 'exhausted');
        assert.equal(result.attempts, 3);
        assert.equal(result.error.status, 503);
        assert.equal(showBusyCalls, 1);
        assert.equal(hideBusyCalls, 1);
        assert.equal(recoveredCalls, 0);
        assert.ok(exhaustedPayload);
        assert.equal(exhaustedPayload.attempts, 3);
        assert.equal(monitor.isBusyVisible(), false);

        // Permite reintento manual posterior desde el MessageBox
        shouldFail = false;
        const retryResult = await monitor.retry();
        assert.equal(retryResult.status, 'recovered');
        assert.equal(showBusyCalls, 2);
        assert.equal(hideBusyCalls, 2);
        assert.equal(recoveredCalls, 1);
        assert.equal(clock.pendingCount(), 0);
        monitor.destroy();
    });

    it('detecta errores OData/fetch recuperables, ignora errores 400/cancelados y evita polling duplicado', async () => {
        const clock = createFakeClock();
        let fetchCalls = 0;
        let showBusyCalls = 0;
        let hideBusyCalls = 0;
        let recoveredCalls = 0;

        assert.equal(backendWakeup.isWakeupError({ status: 502 }), true);
        assert.equal(backendWakeup.isWakeupError({ status: 503 }), true);
        assert.equal(backendWakeup.isWakeupError({ status: 0 }), true);
        assert.equal(backendWakeup.isWakeupError(new TypeError('Failed to fetch')), true);
        assert.equal(backendWakeup.isWakeupError({ message: 'Communication error' }), true);
        assert.equal(backendWakeup.isWakeupError({ status: 400, message: 'Bad Request' }), false);
        assert.equal(backendWakeup.isWakeupError({ canceled: true, message: 'Aborted' }), false);

        const monitor = backendWakeup.createMonitor({
            pollIntervalMs: 3500,
            maxRetries: 3,
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: () => {
                fetchCalls += 1;
                return new Promise((resolve) => {
                    clock.setTimeout(() => resolve({ ok: true, status: 200 }), 100);
                });
            },
            onShowBusy: () => {
                showBusyCalls += 1;
            },
            onHideBusy: () => {
                hideBusyCalls += 1;
            },
            onRecovered: () => {
                recoveredCalls += 1;
            }
        });

        const ignoredResult = await monitor.handleRequestError({ status: 400 });
        assert.equal(ignoredResult.status, 'ignored');
        assert.equal(fetchCalls, 0);

        // Tres errores simultáneos (ej. tabla + catálogos) deben compartir un solo flujo
        const p1 = monitor.handleRequestError({ status: 502 });
        const p2 = monitor.handleRequestError({ status: 503 });
        const p3 = monitor.handleRequestError(new TypeError('Failed to fetch'));

        await clock.advanceBy(100);
        const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

        assert.equal(fetchCalls, 1);
        assert.equal(showBusyCalls, 1);
        assert.equal(hideBusyCalls, 1);
        assert.equal(recoveredCalls, 1);
        assert.equal(r1.status, 'recovered');
        assert.equal(r2.status, 'recovered');
        assert.equal(r3.status, 'recovered');
        assert.equal(clock.pendingCount(), 0);
        monitor.destroy();
    });

    it('destroy limpia timers y aborta verificación en curso sin invocar callbacks', async () => {
        const clock = createFakeClock();
        let showBusyCalls = 0;
        let hideBusyCalls = 0;
        let recoveredCalls = 0;
        let exhaustedCalls = 0;

        const monitor = backendWakeup.createMonitor({
            slowThresholdMs: 2000,
            pollIntervalMs: 3500,
            now: () => clock.now(),
            setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
            clearTimeout: (id) => clock.clearTimeout(id),
            fetch: () => new Promise(() => {}),
            onShowBusy: () => {
                showBusyCalls += 1;
            },
            onHideBusy: () => {
                hideBusyCalls += 1;
            },
            onRecovered: () => {
                recoveredCalls += 1;
            },
            onExhausted: () => {
                exhaustedCalls += 1;
            }
        });

        await clock.advanceBy(11 * 60 * 1000);
        const pending = monitor.handleVisibilityReturn();

        await clock.advanceBy(500);
        assert.ok(clock.pendingCount() > 0);

        monitor.destroy();
        const result = await pending;

        assert.equal(result.status, 'destroyed');
        assert.equal(clock.pendingCount(), 0);
        assert.equal(showBusyCalls, 0);
        assert.equal(hideBusyCalls, 0);
        assert.equal(recoveredCalls, 0);
        assert.equal(exhaustedCalls, 0);
    });
});
