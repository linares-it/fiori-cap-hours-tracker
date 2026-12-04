sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/core/Fragment",
    "sap/ui/core/format/DateFormat",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/FilterType",
    "sap/m/BusyDialog",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/export/Spreadsheet",
    "sap/ui/export/library",
    "sap/tracker/hh/model/formatter",
    "sap/tracker/hh/util/backendWakeup",
    "sap/tracker/hh/util/registroForm"
], function (
    Controller,
    Fragment,
    DateFormat,
    JSONModel,
    Filter,
    FilterOperator,
    FilterType,
    BusyDialog,
    MessageBox,
    MessageToast,
    Spreadsheet,
    exportLibrary,
    formatter,
    backendWakeup,
    registroForm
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
            this._bDestroyed = false;
            this._oWakeupBusyDialog = null;
            this._bWakeupBusyOpen = false;
            this._bWakeupErrorDialogOpen = false;

            const oFormModel = new JSONModel(this._createEmptyFormData());
            this.getView().setModel(oFormModel, "form");

            this._oBackendWakeup = backendWakeup.createMonitor({
                healthUrl: "/health",
                onShowBusy: () => this._showWakeupBusy(),
                onHideBusy: () => this._hideWakeupBusy(),
                onRecovered: () => this._onBackendRecovered(),
                onExhausted: () => this._onBackendExhausted()
            });

            this._fnVisibilityChange = this._onVisibilityChange.bind(this);
            if (typeof document !== "undefined") {
                document.addEventListener("visibilitychange", this._fnVisibilityChange);
            }
        },

        onExit: function () {
            this._bDestroyed = true;

            if (this._fnVisibilityChange && typeof document !== "undefined") {
                document.removeEventListener("visibilitychange", this._fnVisibilityChange);
                this._fnVisibilityChange = null;
            }
            if (this._oBackendWakeup) {
                this._oBackendWakeup.destroy();
                this._oBackendWakeup = null;
            }
            if (this._oWakeupBusyDialog) {
                if (this._bWakeupBusyOpen) {
                    this._oWakeupBusyDialog.close();
                    this._bWakeupBusyOpen = false;
                }
                this._oWakeupBusyDialog.destroy();
                this._oWakeupBusyDialog = null;
            }
            if (this._iSearchTimer) {
                clearTimeout(this._iSearchTimer);
                this._iSearchTimer = null;
            }
            if (this._oDialog) {
                this._oDialog.destroy();
                this._oDialog = null;
            }
        },

        _onVisibilityChange: function () {
            if (typeof document !== "undefined" && document.visibilityState === "visible" && this._oBackendWakeup) {
                this._oBackendWakeup.handleVisibilityReturn();
            }
        },

        _markBackendActivity: function () {
            if (this._oBackendWakeup) {
                this._oBackendWakeup.markActivity();
            }
        },

        _handleBackendError: function (oError) {
            if (this._oBackendWakeup && backendWakeup.isWakeupError(oError)) {
                this._oBackendWakeup.handleRequestError(oError);
                return true;
            }
            return false;
        },

        _getWakeupBusyDialog: function () {
            if (!this._oWakeupBusyDialog) {
                this._oWakeupBusyDialog = new BusyDialog({
                    title: this._getText("wakeupDialogTitle"),
                    text: this._getText("wakeupDialogText")
                });
                this.getView().addDependent(this._oWakeupBusyDialog);
            }
            return this._oWakeupBusyDialog;
        },

        _showWakeupBusy: function () {
            if (this._bDestroyed) {
                return;
            }
            const oBusyDialog = this._getWakeupBusyDialog();
            if (!this._bWakeupBusyOpen) {
                this._bWakeupBusyOpen = true;
                oBusyDialog.open();
            }
        },

        _hideWakeupBusy: function () {
            if (this._oWakeupBusyDialog && this._bWakeupBusyOpen) {
                this._bWakeupBusyOpen = false;
                this._oWakeupBusyDialog.close();
            }
        },

        _refreshODataModel: function () {
            const oView = this.getView();
            const oComponent = this.getOwnerComponent && this.getOwnerComponent();
            const oModel = (oView && oView.getModel()) || (oComponent && oComponent.getModel());
            if (oModel && typeof oModel.refresh === "function") {
                oModel.refresh();
                return;
            }
            this.onRefresh();
        },

        _onBackendRecovered: function () {
            if (this._bDestroyed) {
                return;
            }
            this._refreshODataModel();
            MessageToast.show(this._getText("msgEnvironmentReady"));
        },

        _onBackendExhausted: function () {
            if (this._bDestroyed || this._bWakeupErrorDialogOpen) {
                return;
            }
            this._bWakeupErrorDialogOpen = true;
            MessageBox.error(this._getText("msgBackendUnavailable"), {
                title: this._getText("titleBackendUnavailable"),
                actions: [MessageBox.Action.RETRY, MessageBox.Action.CANCEL],
                emphasizedAction: MessageBox.Action.RETRY,
                onClose: (sAction) => {
                    this._bWakeupErrorDialogOpen = false;
                    if (!this._bDestroyed && sAction === MessageBox.Action.RETRY && this._oBackendWakeup) {
                        this._oBackendWakeup.retry();
                    }
                }
            });
        },

        _getText: function (sKey, aArgs) {
            return this.getView().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
        },

        _createEmptyFormData: function () {
            return registroForm.createEmptyFormData(this._oIsoDateFormat.format(new Date()));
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
            const oError = oEvent && oEvent.getParameter("error");
            if (oError) {
                this._handleBackendError(oError);
                return;
            }
            this._markBackendActivity();
            this._updateKPIsFromTableBinding();
        },

        onCatalogDataReceived: function (oEvent) {
            const oError = oEvent && oEvent.getParameter("error");
            if (oError) {
                this._handleBackendError(oError);
                return;
            }
            this._markBackendActivity();
            if (this._oDialog && this._oDialog.isOpen()) {
                Promise.resolve().then(() => {
                    if (!this._bDestroyed && this._oDialog && this._oDialog.isOpen()) {
                        this._syncDialogComboBoxes();
                    }
                });
            }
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
                    if (this._handleBackendError(oError)) {
                        return;
                    }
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

        _syncComboBoxSelection: function (sControlId, sKey) {
            const oCombo = this.byId(sControlId);
            if (!oCombo) {
                return;
            }
            if (!sKey) {
                oCombo.setSelectedKey("");
                oCombo.setValue("");
                return;
            }
            const oItem = typeof oCombo.getItemByKey === "function" ? oCombo.getItemByKey(sKey) : null;
            if (oItem && typeof oCombo.setSelectedItem === "function") {
                oCombo.setSelectedItem(oItem);
            } else {
                oCombo.setSelectedKey(sKey);
            }
        },

        _syncDialogComboBoxes: function () {
            const oFormModel = this.getView() && this.getView().getModel("form");
            if (!oFormModel) {
                return;
            }
            this._syncComboBoxSelection("inputCliente", oFormModel.getProperty("/cliente_ID"));
            this._syncComboBoxSelection("inputTipo", oFormModel.getProperty("/tipo_code"));
            this._syncComboBoxSelection("inputServiceManager", oFormModel.getProperty("/serviceManager_ID"));
        },

        _ensureDialog: async function () {
            if (!this._oDialog) {
                this._oDialog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "sap.tracker.hh.view.RegistroDialog",
                    controller: this
                });
                this.getView().addDependent(this._oDialog);

                ["inputCliente", "inputTipo", "inputServiceManager"].forEach((sControlId) => {
                    const oCombo = this.byId(sControlId);
                    const oItemsBinding = oCombo && oCombo.getBinding("items");
                    if (oItemsBinding && typeof oItemsBinding.attachChange === "function") {
                        oItemsBinding.attachChange(() => {
                            if (!this._bDestroyed && this._oDialog && this._oDialog.isOpen()) {
                                this._syncDialogComboBoxes();
                            }
                        });
                    }
                });
            }
            return this._oDialog;
        },

        onOpenCreateDialog: async function () {
            this.getView().getModel("form").setData(this._createEmptyFormData());
            const oDialog = await this._ensureDialog();
            this._syncDialogComboBoxes();
            oDialog.open();
        },

        onOpenEditDialog: async function (oEvent) {
            const oContext = oEvent.getSource().getBindingContext();
            const oData = oContext.getObject();

            const oFormData = registroForm.mapRegistroToFormData(oData, {
                defaultDate: this._oIsoDateFormat.format(new Date()),
                parseHH: formatter.parseHH
            });

            this.getView().getModel("form").setData(oFormData);
            const oDialog = await this._ensureDialog();
            this._syncDialogComboBoxes();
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

            const oPayload = registroForm.buildRegistroPayload(oData, formatter.parseHH);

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
                    if (this._handleBackendError(oResponse)) {
                        return;
                    }
                    const sErrorMsg = await this._extractErrorMessage(oResponse);
                    MessageBox.error(this._getText("msgSaveError", [sErrorMsg]));
                    return;
                }

                this._markBackendActivity();
                this.onCloseDialog();
                MessageToast.show(this._getText(bEdit ? "msgUpdateSuccess" : "msgCreateSuccess"));
                this.onRefresh();
            } catch (oError) {
                if (this._handleBackendError(oError)) {
                    return;
                }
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
                            if (this._handleBackendError(oResponse)) {
                                return;
                            }
                            const sErrorMsg = await this._extractErrorMessage(oResponse);
                            MessageBox.error(this._getText("msgDeleteError", [sErrorMsg]));
                            return;
                        }
                        this._markBackendActivity();
                        MessageToast.show(this._getText("msgDeleteSuccess"));
                        this.onRefresh();
                    } catch (oError) {
                        if (this._handleBackendError(oError)) {
                            return;
                        }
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
                this._markBackendActivity();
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
                if (this._handleBackendError(oError)) {
                    return;
                }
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
