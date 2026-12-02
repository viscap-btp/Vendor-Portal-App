'use strict';
/**
 * Custom bootstrap.
 *
 * The UI calls the backend with app-relative URLs (odata/v4/vendor/...). That is what makes the same build work
 *   - in the HTML5 Application Repository behind the approuter:  /vendordocs/odata/...  -> destination srv-api
 *   - locally, where CAP serves the app from app/vendordocs/webapp: /vendordocs/webapp/odata/... -> /odata/...
 * The second mapping is done here.
 */
const cds = require('@sap/cds');
const { seed } = require('./lib/seed');

const LOCAL_APP = '/vendordocs/webapp';
const production = process.env.NODE_ENV === 'production';

cds.on('bootstrap', (app) => {
  app.use((req, res, next) => {
    if (req.url.startsWith(LOCAL_APP + '/odata/')) req.url = req.url.slice(LOCAL_APP.length);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.get('/health', (_req, res) => res.json({ status: 'UP', time: new Date().toISOString() }));
  if (!production) app.get('/', (_req, res) => res.redirect(LOCAL_APP + '/index.html'));
});

// document types (and demo vendors, see srv/lib/seed.js) on the first start
cds.once('served', () => seed());

module.exports = cds.server;
