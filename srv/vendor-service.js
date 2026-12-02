'use strict';
const cds = require('@sap/cds');
const files = require('./lib/files');
const s4 = require('./lib/s4-client');

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = 24 * 60 * 60 * 1000;

const today = () => new Date().toISOString().slice(0, 10);
const asArray = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? [x] : []);
const daysUntil = (date) => Math.round((Date.parse(date) - Date.parse(today())) / DAY);

class VendorDocService extends cds.ApplicationService {
  async init() {
    const { Vendors, DocumentTypes, VendorDocuments } = cds.entities('vendor.docs');

    // ------------------------------------------------------------------ vendors

    this.before(['CREATE', 'UPDATE'], 'Vendors', async (req) => {
      const d = req.data;
      if (req.event === 'CREATE') {
        d.vendorCode = String(d.vendorCode || '').trim().toUpperCase();
        if (!/^[A-Z0-9_-]{1,10}$/.test(d.vendorCode)) return req.reject(400, 'Vendor code is required (letters, digits, - or _, up to 10 characters)');
        const exists = await SELECT.one.from(Vendors).columns('vendorCode').where({ vendorCode: d.vendorCode });
        if (exists) return req.reject(409, `Vendor ${d.vendorCode} already exists`);
      }
      if ('name' in d || req.event === 'CREATE') {
        d.name = String(d.name || '').trim();
        if (!d.name) return req.reject(400, 'Vendor name is required');
      }
      for (const f of ['gstin', 'pan']) if (typeof d[f] === 'string') d[f] = d[f].trim().toUpperCase() || null;
      if (typeof d.email === 'string') d.email = d.email.trim() || null;
      if (d.gstin && !GSTIN.test(d.gstin)) return req.reject(400, 'GSTIN is not valid (15 characters, e.g. 24AABCS1429B1Z5)');
      if (d.pan && !PAN.test(d.pan)) return req.reject(400, 'PAN is not valid (10 characters, e.g. AABCS1429B)');
      if (d.email && !EMAIL.test(d.email)) return req.reject(400, 'E-mail address is not valid');
      if (d.status && !['Active', 'Inactive'].includes(d.status)) return req.reject(400, 'Status must be Active or Inactive');
    });

    // documentCount / mandatoryDone / mandatoryTotal for the vendor list
    this.after('READ', 'Vendors', async (result) => {
      const list = asArray(result).filter((v) => v && v.vendorCode);
      if (!list.length) return;
      const mandatory = await SELECT.from(DocumentTypes).columns('code').where({ mandatory: true, active: true });
      const mandatoryCodes = new Set(mandatory.map((t) => t.code));
      const docs = await SELECT.from(VendorDocuments)
        .columns('vendor_vendorCode', 'docType_code', 'status', 'expiryDate')
        .where({ vendor_vendorCode: { in: list.map((v) => v.vendorCode) } });
      const now = today();
      const byVendor = new Map();
      for (const doc of docs) {
        const e = byVendor.get(doc.vendor_vendorCode) || { count: 0, done: new Set() };
        e.count++;
        const valid = doc.status === 'Approved' && (!doc.expiryDate || doc.expiryDate >= now);
        if (valid && mandatoryCodes.has(doc.docType_code)) e.done.add(doc.docType_code);
        byVendor.set(doc.vendor_vendorCode, e);
      }
      for (const v of list) {
        const e = byVendor.get(v.vendorCode);
        v.documentCount = e ? e.count : 0;
        v.mandatoryDone = e ? e.done.size : 0;
        v.mandatoryTotal = mandatoryCodes.size;
      }
    });

    // ------------------------------------------------------------------ document types

    this.before(['CREATE', 'UPDATE'], 'DocumentTypes', async (req) => {
      const d = req.data;
      if (req.event === 'CREATE') {
        d.code = String(d.code || '').trim().toUpperCase();
        if (!/^[A-Z0-9_-]{1,20}$/.test(d.code)) return req.reject(400, 'Code is required (letters, digits, - or _, up to 20 characters)');
        const exists = await SELECT.one.from(DocumentTypes).columns('code').where({ code: d.code });
        if (exists) return req.reject(409, `Document type ${d.code} already exists`);
      }
      if ('name' in d || req.event === 'CREATE') {
        d.name = String(d.name || '').trim();
        if (!d.name) return req.reject(400, 'Name is required');
      }
    });

    this.before('DELETE', 'DocumentTypes', async (req) => {
      const used = await SELECT.one.from(VendorDocuments).columns('ID').where({ docType_code: req.data.code });
      if (used) return req.reject(409, 'This document type is used by vendor documents. Set it to inactive instead.');
    });

    // ------------------------------------------------------------------ vendor documents

    this.before('CREATE', 'VendorDocuments', async (req) => {
      const d = req.data;
      if (!d.vendor_vendorCode) return req.reject(400, 'Vendor is required');
      if (!d.docType_code) return req.reject(400, 'Document type is required');
      const vendor = await SELECT.one.from(Vendors).columns('vendorCode').where({ vendorCode: d.vendor_vendorCode });
      if (!vendor) return req.reject(404, `Vendor ${d.vendor_vendorCode} not found`);
      const type = await SELECT.one.from(DocumentTypes).where({ code: d.docType_code });
      if (!type) return req.reject(404, `Document type ${d.docType_code} not found`);
      if (!type.active) return req.reject(400, `Document type ${type.name} is inactive`);
      const problem = checkDates(d.issueDate, d.expiryDate, type);
      if (problem) return req.reject(400, problem);
    });

    this.before('UPDATE', 'VendorDocuments', async (req) => {
      const d = req.data;
      const old = await SELECT.one
        .from(VendorDocuments)
        .columns('ID', 'docType_code', 'issueDate', 'expiryDate', 'status', 'fileName')
        .where({ ID: d.ID });
      if (!old) return req.reject(404, 'Document not found');
      if ('vendor_vendorCode' in d) return req.reject(400, 'The vendor of a document cannot be changed');
      const typeCode = d.docType_code || old.docType_code;
      const type = await SELECT.one.from(DocumentTypes).where({ code: typeCode });
      if (!type) return req.reject(404, `Document type ${typeCode} not found`);
      const issue = 'issueDate' in d ? d.issueDate : old.issueDate;
      const expiry = 'expiryDate' in d ? d.expiryDate : old.expiryDate;
      const problem = checkDates(issue, expiry, type);
      if (problem) return req.reject(400, problem);
      // changing a reviewed document sends it back for review
      if (old.fileName && (old.status === 'Approved' || old.status === 'Rejected')) {
        await UPDATE(VendorDocuments, d.ID).with({ status: 'Submitted', reviewedBy: null, reviewedAt: null, reviewRemarks: null });
      }
    });

    this.after('READ', 'VendorDocuments', (result) => {
      for (const doc of asArray(result)) {
        if (!doc || !('expiryDate' in doc)) continue;
        doc.daysToExpiry = doc.expiryDate ? daysUntil(doc.expiryDate) : null;
        doc.expired = doc.expiryDate ? doc.daysToExpiry < 0 : false;
      }
    });

    const readDocument = (ID) => this.run(SELECT.one.from(this.entities.VendorDocuments).where({ ID }));

    this.on('uploadFile', async (req) => {
      const { documentId, fileName, contentBase64 } = req.data;
      if (!documentId) return req.reject(400, 'documentId is required');
      const doc = await SELECT.one.from(VendorDocuments).columns('ID').where({ ID: documentId });
      if (!doc) return req.reject(404, 'Document not found');
      const file = files.validateUpload(fileName, contentBase64);
      if (file.error) return req.reject(file.error.code, file.error.message);
      await UPDATE(VendorDocuments, documentId).with({
        fileName: file.fileName,
        mimeType: file.mimeType,
        fileSize: file.buffer.length,
        content: file.buffer,
        status: 'Submitted',
        reviewedBy: null,
        reviewedAt: null,
        reviewRemarks: null
      });
      return readDocument(documentId);
    });

    const review = (status) => async (req) => {
      const ID = req.params[0] && (req.params[0].ID || req.params[0]);
      const remarks = String(req.data.remarks || '').trim();
      const doc = await SELECT.one.from(VendorDocuments).columns('ID', 'fileName').where({ ID });
      if (!doc) return req.reject(404, 'Document not found');
      if (!doc.fileName) return req.reject(400, 'Upload the file before reviewing this document');
      if (status === 'Rejected' && !remarks) return req.reject(400, 'Please enter a reason for the rejection');
      await UPDATE(VendorDocuments, ID).with({
        status,
        reviewedBy: req.user.id,
        reviewedAt: new Date().toISOString(),
        reviewRemarks: remarks || null
      });
      return readDocument(ID);
    };
    this.on('approveDocument', 'VendorDocuments', review('Approved'));
    this.on('rejectDocument', 'VendorDocuments', review('Rejected'));

    // ------------------------------------------------------------------ S/4HANA sync

    this.on('syncVendorsFromS4', async (req) => {
      const max = Math.min(Math.max(parseInt(req.data.maxRecords, 10) || 100, 1), 500);
      const search = String(req.data.search || '').trim();
      let data;
      try {
        data = await s4.fetchSuppliers({ search, max });
      } catch (e) {
        cds.log('s4').error('Supplier read failed:', e);
        const status = e.reason && e.reason.response && e.reason.response.status;
        const via = s4.mode() === 'destination' ? ` through destination "${s4.destinationName()}"` : '';
        return req.reject(502, `SAP S/4HANA could not be read${via}${status ? ` (HTTP ${status})` : ''}: ${e.message}`);
      }
      let created = 0;
      let updated = 0;
      const now = new Date().toISOString();
      for (const v of data.suppliers) {
        const existing = await SELECT.one.from(Vendors).columns('vendorCode').where({ vendorCode: v.vendorCode });
        // only overwrite fields S/4 actually delivered
        const values = Object.fromEntries(Object.entries(v).filter(([k, val]) => k !== 'vendorCode' && val !== null && val !== undefined));
        if (existing) {
          await UPDATE(Vendors, v.vendorCode).with({ ...values, source: 'S4', lastSyncedAt: now });
          updated++;
        } else {
          await INSERT.into(Vendors).entries({ vendorCode: v.vendorCode, ...values, source: 'S4', lastSyncedAt: now });
          created++;
        }
      }
      const where = data.source === 'mock' ? 'demo data (no S/4HANA connection configured)' : 'SAP S/4HANA';
      return {
        source: data.source,
        fetched: data.suppliers.length,
        created,
        updated,
        message: `${data.suppliers.length} supplier(s) read from ${where}: ${created} created, ${updated} updated.`
      };
    });

    // ------------------------------------------------------------------ dashboard

    this.on('dashboard', async () => {
      const cfg = files.settings();
      const now = today();
      const [vendors, types, docs] = await Promise.all([
        SELECT.from(Vendors).columns('vendorCode', 'name', 'status'),
        SELECT.from(DocumentTypes).columns('code', 'name', 'mandatory', 'active'),
        SELECT.from(VendorDocuments).columns('ID', 'vendor_vendorCode', 'docType_code', 'status', 'expiryDate', 'fileName')
      ]);
      const typeName = new Map(types.map((t) => [t.code, t.name]));
      const vendorName = new Map(vendors.map((v) => [v.vendorCode, v.name]));
      const mandatory = types.filter((t) => t.mandatory && t.active);

      const byStatus = { Pending: 0, Submitted: 0, Approved: 0, Rejected: 0 };
      const byType = new Map();
      const done = new Map(); // vendorCode -> Set of valid approved type codes
      const expiring = [];
      let expired = 0;
      for (const d of docs) {
        byStatus[d.status] = (byStatus[d.status] || 0) + 1;
        byType.set(d.docType_code, (byType.get(d.docType_code) || 0) + 1);
        const days = d.expiryDate ? daysUntil(d.expiryDate) : null;
        if (days !== null && days < 0) expired++;
        if (days !== null && days <= cfg.expiryWarningDays) {
          expiring.push({
            ID: d.ID,
            vendorCode: d.vendor_vendorCode,
            vendorName: vendorName.get(d.vendor_vendorCode) || d.vendor_vendorCode,
            docTypeName: typeName.get(d.docType_code) || d.docType_code,
            expiryDate: d.expiryDate,
            days
          });
        }
        if (d.status === 'Approved' && (!d.expiryDate || d.expiryDate >= now)) {
          if (!done.has(d.vendor_vendorCode)) done.set(d.vendor_vendorCode, new Set());
          done.get(d.vendor_vendorCode).add(d.docType_code);
        }
      }

      const active = vendors.filter((v) => v.status === 'Active');
      const compliance = { complete: 0, partial: 0, none: 0 };
      const missing = [];
      for (const v of active) {
        const have = done.get(v.vendorCode) || new Set();
        const lacking = mandatory.filter((t) => !have.has(t.code));
        if (!lacking.length) compliance.complete++;
        else if (lacking.length === mandatory.length) compliance.none++;
        else compliance.partial++;
        if (lacking.length) missing.push({ vendorCode: v.vendorCode, vendorName: v.name, count: lacking.length, missing: lacking.map((t) => t.name).join(', ') });
      }
      missing.sort((a, b) => b.count - a.count || a.vendorName.localeCompare(b.vendorName));
      expiring.sort((a, b) => a.days - b.days);

      return JSON.stringify({
        vendors: { total: vendors.length, active: active.length, ...compliance },
        mandatoryTypes: mandatory.length,
        documents: {
          total: docs.length,
          pendingReview: byStatus.Submitted,
          expired,
          expiringSoon: expiring.filter((e) => e.days >= 0).length,
          byStatus: Object.entries(byStatus).map(([status, count]) => ({ status, count })),
          byType: [...byType.entries()].map(([code, count]) => ({ code, name: typeName.get(code) || code, count })).sort((a, b) => b.count - a.count)
        },
        expiryWarningDays: cfg.expiryWarningDays,
        expiring: expiring.slice(0, 10),
        missing: missing.slice(0, 10)
      });
    });

    // ------------------------------------------------------------------ user / settings

    this.on('me', (req) => {
      const cfg = files.settings();
      return {
        id: req.user.id,
        isAdmin: req.user.is('Admin'),
        s4Mode: s4.mode(),
        s4Destination: s4.destinationName(),
        maxFileSizeMB: cfg.maxFileSizeMB,
        expiryWarningDays: cfg.expiryWarningDays,
        allowedExtensions: cfg.allowedExtensions.join(',')
      };
    });

    return super.init();
  }
}

function checkDates(issueDate, expiryDate, type) {
  if (type.expiryRequired && !expiryDate) return `An expiry date is required for ${type.name}`;
  if (issueDate && expiryDate && expiryDate < issueDate) return 'The expiry date cannot be before the issue date';
  return null;
}

module.exports = { VendorDocService };
