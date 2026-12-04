(function (root, factory) {
    "use strict";

    if (typeof sap !== "undefined" && sap.ui && typeof sap.ui.define === "function") {
        sap.ui.define([], factory);
    } else if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.backendWakeup = factory();
    }
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    const DEFAULT_INACTIVITY_THRESHOLD_MS = 10 * 60 * 1000;
    const DEFAULT_SLOW_THRESHOLD_MS = 2000;
    const DEFAULT_POLL_INTERVAL_MS = 3500;
    const DEFAULT_REQUEST_TIMEOUT_MS = 5000;
    const DEFAULT_MAX_RETRIES = 12;
    const RETRYABLE_HTTP_STATUSES = new Set([0, 502, 503, 504]);

    /**
     * Determina si un error o respuesta HTTP corresponde a un backend en reposo,
     * error de red, corte de conexión o timeout.
     * @param {unknown} input Error o respuesta HTTP a evaluar.
     * @returns {boolean} True si debe activar el flujo de reactivación.
     */
    function isWakeupError(input) {
        if (!input) {
            return false;
        }
        if (input.canceled === true) {
            return false;
        }

        const rawStatus =
            input.status !== undefined ? input.status :
            input.statusCode !== undefined ? input.statusCode :
            input.response && input.response.status !== undefined ? input.response.status :
            input.cause && input.cause.status !== undefined ? input.cause.status :
            undefined;

        if (typeof rawStatus === "number" && !Number.isNaN(rawStatus)) {
            if (RETRYABLE_HTTP_STATUSES.has(rawStatus)) {
                return true;
            }
            if (rawStatus >= 100) {
                return false;
            }
        }

        if (
            input.isTimeout === true ||
            input.name === "TimeoutError" ||
            input.name === "AbortError" ||
            input.name === "TypeError"
        ) {
            return true;
        }

        const text = String(input.message || input.statusText || "");
        return /failed to fetch|networkerror|network request failed|communication error|load failed|timeout|timed out|bad gateway|service unavailable|gateway timeout|\b(502|503|504)\b/i.test(text);
    }

    /**
     * Crea un monitor de inactividad y reactivación del backend.
     * No depende de SAPUI5 ni del DOM, por lo que puede probarse directamente en Node.
     * @param {object} [options] Configuración y callbacks del monitor.
     * @returns {object} API de control del monitor.
     */
    function createMonitor(options) {
        const opts = options || {};
        const healthUrl = opts.healthUrl || "/health";
        const inactivityThresholdMs = typeof opts.inactivityThresholdMs === "number"
            ? opts.inactivityThresholdMs
            : DEFAULT_INACTIVITY_THRESHOLD_MS;
        const slowThresholdMs = typeof opts.slowThresholdMs === "number"
            ? opts.slowThresholdMs
            : DEFAULT_SLOW_THRESHOLD_MS;
        const pollIntervalMs = typeof opts.pollIntervalMs === "number"
            ? opts.pollIntervalMs
            : DEFAULT_POLL_INTERVAL_MS;
        const requestTimeoutMs = typeof opts.requestTimeoutMs === "number"
            ? opts.requestTimeoutMs
            : DEFAULT_REQUEST_TIMEOUT_MS;
        const maxRetries = typeof opts.maxRetries === "number"
            ? opts.maxRetries
            : DEFAULT_MAX_RETRIES;

        const retryableStatuses = opts.retryableStatuses
            ? new Set(opts.retryableStatuses)
            : RETRYABLE_HTTP_STATUSES;

        const onShowBusy = typeof opts.onShowBusy === "function" ? opts.onShowBusy : null;
        const onHideBusy = typeof opts.onHideBusy === "function" ? opts.onHideBusy : null;
        const onRecovered = typeof opts.onRecovered === "function" ? opts.onRecovered : null;
        const onExhausted = typeof opts.onExhausted === "function" ? opts.onExhausted : null;

        const getFetch = function () {
            return opts.fetch || (typeof globalThis !== "undefined" ? globalThis.fetch : undefined);
        };
        const getNow = function () {
            return typeof opts.now === "function" ? opts.now() : Date.now();
        };
        const scheduleTimeout = function (fn, ms) {
            const setTimeoutFn = opts.setTimeout || globalThis.setTimeout;
            return setTimeoutFn(fn, ms);
        };
        const cancelTimeout = function (id) {
            const clearTimeoutFn = opts.clearTimeout || globalThis.clearTimeout;
            return clearTimeoutFn(id);
        };
        const AbortControllerImpl = opts.AbortController ||
            (typeof globalThis !== "undefined" ? globalThis.AbortController : undefined);

        let lastActivityAt = getNow();
        let busyVisible = false;
        let destroyed = false;
        let activeRecoveryPromise = null;

        const activeTimers = new Set();
        const activeAbortControllers = new Set();
        const activeWaitResolvers = new Set();
        const activeProbeCancels = new Set();

        function safeCall(fn, arg) {
            if (fn && !destroyed) {
                fn(arg);
            }
        }

        function managedSetTimeout(fn, ms) {
            const id = scheduleTimeout(function () {
                activeTimers.delete(id);
                fn();
            }, ms);
            activeTimers.add(id);
            return id;
        }

        function managedClearTimeout(id) {
            if (id !== null && id !== undefined) {
                activeTimers.delete(id);
                cancelTimeout(id);
            }
        }

        function showBusy() {
            if (destroyed || busyVisible) {
                return;
            }
            busyVisible = true;
            safeCall(onShowBusy);
        }

        function hideBusy() {
            if (!busyVisible) {
                return;
            }
            busyVisible = false;
            safeCall(onHideBusy);
        }

        function wait(ms) {
            if (destroyed) {
                return Promise.resolve();
            }
            return new Promise(function (resolve) {
                let resolved = false;
                let timerId = null;

                function finish() {
                    if (resolved) {
                        return;
                    }
                    resolved = true;
                    activeWaitResolvers.delete(finish);
                    if (timerId !== null) {
                        managedClearTimeout(timerId);
                        timerId = null;
                    }
                    resolve();
                }

                activeWaitResolvers.add(finish);
                timerId = managedSetTimeout(finish, ms);
            });
        }

        function isRetryableHealthError(err) {
            if (!err) {
                return false;
            }
            if (typeof err.status === "number" && !Number.isNaN(err.status)) {
                return retryableStatuses.has(err.status);
            }
            return isWakeupError(err);
        }

        function probeHealthOnce() {
            const fetchFn = getFetch();
            if (typeof fetchFn !== "function") {
                return Promise.reject(new Error("fetch no está disponible"));
            }

            const controller = typeof AbortControllerImpl === "function" ? new AbortControllerImpl() : null;
            if (controller) {
                activeAbortControllers.add(controller);
            }

            return new Promise(function (resolve, reject) {
                let settled = false;
                let timeoutId = null;
                let cancelOnDestroy = null;

                function cleanup() {
                    if (timeoutId !== null) {
                        managedClearTimeout(timeoutId);
                        timeoutId = null;
                    }
                    if (cancelOnDestroy) {
                        activeProbeCancels.delete(cancelOnDestroy);
                    }
                    if (controller) {
                        activeAbortControllers.delete(controller);
                    }
                }

                cancelOnDestroy = function () {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    cleanup();
                    const cancelErr = new Error("Monitor destruido");
                    cancelErr.destroyed = true;
                    reject(cancelErr);
                };
                activeProbeCancels.add(cancelOnDestroy);

                timeoutId = managedSetTimeout(function () {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    if (controller) {
                        try {
                            controller.abort();
                        } catch (_e) {
                            // Ignorar errores al abortar por timeout
                        }
                    }
                    cleanup();
                    const err = new Error("Health check timeout");
                    err.name = "TimeoutError";
                    err.isTimeout = true;
                    reject(err);
                }, requestTimeoutMs);

                const fetchOptions = {
                    method: "GET",
                    cache: "no-store"
                };
                if (controller) {
                    fetchOptions.signal = controller.signal;
                }

                let fetchPromise;
                try {
                    fetchPromise = Promise.resolve(fetchFn(healthUrl, fetchOptions));
                } catch (syncErr) {
                    settled = true;
                    cleanup();
                    reject(syncErr);
                    return;
                }

                fetchPromise.then(
                    function (response) {
                        if (settled) {
                            return;
                        }
                        settled = true;
                        cleanup();
                        resolve(response);
                    },
                    function (err) {
                        if (settled) {
                            return;
                        }
                        settled = true;
                        cleanup();
                        reject(err);
                    }
                );
            });
        }

        async function executeRecovery(immediateBusy) {
            let slowTimer = null;
            let attempt = 0;
            let lastError = null;

            if (immediateBusy) {
                showBusy();
            }

            try {
                while (!destroyed) {
                    const isInitialSilentProbe = attempt === 0 && !busyVisible;

                    if (isInitialSilentProbe) {
                        slowTimer = managedSetTimeout(function () {
                            slowTimer = null;
                            if (!destroyed) {
                                showBusy();
                            }
                        }, slowThresholdMs);
                    }

                    try {
                        const response = await probeHealthOnce();

                        if (slowTimer !== null) {
                            managedClearTimeout(slowTimer);
                            slowTimer = null;
                        }
                        if (destroyed) {
                            return { status: "destroyed", wokeUp: false };
                        }

                        if (response && (response.ok || response.status === 200)) {
                            const wokeUp = busyVisible;
                            markActivity();
                            if (wokeUp) {
                                hideBusy();
                                safeCall(onRecovered, { attempts: attempt + 1 });
                            }
                            return {
                                status: wokeUp ? "recovered" : "ok",
                                wokeUp: wokeUp,
                                attempts: attempt + 1
                            };
                        }

                        const status = response && typeof response.status === "number" ? response.status : 0;
                        const httpError = new Error("Health check falló con HTTP " + status);
                        httpError.status = status;
                        throw httpError;
                    } catch (err) {
                        if (slowTimer !== null) {
                            managedClearTimeout(slowTimer);
                            slowTimer = null;
                        }
                        if (destroyed) {
                            return { status: "destroyed", wokeUp: false };
                        }

                        lastError = err;

                        if (!isRetryableHealthError(err) || attempt >= maxRetries) {
                            hideBusy();
                            safeCall(onExhausted, {
                                error: lastError,
                                attempts: attempt + 1
                            });
                            return {
                                status: "exhausted",
                                wokeUp: false,
                                attempts: attempt + 1,
                                error: lastError
                            };
                        }

                        showBusy();
                        attempt += 1;
                        await wait(pollIntervalMs);
                        if (destroyed) {
                            return { status: "destroyed", wokeUp: false };
                        }
                    }
                }

                return { status: "destroyed", wokeUp: false };
            } finally {
                if (slowTimer !== null) {
                    managedClearTimeout(slowTimer);
                    slowTimer = null;
                }
                activeRecoveryPromise = null;
            }
        }

        function startOrJoinRecovery(immediateBusy) {
            if (destroyed) {
                return Promise.resolve({ status: "destroyed", wokeUp: false });
            }
            if (activeRecoveryPromise) {
                if (immediateBusy && !busyVisible) {
                    showBusy();
                }
                return activeRecoveryPromise;
            }
            activeRecoveryPromise = executeRecovery(immediateBusy);
            return activeRecoveryPromise;
        }

        /**
         * Registra actividad exitosa reciente con el backend.
         */
        function markActivity() {
            lastActivityAt = getNow();
        }

        /**
         * Verifica si se superó el umbral de inactividad al regresar a la pestaña.
         * @returns {Promise<object>} Resultado de la verificación o recuperación.
         */
        function handleVisibilityReturn() {
            if (destroyed) {
                return Promise.resolve({ status: "destroyed", wokeUp: false });
            }
            const elapsed = getNow() - lastActivityAt;
            if (elapsed <= inactivityThresholdMs) {
                return Promise.resolve({ status: "skipped", wokeUp: false });
            }
            return startOrJoinRecovery(false);
        }

        /**
         * Maneja un error OData/fetch de red, 502, 503 o timeout mostrando el diálogo
         * de espera y haciendo polling a /health hasta que el backend responda 200.
         * @param {unknown} [error] Error o respuesta HTTP que originó el reintento.
         * @returns {Promise<object>} Resultado de la recuperación.
         */
        function handleRequestError(error) {
            if (destroyed) {
                return Promise.resolve({ status: "destroyed", wokeUp: false });
            }
            if (error !== undefined && !isWakeupError(error)) {
                return Promise.resolve({ status: "ignored", wokeUp: false });
            }
            return startOrJoinRecovery(true);
        }

        /**
         * Inicia manualmente un nuevo ciclo de verificación/reactivación.
         * @returns {Promise<object>} Resultado de la recuperación.
         */
        function retry() {
            return startOrJoinRecovery(true);
        }

        /**
         * Limpia timers, aborta peticiones activas e invalida callbacks pendientes.
         */
        function destroy() {
            if (destroyed) {
                return;
            }
            destroyed = true;
            busyVisible = false;

            activeTimers.forEach(function (id) {
                cancelTimeout(id);
            });
            activeTimers.clear();

            activeAbortControllers.forEach(function (controller) {
                try {
                    controller.abort();
                } catch (_e) {
                    // Ignorar errores al abortar durante limpieza
                }
            });
            activeAbortControllers.clear();

            Array.from(activeWaitResolvers).forEach(function (finish) {
                finish();
            });
            activeWaitResolvers.clear();

            Array.from(activeProbeCancels).forEach(function (cancel) {
                cancel();
            });
            activeProbeCancels.clear();
        }

        return {
            markActivity: markActivity,
            handleVisibilityReturn: handleVisibilityReturn,
            handleRequestError: handleRequestError,
            retry: retry,
            destroy: destroy,
            getLastActivityAt: function () {
                return lastActivityAt;
            },
            isBusyVisible: function () {
                return busyVisible;
            },
            isInFlight: function () {
                return activeRecoveryPromise !== null;
            }
        };
    }

    return {
        DEFAULT_INACTIVITY_THRESHOLD_MS: DEFAULT_INACTIVITY_THRESHOLD_MS,
        DEFAULT_SLOW_THRESHOLD_MS: DEFAULT_SLOW_THRESHOLD_MS,
        DEFAULT_POLL_INTERVAL_MS: DEFAULT_POLL_INTERVAL_MS,
        DEFAULT_REQUEST_TIMEOUT_MS: DEFAULT_REQUEST_TIMEOUT_MS,
        DEFAULT_MAX_RETRIES: DEFAULT_MAX_RETRIES,
        isWakeupError: isWakeupError,
        createMonitor: createMonitor
    };
}));
