sap.ui.define([
  "vendordocs/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "sap/m/MessageBox",
  "vendordocs/service/Api"
], function (BaseController, JSONModel, MessageBox, Api) {
  "use strict";

  var MAX_ROWS = 1000;

  return BaseController.extend("vendordocs.controller.Vendors", {
    onInit: function () {
      var oModel = new JSONModel({ items: [], busy: false, search: "", status: "", title: this.t("vendorsTitle", [0]) });
      oModel.setSizeLimit(MAX_ROWS);
      this.setModel(oModel, "view");
      this.getRouter().getRoute("vendors").attachPatternMatched(this.reload, this);
    },

    reload: function () {
      var that = this;
      var oModel = this.getModel("view");
      var aFilter = [];
      var sSearch = String(oModel.getProperty("/search") || "").trim().toLowerCase();
      var sStatus = oModel.getProperty("/status");
      if (sSearch) {
        var sTerm = Api.quote(sSearch);
        aFilter.push("(contains(tolower(name)," + sTerm + ") or contains(tolower(vendorCode)," + sTerm + ") or contains(tolower(city)," + sTerm +
          ") or contains(tolower(gstin)," + sTerm + "))");
      }
      if (sStatus) { aFilter.push("status eq " + Api.quote(sStatus)); }

      var iRequest = (this._iRequest = (this._iRequest || 0) + 1);
      oModel.setProperty("/busy", true);
      return Api.list("Vendors", { filter: aFilter.join(" and "), orderby: "name", top: MAX_ROWS, count: true }).then(function (oResult) {
        if (iRequest !== that._iRequest) { return; } // a newer search is on its way
        oModel.setProperty("/items", oResult.items);
        oModel.setProperty("/title", that.t("vendorsTitle", [oResult.count]));
      }).catch(function (e) {
        that.handleError(e);
      }).finally(function () {
        if (iRequest === that._iRequest) { oModel.setProperty("/busy", false); }
      });
    },

    formatCity: function (sCity, sCountry) {
      return [sCity, sCountry].filter(Boolean).join(", ");
    },

    onSearch: function (oEvent) {
      clearTimeout(this._iSearchTimer);
      this.getModel("view").setProperty("/search", oEvent.getParameter("query") || "");
      this.reload();
    },

    onFilterChange: function () { this.reload(); },

    onLiveSearch: function (oEvent) {
      var that = this;
      this.getModel("view").setProperty("/search", oEvent.getParameter("newValue") || "");
      clearTimeout(this._iSearchTimer);
      this._iSearchTimer = setTimeout(function () { that.reload(); }, 350);
    },

    onVendorPress: function (oEvent) {
      var oVendor = oEvent.getSource().getBindingContext("view").getObject();
      this.navTo("vendorDetail", { vendorCode: oVendor.vendorCode });
    },

    // ------------------------------------------------------------------ create / update / delete

    onAddVendor: function () { this.openVendorDialog(); },

    onEditVendor: function (oEvent) {
      this.openVendorDialog(oEvent.getSource().getBindingContext("view").getObject());
    },

    onDeleteVendor: function (oEvent) {
      var that = this;
      var oVendor = oEvent.getSource().getBindingContext("view").getObject();
      var sText = oVendor.documentCount
        ? this.t("confirmDeleteVendorDocs", [oVendor.name, oVendor.documentCount])
        : this.t("confirmDeleteVendor", [oVendor.name]);
      this.confirm(sText, this.t("deleteVendor"), this.t("delete")).then(function (bOk) {
        if (!bOk) { return null; }
        return Api.remove("Vendors", Api.strKey(oVendor.vendorCode)).then(function () {
          that.toast(that.t("vendorDeleted", [oVendor.name]));
          that.reload();
        });
      }).catch(function (e) {
        that.handleError(e);
      });
    },

    // ------------------------------------------------------------------ import from SAP S/4HANA

    onSyncOpen: function () {
      var oApp = this.app();
      var sMode = oApp.getProperty("/s4Mode");
      var sInfo = sMode === "mock" ? this.t("syncInfoMock")
        : sMode === "destination" ? this.t("syncInfoDestination", [oApp.getProperty("/s4Destination")])
          : this.t("syncInfoUrl");
      var oModel = new JSONModel({ busy: false, search: "", maxRecords: 100, info: sInfo });
      this._oSyncModel = oModel;
      this.fragment("SyncDialog").then(function (oDialog) {
        oDialog.setModel(oModel, "sync");
        oDialog.open();
      });
    },

    onSyncStart: function () {
      var that = this;
      var oModel = this._oSyncModel;
      oModel.setProperty("/busy", true);
      Api.action("syncVendorsFromS4", {
        search: String(oModel.getProperty("/search") || "").trim(),
        maxRecords: Number(oModel.getProperty("/maxRecords")) || 100
      }).then(function (oResult) {
        that.byId("syncDialog").close();
        MessageBox.success(oResult.message, { title: that.t("syncDone") });
        that.reload();
      }).catch(function (e) {
        that.handleError(e, that.t("syncFailed"));
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    onSyncCancel: function () {
      this.byId("syncDialog").close();
    }
  });
});
