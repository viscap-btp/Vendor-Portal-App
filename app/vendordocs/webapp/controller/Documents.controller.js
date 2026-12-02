sap.ui.define([
  "vendordocs/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "vendordocs/service/Api"
], function (BaseController, JSONModel, Api) {
  "use strict";

  var MAX_ROWS = 1000;
  var STATUSES = ["Pending", "Submitted", "Approved", "Rejected", "Expiring", "Expired"];

  function isoDate(iOffsetDays) {
    var d = new Date();
    d.setDate(d.getDate() + (iOffsetDays || 0));
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }

  return BaseController.extend("vendordocs.controller.Documents", {
    onInit: function () {
      var oModel = new JSONModel({
        items: [], busy: false, search: "", status: "", type: "",
        types: [{ code: "", name: this.t("allTypes") }],
        title: this.t("documentsTitle", [0])
      });
      oModel.setSizeLimit(MAX_ROWS);
      this.setModel(oModel, "view");
      this.getRouter().getRoute("documents").attachPatternMatched(this._onMatched, this);
    },

    /** The dashboard tiles open this page with a status preselected: #/documents?status=Submitted */
    _onMatched: function (oEvent) {
      var mQuery = oEvent.getParameter("arguments")["?query"] || {};
      var oModel = this.getModel("view");
      if (mQuery.status !== undefined) {
        oModel.setProperty("/status", STATUSES.indexOf(mQuery.status) >= 0 ? mQuery.status : "");
        oModel.setProperty("/search", "");
        oModel.setProperty("/type", "");
      }
      this._loadTypes();
      this.reload();
    },

    _loadTypes: function () {
      var that = this;
      var oModel = this.getModel("view");
      Api.list("DocumentTypes", { select: "code,name", orderby: "name", top: 500 }).then(function (oResult) {
        oModel.setProperty("/types", [{ code: "", name: that.t("allTypes") }].concat(oResult.items));
      }).catch(function () { /* the filter simply keeps its previous entries */ });
    },

    reload: function () {
      var that = this;
      var oModel = this.getModel("view");
      var aFilter = [];
      var sSearch = String(oModel.getProperty("/search") || "").trim().toLowerCase();
      var sStatus = oModel.getProperty("/status");
      var sType = oModel.getProperty("/type");

      if (sStatus === "Expired") {
        aFilter.push("expiryDate lt " + isoDate(0));
      } else if (sStatus === "Expiring") {
        aFilter.push("expiryDate ge " + isoDate(0) + " and expiryDate le " + isoDate(this.app().getProperty("/expiryWarningDays")));
      } else if (sStatus) {
        aFilter.push("status eq " + Api.quote(sStatus));
      }
      if (sType) { aFilter.push("docType_code eq " + Api.quote(sType)); }
      if (sSearch) {
        var sTerm = Api.quote(sSearch);
        aFilter.push("(contains(tolower(vendorName)," + sTerm + ") or contains(tolower(vendor_vendorCode)," + sTerm +
          ") or contains(tolower(documentNumber)," + sTerm + ") or contains(tolower(fileName)," + sTerm + "))");
      }

      var iRequest = (this._iRequest = (this._iRequest || 0) + 1);
      oModel.setProperty("/busy", true);
      return Api.list("VendorDocuments", { filter: aFilter.join(" and "), orderby: "modifiedAt desc", top: MAX_ROWS, count: true }).then(function (oResult) {
        if (iRequest !== that._iRequest) { return; }
        oModel.setProperty("/items", oResult.items);
        oModel.setProperty("/title", that.t("documentsTitle", [oResult.count]));
      }).catch(function (e) {
        that.handleError(e);
      }).finally(function () {
        if (iRequest === that._iRequest) { oModel.setProperty("/busy", false); }
      });
    },

    onSearch: function (oEvent) {
      clearTimeout(this._iSearchTimer);
      this.getModel("view").setProperty("/search", oEvent.getParameter("query") || "");
      this.reload();
    },

    onLiveSearch: function (oEvent) {
      var that = this;
      this.getModel("view").setProperty("/search", oEvent.getParameter("newValue") || "");
      clearTimeout(this._iSearchTimer);
      this._iSearchTimer = setTimeout(function () { that.reload(); }, 350);
    },

    onFilterChange: function () { this.reload(); },

    onVendorPress: function (oEvent) {
      var oDoc = oEvent.getSource().getBindingContext("view").getObject();
      this.navTo("vendorDetail", { vendorCode: oDoc.vendor_vendorCode });
    },

    /** Without a vendor context the dialog offers a vendor selection */
    onAddDocument: function () {
      this.openDocumentDialog({});
    }
  });
});
