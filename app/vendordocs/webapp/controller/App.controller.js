sap.ui.define([
  "vendordocs/controller/BaseController",
  "sap/ui/Device"
], function (BaseController, Device) {
  "use strict";

  // which menu entry is highlighted for each route
  var MENU_KEY = { dashboard: "dashboard", vendors: "vendors", vendorDetail: "vendors", documents: "documents", docTypes: "docTypes" };

  return BaseController.extend("vendordocs.controller.App", {
    onInit: function () {
      this.getView().addStyleClass(this.getOwnerComponent().getContentDensityClass());
      if (this._isSmall()) { this.byId("toolPage").setSideExpanded(false); }
      Device.resize.attachHandler(this._onResize, this);
      this.getRouter().attachRouteMatched(this._onRouteMatched, this);
    },

    onExit: function () {
      Device.resize.detachHandler(this._onResize, this);
    },

    _isSmall: function () {
      return Device.system.phone || Device.resize.width < 900;
    },

    /** The menu folds away when the window becomes narrow */
    _onResize: function () {
      var bSmall = this._isSmall();
      if (bSmall && !this._bWasSmall) { this.byId("toolPage").setSideExpanded(false); }
      this._bWasSmall = bSmall;
    },

    _onRouteMatched: function (oEvent) {
      var sKey = MENU_KEY[oEvent.getParameter("name")];
      if (sKey) { this.byId("sideNav").setSelectedKey(sKey); }
    },

    onSideToggle: function () {
      var oToolPage = this.byId("toolPage");
      oToolPage.setSideExpanded(!oToolPage.getSideExpanded());
    },

    onItemSelect: function (oEvent) {
      this.navTo(oEvent.getParameter("item").getKey());
      if (this._isSmall()) { this.byId("toolPage").setSideExpanded(false); }
    }
  });
});
