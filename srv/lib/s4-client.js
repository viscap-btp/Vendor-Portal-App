'use strict';
/**
 * Reads suppliers from SAP S/4HANA Cloud through the released API_BUSINESS_PARTNER (OData V2,
 * communication scenario SAP_COM_0008).
 *
 *  - On SAP BTP (production profile) the call goes through the destination named in package.json
 *    (cds.requires.S4_BUSINESS_PARTNER.[production].credentials.destination).
 *  - Locally, without a URL configured, bundled demo suppliers are returned so the feature can be tried.
 *    To call a real system locally, put url / username / password into .cdsrc-private.json (see README).
 */
const cds = require('@sap/cds');
const LOG = cds.log('s4');

const SERVICE = 'S4_BUSINESS_PARTNER';

function config() {
  const req = (cds.env.requires && cds.env.requires[SERVICE]) || {};
  return req.credentials || {};
}

/** 'url' = direct URL configured, 'destination' = BTP destination, 'mock' = bundled demo data */
function mode() {
  const c = config();
  if (c.url) return 'url';
  if (c.destination) return 'destination';
  return 'mock';
}

function destinationName() {
  return config().destination || '';
}

function rows(res) {
  if (Array.isArray(res)) return res;
  if (res && res.d && Array.isArray(res.d.results)) return res.d.results;
  if (res && Array.isArray(res.results)) return res.results;
  if (res && Array.isArray(res.value)) return res.value;
  if (res && res.d && typeof res.d === 'object') return [res.d];
  return res && typeof res === 'object' ? [res] : [];
}

const quote = (s) => String(s).replace(/'/g, "''");
const clean = (v, max) => {
  const s = v === undefined || v === null ? '' : String(v).trim();
  return s ? s.slice(0, max) : null;
};

function mapSupplier(s) {
  return {
    vendorCode: clean(s.Supplier, 10),
    name: clean(s.SupplierName || s.SupplierFullName || s.Supplier, 160),
    gstin: clean(s.TaxNumber3, 20),
    pan: clean(s.BusinessPartnerPanNumber, 15),
    status: s.DeletionIndicator === true || s.DeletionIndicator === 'X' ? 'Inactive' : 'Active'
  };
}

function first(nav) {
  const list = nav && (Array.isArray(nav) ? nav : nav.results);
  return list && list.length ? list[0] : null;
}

/** Address, e-mail and phone are optional extras: a failure here never stops the sync */
async function addAddress(s4, vendor) {
  try {
    const filter = encodeURIComponent(`BusinessPartner eq '${quote(vendor.vendorCode)}'`);
    const res = await s4.send({
      method: 'GET',
      path: `/A_BusinessPartnerAddress?$filter=${filter}&$top=1&$expand=to_EmailAddress,to_PhoneNumber,to_MobilePhoneNumber&$format=json`
    });
    const a = rows(res)[0];
    if (!a) return;
    vendor.street = clean([a.StreetName, a.HouseNumber].filter(Boolean).join(' '), 120);
    vendor.city = clean(a.CityName, 60);
    vendor.region = clean(a.Region, 40);
    vendor.postalCode = clean(a.PostalCode, 10);
    vendor.country = clean(a.Country, 3);
    const mail = first(a.to_EmailAddress);
    const mobile = first(a.to_MobilePhoneNumber);
    const phone = first(a.to_PhoneNumber);
    if (mail) vendor.email = clean(mail.EmailAddress, 241);
    if (mobile || phone) vendor.phone = clean((mobile || phone).PhoneNumber, 30);
  } catch (e) {
    LOG.warn(`Address of supplier ${vendor.vendorCode} not read:`, e.message);
  }
}

function mockSuppliers(search, max) {
  const all = require('./mock-suppliers.json');
  const term = String(search || '').toLowerCase();
  return all
    .filter((v) => !term || v.name.toLowerCase().includes(term) || v.vendorCode.toLowerCase() === term)
    .slice(0, max)
    .map((v) => ({ ...v }));
}

/**
 * @returns {Promise<{source: string, suppliers: object[]}>}
 */
async function fetchSuppliers({ search, max }) {
  const source = mode();
  if (source === 'mock') return { source, suppliers: mockSuppliers(search, max) };

  const s4 = await cds.connect.to(SERVICE);
  const suppliers = [];
  const pageSize = 100;
  const term = String(search || '').trim();
  const filter = term ? `&$filter=${encodeURIComponent(`substringof('${quote(term)}',SupplierName) or Supplier eq '${quote(term)}'`)}` : '';

  for (let skip = 0; suppliers.length < max; skip += pageSize) {
    const top = Math.min(pageSize, max - suppliers.length);
    const res = await s4.send({
      method: 'GET',
      path: `/A_Supplier?$top=${top}&$skip=${skip}&$orderby=Supplier${filter}&$format=json`
    });
    const page = rows(res);
    page.forEach((s) => {
      const v = mapSupplier(s);
      if (v.vendorCode) suppliers.push(v);
    });
    if (page.length < top) break;
  }

  // address details, a few suppliers at a time
  for (let i = 0; i < suppliers.length; i += 5) {
    await Promise.all(suppliers.slice(i, i + 5).map((v) => addAddress(s4, v)));
  }
  return { source, suppliers };
}

module.exports = { fetchSuppliers, mode, destinationName };
