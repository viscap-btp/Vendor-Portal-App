sap.ui.define([
  "vendordocs/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "vendordocs/service/Api"
], function (BaseController, JSONModel, Api) {
  "use strict";

  return BaseController.extend("vendordocs.controller.DocumentTypes", {
    onInit: function () {
      var oModel = new JSONModel({ items: [], busy: false, title: this.t("docTypesTitle", [0]) });
      oModel.setSizeLimit(500);
      this.setModel(oModel, "view");
      this.getRouter().getRoute("docTypes").attachPatternMatched(this.reload, this);
    },

    reload: function () {
      var that = this;
      var oModel = this.getModel("view");
      oModel.setProperty("/busy", true);
      return Api.list("DocumentTypes", { orderby: "mandatory desc,name", top: 500, count: true }).then(function (oResult) {
        oModel.setProperty("/items", oResult.items);
        oModel.setProperty("/title", that.t("docTypesTitle", [oResult.count]));
      }).catch(function (e) {
        that.handleError(e);
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    // ------------------------------------------------------------------ create / update

    _openDialog: function (oType) {
      var bEdit = !!oType;
      var oData = Object.assign({ code: "", name: "", description: "", mandatory: false, expiryRequired: false, active: true }, oType || {});
      if (oData.description === null) { oData.description = ""; }
      var oModel = new JSONModel({ isEdit: bEdit, title: this.t(bEdit ? "editDocType" : "addDocType"), busy: false, data: oData, state: {} });
      this._oTypeModel = oModel;
      this.fragment("DocTypeDialog").then(function (oDialog) {
        oDialog.setModel(oModel, "dlg");
        oDialog.open();
      });
    },

    onAddType: function () { this._openDialog(); },

    onEditType: function (oEvent) {
      this._openDialog(oEvent.getSource().getBindingContext("view").getObject());
    },

    onTypeSave: function () {
      var that = this;
      var oModel = this._oTypeModel;
      var d = oModel.getProperty("/data");
      var bEdit = oModel.getProperty("/isEdit");
      var sCode = String(d.code || "").trim().toUpperCase();
      var sName = String(d.name || "").trim();
      var mState = {};
      if (!bEdit && !/^[A-Z0-9_-]{1,20}$/.test(sCode)) { mState.code = this.t("errTypeCode"); }
      if (!sName) { mState.name = this.t("errRequired"); }
      oModel.setProperty("/state", mState);
      if (Object.keys(mState).length) { return; }

      var oPayload = {
        name: sName,
        description: String(d.description || "").trim() || null,
        mandatory: !!d.mandatory,
        expiryRequired: !!d.expiryRequired,
        active: !!d.active
      };
      oModel.setProperty("/busy", true);
      var pSave = bEdit
        ? Api.update("DocumentTypes", Api.strKey(d.code), oPayload)
        : Api.create("DocumentTypes", Object.assign({ code: sCode }, oPayload));
      pSave.then(function () {
        that.byId("docTypeDialog").close();
        that.toast(that.t("docTypeSaved", [sName]));
        that.reload();
      }).catch(function (e) {
        that.handleError(e, that.t("saveFailed"));
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    onTypeCancel: function () {
      this.byId("docTypeDialog").close();
    },

    // ------------------------------------------------------------------ delete

    onDeleteType: function (oEvent) {
      var that = this;
      var oType = oEvent.getSource().getBindingContext("view").getObject();
      this.confirm(this.t("confirmDeleteDocType", [oType.name]), this.t("deleteDocType"), this.t("delete")).then(function (bOk) {
        if (!bOk) { return null; }
        return Api.remove("DocumentTypes", Api.strKey(oType.code)).then(function () {
          that.toast(that.t("docTypeDeleted", [oType.name]));
          that.reload();
        });
      }).catch(function (e) {
        that.handleError(e, that.t("deleteFailed"));
      });
    }
  });
});
