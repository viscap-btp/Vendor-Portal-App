'use strict';
/**
 * First-start data, inserted through CAP when the tables are empty.
 *
 * Deliberately NOT shipped as db/data/*.csv: on SAP HANA a CSV import owns its table, so changing or
 * removing the CSV later would delete the vendors and documents users have entered in the meantime.
 *
 *  - Document types are created once (when the table is empty).
 *  - Demo vendors and documents are created only when no vendor exists and demo data is switched on
 *    (environment variable DEMO_DATA, default "true"; set it to "false" for a productive system).
 */
const cds = require('@sap/cds');
const samplePdf = require('./sample-pdf');
const LOG = cds.log('seed');

const DOCUMENT_TYPES = [
  { code: 'GST_CERT', name: 'GST Registration Certificate', description: 'GSTIN registration certificate (Form GST REG-06)', mandatory: true, expiryRequired: false },
  { code: 'PAN_CARD', name: 'PAN Card', description: 'Copy of the company PAN card', mandatory: true, expiryRequired: false },
  { code: 'CANC_CHEQUE', name: 'Cancelled Cheque', description: 'Cancelled cheque or bank letter as bank account proof', mandatory: true, expiryRequired: false },
  { code: 'MSME_CERT', name: 'MSME / Udyam Certificate', description: 'Udyam registration certificate', mandatory: false, expiryRequired: false },
  { code: 'INC_CERT', name: 'Certificate of Incorporation', description: 'Company incorporation certificate with CIN', mandatory: false, expiryRequired: false },
  { code: 'ISO_CERT', name: 'ISO Certificate', description: 'Quality management certification', mandatory: false, expiryRequired: true },
  { code: 'NDA', name: 'Non-Disclosure Agreement', description: 'Signed NDA with validity period', mandatory: false, expiryRequired: true },
  { code: 'TDS_DECL', name: 'TDS Declaration', description: 'Yearly TDS declaration', mandatory: false, expiryRequired: true }
];

const VENDORS = [
  { vendorCode: 'V100001', name: 'Sahyadri Engineering Works', street: 'Plot 21 MIDC Bhosari', city: 'Pune', region: 'MH', postalCode: '411026', country: 'IN', gstin: '27AAECS7781L1Z4', pan: 'AAECS7781L', email: 'accounts@sahyadri-eng.example', phone: '+91 20 5550111', contactPerson: 'Meera Kulkarni', status: 'Active' },
  { vendorCode: 'V100002', name: 'Narmada Polymers Pvt. Ltd.', street: '44 GIDC Makarpura', city: 'Vadodara', region: 'GJ', postalCode: '390010', country: 'IN', gstin: '24AAFCN2290R1Z8', pan: 'AAFCN2290R', email: 'finance@narmadapolymers.example', phone: '+91 265 5550112', contactPerson: 'Hitesh Shah', status: 'Active' },
  { vendorCode: 'V100003', name: 'Coromandel Fasteners', street: '7 Ambattur Industrial Estate', city: 'Chennai', region: 'TN', postalCode: '600058', country: 'IN', gstin: '33AAKFC5512J1Z6', pan: 'AAKFC5512J', email: 'sales@coromandelfasteners.example', phone: '+91 44 5550113', contactPerson: 'Lakshmi Raman', status: 'Active' },
  { vendorCode: 'V100004', name: 'Aravali Transport Services', street: 'Transport Nagar Sector 4', city: 'Jaipur', region: 'RJ', postalCode: '302013', country: 'IN', gstin: '08AATFA9034Q1Z3', pan: 'AATFA9034Q', email: 'ops@aravalitransport.example', phone: '+91 141 5550114', contactPerson: 'Rohit Meena', status: 'Active' },
  { vendorCode: 'V100005', name: 'Brahmaputra Tea Supplies', street: 'G S Road', city: 'Guwahati', region: 'AS', postalCode: '781005', country: 'IN', gstin: '18AAGCB4477M1Z2', pan: 'AAGCB4477M', email: 'info@brahmaputratea.example', phone: '+91 361 5550115', contactPerson: 'Anjali Baruah', status: 'Inactive' }
];

const day = (offset) => new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** [vendor, type, number, issueDate, expiryDate, remarks, status, reviewRemarks, fileName] */
const documents = () => [
  ['V100001', 'GST_CERT', '27AAECS7781L1Z4', '2019-07-01', null, null, 'Approved', 'Verified on the GST portal', 'GST_Certificate.pdf'],
  ['V100001', 'PAN_CARD', 'AAECS7781L', '2012-04-10', null, null, 'Approved', null, 'PAN_Card.pdf'],
  ['V100001', 'CANC_CHEQUE', 'CHQ 004512', day(-110), null, 'HDFC Bank, Bhosari branch', 'Approved', 'Matches the bank master', 'Cancelled_Cheque.pdf'],
  ['V100001', 'ISO_CERT', 'ISO 9001:2015 / Q-88123', day(-1076), day(19), null, 'Approved', null, 'ISO_9001.pdf'],
  ['V100001', 'MSME_CERT', 'UDYAM-MH-26-0012345', '2021-09-02', null, null, 'Submitted', null, 'Udyam_Certificate.pdf'],
  ['V100002', 'GST_CERT', '24AAFCN2290R1Z8', '2018-01-15', null, null, 'Approved', null, 'GST_REG06.pdf'],
  ['V100002', 'PAN_CARD', 'AAFCN2290R', '2010-06-30', null, null, 'Submitted', null, 'PAN.pdf'],
  ['V100002', 'CANC_CHEQUE', 'CHQ 118830', day(-87), null, null, 'Rejected', 'Account number is not readable. Please upload a clear copy.', 'cheque_scan.pdf'],
  ['V100002', 'NDA', 'NDA/2024/017', day(-761), day(-31), 'Two year NDA', 'Approved', null, 'NDA_signed.pdf'],
  ['V100003', 'GST_CERT', '33AAKFC5512J1Z6', '2017-07-01', null, null, 'Approved', null, 'GST_Certificate.pdf'],
  ['V100003', 'PAN_CARD', 'AAKFC5512J', '2009-02-18', null, null, 'Approved', null, 'PAN_Card.pdf'],
  ['V100003', 'CANC_CHEQUE', null, null, null, 'Requested from the vendor last week', 'Pending', null, null],
  ['V100003', 'TDS_DECL', 'Current financial year', day(-240), day(120), null, 'Submitted', null, 'TDS_Declaration.pdf'],
  ['V100004', 'GST_CERT', '08AATFA9034Q1Z3', null, null, 'Waiting for the certificate copy', 'Pending', null, null]
];

function demoDataWanted() {
  const env = process.env.DEMO_DATA;
  if (env !== undefined) return !/^(false|0|no|off)$/i.test(env.trim());
  const cfg = cds.env.vendordocs || {};
  return cfg.demoData !== false;
}

async function seedOnce() {
  const { Vendors, DocumentTypes, VendorDocuments } = cds.entities('vendor.docs');
  await cds.tx(async () => {
    const hasType = await SELECT.one.from(DocumentTypes).columns('code');
    if (!hasType) {
      await INSERT.into(DocumentTypes).entries(DOCUMENT_TYPES.map((t) => ({ ...t, active: true })));
      LOG.info(`${DOCUMENT_TYPES.length} document types created`);
    }
    if (!demoDataWanted()) return;
    const hasVendor = await SELECT.one.from(Vendors).columns('vendorCode');
    if (hasVendor) return;
    await INSERT.into(Vendors).entries(VENDORS.map((v) => ({ ...v, source: 'Manual' })));
    const reviewedAt = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
    const rows = documents().map(([vendor, type, number, issueDate, expiryDate, remarks, status, reviewRemarks, fileName]) => {
      const reviewed = status === 'Approved' || status === 'Rejected';
      return {
        ID: cds.utils.uuid(),
        vendor_vendorCode: vendor,
        docType_code: type,
        documentNumber: number,
        issueDate,
        expiryDate,
        remarks,
        status,
        reviewedBy: reviewed ? 'demo.reviewer' : null,
        reviewedAt: reviewed ? reviewedAt : null,
        reviewRemarks,
        fileName,
        mimeType: fileName ? 'application/pdf' : null,
        fileSize: fileName ? samplePdf.length : null,
        content: fileName ? samplePdf : null
      };
    });
    for (const row of rows) await INSERT.into(VendorDocuments).entries(row);
    LOG.info(`Demo data created: ${VENDORS.length} vendors, ${rows.length} documents`);
  });
}

/** Tries now and, if the database is not ready yet (first deployment), a few more times in the background. */
async function seed(attempt = 1) {
  try {
    await seedOnce();
  } catch (e) {
    if (attempt >= 10) return LOG.error('First-start data could not be created:', e.message);
    LOG.warn(`First-start data not created yet (attempt ${attempt}): ${e.message}`);
    setTimeout(() => seed(attempt + 1), 30000).unref();
  }
}

module.exports = { seed };
