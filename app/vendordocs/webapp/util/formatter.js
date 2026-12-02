sap.ui.define([
  "sap/ui/core/format/DateFormat"
], function (DateFormat) {
  "use strict";

  var oBundle = null;
  var iWarningDays = 30;
  var oDate = DateFormat.getDateInstance({ style: "medium" });
  var oDateTime = DateFormat.getDateTimeInstance({ style: "medium" });

  function text(sKey, aArgs) {
    return oBundle ? oBundle.getText(sKey, aArgs) : sKey;
  }

  /** "2026-12-20" -> local Date at midnight (no time-zone shift) */
  function toDate(sValue) {
    if (!sValue) { return null; }
    var a = String(sValue).slice(0, 10).split("-");
    return a.length === 3 ? new Date(Number(a[0]), Number(a[1]) - 1, Number(a[2])) : null;
  }

  var formatter = {
    setBundle: function (o) { oBundle = o; },
    setWarningDays: function (i) { iWarningDays = i; },

    date: function (sValue) {
      var d = toDate(sValue);
      return d ? oDate.format(d) : "";
    },

    dateTime: function (sValue) {
      if (!sValue) { return ""; }
      var d = new Date(sValue);
      return isNaN(d.getTime()) ? "" : oDateTime.format(d);
    },

    fileSize: function (iBytes) {
      if (iBytes === null || iBytes === undefined || iBytes === "") { return ""; }
      var n = Number(iBytes);
      if (n < 1024) { return n + " B"; }
      if (n < 1024 * 1024) { return (n / 1024).toFixed(1) + " KB"; }
      return (n / (1024 * 1024)).toFixed(1) + " MB";
    },

    // ---------------------------------------------------------------- document status

    statusText: function (sStatus) {
      return sStatus ? text("status" + sStatus) : "";
    },

    statusState: function (sStatus) {
      return { Approved: "Success", Submitted: "Information", Pending: "Warning", Rejected: "Error" }[sStatus] || "None";
    },

    statusIcon: function (sStatus) {
      return {
        Approved: "sap-icon://sys-enter-2",
        Submitted: "sap-icon://pending",
        Pending: "sap-icon://upload",
        Rejected: "sap-icon://sys-cancel-2"
      }[sStatus] || "";
    },

    // ---------------------------------------------------------------- expiry

    expiryText: function (sExpiryDate, iDays) {
      if (!sExpiryDate) { return text("noExpiry"); }
      var sDate = formatter.date(sExpiryDate);
      if (iDays === null || iDays === undefined) { return sDate; }
      if (iDays < 0) { return text("expiredOn", [sDate]); }
      if (iDays === 0) { return text("expiresToday"); }
      if (iDays <= iWarningDays) { return text("expiresIn", [sDate, iDays]); }
      return sDate;
    },

    expiryState: function (sExpiryDate, iDays) {
      if (!sExpiryDate || iDays === null || iDays === undefined) { return "None"; }
      if (iDays < 0) { return "Error"; }
      if (iDays <= iWarningDays) { return "Warning"; }
      return "None";
    },

    daysText: function (iDays) {
      if (iDays === null || iDays === undefined) { return ""; }
      if (iDays < 0) { return text("daysAgo", [Math.abs(iDays)]); }
      if (iDays === 0) { return text("today"); }
      return text("inDays", [iDays]);
    },

    daysState: function (iDays) {
      return iDays < 0 ? "Error" : "Warning";
    },

    // ---------------------------------------------------------------- vendor

    vendorStatusState: function (sStatus) {
      return sStatus === "Active" ? "Success" : "None";
    },

    sourceText: function (sSource) {
      return sSource === "S4" ? text("sourceS4") : text("sourceManual");
    },

    compliancePercent: function (iDone, iTotal) {
      if (!iTotal) { return 100; }
      return Math.round((Number(iDone || 0) / Number(iTotal)) * 100);
    },

    complianceText: function (iDone, iTotal) {
      return text("ofMandatory", [iDone || 0, iTotal || 0]);
    },

    complianceState: function (iDone, iTotal) {
      if (!iTotal || Number(iDone) >= Number(iTotal)) { return "Success"; }
      return Number(iDone) > 0 ? "Warning" : "Error";
    },

    address: function (sStreet, sCity, sRegion, sPostalCode, sCountry) {
      return [sStreet, [sPostalCode, sCity].filter(Boolean).join(" "), sRegion, sCountry].filter(Boolean).join(", ");
    },

    yesNo: function (b) {
      return b ? text("yes") : text("no");
    }
  };

  return formatter;
});
