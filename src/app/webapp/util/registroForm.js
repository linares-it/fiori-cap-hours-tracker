(function (root, factory) {
    "use strict";

    if (typeof sap !== "undefined" && sap.ui && typeof sap.ui.define === "function") {
        sap.ui.define([], factory);
    } else if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.registroForm = factory();
    }
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";

    function defaultParseHH(vHH) {
        if (vHH === null || vHH === undefined || vHH === "") {
            return 0;
        }
        if (typeof vHH === "number") {
            return Number.isFinite(vHH) ? vHH : 0;
        }
        let sVal = String(vHH).trim();
        if (!sVal) {
            return 0;
        }
        const iLastComma = sVal.lastIndexOf(",");
        const iLastDot = sVal.lastIndexOf(".");
        if (iLastComma !== -1 && iLastDot !== -1) {
            if (iLastComma > iLastDot) {
                sVal = sVal.replace(/\./g, "").replace(",", ".");
            } else {
                sVal = sVal.replace(/,/g, "");
            }
        } else if (iLastComma !== -1) {
            sVal = sVal.replace(",", ".");
        }
        const nVal = Number(sVal);
        return Number.isFinite(nVal) ? nVal : 0;
    }

    function extractForeignKey(oRecord, sForeignKeyField, sNavProp, sTargetKeyField) {
        if (!oRecord || typeof oRecord !== "object") {
            return "";
        }
        const vDirect = oRecord[sForeignKeyField];
        if (vDirect !== undefined && vDirect !== null && String(vDirect).trim() !== "") {
            return String(vDirect);
        }
        const oNav = oRecord[sNavProp];
        if (oNav && typeof oNav === "object") {
            const vNested = oNav[sTargetKeyField];
            if (vNested !== undefined && vNested !== null && String(vNested).trim() !== "") {
                return String(vNested);
            }
        }
        return "";
    }

    /**
     * Crea la estructura inicial del modelo de formulario en modo creación.
     * @param {string} [sDefaultDate] Fecha por defecto en formato yyyy-MM-dd.
     * @returns {object} Datos iniciales del formulario.
     */
    function createEmptyFormData(sDefaultDate) {
        return {
            mode: "create",
            ID: "",
            codigo: "",
            cliente_ID: "",
            tipo_code: "",
            descripcion: "",
            fecha: sDefaultDate || "",
            funcional: "",
            serviceManager_ID: "",
            hh: "",
            saving: false,
            errors: {
                codigo: "None",
                cliente_ID: "None",
                tipo_code: "None",
                fecha: "None",
                serviceManager_ID: "None",
                hh: "None"
            }
        };
    }

    /**
     * Mapea un registro OData de RegistrosHH al modelo del diálogo de edición,
     * resolviendo claves foráneas tanto directas como desde propiedades expandidas.
     * @param {object} oRecord Registro obtenido desde el contexto de la tabla.
     * @param {object} [oOptions] Opciones de mapeo (`defaultDate`, `parseHH`).
     * @returns {object} Datos preparados para el modelo `form`.
     */
    function mapRegistroToFormData(oRecord, oOptions) {
        const opts = oOptions || {};
        const parseHH = typeof opts.parseHH === "function" ? opts.parseHH : defaultParseHH;
        const oFormData = createEmptyFormData(opts.defaultDate || "");
        const oSource = oRecord && typeof oRecord === "object" ? oRecord : {};

        oFormData.mode = "edit";
        oFormData.ID = oSource.ID || "";
        oFormData.codigo = oSource.codigo || "";
        oFormData.cliente_ID = extractForeignKey(oSource, "cliente_ID", "cliente", "ID");
        oFormData.tipo_code = extractForeignKey(oSource, "tipo_code", "tipo", "code");
        oFormData.descripcion = oSource.descripcion || "";
        oFormData.fecha = oSource.fecha || "";
        oFormData.funcional = oSource.funcional || "";
        oFormData.serviceManager_ID = extractForeignKey(oSource, "serviceManager_ID", "serviceManager", "ID");
        oFormData.hh = oSource.hh !== undefined && oSource.hh !== null && oSource.hh !== ""
            ? parseHH(oSource.hh).toFixed(2)
            : "";

        return oFormData;
    }

    /**
     * Construye el payload JSON para POST/PATCH a partir del modelo del formulario.
     * @param {object} oFormData Datos actuales del modelo `form`.
     * @param {Function} [fnParseHH] Función opcional para parsear horas.
     * @returns {object} Payload listo para enviar al servicio OData V4.
     */
    function buildRegistroPayload(oFormData, fnParseHH) {
        const oData = oFormData && typeof oFormData === "object" ? oFormData : {};
        const parseHH = typeof fnParseHH === "function" ? fnParseHH : defaultParseHH;
        const nHH = Number(parseHH(oData.hh).toFixed(2));

        return {
            codigo: String(oData.codigo || "").trim(),
            cliente_ID: oData.cliente_ID || "",
            tipo_code: oData.tipo_code || "",
            descripcion: String(oData.descripcion || "").trim(),
            fecha: oData.fecha || "",
            funcional: String(oData.funcional || "").trim(),
            serviceManager_ID: oData.serviceManager_ID || "",
            hh: nHH
        };
    }

    return {
        createEmptyFormData: createEmptyFormData,
        mapRegistroToFormData: mapRegistroToFormData,
        buildRegistroPayload: buildRegistroPayload
    };
}));
