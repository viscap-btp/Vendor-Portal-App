sap.ui.define([], function () {
  "use strict";

  /**
   * Lightweight SVG / HTML charts for the dashboard, rendered through sap.ui.core.HTML.
   * No chart library is needed, so the app stays small and loads fast.
   */
  var COLORS = {
    blue: "#2f9be6",
    green: "#1f9d6b",
    amber: "#e8a317",
    red: "#d64545",
    grey: "#9fb3c8",
    violet: "#7c6fd6",
    teal: "#22a6b3"
  };
  var SERIES = [COLORS.blue, COLORS.teal, COLORS.violet, COLORS.amber, COLORS.green, COLORS.red, COLORS.grey];

  function esc(v) {
    return String(v === undefined || v === null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
    });
  }

  function empty(sText) {
    return "<div class='vdChartEmpty'>" + esc(sText || "No data yet") + "</div>";
  }

  return {
    COLORS: COLORS,

    /**
     * Donut with legend.
     * @param {{label: string, value: number, color?: string}[]} aItems segments
     * @param {{centerLabel?: string, title?: string, empty?: string}} [mOptions] texts
     * @returns {string} HTML
     */
    donut: function (aItems, mOptions) {
      mOptions = mOptions || {};
      var iTotal = aItems.reduce(function (n, o) { return n + (o.value || 0); }, 0);
      if (!iTotal) { return empty(mOptions.empty); }
      var R = 58, C = 2 * Math.PI * R, fOffset = 0, sArcs = "", sLegend = "";
      aItems.forEach(function (o, i) {
        var sColor = o.color || SERIES[i % SERIES.length];
        var fLength = ((o.value || 0) / iTotal) * C;
        if (fLength > 0) {
          sArcs += "<circle r='" + R + "' cx='80' cy='80' fill='none' stroke='" + sColor + "' stroke-width='24' stroke-dasharray='" +
            fLength.toFixed(2) + " " + (C - fLength).toFixed(2) + "' stroke-dashoffset='" + (-fOffset).toFixed(2) + "'>" +
            "<title>" + esc(o.label) + ": " + o.value + "</title></circle>";
          fOffset += fLength;
        }
        var iPercent = Math.round(((o.value || 0) / iTotal) * 100);
        sLegend += "<div class='vdLegendItem'><span class='vdLegendDot' style='background:" + sColor + "'></span>" +
          "<span class='vdLegendLabel'>" + esc(o.label) + "</span><b>" + (o.value || 0) + "</b><span class='vdLegendPct'>" + iPercent + "%</span></div>";
      });
      return "<div class='vdChart vdDonut'>" +
        "<svg viewBox='0 0 160 160' width='160' height='160' role='img' aria-label='" + esc(mOptions.title || "Chart") + "'>" +
        "<circle r='" + R + "' cx='80' cy='80' fill='none' stroke='#edf3f9' stroke-width='24'/>" +
        "<g transform='rotate(-90 80 80)'>" + sArcs + "</g>" +
        "<text x='80' y='79' text-anchor='middle' class='vdDonutTotal'>" + iTotal + "</text>" +
        "<text x='80' y='97' text-anchor='middle' class='vdDonutLabel'>" + esc(mOptions.centerLabel || "") + "</text></svg>" +
        "<div class='vdLegend'>" + sLegend + "</div></div>";
    },

    /**
     * Horizontal bars.
     * @param {{label: string, value: number, color?: string}[]} aItems bars
     * @param {{empty?: string, color?: string}} [mOptions] texts
     * @returns {string} HTML
     */
    bars: function (aItems, mOptions) {
      mOptions = mOptions || {};
      if (!aItems.length) { return empty(mOptions.empty); }
      var iMax = Math.max.apply(null, aItems.map(function (o) { return o.value || 0; })) || 1;
      var sRows = aItems.map(function (o) {
        var iWidth = Math.max(3, Math.round(((o.value || 0) / iMax) * 100));
        return "<div class='vdBarRow'><div class='vdBarLabel' title='" + esc(o.label) + "'>" + esc(o.label) + "</div>" +
          "<div class='vdBarTrack'><div class='vdBarFill' style='width:" + iWidth + "%;background:" + (o.color || mOptions.color || COLORS.blue) + "'></div></div>" +
          "<div class='vdBarValue'>" + (o.value || 0) + "</div></div>";
      }).join("");
      return "<div class='vdChart vdBars'>" + sRows + "</div>";
    }
  };
});
