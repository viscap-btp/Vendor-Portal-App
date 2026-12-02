using {vendor.docs as db} from '../db/schema';

/**
 * One OData V4 service for the whole app.
 *   Viewer : read everything, view / download files
 *   Admin  : full CRUD, file upload, approve / reject, S/4HANA sync
 */
@path    : '/odata/v4/vendor'
@requires: 'authenticated-user'
service VendorDocService {

  @restrict: [
    {
      grant: 'READ',
      to   : [
        'Viewer',
        'Admin'
      ]
    },
    {
      grant: [
        'CREATE',
        'UPDATE',
        'DELETE'
      ],
      to   : 'Admin'
    }
  ]
  entity Vendors         as projection on db.Vendors;

  @restrict: [
    {
      grant: 'READ',
      to   : [
        'Viewer',
        'Admin'
      ]
    },
    {
      grant: [
        'CREATE',
        'UPDATE',
        'DELETE'
      ],
      to   : 'Admin'
    }
  ]
  entity DocumentTypes   as projection on db.DocumentTypes;

  @restrict: [
    {
      grant: 'READ',
      to   : [
        'Viewer',
        'Admin'
      ]
    },
    {
      grant: [
        'CREATE',
        'UPDATE',
        'DELETE',
        'approveDocument',
        'rejectDocument'
      ],
      to   : 'Admin'
    }
  ]
  entity VendorDocuments as
    projection on db.VendorDocuments {
      *,
      vendor.name  as vendorName,
      docType.name as docTypeName
    }
    actions {
      action approveDocument(remarks : String(500)) returns VendorDocuments;
      action rejectDocument(remarks : String(500))  returns VendorDocuments;
    };

  /** Stores the file of a document (base64). Validates type, size and real content. */
  @requires: 'Admin'
  action   uploadFile(documentId: UUID, fileName: String(255), contentBase64: LargeString) returns VendorDocuments;

  /** Imports / refreshes vendors from SAP S/4HANA (API_BUSINESS_PARTNER, SAP_COM_0008). */
  @requires: 'Admin'
  action   syncVendorsFromS4(search: String(80), maxRecords: Integer)                      returns {
    source  : String;
    fetched : Integer;
    created : Integer;
    updated : Integer;
    message : String;
  };

  /** Dashboard figures as one JSON string. */
  function dashboard()                                                                     returns LargeString;

  /** Signed-in user, role and app settings. */
  function me()                                                                            returns {
    id                : String;
    isAdmin           : Boolean;
    s4Mode            : String;
    s4Destination     : String;
    maxFileSizeMB     : Integer;
    expiryWarningDays : Integer;
    allowedExtensions : String;
  };
}

// These fields are only changed through uploadFile / approveDocument / rejectDocument
annotate VendorDocService.VendorDocuments with {
  status        @readonly;
  reviewedBy    @readonly;
  reviewedAt    @readonly;
  reviewRemarks @readonly;
  fileName      @readonly;
  mimeType      @readonly;
  fileSize      @readonly;
  content       @readonly;
};

annotate VendorDocService.Vendors with {
  source       @readonly;
  lastSyncedAt @readonly;
};
