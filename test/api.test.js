'use strict';
/**
 * End-to-end API test: starts the CAP server on a free port and exercises every operation the UI uses.
 *   npm test
 */
const { spawn } = require('child_process');
const path = require('path');

const PORT = process.env.TEST_PORT || 4055;
const BASE = `http://localhost:${PORT}/odata/v4/vendor`;
const auth = (u) => 'Basic ' + Buffer.from(`${u}:${u}`).toString('base64');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

let passed = 0;
const failures = [];
function check(name, ok, info) {
  if (ok) {
    passed++;
    console.log('  ok   ' + name);
  } else {
    failures.push(name);
    console.log('  FAIL ' + name + (info !== undefined ? '  -> ' + JSON.stringify(info) : ''));
  }
}

async function call(method, url, body, user = 'admin') {
  const res = await fetch(BASE + url, {
    method,
    headers: { Authorization: auth(user), Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (e) {
    /* not JSON */
  }
  return { status: res.status, json, text, headers: res.headers };
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://localhost:${PORT}/health`);
      if (r.ok) return;
    } catch (e) {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Server did not start');
}

async function run() {
  let r;

  console.log('\nUser and settings');
  r = await call('GET', '/me()');
  check('me() returns the admin user', r.status === 200 && r.json.id === 'admin' && r.json.isAdmin === true, r.json);
  r = await call('GET', '/me()', undefined, 'viewer');
  check('viewer is not admin', r.status === 200 && r.json.isAdmin === false, r.json);
  r = await fetch(BASE + '/Vendors');
  check('request without login is rejected (401)', r.status === 401, r.status);

  console.log('\nDocument types: create, read, update, delete');
  r = await call('POST', '/DocumentTypes', { code: 'test_type', name: 'Test Type', mandatory: false, expiryRequired: true });
  check('create document type', r.status === 201 && r.json.code === 'TEST_TYPE', r.json);
  r = await call('POST', '/DocumentTypes', { code: 'TEST_TYPE', name: 'Again' });
  check('duplicate code is rejected (409)', r.status === 409, r.status);
  r = await call('POST', '/DocumentTypes', { code: 'NO_NAME', name: ' ' });
  check('empty name is rejected (400)', r.status === 400, r.status);
  r = await call('PATCH', "/DocumentTypes('TEST_TYPE')", { name: 'Test Type Renamed', description: 'changed' });
  check('update document type', r.status === 200 && r.json.name === 'Test Type Renamed', r.json);
  r = await call('GET', "/DocumentTypes?$filter=code eq 'TEST_TYPE'");
  check('read document type', r.status === 200 && r.json.value.length === 1 && r.json.value[0].description === 'changed', r.json);

  console.log('\nVendors: create, read, update, delete');
  r = await call('POST', '/Vendors', { vendorCode: 't900001', name: 'Test Vendor One', city: 'Surat', gstin: '24aabct1234c1z5', pan: 'aabct1234c', email: 'a@b.example' });
  check('create vendor (code and tax numbers upper-cased)', r.status === 201 && r.json.vendorCode === 'T900001' && r.json.gstin === '24AABCT1234C1Z5' && r.json.source === 'Manual', r.json);
  r = await call('POST', '/Vendors', { vendorCode: 'T900001', name: 'Dup' });
  check('duplicate vendor is rejected (409)', r.status === 409, r.status);
  r = await call('POST', '/Vendors', { vendorCode: 'T900002', name: 'Bad GST', gstin: '123' });
  check('invalid GSTIN is rejected (400)', r.status === 400, r.status);
  r = await call('POST', '/Vendors', { vendorCode: 'T900003', name: 'Bad Mail', email: 'nomail' });
  check('invalid e-mail is rejected (400)', r.status === 400, r.status);
  r = await call('PATCH', "/Vendors('T900001')", { city: 'Rajkot', status: 'Inactive', gstin: '' });
  check('update vendor', r.status === 200 && r.json.city === 'Rajkot' && r.json.status === 'Inactive' && r.json.gstin === null, r.json);
  r = await call('PATCH', "/Vendors('T900001')", { status: 'Active', source: 'S4' });
  check('source cannot be changed by the client', r.status === 200 && r.json.source === 'Manual' && r.json.status === 'Active', r.json);
  r = await call('GET', "/Vendors?$filter=contains(tolower(name),'test vendor')&$count=true&$orderby=name");
  check('search vendors', r.status === 200 && r.json['@odata.count'] === 1 && r.json.value[0].mandatoryTotal === 3, r.json);
  r = await call('POST', '/Vendors', { vendorCode: 'T900009', name: 'Viewer Try' }, 'viewer');
  check('viewer cannot create (403)', r.status === 403, r.status);

  console.log('\nVendor documents: create, upload, review, update, delete');
  r = await call('POST', '/VendorDocuments', { vendor_vendorCode: 'T900001', docType_code: 'TEST_TYPE', documentNumber: 'X-1' });
  check('expiry date required for this type (400)', r.status === 400, r.status);
  r = await call('POST', '/VendorDocuments', { vendor_vendorCode: 'T900001', docType_code: 'TEST_TYPE', issueDate: '2026-05-01', expiryDate: '2026-01-01' });
  check('expiry before issue date is rejected (400)', r.status === 400, r.status);
  r = await call('POST', '/VendorDocuments', { vendor_vendorCode: 'NOPE', docType_code: 'GST_CERT' });
  check('unknown vendor is rejected (404)', r.status === 404, r.status);
  r = await call('POST', '/VendorDocuments', { vendor_vendorCode: 'T900001', docType_code: 'GST_CERT', documentNumber: 'GST-001', remarks: 'first', status: 'Approved' });
  check('create document (starts as Pending, status not settable)', r.status === 201 && r.json.status === 'Pending' && r.json.vendorName === 'Test Vendor One' && r.json.docTypeName === 'GST Registration Certificate', r.json);
  const docId = r.json.ID;

  r = await call('POST', `/VendorDocuments(${docId})/VendorDocService.approveDocument`, { remarks: '' });
  check('cannot approve without a file (400)', r.status === 400, r.status);
  r = await call('POST', '/uploadFile', { documentId: docId, fileName: 'virus.exe', contentBase64: PDF.toString('base64') });
  check('disallowed extension is rejected (415)', r.status === 415, r.status);
  r = await call('POST', '/uploadFile', { documentId: docId, fileName: 'fake.pdf', contentBase64: PNG.toString('base64') });
  check('content not matching extension is rejected (415)', r.status === 415, r.status);
  r = await call('POST', '/uploadFile', { documentId: docId, fileName: 'gst.pdf', contentBase64: PDF.toString('base64') }, 'viewer');
  check('viewer cannot upload (403)', r.status === 403, r.status);
  r = await call('POST', '/uploadFile', { documentId: docId, fileName: 'gst certificate.pdf', contentBase64: PDF.toString('base64') });
  check('upload file', r.status === 200 && r.json.status === 'Submitted' && r.json.fileName === 'gst certificate.pdf' && r.json.fileSize === PDF.length && r.json.mimeType === 'application/pdf' && !('content' in r.json), r.json);

  let res = await fetch(`${BASE}/VendorDocuments(${docId})/content`, { headers: { Authorization: auth('viewer') } });
  let buf = Buffer.from(await res.arrayBuffer());
  check('download file (viewer) returns the same bytes', res.status === 200 && buf.equals(PDF) && /pdf/.test(res.headers.get('content-type') || ''), { status: res.status, type: res.headers.get('content-type'), len: buf.length });
  check('download carries the file name', /gst/.test(res.headers.get('content-disposition') || ''), res.headers.get('content-disposition'));

  res = await fetch(`${BASE}/VendorDocuments(${docId})/content`, { method: 'PUT', headers: { Authorization: auth('admin'), 'Content-Type': 'application/pdf' }, body: Buffer.from('%PDF-evil') });
  r = await call('GET', `/VendorDocuments(${docId})`);
  res = await fetch(`${BASE}/VendorDocuments(${docId})/content`, { headers: { Authorization: auth('admin') } });
  buf = Buffer.from(await res.arrayBuffer());
  check('file cannot be replaced without validation (direct PUT ignored)', buf.equals(PDF) && r.json.fileSize === PDF.length, { len: buf.length });

  r = await call('POST', `/VendorDocuments(${docId})/VendorDocService.rejectDocument`, { remarks: ' ' });
  check('reject needs a reason (400)', r.status === 400, r.status);
  r = await call('POST', `/VendorDocuments(${docId})/VendorDocService.rejectDocument`, { remarks: 'Not readable' });
  check('reject document', r.status === 200 && r.json.status === 'Rejected' && r.json.reviewRemarks === 'Not readable' && r.json.reviewedBy === 'admin', r.json);
  r = await call('POST', `/VendorDocuments(${docId})/VendorDocService.approveDocument`, {}, 'viewer');
  check('viewer cannot approve (403)', r.status === 403, r.status);
  r = await call('POST', '/uploadFile', { documentId: docId, fileName: 'gst.png', contentBase64: PNG.toString('base64') });
  check('replace file (back to Submitted)', r.status === 200 && r.json.status === 'Submitted' && r.json.mimeType === 'image/png' && r.json.reviewRemarks === null, r.json);
  r = await call('POST', `/VendorDocuments(${docId})/VendorDocService.approveDocument`, { remarks: 'OK' });
  check('approve document', r.status === 200 && r.json.status === 'Approved' && r.json.reviewedBy === 'admin', r.json);

  r = await call('GET', "/Vendors('T900001')");
  check('vendor compliance counts the approved mandatory document', r.status === 200 && r.json.documentCount === 1 && r.json.mandatoryDone === 1 && r.json.mandatoryTotal === 3, r.json);

  r = await call('PATCH', `/VendorDocuments(${docId})`, { documentNumber: 'GST-002', expiryDate: '2020-01-01' });
  check('update document (goes back for review)', r.status === 200 && r.json.documentNumber === 'GST-002' && r.json.status === 'Submitted', r.json);
  r = await call('GET', `/VendorDocuments?$filter=vendor_vendorCode eq 'T900001'&$orderby=createdAt desc`);
  check('read documents of a vendor with expiry flags', r.status === 200 && r.json.value.length === 1 && r.json.value[0].expired === true && r.json.value[0].daysToExpiry < 0, r.json);
  r = await call('GET', `/VendorDocuments?$filter=expiryDate lt ${new Date().toISOString().slice(0, 10)}&$count=true`);
  check('filter expired documents', r.status === 200 && r.json['@odata.count'] >= 1, r.json);
  r = await call('PATCH', `/VendorDocuments(${docId})`, { vendor_vendorCode: 'V100001' });
  check('vendor of a document cannot be changed (400)', r.status === 400, r.status);
  r = await call('DELETE', "/DocumentTypes('GST_CERT')");
  check('document type in use cannot be deleted (409)', r.status === 409, r.status);

  console.log('\nDashboard');
  r = await call('GET', '/dashboard()');
  const dash = r.status === 200 ? JSON.parse(r.json.value) : {};
  check('dashboard figures', dash.vendors && dash.vendors.total >= 6 && dash.documents.total >= 1 && dash.documents.expired >= 1 && Array.isArray(dash.missing) && dash.expiring.length >= 1, dash);

  console.log('\nS/4HANA sync (demo data locally)');
  r = await call('POST', '/syncVendorsFromS4', { search: '', maxRecords: 3 });
  check('sync creates vendors', r.status === 200 && r.json.fetched === 3 && r.json.created === 3 && r.json.source === 'mock', r.json);
  r = await call('POST', '/syncVendorsFromS4', { search: '', maxRecords: 3 });
  check('second sync updates instead of duplicating', r.status === 200 && r.json.created === 0 && r.json.updated === 3, r.json);
  r = await call('GET', "/Vendors?$filter=source eq 'S4'&$count=true");
  check('synced vendors are marked as S4', r.status === 200 && r.json['@odata.count'] === 3 && !!r.json.value[0].lastSyncedAt, r.json);
  r = await call('POST', '/syncVendorsFromS4', {}, 'viewer');
  check('viewer cannot sync (403)', r.status === 403, r.status);

  console.log('\nDeletes');
  r = await call('DELETE', `/VendorDocuments(${docId})`, undefined, 'viewer');
  check('viewer cannot delete (403)', r.status === 403, r.status);
  r = await call('POST', '/VendorDocuments', { vendor_vendorCode: 'T900001', docType_code: 'PAN_CARD' });
  const doc2 = r.json.ID;
  r = await call('DELETE', `/VendorDocuments(${doc2})`);
  check('delete document', r.status === 204, r.status);
  r = await call('GET', `/VendorDocuments(${doc2})`);
  check('deleted document is gone (404)', r.status === 404, r.status);
  r = await call('DELETE', "/Vendors('T900001')");
  check('delete vendor', r.status === 204, r.status);
  r = await call('GET', `/VendorDocuments(${docId})`);
  check('documents of the deleted vendor are removed too', r.status === 404, r.status);
  r = await call('DELETE', "/DocumentTypes('TEST_TYPE')");
  check('delete document type', r.status === 204, r.status);
}

(async () => {
  const root = path.join(__dirname, '..');
  const server = spawn(process.execPath, [require.resolve('@sap/cds/bin/serve.js', { paths: [root] })], {
    cwd: root,
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  try {
    await waitForServer();
    await run();
  } catch (e) {
    failures.push('test run crashed: ' + e.message);
    console.error(e);
    console.error(log.slice(-3000));
  } finally {
    server.kill();
  }
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
})();
