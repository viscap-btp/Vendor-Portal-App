sap.ui.define([
  "vendordocs/controller/BaseController",
  "sap/ui/model/json/JSONModel",
  "vendordocs/service/Api",
  "vendordocs/util/Charts"
], function (BaseController, JSONModel, Api, Charts) {
  "use strict";

  var EMPTY = "<div class='vdChartEmpty'></div>";

  return BaseController.extend("vendordocs.controller.Dashboard", {
    onInit: function () {
      this.setModel(new JSONModel({
        busy: false,
        data: { vendors: {}, documents: {}, expiring: [], missing: [] },
        sub: { vendors: "", compliant: "", expiring: "", expiryTitle: "" },
        charts: { status: EMPTY, compliance: EMPTY, types: EMPTY }
      }), "view");
      this.getRouter().getRoute("dashboard").attachPatternMatched(this.reload, this);
    },

    reload: function () {
      var that = this;
      var oModel = this.getModel("view");
      oModel.setProperty("/busy", true);
      return Api.fn("dashboard").then(function (oResult) {
        var d = JSON.parse(oResult.value);
        var C = Charts.COLORS;
        oModel.setProperty("/data", d);
        oModel.setProperty("/sub", {
          vendors: that.t("kpiVendorsSub", [d.vendors.total]),
          compliant: that.t("kpiCompliantSub", [d.vendors.active]),
          expiring: that.t("kpiExpiringSub", [d.expiryWarningDays]),
          expiryTitle: that.t("expiryTitle", [d.expiryWarningDays])
        });

        var mStatusColor = { Approved: C.green, Submitted: C.blue, Pending: C.amber, Rejected: C.red };
        oModel.setProperty("/charts", {
          status: Charts.donut(d.documents.byStatus.map(function (o) {
            return { label: that.formatter.statusText(o.status), value: o.count, color: mStatusColor[o.status] };
          }), { centerLabel: that.t("documentsLower"), title: that.t("chartStatus"), empty: that.t("noDocumentsYet") }),
          compliance: Charts.donut([
            { label: that.t("complianceComplete"), value: d.vendors.complete, color: C.green },
            { label: that.t("compliancePartial"), value: d.vendors.partial, color: C.amber },
            { label: that.t("complianceNone"), value: d.vendors.none, color: C.red }
          ], { centerLabel: that.t("vendorsLower"), title: that.t("chartCompliance"), empty: that.t("noVendorsYet") }),
          types: Charts.bars(d.documents.byType.slice(0, 8).map(function (o) {
            return { label: o.name, value: o.count };
          }), { empty: that.t("noDocumentsYet") })
        });
      }).catch(function (e) {
        that.handleError(e);
      }).finally(function () {
        oModel.setProperty("/busy", false);
      });
    },

    onAddVendor: function () { this.openVendorDialog(); },

    onTileVendors: function () { this.navTo("vendors"); },
    onTileReview: function () { this.navTo("documents", { "?query": { status: "Submitted" } }); },
    onTileExpiring: function () { this.navTo("documents", { "?query": { status: "Expiring" } }); },
    onTileExpired: function () { this.navTo("documents", { "?query": { status: "Expired" } }); },

    onVendorRowPress: function (oEvent) {
      var oRow = oEvent.getSource().getBindingContext("view").getObject();
      this.navTo("vendorDetail", { vendorCode: oRow.vendorCode });
    }
  });
});
