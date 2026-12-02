sap.ui.define([
  "vendordocs/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "vendordocs/service/Api"
], function (BaseController, JSONModel, Api) {
  "use strict";

  return BaseController.extend("vendordocs.controller.VendorDetail", {
    onInit: function () {
      var oModel = new JSONModel(this._emptyData());
      oModel.setSizeLimit(1000);
      this.setModel(oModel, "view");
      this.getRouter().getRoute("vendorDetail").attachPatternMatched(this._onMatched, this);
    },

    _emptyData: function () {
      return { busy: false, vendor: {}, address: "", documents: [], checklist: [], documentsTitle: this.t("documentsTitle", [0]) };
    },

    _onMatched: function (oEvent) {
      this._sVendorCode = oEvent.getParameter("arguments").vendorCode;
      this.getModel("view").setData(this._emptyData());
      this.reload();
    },

    reload: function () {
      var that = this;
      var oModel = this.getModel("view");
      var sCode = this._sVendorCode;
      oModel.setProperty("/busy", true);
      return Promise.all([
        Api.read("Vendors", Api.strKey(sCode)),
        Api.list("VendorDocuments", { filter: "vendor_vendorCode eq " + Api.quote(sCode), orderby: "docTypeName,createdAt desc", top: 1000 }),
        Api.list("DocumentTypes", { filter: "active eq true", orderby: "name", top: 500 })
      ]).then(function (aResults) {
        if (sCode !== that._sVendorCode) { return; } // the user already moved to another vendor
        var oVendor = aResults[0];
        var aDocuments = aResults[1].items;
        oModel.setProperty("/vendor", oVendor);
        oModel.setProperty("/address", that.formatter.address(oVendor.street, oVendor.city, oVendor.region, oVendor.postalCode, oVendor.country));
        oModel.setProperty("/documents", aDocuments);
        oModel.setProperty("/documentsTitle", that.t("documentsTitle", [aDocuments.length]));
        oModel.setProperty("/checklist", that._buildChecklist(aResults[2].items, aDocuments));
      }).catch(function (e) {
        if (e.status === 404) {
          that.toast(that.t("vendorNotFound", [sCode]));
          that.navTo("vendors", {}, true);
          return;
        }
        that.handleError(e);
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    /** One entry per active document type: is it collected, waiting, expired, missing? */
    _buildChecklist: function (aTypes, aDocuments) {
      var that = this;
      var mIcon = { Success: "sap-icon://sys-enter-2", Information: "sap-icon://pending", Warning: "sap-icon://upload", Error: "sap-icon://alert", None: "" };
      return aTypes.slice().sort(function (a, b) {
        return (b.mandatory ? 1 : 0) - (a.mandatory ? 1 : 0) || a.name.localeCompare(b.name);
      }).map(function (oType) {
        var aOfType = aDocuments.filter(function (d) { return d.docType_code === oType.code; });
        var has = function (fn) { return aOfType.some(fn); };
        var oPending = aOfType.filter(function (d) { return d.status === "Pending"; })[0];
        var sKey, sState;
        if (has(function (d) { return d.status === "Approved" && !d.expired; })) { sKey = "checkApproved"; sState = "Success"; }
        else if (has(function (d) { return d.status === "Submitted"; })) { sKey = "checkSubmitted"; sState = "Information"; }
        else if (has(function (d) { return d.status === "Approved" && d.expired; })) { sKey = "checkExpired"; sState = "Error"; }
        else if (has(function (d) { return d.status === "Rejected"; })) { sKey = "checkRejected"; sState = "Error"; }
        else if (oPending) { sKey = "checkPending"; sState = "Warning"; }
        else { sKey = oType.mandatory ? "checkMissing" : "checkNotCollected"; sState = oType.mandatory ? "Error" : "None"; }
        return {
          code: oType.code,
          name: oType.name,
          mandatory: !!oType.mandatory,
          text: that.t(sKey),
          state: sState,
          icon: mIcon[sState],
          needsAction: sState !== "Success" && sState !== "Information",
          actionText: that.t(oPending ? "upload" : "add"),
          pendingId: oPending ? oPending.ID : null
        };
      });
    },

    // ------------------------------------------------------------------ vendor

    onEditVendor: function () {
      this.openVendorDialog(this.getModel("view").getProperty("/vendor"));
    },

    onDeleteVendor: function () {
      var that = this;
      var oVendor = this.getModel("view").getProperty("/vendor");
      var iDocuments = this.getModel("view").getProperty("/documents").length;
      var sText = iDocuments ? this.t("confirmDeleteVendorDocs", [oVendor.name, iDocuments]) : this.t("confirmDeleteVendor", [oVendor.name]);
      this.confirm(sText, this.t("deleteVendor"), this.t("delete")).then(function (bOk) {
        if (!bOk) { return null; }
        return Api.remove("Vendors", Api.strKey(oVendor.vendorCode)).then(function () {
          that.toast(that.t("vendorDeleted", [oVendor.name]));
          that.navTo("vendors", {}, true);
        });
      }).catch(function (e) {
        that.handleError(e);
      });
    },

    // ------------------------------------------------------------------ documents

    onAddDocument: function () {
      var oVendor = this.getModel("view").getProperty("/vendor");
      this.openDocumentDialog({ vendorCode: oVendor.vendorCode, vendorName: oVendor.name });
    },

    /** "Add" / "Upload" on a checklist card */
    onChecklistAction: function (oEvent) {
      var oItem = oEvent.getSource().getBindingContext("view").getObject();
      var oVendor = this.getModel("view").getProperty("/vendor");
      if (oItem.pendingId) {
        var oDoc = this.getModel("view").getProperty("/documents").filter(function (d) { return d.ID === oItem.pendingId; })[0];
        this.openDocumentDialog({ doc: oDoc });
      } else {
        this.openDocumentDialog({ vendorCode: oVendor.vendorCode, vendorName: oVendor.name, docTypeCode: oItem.code });
      }
    }
  });
});
