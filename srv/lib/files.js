'use strict';
/**
 * File validation for uploaded vendor documents:
 * allowed extension, size limit and magic bytes (the content must really be what the extension says).
 */
const cds = require('@sap/cds');

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

function settings() {
  const cfg = cds.env.vendordocs || {};
  return {
    maxFileSizeMB: cfg.maxFileSizeMB || 15,
    expiryWarningDays: cfg.expiryWarningDays || 30,
    allowedExtensions: (cfg.allowedExtensions || Object.keys(MIME_BY_EXT)).filter((e) => MIME_BY_EXT[e])
  };
}

/** Detects the real file kind from its first bytes */
function sniff(buf) {
  if (!buf || buf.length < 4) return null;
  const hex = buf.subarray(0, 8).toString('hex');
  if (buf.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (hex.startsWith('89504e47')) return 'png';
  if (hex.startsWith('ffd8ff')) return 'jpg';
  if (hex.startsWith('504b0304')) return 'ooxml'; // docx / xlsx are zip containers
  if (hex.startsWith('d0cf11e0')) return 'ole'; // doc / xls
  return null;
}

function contentMatchesExt(kind, ext) {
  if (kind === 'pdf') return ext === 'pdf';
  if (kind === 'png') return ext === 'png';
  if (kind === 'jpg') return ext === 'jpg' || ext === 'jpeg';
  if (kind === 'ooxml') return ext === 'docx' || ext === 'xlsx';
  if (kind === 'ole') return ext === 'doc' || ext === 'xls';
  return false;
}

/**
 * Validates an upload. Returns { buffer, mimeType, fileName } or { error: { code, message } }.
 */
function validateUpload(fileName, contentBase64) {
  const cfg = settings();
  const maxBytes = cfg.maxFileSizeMB * 1024 * 1024;
  const name = String(fileName || '').trim();
  if (!name || name.length > 255 || /[\\/:*?"<>|\u0000-\u001f]/.test(name)) {
    return { error: { code: 400, message: 'Invalid file name' } };
  }
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  if (!cfg.allowedExtensions.includes(ext)) {
    return { error: { code: 415, message: `File type .${ext || '?'} is not allowed. Allowed: ${cfg.allowedExtensions.join(', ')}` } };
  }
  if (!contentBase64) return { error: { code: 400, message: 'File content is empty' } };
  const b64 = String(contentBase64).replace(/^data:[^,]*,/, '');
  if (Math.floor((b64.length * 3) / 4) > maxBytes + 3) {
    return { error: { code: 413, message: `File is larger than ${cfg.maxFileSizeMB} MB` } };
  }
  const buffer = Buffer.from(b64, 'base64');
  if (!buffer.length) return { error: { code: 400, message: 'File content is empty' } };
  if (buffer.length > maxBytes) return { error: { code: 413, message: `File is larger than ${cfg.maxFileSizeMB} MB` } };
  if (!contentMatchesExt(sniff(buffer), ext)) {
    return { error: { code: 415, message: 'File content does not match its extension' } };
  }
  return { buffer, mimeType: MIME_BY_EXT[ext], fileName: name };
}

module.exports = { MIME_BY_EXT, settings, sniff, validateUpload };
