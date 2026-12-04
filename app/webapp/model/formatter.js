sap.ui.define([], function () {
    "use strict";

    const TIPO_STATE_MAP = {
        INC: "Error",
        SOP: "Warning",
        REQ: "Information",
        EVO: "Success",
        PRY: "Indication05"
    };

    const TIPO_ICON_MAP = {
        INC: "sap-icon://alert",
        SOP: "sap-icon://wrench",
        REQ: "sap-icon://request",
        EVO: "sap-icon://trend-up",
        PRY: "sap-icon://gantt-bars"
    };

    function parseHH(vHH) {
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

    return {
        tipoState: function (sTipoCode) {
            return TIPO_STATE_MAP[sTipoCode] || "None";
        },

        tipoIcon: function (sTipoCode) {
            return TIPO_ICON_MAP[sTipoCode] || "";
        },

        formatFecha: function (sFecha) {
            if (!sFecha) {
                return "";
            }
            const aParts = String(sFecha).split("-");
            if (aParts.length === 3) {
                return aParts[2] + "/" + aParts[1] + "/" + aParts[0];
            }
            return sFecha;
        },

        parseHH: parseHH,

        formatHH: function (vHH) {
            return parseHH(vHH).toFixed(2);
        }
    };
});
