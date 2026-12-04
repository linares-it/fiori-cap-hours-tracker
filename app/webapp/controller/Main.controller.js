sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Fragment",
    "sap/ui/core/format/DateFormat",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/FilterType",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/export/Spreadsheet",
    "sap/ui/export/library",
    "sap/tracker/hh/model/formatter"
], function (
    Controller,
    Fragment,
    DateFormat,
    JSONModel,
    Filter,
    FilterOperator,
    FilterType,
    MessageBox,
    MessageToast,
    Spreadsheet,
    exportLibrary,
    formatter
) {
    "use strict";

    const EdmType = exportLibrary.EdmType;
    const SERVICE_BASE = "/odata/v4/tracker/RegistrosHH";

    return Controller.extend("sap.tracker.hh.controller.Main", {
        formatter: formatter,

        onInit: function () {
            this._oIsoDateFormat = DateFormat.getDateInstance({ pattern: "yyyy-MM-dd" });
            this._oDialog = null;
            this._iSearchTimer = null;

            const oFormModel = new JSONModel(this._createEmptyFormData());
            this.getView().setModel(oFormModel, "form");
        },

        onExit: function () {
            if (this._iSearchTimer) {
                clearTimeout(this._iSearchTimer);
                this._iSearchTimer = null;
            }
            if (this._oDialog) {
                this._oDialog.destroy();
                this._oDialog = null;
            }
        },

        _getText: function (sKey, aArgs) {
            return this.getView().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
        },

        _createEmptyFormData: function () {
            return {
                mode: "create",
                ID: "",
                codigo: "",
                cliente_ID: "",
                tipo_code: "",
                descripcion: "",
                fecha: this._oIsoDateFormat.format(new Date()),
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
        },

        _buildActiveFilters: function () {
            const oFilters = this.getView().getModel("app").getProperty("/filters");
            const aFilters = [];

            if (oFilters.clienteId) {
                aFilters.push(new Filter("cliente_ID", FilterOperator.EQ, oFilters.clienteId));
            }

            if (oFilters.tipoCode) {
                aFilters.push(new Filter("tipo_code", FilterOperator.EQ, oFilters.tipoCode));
            }

            if (oFilters.fechaDesde) {
                const sDesde = this._oIsoDateFormat.format(oFilters.fechaDesde);
                const sHasta = oFilters.fechaHasta
                    ? this._oIsoDateFormat.format(oFilters.fechaHasta)
                    : sDesde;
                aFilters.push(new Filter("fecha", FilterOperator.BT, sDesde, sHasta));
            }

            const sQuery = (oFilters.searchQuery || "").trim();
            if (sQuery) {
                aFilters.push(new Filter({
                    filters: [
                        new Filter({ path: "codigo", operator: FilterOperator.Contains, value1: sQuery, caseSensitive: false }),
                        new Filter({ path: "descripcion", operator: FilterOperator.Contains, value1: sQuery, caseSensitive: false })
                    ],
                    and: false
                }));
            }

            return aFilters;
        },

        onFilterChange: function () {
            if (this._iSearchTimer) {
                clearTimeout(this._iSearchTimer);
                this._iSearchTimer = null;
            }
            this._applyFilters();
        },

        onSearchLiveChange: function () {
            if (this._iSearchTimer) {
                clearTimeout(this._iSearchTimer);
            }
            this._iSearchTimer = setTimeout(() => {
                this._iSearchTimer = null;
                this._applyFilters();
            }, 300);
        },

        onClearFilters: function () {
            const oAppModel = this.getView().getModel("app");
            oAppModel.setProperty("/filters", {
                clienteId: "",
                tipoCode: "",
                fechaDesde: null,
                fechaHasta: null,
                searchQuery: ""
            });
            this._applyFilters();
        },

        onRefresh: function () {
            const oTable = this.byId("registrosTable");
            const oBinding = oTable && oTable.getBinding("items");
            if (oBinding) {
                oBinding.refresh();
            }
        },

        _applyFilters: function () {
            const oTable = this.byId("registrosTable");
            const oBinding = oTable && oTable.getBinding("items");
            if (oBinding) {
                oBinding.filter(this._buildActiveFilters(), FilterType.Application);
            }
        },

        onTableDataReceived: function (oEvent) {
            if (oEvent && oEvent.getParameter("error")) {
                return;
            }
            this._updateKPIsFromTableBinding();
        },

        onTableBindingChange: function () {
            this._updateKPIsFromTableBinding();
        },

        _updateKPIsFromTableBinding: async function () {
            const oTable = this.byId("registrosTable");
            const oBinding = oTable && oTable.getBinding("items");
            const oAppModel = this.getView().getModel("app");
            if (!oBinding || !oAppModel) {
                return;
            }

            let aContexts = oBinding.getCurrentContexts();
            const bLengthFinal = oBinding.isLengthFinal();
            const iTotalLength = bLengthFinal ? oBinding.getLength() : aContexts.length;

            if (bLengthFinal && iTotalLength > aContexts.length) {
                try {
                    aContexts = await oBinding.requestContexts(0, iTotalLength);
                } catch (oError) {
                    // Fallback to currently loaded contexts
                }
            }

            const aRows = aContexts
                .map((oCtx) => (oCtx ? oCtx.getObject() : null))
                .filter(Boolean);

            let nTotalHH = 0;
            let nEvoPryHH = 0;
            let nIncSopHH = 0;

            aRows.forEach((oRow) => {
                const nHH = formatter.parseHH(oRow.hh);
                nTotalHH += nHH;
                if (oRow.tipo_code === "EVO" || oRow.tipo_code === "PRY") {
                    nEvoPryHH += nHH;
                } else if (oRow.tipo_code === "INC" || oRow.tipo_code === "SOP") {
                    nIncSopHH += nHH;
                }
            });

            oAppModel.setProperty("/kpi", {
                totalHH: nTotalHH.toFixed(2),
                totalTickets: bLengthFinal ? iTotalLength : aRows.length,
                evoPryHH: nEvoPryHH.toFixed(2),
                incSopHH: nIncSopHH.toFixed(2)
            });
        },

        _ensureDialog: async function () {
            if (!this._oDialog) {
                this._oDialog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "sap.tracker.hh.view.RegistroDialog",
                    controller: this
                });
                this.getView().addDependent(this._oDialog);
            }
            return this._oDialog;
        },

        onOpenCreateDialog: async function () {
            this.getView().getModel("form").setData(this._createEmptyFormData());
            const oDialog = await this._ensureDialog();
            oDialog.open();
        },

        onOpenEditDialog: async function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext();
            const oData = oContext.getObject();

            const oFormData = this._createEmptyFormData();
            oFormData.mode = "edit";
            oFormData.ID = oData.ID;
            oFormData.codigo = oData.codigo || "";
            oFormData.cliente_ID = oData.cliente_ID || "";
            oFormData.tipo_code = oData.tipo_code || "";
            oFormData.descripcion = oData.descripcion || "";
            oFormData.fecha = oData.fecha || "";
            oFormData.funcional = oData.funcional || "";
            oFormData.serviceManager_ID = oData.serviceManager_ID || "";
            oFormData.hh = oData.hh !== undefined && oData.hh !== null
                ? formatter.parseHH(oData.hh).toFixed(2)
                : "";

            this.getView().getModel("form").setData(oFormData);
            const oDialog = await this._ensureDialog();
            oDialog.open();
        },

        onCloseDialog: function () {
            if (this._oDialog) {
                this._oDialog.close();
            }
        },

        _validateForm: function (oData) {
            const oErrors = {
                codigo: "None",
                cliente_ID: "None",
                tipo_code: "None",
                fecha: "None",
                serviceManager_ID: "None",
                hh: "None"
            };
            let bValid = true;

            if (!oData.codigo || !oData.codigo.trim()) {
                oErrors.codigo = "Error";
                bValid = false;
            }
            if (!oData.cliente_ID) {
                oErrors.cliente_ID = "Error";
                bValid = false;
            }
            if (!oData.tipo_code) {
                oErrors.tipo_code = "Error";
                bValid = false;
            }
            if (!oData.fecha) {
                oErrors.fecha = "Error";
                bValid = false;
            }
            if (!oData.serviceManager_ID) {
                oErrors.serviceManager_ID = "Error";
                bValid = false;
            }
            const nHH = formatter.parseHH(oData.hh);
            if (!Number.isFinite(nHH) || nHH <= 0) {
                oErrors.hh = "Error";
                bValid = false;
            }

            this.getView().getModel("form").setProperty("/errors", oErrors);
            return bValid;
        },

        onSaveDialog: async function () {
            const oFormModel = this.getView().getModel("form");
            const oData = oFormModel.getData();

            if (!this._validateForm(oData)) {
                MessageBox.warning(this._getText("msgValidationError"));
                return;
            }

            const nHH = Number(formatter.parseHH(oData.hh).toFixed(2));
            const oPayload = {
                codigo: oData.codigo.trim(),
                cliente_ID: oData.cliente_ID,
                tipo_code: oData.tipo_code,
                descripcion: (oData.descripcion || "").trim(),
                fecha: oData.fecha,
                funcional: (oData.funcional || "").trim(),
                serviceManager_ID: oData.serviceManager_ID,
                hh: nHH
            };

            const bEdit = oData.mode === "edit";
            const sUrl = bEdit
                ? SERVICE_BASE + "(" + encodeURIComponent(oData.ID) + ")"
                : SERVICE_BASE;

            oFormModel.setProperty("/saving", true);
            try {
                const oResponse = await fetch(sUrl, {
                    method: bEdit ? "PATCH" : "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Accept": "application/json"
                    },
                    body: JSON.stringify(oPayload)
                });

                if (!oResponse.ok) {
                    const sErrorMsg = await this._extractErrorMessage(oResponse);
                    MessageBox.error(this._getText("msgSaveError", [sErrorMsg]));
                    return;
                }

                this.onCloseDialog();
                MessageToast.show(this._getText(bEdit ? "msgUpdateSuccess" : "msgCreateSuccess"));
                this.onRefresh();
            } catch (oError) {
                MessageBox.error(this._getText("msgSaveError", [oError.message || "Error de red"]));
            } finally {
                oFormModel.setProperty("/saving", false);
            }
        },

        onDeleteRegistro: function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext();
            const oData = oContext.getObject();

            MessageBox.confirm(this._getText("msgDeleteConfirm", [oData.codigo]), {
                actions: [MessageBox.Action.DELETE, MessageBox.Action.CANCEL],
                emphasizedAction: MessageBox.Action.DELETE,
                onClose: async (sAction) => {
                    if (sAction !== MessageBox.Action.DELETE) {
                        return;
                    }
                    const oAppModel = this.getView().getModel("app");
                    oAppModel.setProperty("/busy", true);
                    try {
                        const sUrl = SERVICE_BASE + "(" + encodeURIComponent(oData.ID) + ")";
                        const oResponse = await fetch(sUrl, { method: "DELETE" });
                        if (!oResponse.ok) {
                            const sErrorMsg = await this._extractErrorMessage(oResponse);
                            MessageBox.error(this._getText("msgDeleteError", [sErrorMsg]));
                            return;
                        }
                        MessageToast.show(this._getText("msgDeleteSuccess"));
                        this.onRefresh();
                    } catch (oError) {
                        MessageBox.error(this._getText("msgDeleteError", [oError.message || "Error de red"]));
                    } finally {
                        oAppModel.setProperty("/busy", false);
                    }
                }
            });
        },

        onExportExcel: async function () {
            const oAppModel = this.getView().getModel("app");
            const oTable = this.byId("registrosTable");
            const oBinding = oTable && oTable.getBinding("items");
            if (!oBinding) {
                return;
            }

            oAppModel.setProperty("/busy", true);
            try {
                const iCount = oBinding.isLengthFinal() ? oBinding.getLength() : 10000;
                const aContexts = iCount > 0 ? await oBinding.requestContexts(0, iCount) : [];
                const aRows = aContexts
                    .map((oCtx) => (oCtx ? oCtx.getObject() : null))
                    .filter(Boolean);

                if (!aRows.length) {
                    MessageToast.show(this._getText("msgExportEmpty"));
                    return;
                }

                const aExportData = aRows.map((oRow) => ({
                    codigo: oRow.codigo || "",
                    clienteNombre: oRow.cliente ? oRow.cliente.nombre : "",
                    tipoNombre: oRow.tipo ? oRow.tipo.name : (oRow.tipo_code || ""),
                    descripcion: oRow.descripcion || "",
                    fecha: formatter.formatFecha(oRow.fecha),
                    funcional: oRow.funcional || "",
                    serviceManagerNombre: oRow.serviceManager ? oRow.serviceManager.nombre : "",
                    hh: formatter.parseHH(oRow.hh)
                }));

                const aColumns = [
                    { label: this._getText("colCodigo"), property: "codigo", type: EdmType.String, width: 14 },
                    { label: this._getText("colCliente"), property: "clienteNombre", type: EdmType.String, width: 26 },
                    { label: this._getText("colTipo"), property: "tipoNombre", type: EdmType.String, width: 16 },
                    { label: this._getText("colDescripcion"), property: "descripcion", type: EdmType.String, width: 45 },
                    { label: this._getText("colFecha"), property: "fecha", type: EdmType.String, width: 14 },
                    { label: this._getText("colFuncional"), property: "funcional", type: EdmType.String, width: 22 },
                    { label: this._getText("colServiceManager"), property: "serviceManagerNombre", type: EdmType.String, width: 22 },
                    { label: this._getText("colHH"), property: "hh", type: EdmType.Number, scale: 2, width: 12 }
                ];

                const sToday = this._oIsoDateFormat.format(new Date());
                const oSpreadsheet = new Spreadsheet({
                    workbook: {
                        columns: aColumns,
                        context: {
                            sheetName: "Registros HH"
                        }
                    },
                    dataSource: aExportData,
                    fileName: "Control_HH_SAP_" + sToday + ".xlsx",
                    worker: false
                });

                await oSpreadsheet.build();
                oSpreadsheet.destroy();
                MessageToast.show(this._getText("msgExportSuccess"));
            } catch (oError) {
                MessageBox.error(oError.message || "Error al exportar a Excel.");
            } finally {
                oAppModel.setProperty("/busy", false);
            }
        },

        _extractErrorMessage: async function (oResponse) {
            try {
                const oJson = await oResponse.json();
                if (oJson && oJson.error && oJson.error.message) {
                    return oJson.error.message;
                }
            } catch (e) {
                // Ignore JSON parse error
            }
            return "HTTP " + oResponse.status;
        }
    });
});
