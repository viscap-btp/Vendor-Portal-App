namespace vendor.docs;

using {
  cuid,
  managed
} from '@sap/cds/common';

/**
 * Vendor Document Collection
 *  Vendors          - the suppliers documents are collected from (created manually or imported from S/4HANA)
 *  DocumentTypes    - what has to be collected (GST certificate, PAN, cancelled cheque ...)
 *  VendorDocuments  - one collected document of a vendor, with the stored file and its review status
 */

type VendorStatus   : String(10) enum {
  Active;
  Inactive;
}

type DocumentStatus : String(12) enum {
  Pending;   // record exists, file not uploaded yet
  Submitted; // file uploaded, waiting for review
  Approved;
  Rejected;
}

entity Vendors : managed {
  key vendorCode            : String(10);
      name                  : String(160) not null;
      street                : String(120);
      city                  : String(60);
      region                : String(40);
      postalCode            : String(10);
      country               : String(3) default 'IN';
      gstin                 : String(20);
      pan                   : String(15);
      email                 : String(241);
      phone                 : String(30);
      contactPerson         : String(100);
      status                : VendorStatus default 'Active';
      source                : String(10) default 'Manual'; // Manual | S4
      lastSyncedAt          : Timestamp;
      documents             : Composition of many VendorDocuments
                                on documents.vendor = $self;
      // calculated on read (not stored)
      virtual documentCount : Integer;
      virtual mandatoryTotal: Integer;
      virtual mandatoryDone : Integer;
}

entity DocumentTypes : managed {
  key code           : String(20);
      name           : String(100) not null;
      description    : String(255);
      mandatory      : Boolean default false; // counts for vendor compliance
      expiryRequired : Boolean default false; // an expiry date must be entered
      active         : Boolean default true;
}

entity VendorDocuments : cuid, managed {
  vendor                : Association to Vendors not null;
  docType               : Association to DocumentTypes not null;
  documentNumber        : String(60);
  issueDate             : Date;
  expiryDate            : Date;
  remarks               : String(500);
  status                : DocumentStatus default 'Pending';
  reviewedBy            : String(100);
  reviewedAt            : Timestamp;
  reviewRemarks         : String(500);
  fileName              : String(255);
  @Core.IsMediaType
  mimeType              : String(100);
  fileSize              : Integer;
  @Core.MediaType                  : mimeType
  @Core.ContentDisposition.Filename: fileName
  content               : LargeBinary;
  // calculated on read (not stored)
  virtual expired       : Boolean;
  virtual daysToExpiry  : Integer;
}
