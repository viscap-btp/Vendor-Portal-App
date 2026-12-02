sap.ui.define([
  "sap/ui/core/UIComponent",
  "sap/ui/model/json/JSONModel",
  "sap/ui/Device",
  "vendordocs/service/Api",
  "vendordocs/util/formatter"
], function (UIComponent, JSONModel, Device, Api, formatter) {
  "use strict";

  return UIComponent.extend("vendordocs.Component", {
    metadata: { manifest: "json", interfaces: ["sap.ui.core.IAsyncContentCreation"] },

    init: function () {
      UIComponent.prototype.init.apply(this, arguments);

      // service URL from the manifest, resolved against the app location (works in every deployment)
      var sServiceUri = this.getManifestEntry("/sap.app/dataSources/mainService/uri");
      Api.init(this.getManifestObject().resolveUri(sServiceUri));

      this.setModel(new JSONModel(Device).setDefaultBindingMode("OneWay"), "device");
      this.setModel(new JSONModel({
        user: "",
        isAdmin: false,
        s4Mode: "",
        s4Destination: "",
        maxFileSizeMB: 15,
        expiryWarningDays: 30,
        allowedExtensions: ["pdf", "jpg", "jpeg", "png", "doc", "docx", "xls", "xlsx"]
      }), "app");

      formatter.setBundle(this.getModel("i18n").getResourceBundle());

      this._pMe = this.loadMe();

      // The real tile lives in the Fiori Launchpad / Work Zone site (see the
      // crossNavigation inbound in manifest.json) - this component is just the app
      // the tile opens, so the router starts immediately like any other Fiori app.
      this.getRouter().initialize();

      var oSplash = document.getElementById("splash");
      if (oSplash) { oSplash.remove(); }
    },

    /** Signed-in user, role and upload settings from the backend */
    loadMe: function () {
      var oApp = this.getModel("app");
      return Api.fn("me").then(function (oMe) {
        oApp.setProperty("/user", oMe.id);
        oApp.setProperty("/isAdmin", !!oMe.isAdmin);
        oApp.setProperty("/s4Mode", oMe.s4Mode || "");
        oApp.setProperty("/s4Destination", oMe.s4Destination || "");
        oApp.setProperty("/maxFileSizeMB", oMe.maxFileSizeMB || 15);
        oApp.setProperty("/expiryWarningDays", oMe.expiryWarningDays || 30);
        if (oMe.allowedExtensions) {
          oApp.setProperty("/allowedExtensions", String(oMe.allowedExtensions).split(","));
        }
        formatter.setWarningDays(oMe.expiryWarningDays || 30);
        return oMe;
      }).catch(function () { /* the first data request reports the problem to the user */ });
    },

    getContentDensityClass: function () {
      return Device.support.touch ? "sapUiSizeCozy" : "sapUiSizeCompact";
    }
  });
});
