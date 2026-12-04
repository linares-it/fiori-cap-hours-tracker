sap.ui.define([
    "sap/ui/core/UIComponent",
    "sap/ui/model/json/JSONModel"
], function (UIComponent, JSONModel) {
    "use strict";

    return UIComponent.extend("sap.tracker.hh.Component", {
        metadata: {
            manifest: "json"
        },

        init: function () {
            UIComponent.prototype.init.apply(this, arguments);

            const oAppModel = new JSONModel({
                kpi: {
                    totalHH: "0.00",
                    totalTickets: 0,
                    evoPryHH: "0.00",
                    incSopHH: "0.00"
                },
                filters: {
                    clienteId: "",
                    tipoCode: "",
                    fechaDesde: null,
                    fechaHasta: null,
                    searchQuery: ""
                },
                busy: false
            });
            this.setModel(oAppModel, "app");
        }
    });
});
