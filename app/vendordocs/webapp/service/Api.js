sap.ui.define([], function () {
  "use strict";

  /**
   * Small HTTP client for the CAP OData V4 service (odata/v4/vendor).
   *
   * All URLs are relative to the app, so the same build runs
   *   - locally           /vendordocs/webapp/odata/...  (mapped to /odata/... in srv/server.js)
   *   - on SAP BTP         /vendordocs/odata/...         (approuter -> destination srv-api)
   *   - in Build Work Zone /<id>.vendordocs.vendordocs/odata/...
   *
   * Every call returns a Promise. Failures reject with an Error carrying the server message and .status.
   */
  var sBase = "odata/v4/vendor/";
  var sToken = null; // null = not requested yet, "" = backend does not use CSRF tokens (local CAP)

  function failure(oResponse, sText) {
    var sMessage = "";
    try {
      var oBody = JSON.parse(sText);
      sMessage = oBody && oBody.error && oBody.error.message;
    } catch (e) { /* not JSON */ }
    var oError = new Error(sMessage || oResponse.statusText || ("HTTP " + oResponse.status));
    oError.status = oResponse.status;
    return oError;
  }

  function unreachable() {
    var oError = new Error("The server could not be reached. Please check your connection and try again.");
    oError.network = true;
    return oError;
  }

  /** The approuter protects write requests with a CSRF token; local CAP simply does not send one. */
  function fetchToken(bForce) {
    if (sToken !== null && !bForce) { return Promise.resolve(sToken); }
    return fetch(sBase, {
      method: "HEAD",
      credentials: "same-origin",
      headers: { "X-CSRF-Token": "Fetch", "X-Requested-With": "XMLHttpRequest" }
    }).then(function (oResponse) {
      sToken = oResponse.headers.get("x-csrf-token") || "";
      return sToken;
    }, function () {
      sToken = "";
      return sToken;
    });
  }

  function send(sMethod, sPath, vBody, bRetried, sAccept) {
    var bWrite = sMethod !== "GET";
    return (bWrite ? fetchToken() : Promise.resolve("")).then(function (sCsrf) {
      var mHeaders = { "Accept": sAccept || "application/json", "X-Requested-With": "XMLHttpRequest" };
      if (vBody !== undefined) { mHeaders["Content-Type"] = "application/json"; }
      if (sCsrf) { mHeaders["X-CSRF-Token"] = sCsrf; }
      return fetch(sBase + sPath, {
        method: sMethod,
        credentials: "same-origin",
        headers: mHeaders,
        body: vBody !== undefined ? JSON.stringify(vBody) : undefined
      }).catch(function () { throw unreachable(); });
    }).then(function (oResponse) {
      var sRequired = oResponse.headers.get("x-csrf-token") || "";
      if (oResponse.status === 403 && bWrite && !bRetried && /required/i.test(sRequired)) {
        return fetchToken(true).then(function () { return send(sMethod, sPath, vBody, true, sAccept); });
      }
      return oResponse;
    });
  }

  function json(oResponse) {
    return oResponse.text().then(function (sText) {
      if (!oResponse.ok) { throw failure(oResponse, sText); }
      if (!sText) { return null; }
      try { return JSON.parse(sText); } catch (e) { return null; }
    });
  }

  function query(mQuery) {
    var aParts = [];
    Object.keys(mQuery || {}).forEach(function (sKey) {
      var vValue = mQuery[sKey];
      if (vValue === undefined || vValue === null || vValue === "") { return; }
      aParts.push("$" + sKey + "=" + encodeURIComponent(vValue));
    });
    return aParts.length ? "?" + aParts.join("&") : "";
  }

  var Api = {
    /** @param {string} sServiceUrl service URL resolved against the app (see Component.js) */
    init: function (sServiceUrl) {
      sBase = sServiceUrl.replace(/\/?$/, "/");
    },

    /** OData string literal: 'O''Brien' */
    quote: function (v) {
      return "'" + String(v).replace(/'/g, "''") + "'";
    },

    /** Key segment for a string key: Vendors('V1') */
    strKey: function (v) {
      return "(" + encodeURIComponent(Api.quote(v)) + ")";
    },

    /** Key segment for a UUID key: VendorDocuments(1b2c...) */
    idKey: function (v) {
      return "(" + encodeURIComponent(String(v)) + ")";
    },

    /**
     * @param {string} sEntity entity set
     * @param {object} [mQuery] filter, orderby, top, skip, select, count
     * @returns {Promise<{items: object[], count: number}>}
     */
    list: function (sEntity, mQuery) {
      return send("GET", sEntity + query(mQuery)).then(json).then(function (oBody) {
        var aItems = (oBody && oBody.value) || [];
        var iCount = oBody && oBody["@odata.count"];
        return { items: aItems, count: iCount === undefined ? aItems.length : Number(iCount) };
      });
    },

    read: function (sEntity, sKey, mQuery) {
      return send("GET", sEntity + sKey + query(mQuery)).then(json);
    },

    create: function (sEntity, oData) {
      return send("POST", sEntity, oData).then(json);
    },

    update: function (sEntity, sKey, oData) {
      return send("PATCH", sEntity + sKey, oData).then(json);
    },

    remove: function (sEntity, sKey) {
      return send("DELETE", sEntity + sKey).then(json);
    },

    /** Unbound action, e.g. uploadFile */
    action: function (sName, oData) {
      return send("POST", sName, oData || {}).then(json);
    },

    /** Bound action, e.g. VendorDocuments(id)/VendorDocService.approveDocument */
    boundAction: function (sEntity, sKey, sName, oData) {
      return send("POST", sEntity + sKey + "/VendorDocService." + sName, oData || {}).then(json);
    },

    /** Function without parameters, e.g. me() */
    fn: function (sName) {
      return send("GET", sName + "()").then(json);
    },

    /** Stored file of a document as Blob */
    file: function (sDocumentId) {
      return send("GET", "VendorDocuments" + Api.idKey(sDocumentId) + "/content", undefined, false, "*/*").then(function (oResponse) {
        if (!oResponse.ok) {
          return oResponse.text().then(function (sText) { throw failure(oResponse, sText); });
        }
        return oResponse.blob();
      });
    },

    /** Reads a File chosen by the user as base64 (without the data: prefix) */
    toBase64: function (oFile) {
      return new Promise(function (resolve, reject) {
        var oReader = new FileReader();
        oReader.onload = function () {
          var sResult = String(oReader.result || "");
          resolve(sResult.slice(sResult.indexOf(",") + 1));
        };
        oReader.onerror = function () { reject(new Error("The file could not be read.")); };
        oReader.readAsDataURL(oFile);
      });
    }
  };

  return Api;
});
