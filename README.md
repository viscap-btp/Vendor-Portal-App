# Vendor Document Collection

Collect, store and review the documents of your vendors (GST certificate, PAN card, cancelled cheque, ISO certificate, NDA ...).

* **Backend:** SAP CAP (Node.js), OData V4, SAP HANA Cloud on BTP / SQLite locally
* **Frontend:** SAPUI5 / Fiori app, deployed to the **HTML5 Application Repository**
* **Integration:** vendors can be imported from SAP S/4HANA Cloud through a BTP destination (`API_BUSINESS_PARTNER`, SAP_COM_0008)

## What the app does

| Screen | Create | Read | Update | Delete | Extra |
|---|---|---|---|---|---|
| **Dashboard** | | figures and charts | | | completeness, documents waiting for review, expiring and expired documents |
| **Vendors** | Add Vendor | list, search, filter | Edit | Delete (with all documents) | Import from S/4HANA |
| **Vendor detail** | Add Document | vendor data, checklist of required documents | Edit vendor, edit document, replace file | Delete document | view / download file, approve, reject |
| **Documents** | Add Document | all documents, search, filter by status and type | Edit, replace file | Delete | view / download, approve, reject |
| **Document Types** | Add | list | Edit (mandatory, expiry required, active) | Delete (only when unused) | |

Rules built in:

* A document starts as **File pending**, becomes **Waiting for review** when a file is stored, then **Approved** or **Rejected** (a reason is required).
* Changing an approved or rejected document, or replacing its file, sends it back for review.
* A vendor is **complete** when every active mandatory document type has an approved, non-expired document.
* Files are checked on the server: allowed type, size limit and real content (a renamed `.exe` is refused).

Roles:

| Role collection (BTP) | Local user / password | Can do |
|---|---|---|
| `VendorDocs_Administrator` | `admin` / `admin` | everything |
| `VendorDocs_Viewer` | `viewer` / `viewer` | display, view and download files |

## Project structure

```
db/schema.cds                 data model (Vendors, DocumentTypes, VendorDocuments)
srv/vendor-service.cds / .js  OData V4 service, validations, upload, review, dashboard
srv/lib/s4-client.js          supplier import from S/4HANA (destination)
srv/lib/seed.js               document types + demo data on the first start
srv/server.js                 local URL mapping, health check
app/vendordocs/webapp         SAPUI5 app (views, controllers, fragments)
approuter/                    standalone approuter (login, routing)
mta.yaml, xs-security.json    BTP deployment
destinations/                 destination to import into the BTP cockpit
test/api.test.js              API test of every operation
```

## Run locally

Needs Node.js 22.12 or newer.

```bash
npm install
npm run watch
```

Open <http://localhost:4004> and sign in with `admin` / `admin`.
The local database is in memory: it is filled with 8 document types and demo vendors on every start, and your test entries are gone after a restart.

```bash
npm test          # starts the server and checks every create / read / update / delete path (50 checks)
```

## Deploy to SAP BTP (Cloud Foundry)

### 1. Once per subaccount

* Entitlements: SAP HANA Cloud + `hana` plan `hdi-shared`, `html5-apps-repo` (`app-host`, `app-runtime`), `xsuaa` (`application`), `destination` (`lite`), Cloud Foundry runtime (about 1 GB).
* A **running** SAP HANA Cloud instance that is mapped to the space.
* Tools: `npm i -g mbt`, cf CLI v8, `cf install-plugin multiapps` (all pre-installed in SAP Business Application Studio).

### 2. Create the S/4HANA destination

Only needed for *Import from S/4HANA*; everything else works without it. See [Destination](#destination) below.

### 3. Build and deploy

```bash
npm install
npm run build:btp        # mbt build  -> mta_archives/vendor-docs_1.0.0.mtar
cf login -a https://api.cf.<region>.hana.ondemand.com
npm run deploy:btp       # cf deploy
```

### 4. Assign roles

Cockpit → Security → Role Collections → assign your user to `VendorDocs_Administrator` (or `VendorDocs_Viewer`). Sign out and in again afterwards.

### 5. Open the app

```bash
cf app vendordocs-approuter      # shows the route
```

Open `https://<approuter-route>/`. The app is also listed under Cockpit → **HTML5 Applications** as `vendordocs` and can be added to SAP Build Work Zone.

On the first start the backend creates the 8 document types and, while `DEMO_DATA` is `"true"` in `mta.yaml`, five demo vendors with documents. Set it to `"false"` before a productive deployment.

## Destination

The MTA creates its own destinations (`srv-api` and the two HTML5 repository entries) automatically. **One destination has to be created by you**, at subaccount level:

| Property | Value |
|---|---|
| Name | `S4HANA_Business_Partner_Integration_0008` |
| Type | `HTTP` |
| URL | `https://my420128-api.s4hana.cloud.sap` (your S/4HANA API host, without a path) |
| Proxy Type | `Internet` |
| Authentication | `BasicAuthentication` |
| User | `VC_BTP_BUILD_COMM_USR_MP` (communication user with SAP_COM_0008) |
| Password | password of that communication user |
| Additional properties | `HTML5.DynamicDestination=true`, `WebIDEEnabled=true`, `WebIDEUsage=odata_gen` |

Fastest way: Cockpit → Connectivity → Destinations → **Import Destination** → select `destinations/S4HANA_Business_Partner_Integration_0008` → enter the password → Save → **Check Connection**.

Prerequisite in S/4HANA: a communication arrangement for scenario **SAP_COM_0008** with this communication user.

To use a destination that already exists (any destination to the same API host and user works), change the name in `package.json` under `cds.requires.S4_BUSINESS_PARTNER.[production].credentials.destination` and deploy again.

What the import reads:

* `A_Supplier` → vendor code, name, GSTIN (`TaxNumber3`), PAN (`BusinessPartnerPanNumber`), deletion flag
* `A_BusinessPartnerAddress` → street, city, region, postal code, country, e-mail, phone (optional; a missing address never stops the import)

Existing vendors are updated, new ones are added, nothing is deleted.

### Calling a real S/4HANA system locally

Create `.cdsrc-private.json` in the project root (it is ignored by git):

```json
{
  "requires": {
    "S4_BUSINESS_PARTNER": {
      "credentials": {
        "url": "https://my420128-api.s4hana.cloud.sap",
        "username": "VC_BTP_BUILD_COMM_USR_MP",
        "password": "<password>"
      }
    }
  }
}
```

Without it, the import uses six demo suppliers so the function can be tried.

## Settings

| Setting | Where | Default |
|---|---|---|
| Maximum file size | `package.json` → `cds.vendordocs.maxFileSizeMB` | 15 MB |
| Allowed file types | `package.json` → `cds.vendordocs.allowedExtensions` | pdf, jpg, jpeg, png, doc, docx, xls, xlsx |
| "Expiring soon" window | `package.json` → `cds.vendordocs.expiryWarningDays` | 30 days |
| Demo vendors on an empty database | `mta.yaml` → `vendordocs-srv` → `DEMO_DATA` | `"true"` |
| S/4HANA destination name | `package.json` → `cds.requires.S4_BUSINESS_PARTNER` | `S4HANA_Business_Partner_Integration_0008` |

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `vendordocs-db-deployer` fails | HANA Cloud instance is stopped or not mapped to the space. |
| App opens but shows "not authorized" | Role collection not assigned, or you did not sign in again after assigning it. |
| Import fails with "could not be read through destination" | Destination missing or misnamed, wrong password (HTTP 401), or no SAP_COM_0008 arrangement (HTTP 403/404). Use *Check Connection* in the cockpit. |
| 404 on `/vendordocs/index.html` | The content upload did not run; check `cf html5-list` and redeploy. |
| No document types after the first deployment | Restart the backend once: `cf restart vendordocs-srv` (it retries by itself for a few minutes). |

Logs: `cf logs vendordocs-srv --recent`, `cf logs vendordocs-approuter --recent`.

## Good to know

* Files are stored in the database (`LargeBinary`). That is simple and fine for normal volumes; for very large volumes move the content to SAP Object Store or Document Management Service.
* No CSV files are deployed to HANA on purpose: a CSV import would own its table, and changing the CSV later would delete data entered by users. First-start data is written by `srv/lib/seed.js` instead.
