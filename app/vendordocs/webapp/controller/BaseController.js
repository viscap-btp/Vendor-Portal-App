sap.ui.define([
  "sap/ui/core/mvc/Controller",
  "sap/ui/core/UIComponent",
  "sap/ui/core/syncStyleClass",
  "sap/ui/model/json/JSONModel",
  "sap/m/MessageBox",
  "sap/m/MessageToast",
  "vendordocs/service/Api",
  "vendordocs/util/formatter"
], function (Controller, UIComponent, syncStyleClass, JSONModel, MessageBox, MessageToast, Api, formatter) {
  "use strict";

  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
  var PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

  /**
   * Shared helpers plus the dialogs used on more than one screen:
   * vendor create / edit, document create / edit / upload, review, file preview.
   * A screen that uses them implements reload().
   */
  return Controller.extend("vendordocs.controller.BaseController", {
    formatter: formatter,

    // ------------------------------------------------------------------ basics

    getRouter: function () { return UIComponent.getRouterFor(this); },
    getModel: function (sName) { return this.getView().getModel(sName); },
    setModel: function (oModel, sName) { return this.getView().setModel(oModel, sName); },
    app: function () { return this.getOwnerComponent().getModel("app"); },
    navTo: function (sRoute, mParams, bReplace) { this.getRouter().navTo(sRoute, mParams || {}, bReplace); },
    toast: function (sText) { MessageToast.show(sText, { duration: 3500 }); },

    t: function (sKey, aArgs) {
      return this.getOwnerComponent().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
    },

    onNavBack: function () {
      if (window.history.length > 1) { window.history.go(-1); } else { this.navTo("vendors", {}, true); }
    },

    /** One place for all error messages */
    handleError: function (oError, sTitle) {
      if (!oError) { return; }
      if (oError.status === 401) {
        MessageBox.warning(this.t("sessionExpired"), {
          title: this.t("sessionExpiredTitle"),
          actions: [this.t("reload"), MessageBox.Action.CLOSE],
          emphasizedAction: this.t("reload"),
          onClose: function (sAction) { if (sAction !== MessageBox.Action.CLOSE) { window.location.reload(); } }
        });
        return;
      }
      if (oError.status === 403) {
        MessageBox.warning(this.t("notAuthorized"), { title: sTitle || this.t("notAuthorizedTitle") });
        return;
      }
      MessageBox.error(oError.message || String(oError), { title: sTitle || this.t("error") });
    },

    /** @returns {Promise<boolean>} true when the user confirmed */
    confirm: function (sText, sTitle, sActionText) {
      return new Promise(function (resolve) {
        MessageBox.warning(sText, {
          title: sTitle,
          actions: [sActionText, MessageBox.Action.CANCEL],
          emphasizedAction: sActionText,
          onClose: function (sAction) { resolve(sAction === sActionText); }
        });
      });
    },

    /** Loads a fragment once per view; it becomes a dependent of the view (models, lifecycle). */
    fragment: function (sName) {
      this._mFragments = this._mFragments || {};
      if (!this._mFragments[sName]) {
        var oView = this.getView();
        var that = this;
        this._mFragments[sName] = this.loadFragment({ name: "vendordocs.fragment." + sName }).then(function (oControl) {
          syncStyleClass(that.getOwnerComponent().getContentDensityClass(), oView, oControl);
          return oControl;
        });
      }
      return this._mFragments[sName];
    },

    reload: function () { /* implemented by the screens */ },

    // ------------------------------------------------------------------ vendor dialog (create / edit)

    openVendorDialog: function (oVendor) {
      var bEdit = !!oVendor;
      var oData = Object.assign({
        vendorCode: "", name: "", street: "", city: "", region: "", postalCode: "", country: "IN",
        gstin: "", pan: "", email: "", phone: "", contactPerson: "", status: "Active"
      }, oVendor || {});
      Object.keys(oData).forEach(function (k) { if (oData[k] === null) { oData[k] = ""; } });
      var oModel = new JSONModel({
        isEdit: bEdit,
        title: this.t(bEdit ? "editVendor" : "addVendor"),
        busy: false,
        active: oData.status === "Active",
        data: oData,
        state: {}
      });
      this._oVendorModel = oModel;
      return this.fragment("VendorDialog").then(function (oDialog) {
        oDialog.setModel(oModel, "dlg");
        oDialog.open();
      });
    },

    onVendorSave: function () {
      var oModel = this._oVendorModel;
      var d = oModel.getProperty("/data");
      var mState = {};
      var that = this;
      var sCode = String(d.vendorCode || "").trim().toUpperCase();
      var sGstin = String(d.gstin || "").trim().toUpperCase();
      var sPan = String(d.pan || "").trim().toUpperCase();
      var sEmail = String(d.email || "").trim();

      if (!oModel.getProperty("/isEdit") && !/^[A-Z0-9_-]{1,10}$/.test(sCode)) { mState.vendorCode = this.t("errVendorCode"); }
      if (!String(d.name || "").trim()) { mState.name = this.t("errRequired"); }
      if (sGstin && !GSTIN.test(sGstin)) { mState.gstin = this.t("errGstin"); }
      if (sPan && !PAN.test(sPan)) { mState.pan = this.t("errPan"); }
      if (sEmail && !EMAIL.test(sEmail)) { mState.email = this.t("errEmail"); }
      oModel.setProperty("/state", mState);
      if (Object.keys(mState).length) { return; }

      var oPayload = {
        name: String(d.name).trim(),
        street: d.street || null, city: d.city || null, region: d.region || null, postalCode: d.postalCode || null,
        country: (d.country || "").toUpperCase() || null,
        gstin: sGstin || null, pan: sPan || null, email: sEmail || null,
        phone: d.phone || null, contactPerson: d.contactPerson || null,
        status: oModel.getProperty("/active") ? "Active" : "Inactive"
      };
      oModel.setProperty("/busy", true);
      var pSave = oModel.getProperty("/isEdit")
        ? Api.update("Vendors", Api.strKey(d.vendorCode), oPayload)
        : Api.create("Vendors", Object.assign({ vendorCode: sCode }, oPayload));
      pSave.then(function () {
        that.byId("vendorDialog").close();
        that.toast(that.t(oModel.getProperty("/isEdit") ? "vendorSaved" : "vendorCreated", [oPayload.name]));
        that.reload();
      }).catch(function (e) {
        that.handleError(e, that.t("saveFailed"));
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    onVendorCancel: function () {
      this.byId("vendorDialog").close();
    },

    // ------------------------------------------------------------------ document dialog (create / edit / upload)

    /**
     * @param {object} mOptions
     * @param {object} [mOptions.doc] existing document (edit); omit to create
     * @param {string} [mOptions.vendorCode] vendor of a new document; omit to let the user pick one
     * @param {string} [mOptions.vendorName] shown when the vendor is fixed
     * @param {string} [mOptions.docTypeCode] preselected type of a new document
     */
    openDocumentDialog: function (mOptions) {
      var that = this;
      var oDoc = mOptions.doc || null;
      var bEdit = !!oDoc;
      var bPick = !bEdit && !mOptions.vendorCode;
      var oApp = this.app();
      var oModel = new JSONModel({
        isEdit: bEdit,
        ID: bEdit ? oDoc.ID : null,
        title: this.t(bEdit ? "editDocument" : "addDocument"),
        busy: true,
        pickVendor: bPick,
        vendors: [],
        types: [],
        vendorCode: bEdit ? oDoc.vendor_vendorCode : (mOptions.vendorCode || ""),
        vendorName: bEdit ? oDoc.vendorName : (mOptions.vendorName || ""),
        docType_code: bEdit ? oDoc.docType_code : (mOptions.docTypeCode || ""),
        documentNumber: (bEdit && oDoc.documentNumber) || "",
        issueDate: (bEdit && oDoc.issueDate) || "",
        expiryDate: (bEdit && oDoc.expiryDate) || "",
        remarks: (bEdit && oDoc.remarks) || "",
        currentFile: bEdit && oDoc.fileName ? this.t("currentFile", [oDoc.fileName]) : "",
        fileHint: this.t("fileHint", [oApp.getProperty("/allowedExtensions").join(", "), oApp.getProperty("/maxFileSizeMB")]),
        expiryRequired: false,
        state: {}
      });
      oModel.setSizeLimit(2000);
      this._oDocModel = oModel;
      this._oDocFile = null;
      this._oDocOriginal = null;

      return Promise.resolve(this.getOwnerComponent()._pMe).then(function () {
        oModel.setProperty("/fileHint", that.t("fileHint", [oApp.getProperty("/allowedExtensions").join(", "), oApp.getProperty("/maxFileSizeMB")]));
        return that.fragment("DocumentDialog");
      }).then(function (oDialog) {
        that._configureUploader();
        that._resetUploader();
        oDialog.setModel(oModel, "dlg");
        oDialog.open();

        var pTypes = Api.list("DocumentTypes", { orderby: "name", top: 500 });
        var pVendors = bPick
          ? Api.list("Vendors", { select: "vendorCode,name", filter: "status eq 'Active'", orderby: "name", top: 2000 })
          : Promise.resolve({ items: [] });
        return Promise.all([pTypes, pVendors]).then(function (aResults) {
          var sCurrent = oModel.getProperty("/docType_code");
          var aTypes = aResults[0].items.filter(function (oType) { return oType.active || oType.code === sCurrent; });
          oModel.setProperty("/types", aTypes);
          oModel.setProperty("/vendors", aResults[1].items);
          that._applyDocType();
          that._oDocOriginal = that._docPayload();
        }).catch(function (e) {
          oDialog.close();
          that.handleError(e);
        }).finally(function () {
          oModel.setProperty("/busy", false);
        });
      }).catch(function (e) {
        that.handleError(e);
      });
    },

    /**
     * Allowed file types and size limit of the file field. Done once, before the dialog is shown for the
     * first time: the FileUploader setters fail when they are called while the dialog is closed.
     */
    _configureUploader: function () {
      if (this._bUploaderConfigured) { return; }
      this._bUploaderConfigured = true;
      var oUploader = this.byId("docFileUploader");
      oUploader.setFileType(this.app().getProperty("/allowedExtensions"));
      oUploader.setMaximumFileSize(this.app().getProperty("/maxFileSizeMB"));
    },

    /** Empties the file field. setValue is used because FileUploader.clear() fails while the dialog is closed. */
    _resetUploader: function () {
      this._oDocFile = null;
      try {
        this.byId("docFileUploader").setValue("");
      } catch (e) { /* not rendered yet */ }
    },

    _applyDocType: function () {
      var oModel = this._oDocModel;
      var sCode = oModel.getProperty("/docType_code");
      var oType = (oModel.getProperty("/types") || []).filter(function (o) { return o.code === sCode; })[0];
      oModel.setProperty("/expiryRequired", !!(oType && oType.expiryRequired));
    },

    onDocTypeChange: function () {
      this._oDocModel.setProperty("/state/docType", undefined);
      this._applyDocType();
    },

    _docPayload: function () {
      var d = this._oDocModel.getData();
      return {
        docType_code: d.docType_code || null,
        documentNumber: String(d.documentNumber || "").trim() || null,
        issueDate: d.issueDate || null,
        expiryDate: d.expiryDate || null,
        remarks: String(d.remarks || "").trim() || null
      };
    },

    onDocFileChange: function (oEvent) {
      var aFiles = oEvent.getParameter("files");
      this._oDocFile = aFiles && aFiles.length ? aFiles[0] : null;
      this._oDocModel.setProperty("/state/file", undefined);
    },

    onDocFileTypeMismatch: function () {
      this._resetUploader();
      MessageBox.warning(this.t("errFileType", [this.app().getProperty("/allowedExtensions").join(", ")]));
    },

    onDocFileSizeExceed: function () {
      this._resetUploader();
      MessageBox.warning(this.t("errFileSize", [this.app().getProperty("/maxFileSizeMB")]));
    },

    onDocSave: function () {
      var that = this;
      var oModel = this._oDocModel;
      var d = oModel.getData();
      var oPayload = this._docPayload();
      var mState = {};

      if (!d.isEdit && !d.vendorCode) { mState.vendor = this.t("errRequired"); }
      if (!oPayload.docType_code) { mState.docType = this.t("errRequired"); }
      if (d.expiryRequired && !oPayload.expiryDate) { mState.expiry = this.t("errExpiryRequired"); }
      if (oPayload.issueDate && oPayload.expiryDate && oPayload.expiryDate < oPayload.issueDate) { mState.expiry = this.t("errExpiryBeforeIssue"); }
      oModel.setProperty("/state", mState);
      if (Object.keys(mState).length) { return; }

      var bChanged = JSON.stringify(oPayload) !== JSON.stringify(this._oDocOriginal);
      var oFile = this._oDocFile;
      var pSave;
      if (!d.isEdit) {
        pSave = Api.create("VendorDocuments", Object.assign({ vendor_vendorCode: d.vendorCode }, oPayload)).then(function (oCreated) {
          // from here on the dialog works on the created record, so a retry never creates a second one
          oModel.setProperty("/isEdit", true);
          oModel.setProperty("/ID", oCreated.ID);
          that._oDocOriginal = oPayload;
          return oCreated.ID;
        });
      } else if (bChanged) {
        pSave = Api.update("VendorDocuments", Api.idKey(d.ID), oPayload).then(function () {
          that._oDocOriginal = oPayload;
          return d.ID;
        });
      } else if (oFile) {
        pSave = Promise.resolve(d.ID);
      } else {
        this.byId("documentDialog").close();
        return;
      }

      oModel.setProperty("/busy", true);
      pSave.then(function (sId) {
        if (!oFile) { return null; }
        return Api.toBase64(oFile).then(function (sBase64) {
          return Api.action("uploadFile", { documentId: sId, fileName: oFile.name, contentBase64: sBase64 });
        }).catch(function (e) {
          that.reload();
          e.message = that.t("errUploadAfterSave", [e.message]);
          throw e;
        });
      }).then(function () {
        that.byId("documentDialog").close();
        that.toast(that.t(oFile ? "documentSavedWithFile" : "documentSaved"));
        that.reload();
      }).catch(function (e) {
        that.handleError(e, that.t("saveFailed"));
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    onDocCancel: function () {
      this.byId("documentDialog").close();
    },

    // ------------------------------------------------------------------ row actions of a document

    _rowDocument: function (oEvent) {
      return oEvent.getSource().getBindingContext("view").getObject();
    },

    onDocActions: function (oEvent) {
      var oButton = oEvent.getSource();
      var oDoc = this._rowDocument(oEvent);
      this._oActionDoc = oDoc;
      this.fragment("DocActions").then(function (oSheet) {
        oSheet.setModel(new JSONModel({ hasFile: !!oDoc.fileName, status: oDoc.status }), "act");
        oSheet.openBy(oButton);
      });
    },

    onFilePress: function (oEvent) { this.viewFile(this._rowDocument(oEvent)); },
    onActView: function () { this.viewFile(this._oActionDoc); },
    onActDownload: function () { this.downloadFile(this._oActionDoc); },
    onActEdit: function () { this.openDocumentDialog({ doc: this._oActionDoc }); },
    onActApprove: function () { this.openReview(this._oActionDoc, "approveDocument"); },
    onActReject: function () { this.openReview(this._oActionDoc, "rejectDocument"); },
    onActDelete: function () { this.deleteDocument(this._oActionDoc); },

    /** PDF and images open in a preview dialog, other file types are downloaded */
    viewFile: function (oDoc) {
      if (!oDoc || !oDoc.fileName) { return; }
      if (!/^(application\/pdf|image\/)/.test(oDoc.mimeType || "")) {
        this.downloadFile(oDoc);
        return;
      }
      var that = this;
      var oView = this.getView();
      oView.setBusy(true);
      Api.file(oDoc.ID).then(function (oBlob) {
        return that.fragment("PreviewDialog").then(function (oDialog) {
          that._revokePreview();
          that._sPreviewUrl = URL.createObjectURL(oBlob);
          that._oPreviewDoc = oDoc;
          var sTitle = String(oDoc.fileName).replace(/[&<>"']/g, "");
          var sHtml = /^image\//.test(oDoc.mimeType)
            ? "<div class='vdPreviewImage'><img src='" + that._sPreviewUrl + "' alt='" + sTitle + "'/></div>"
            : "<div class='vdPreview'><iframe src='" + that._sPreviewUrl + "' title='" + sTitle + "'></iframe></div>";
          oDialog.setModel(new JSONModel({ fileName: oDoc.fileName }), "pv");
          that.byId("previewHtml").setContent(sHtml);
          oDialog.open();
        });
      }).catch(function (e) {
        that.handleError(e);
      }).finally(function () {
        oView.setBusy(false);
      });
    },

    _revokePreview: function () {
      if (this._sPreviewUrl) {
        URL.revokeObjectURL(this._sPreviewUrl);
        this._sPreviewUrl = null;
      }
    },

    onPreviewDownload: function () { this.downloadFile(this._oPreviewDoc); },
    onPreviewClose: function () { this.byId("previewDialog").close(); },
    onPreviewAfterClose: function () {
      this.byId("previewHtml").setContent("<div class='vdPreview'></div>");
      this._revokePreview();
    },

    downloadFile: function (oDoc) {
      if (!oDoc || !oDoc.fileName) { return; }
      var that = this;
      Api.file(oDoc.ID).then(function (oBlob) {
        var sUrl = URL.createObjectURL(oBlob);
        var oLink = document.createElement("a");
        oLink.href = sUrl;
        oLink.download = oDoc.fileName;
        document.body.appendChild(oLink);
        oLink.click();
        oLink.remove();
        setTimeout(function () { URL.revokeObjectURL(sUrl); }, 10000);
      }).catch(function (e) {
        that.handleError(e);
      });
    },

    deleteDocument: function (oDoc) {
      var that = this;
      var sName = oDoc.docTypeName + (oDoc.fileName ? " (" + oDoc.fileName + ")" : "");
      this.confirm(this.t("confirmDeleteDocument", [sName, oDoc.vendorName]), this.t("deleteDocument"), this.t("delete")).then(function (bOk) {
        if (!bOk) { return null; }
        return Api.remove("VendorDocuments", Api.idKey(oDoc.ID)).then(function () {
          that.toast(that.t("documentDeleted"));
          that.reload();
        });
      }).catch(function (e) {
        that.handleError(e);
      });
    },

    // ------------------------------------------------------------------ review (approve / reject)

    openReview: function (oDoc, sAction) {
      var bReject = sAction === "rejectDocument";
      var oModel = new JSONModel({
        title: this.t(bReject ? "rejectDocument" : "approveDocument"),
        intro: this.t(bReject ? "rejectIntro" : "approveIntro", [oDoc.docTypeName, oDoc.vendorName]),
        buttonText: this.t(bReject ? "reject" : "approve"),
        buttonType: bReject ? "Reject" : "Accept",
        required: bReject,
        remarks: "",
        state: "None",
        busy: false
      });
      this._oReview = { model: oModel, doc: oDoc, action: sAction };
      return this.fragment("ReviewDialog").then(function (oDialog) {
        oDialog.setModel(oModel, "rv");
        oDialog.open();
      });
    },

    onReviewConfirm: function () {
      var that = this;
      var oReview = this._oReview;
      var oModel = oReview.model;
      var sRemarks = String(oModel.getProperty("/remarks") || "").trim();
      if (oModel.getProperty("/required") && !sRemarks) {
        oModel.setProperty("/state", "Error");
        return;
      }
      oModel.setProperty("/state", "None");
      oModel.setProperty("/busy", true);
      Api.boundAction("VendorDocuments", Api.idKey(oReview.doc.ID), oReview.action, { remarks: sRemarks }).then(function () {
        that.byId("reviewDialog").close();
        that.toast(that.t(oReview.action === "rejectDocument" ? "documentRejected" : "documentApproved"));
        that.reload();
      }).catch(function (e) {
        that.handleError(e);
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    onReviewCancel: function () {
      this.byId("reviewDialog").close();
    }
  });
});
