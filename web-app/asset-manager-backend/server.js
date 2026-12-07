console.log('Starting server.js...');
const express = require('express')
const path = require('path')
const qrcode = require('qrcode')
const multer = require('multer');
const fs = require('fs');
const os = require('os');
const { exec, execSync } = require('child_process');
const dns = require('dns').promises;
// const Evilscan = require('evilscan');
// const { find } = require('local-devices');
// const XLSX = require('xlsx');
const nodemailer = require('nodemailer');
const cron = require('node-cron');
const { Document, Packer, Paragraph, TextRun } = require('docx');
const { PDFDocument, rgb, StandardFonts } = require('pdf-lib');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const cache = require('./services/cacheService');
const folderPathClassify = require('./lib/folderPathClassify');
const { permissionEquivalents, USER_TEAM_KEYS } = require('./services/permissionCatalog');
const inventoryEventSystem = require('../shared/inventoryEventSystem');
const lifecycleModel = require('../shared/lifecycleModel');
const recoveryCenter = require('./services/recoveryCenterService');
const inventoryMovement = require('./services/inventoryMovementService');
const {
  EVENT_TYPES: INV_EVENT_TYPES,
  ENTITY_TYPES: INV_ENTITY_TYPES,
  assertEventType: assertInventoryEventType,
  buildEventMetadata: buildInventoryEventMetadata,
  snapshotInventoryItem,
  detectInventoryMeaningfulChanges,
  resolvePrimaryInventoryEventType,
  defaultNoteForType: defaultInventoryEventNote,
  presentEvent: presentInventoryEvent,
  normalizeEventType: normalizeInventoryEventType,
  createEventEnvelope,
  snapshotAsset
} = inventoryEventSystem;

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '../../input');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

const exportDir = path.join(__dirname, '../../export');
if (!fs.existsSync(exportDir)) {
  fs.mkdirSync(exportDir);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});

const upload = multer({ storage: storage });

const ocrUpload = multer({ storage: multer.memoryStorage() });
const { 
  db, 
  appendAudit,
  readJson, 
  writeJson, 
  getLocalIP, 
  readDynamic, 
  writeDynamic, 
  genCode, 
  typeCode, 
  locCode, 
  purposeCode, 
  dateCode, 
  generateModernAssetId,
  generateSplitAssetId,
  generateProjectId,
  generateProjectQRPayload,
  generateTempAssetId,
  makeIdForAsset, 
  assetsFile, 
  usersFile, 
  auditFile, 
  dynamicFile, 
  sendTallyRequest, 
  parseTallyXml, 
  TALLY_CONFIG,
  getTallyConfig,
  normalizeDBData,
  getDbForCategory,
  dbService
} = require('./utils')
const crypto = require('crypto');
const tokenService = require('./services/tokenService');
const passwordService = require('./services/passwordService');
const emailService = require('./services/emailService');
const googleSheetsService = require('./services/googleSheetsService');
const encryptionService = require('./services/encryptionService');
const zohoService = require('./services/zohoService');
const zohoAccountService = require('./services/zohoAccountService');
const zohoDealProjectService = require('./services/zohoDealProjectService');
const kitSetService = require('./services/kitSetService');
const setService = require('./services/setService');
const productService = require('./services/productService');
const breakService = require('./services/breakService');
const reservationService = require('./services/reservationService');
const holdingsUsageService = require('./services/holdingsUsageService');
const conversionService = require('./services/conversionService');
const receiptService = require('./services/receiptService');
const receiptProjectionService = require('./services/receiptProjectionService');
const procurementService = require('./services/procurementService');
const purchaseBookService = require('./services/purchaseBookService');
const assetRetireService = require('./services/assetRetireService');
const manualOverride = require('./services/manualOverrideService');
const tallyReportService = require('./services/tallyReportService');
const tallyPeriodService = require('./services/tallyPeriodService');
const hsnHistoryService = require('./services/hsnHistoryService');
const purchaseBookPhysicalService = require('./services/purchaseBookPhysicalService');
const deliveryChallanEventService = require('./services/deliveryChallanEventService');
const dcVersionService = require('./services/dcVersionService');
const dcDispositionService = require('./services/dcDispositionService');
const dcReasonCatalog = require('./services/dcReasonCatalog');
const dcSetService = require('./services/dcSetService');
const dcReturnInwardService = require('./services/dcReturnInwardService');
const serialIdentityService = require('./services/serialIdentityService');

let _dcDispositionSchemaReady = null;
async function dcDispositionSchemaReady() {
  if (_dcDispositionSchemaReady != null) return _dcDispositionSchemaReady;
  try {
    const cols = await db('information_schema.columns')
      .where({ table_schema: 'public', table_name: 'delivery_challans' })
      .whereIn('column_name', ['lifecycle_status', 'dispatch_reason'])
      .select('column_name');
    _dcDispositionSchemaReady = cols.length >= 2;
  } catch (_) {
    _dcDispositionSchemaReady = false;
  }
  return _dcDispositionSchemaReady;
}

let _dcReturnInwardSchemaReady = null;
async function dcReturnInwardSchemaReady() {
  if (_dcReturnInwardSchemaReady != null) return _dcReturnInwardSchemaReady;
  try {
    _dcReturnInwardSchemaReady = await db.schema.hasTable('dc_return_log');
  } catch (_) {
    _dcReturnInwardSchemaReady = false;
  }
  return _dcReturnInwardSchemaReady;
}
const physicalIntakeService = require('./services/physicalIntakeService');
const commercialProvenanceService = require('./services/commercialProvenanceService');
const operationsDashboardService = require('./services/operationsDashboardService');
const legacyBreakContainment = require('./services/legacyBreakContainment');
const procurementReconciliationService = require('./services/procurementReconciliationService');
const vendorReturnService = require('./services/vendorReturnService');

const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret-in-production';
const JWT_EXPIRES_IN_SECONDS = parseInt(process.env.JWT_EXPIRES_IN_SECONDS || '3600', 10);
// Sliding session: a browser (cookie) token older than this is re-issued on the next authenticated
// request, so JWT_EXPIRES_IN_SECONDS becomes the idle timeout rather than a hard cutoff from login.
const SESSION_RENEW_AFTER_SECONDS = 60;
const JWT_COOKIE_NAME = 'auth_token';
const REMEMBER_COOKIE_NAME = 'remember_token';
const AUTH_REMEMBER_DAYS = parseInt(process.env.AUTH_REMEMBER_DAYS || '30', 10);
const AUTH_REMEMBER_MAX_AGE_MS = AUTH_REMEMBER_DAYS * 24 * 60 * 60 * 1000;
const AUTH_INVALID_CREDENTIALS = 'Invalid username or password.';
const AUTH_FORGOT_NEUTRAL = 'If an account exists for that address, a reset link has been sent.';
const AUTH_MUST_CHANGE_PASSWORD = 'Check your email for a link to set your own password before using AssetEngine.';
const AUTH_PUBLIC_SIGNUP_ROLE = 'sales';
const PRIVILEGED_ASSIGN_ROLES = new Set(['superuser', 'admin', 'it_manager', 'director']);
const ROLE_AUTHORIZE_ALIASES = {
  logistics: ['manager', 'logistics'],
  'Logistics Executive': ['manager', 'logistics'],
  it: ['manager', 'user', 'it_user', 'it'],
  it_user: ['manager', 'user', 'it_user', 'it'],
  sales: ['user', 'sales'],
  user: ['user', 'sales'],
  procurement: ['user', 'procurement'],
  director: ['admin', 'director'],
  HR: ['HR']
};

function resolvePublicSignupTeam(requested) {
  const role = String(requested || '').trim();
  if (USER_TEAM_KEYS.includes(role)) return role;
  return AUTH_PUBLIC_SIGNUP_ROLE;
}

function canAssignRole(actorRole, requestedRole) {
  if (requestedRole === 'superuser') return actorRole === 'superuser';
  if (PRIVILEGED_ASSIGN_ROLES.has(requestedRole)) {
    return actorRole === 'superuser' || actorRole === 'admin';
  }
  return USER_TEAM_KEYS.includes(requestedRole) || requestedRole === 'manager' || requestedRole === 'user' || requestedRole === 'it_user' || requestedRole === 'Logistics Executive';
}
const AUTH_RATE_LIMIT_DISABLED = /^(1|true|yes)$/i.test(String(process.env.AUTH_RATE_LIMIT_DISABLED || ''));
const authRateBuckets = new Map();
const DEFAULT_COMPANY_NAME = 'CINEOM';
let DEFAULT_COMPANY_ID = null;

/** Query params that must never appear in application request logs. */
const SENSITIVE_QUERY_PARAM_NAMES = new Set([
  'code',
  'state',
  'access_token',
  'refresh_token',
  'client_secret',
  'grant_token',
  'token',
  'error_description',
  'id_token'
]);

/**
 * Whether Set-Cookie should use the Secure flag.
 * Explicit COOKIE_SECURE wins.
 * HTTPS, including X-Forwarded-Proto from the public proxy, stays Secure.
 * Plain HTTP does not: the browser drops a Secure cookie, the next request
 * has no session, and the login page opens again.
 * With no request object, production still defaults to Secure so trust proxy stays on.
 */
function shouldUseSecureCookies(req) {
  const override = String(process.env.COOKIE_SECURE || '').trim().toLowerCase();
  if (override === 'true' || override === '1' || override === 'yes') return true;
  if (override === 'false' || override === '0' || override === 'no') return false;
  if (req) {
    const xf = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    if (xf === 'https') return true;
    if (req.secure) return true;
    return false;
  }
  return String(process.env.NODE_ENV || '').toLowerCase() === 'production';
}

function getAuthCookieOptions(req, maxAgeMs) {
  const opts = {
    httpOnly: true,
    secure: shouldUseSecureCookies(req),
    sameSite: 'lax',
    path: '/'
  };
  if (maxAgeMs === 0) {
    opts.maxAge = 0;
    opts.expires = new Date(0);
  } else if (maxAgeMs !== undefined && maxAgeMs !== null) {
    opts.maxAge = maxAgeMs;
  }
  return opts;
}

function isProductionAuthEnv() {
  return String(process.env.NODE_ENV || '').toLowerCase() === 'production';
}

function allowAuthDevResetLink(req) {
  if (isProductionAuthEnv()) return false;
  const flag = String(process.env.AUTH_EXPOSE_RESET_LINK || '').trim().toLowerCase();
  if (flag === 'true' || flag === '1' || flag === 'yes') return true;
  const host = String((req && req.get && req.get('host')) || '');
  return host.includes('9090') || host.includes('127.0.0.1') || host.includes('localhost');
}

function isMustChangePassword(user) {
  if (!user || user.must_change_password == null) return false;
  return user.must_change_password === true
    || user.must_change_password === 1
    || user.must_change_password === '1'
    || String(user.must_change_password).toLowerCase() === 'true'
    || String(user.must_change_password).toLowerCase() === 't';
}

function maskEmailAddress(email) {
  const value = String(email || '').trim();
  const at = value.indexOf('@');
  if (at < 1) return '';
  const local = value.slice(0, at);
  const domain = value.slice(at);
  return `${local.slice(0, 1)}${'*'.repeat(Math.max(local.length - 1, 3))}${domain}`;
}

function buildAppOrigin(req) {
  const host = req.get('host');
  const protocol = req.protocol === 'https' || String(req.get('x-forwarded-proto') || '').includes('https') ? 'https' : req.protocol;
  return `${protocol}://${host}`;
}

async function issuePasswordResetMail(req, user, kind) {
  const smtpReady = emailService.isConfigured();
  const devFallback = allowAuthDevResetLink(req);
  const storedEmail = String((user && user.email) || '').trim();
  const toAddress = /@/.test(storedEmail) ? storedEmail : null;
  const resetToken = tokenService.generateToken();
  const stored = await tokenService.storeResetToken(user.username, resetToken);
  if (stored === false) {
    return { stored: false, smtpReady, devFallback, toAddress, emailSent: false, resetLink: null, resetToken: null };
  }
  const resetLink = `${buildAppOrigin(req)}/#reset-password?token=${resetToken}`;
  let emailSent = false;
  if (smtpReady && toAddress) {
    try {
      emailSent = await emailService.sendPasswordResetEmail(toAddress, resetLink, { kind: kind === 'setup' ? 'setup' : 'reset' });
    } catch (e) {
      console.error('[AUTH] sendPasswordResetEmail threw:', e);
      emailSent = false;
    }
  } else if (!smtpReady) {
    console.error('FORGOT_PASSWORD_EMAIL_DELIVERY_NOT_CONFIGURED');
  } else {
    console.warn('[AUTH] Password reset requested but user has no stored email');
  }
  return { stored: true, smtpReady, devFallback, toAddress, emailSent, resetLink, resetToken };
}

function rejectIfMustChangePassword(req, res, user) {
  if (!isMustChangePassword(user)) return false;
  res.cookie(JWT_COOKIE_NAME, '', getAuthCookieOptions(req, 0));
  res.cookie(REMEMBER_COOKIE_NAME, '', getAuthCookieOptions(req, 0));
  res.status(401).json({
    error: AUTH_MUST_CHANGE_PASSWORD,
    message: AUTH_MUST_CHANGE_PASSWORD,
    mustChangePassword: true
  });
  return true;
}

function isRememberMeRequested(value) {
  if (value === true) return true;
  const s = String(value || '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'on' || s === 'yes';
}

function normalizeLoginCategory(category) {
  const raw = String(category || 'IT').trim();
  if (raw === 'SERVICE' || raw === 'In-House') return 'SERVICE';
  if (raw === 'Rental' || raw === 'RENTAL') return 'Rental';
  if (raw === 'Inventory' || raw === 'INVENTORY') return 'Inventory';
  return 'IT';
}

function isAccountDisabled(user) {
  if (!user) return true;
  const status = String(user.status || '').trim().toUpperCase();
  if (status === 'DISABLED' || status === 'INACTIVE') return true;
  if (user.is_active === false || user.is_active === 0 || user.is_active === 'false') return true;
  if (user.disabled === true || user.disabled === 1 || user.disabled === 'true') return true;
  return false;
}

function consumeAuthRateLimit(key, max, windowMs) {
  if (AUTH_RATE_LIMIT_DISABLED) return true;
  const now = Date.now();
  let bucket = authRateBuckets.get(key);
  if (!bucket || now - bucket.startedAt > windowMs) {
    bucket = { startedAt: now, count: 0 };
  }
  bucket.count += 1;
  authRateBuckets.set(key, bucket);
  if (authRateBuckets.size > 5000) {
    for (const [k, v] of authRateBuckets) {
      if (now - v.startedAt > windowMs) authRateBuckets.delete(k);
    }
  }
  return bucket.count <= max;
}

function authClientKey(req) {
  return String((req.headers['x-forwarded-for'] || req.ip || req.connection && req.connection.remoteAddress || 'unknown').split(',')[0]).trim();
}

function requireJsonContentType(req, res, next) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return res.status(415).json({ error: 'JSON body required', message: 'JSON body required' });
  }
  return next();
}

function rejectCrossSiteAuth(req, res, next) {
  const origin = req.get('origin');
  if (!origin) return next();
  try {
    const host = String(req.get('host') || '').toLowerCase();
    if (new URL(origin).host.toLowerCase() !== host) {
      return res.status(403).json({ error: 'Forbidden', message: 'Forbidden' });
    }
  } catch (err) {
    return res.status(403).json({ error: 'Forbidden', message: 'Forbidden' });
  }
  return next();
}

function authWriteGuards() {
  return [rejectCrossSiteAuth, requireJsonContentType];
}

/** Pathname only — never log OAuth codes/state or other sensitive query values. */
function requestPathForLog(req) {
  if (req.path && typeof req.path === 'string') return req.path;
  const raw = String(req.originalUrl || req.url || '/');
  const q = raw.indexOf('?');
  return q === -1 ? raw : raw.slice(0, q);
}

/**
 * Redact known secret query params from a URL string (defense in depth if a caller
 * accidentally passes originalUrl). Prefer requestPathForLog for request logging.
 */
function sanitizeUrlForLog(urlString) {
  const raw = String(urlString || '');
  const q = raw.indexOf('?');
  if (q === -1) return raw;
  const path = raw.slice(0, q);
  try {
    const params = new URLSearchParams(raw.slice(q + 1));
    for (const key of [...params.keys()]) {
      if (SENSITIVE_QUERY_PARAM_NAMES.has(String(key).toLowerCase())) {
        params.set(key, '[REDACTED]');
      }
    }
    const qs = params.toString();
    return qs ? `${path}?${qs}` : path;
  } catch {
    return path;
  }
}

const app = express();
const port = process.env.PORT || 9090;

// Needed so req.secure / X-Forwarded-Proto work behind Nginx (api.spvtm.com → 118:8080).
// Enable for production HTTPS cookie semantics; local 9090 stays unaffected unless COOKIE_SECURE=true.
if (
  shouldUseSecureCookies(null) ||
  String(process.env.TRUST_PROXY || '').toLowerCase() === 'true' ||
  String(process.env.TRUST_PROXY || '') === '1'
) {
  app.set('trust proxy', 1);
}

// --- DATABASE UTILITIES ---

/**
 * Universal Normalizer for Database results.
 * Maps lowercase database keys to CamelCase/PascalCase keys expected by the frontend.
 * Also handles common type conversions and date formatting.
 */
function normalizeResult(data) {
    if (!data) return data;
    if (Array.isArray(data)) return data.map(item => normalizeResult(item));
    if (typeof data !== 'object') return data;

    const result = { ...data };

  
  // 1. Common Key Mapping (lower -> Pascal/Camel)
  const mappings = {
    'id': 'ID',
    'itemname': 'ItemName',
    'itemdescription': 'ItemDescription',
    'status': 'Status',
    'make': 'Make',
    'model': 'Model',
    'srno': 'SrNo',
    'serialno': 'SerialNo',
    'type': 'Type',
    'category': 'Category',
    'icon': 'Icon',
    'isplaceholder': 'IsPlaceholder',
    'parentid': 'ParentId',
    'parent_id': 'ParentID',
    'currentlocation': 'CurrentLocation',
    'previouslocation': 'PreviousLocation',
    'dispatchreceivedt': 'DispatchReceiveDt',
    'purchasedetails': 'PurchaseDetails',
    'remarks': 'Remarks',
    'purpose': 'Purpose',
    'purchasedate': 'PurchaseDate',
    'lastupdated': 'LastUpdated',
    'qrcode': 'QRCode',
    'assignedto': 'AssignedTo',
    'macaddress': 'MACAddress',
    'ipaddress': 'IPAddress',
    'networktype': 'NetworkType',
    'physicalport': 'PhysicalPort',
    'vlan': 'VLAN',
    'socketid': 'SocketID',
    'userid': 'UserID',
    'noqr': 'NoQR',
    'currency': 'Currency',
    'asset_value': 'AssetValue',
    'warranty_months': 'WarrantyMonths',
    'amc_months': 'AMCMonths',
    'employeeid': 'EmployeeID',
    'name': 'Name',
    'fullname': 'Fullname',
    'department': 'Department',
    'designation': 'Designation',
    'email': 'Email',
    'phone': 'Phone',
    'timestamp': 'Timestamp',
    'projectname': 'ProjectName',
    'assignedprojectname': 'AssignedProjectName',
    'assignedprojectid': 'AssignedProjectID',
    'clientname': 'ClientName',
    'location': 'Location',
    'startdate': 'StartDate',
    'enddate': 'EndDate',
    'owneremail': 'OwnerEmail',
    'coordinatoremail': 'CoordinatorEmail',
    'consigneename': 'ConsigneeName',
    'consigneeaddress': 'ConsigneeAddress',
    'consigneegstin': 'ConsigneeGSTIN',
    'consigneestate': 'ConsigneeState',
    'consigneestatecode': 'ConsigneeStateCode',
    'buyername': 'BuyerName',
    'buyeraddress': 'BuyerAddress',
    'buyergstin': 'BuyerGSTIN',
    'buyerstate': 'BuyerState',
    'buyerstatecode': 'BuyerStateCode',
    'ponumber': 'PONumber',
    'podate': 'PODate',
    'vendorname': 'VendorName',
    'totalamount': 'TotalAmount',
    'orderno': 'OrderNo',
    'orderdate': 'OrderDate',
    'qtyordered': 'QtyOrdered',
    'uom': 'UOM',
    'unitprice': 'UnitPrice',
    'total': 'Total',
    'fulfilledqty': 'fulfilledQty',
    'challanno': 'ChallanNo',
    'customername': 'CustomerName',
    'deliverydate': 'DeliveryDate',
    'assetids': 'AssetIds',
    'payloadjson': 'PayloadJSON',
    'createdby': 'CreatedBy',
    'module': 'Module',
    'folderid': 'FolderId',
    'kindid': 'KindId',
    'catalog_uuid': 'CatalogUUID',
    'zoho_product_id': 'ZohoProductId',
    'parentname': 'ParentName',
    'parent_folder': 'ParentFolder',
    'displayimage': 'DisplayImage',
    'identifier': 'Identifier',
    'description': 'Description',
    'hsn_code': 'HSNCode',
    'condition': 'Condition',
    'is_retired': 'IsRetired',
    'sale_details': 'SaleDetails',
    'is_deleted': 'IsDeleted',
    'is_batch': 'IsBatch',
    'is_quantity_tracked': 'IsQuantityTracked',
    'is_set': 'IsSet',
    'set_price_mode': 'SetPriceMode',
    'client_label': 'ClientLabel',
    'vendoraddress': 'VendorAddress',
    'vendorcontact': 'VendorContact',
    'vendoremail': 'VendorEmail',
    'vendorgst': 'VendorGST',
    // ARRI Mappings
    'jobcardno': 'JobCardNo',
    'jobdate': 'Date',
    'customername': 'CustomerName',
    'customeraddress': 'CustomerAddress',
    'contactperson': 'ContactPerson',
    'contactno': 'ContactNo',
    'brandmake': 'BrandMake',
    'modelname': 'ModelName',
    'serialno': 'SerialNo',
    'receivingengineer': 'ReceivingEngineer',
    'typeamc': 'TypeAMC',
    'typewarranty': 'TypeWarranty',
    'typenowarranty': 'TypeNoWarranty',
    'typeother': 'TypeOther',
    'reportedproblem': 'ReportedProblem',
    'actiontaken': 'ActionTaken',
    'faultfound': 'FaultFound',
    'faultsn': 'FaultSN',
    'partsreplaced': 'PartsReplaced',
    'partssn': 'PartsSN',
    'conclusion': 'Conclusion',
    'invoiceto': 'InvoiceTo',
    'invoiceno': 'InvoiceNo',
    'invoicedate': 'InvoiceDate',
    'estimatedvalue': 'EstimatedValue',
    // History Mappings
    'oldvalue': 'OldValue',
    'newvalue': 'NewValue',
    'assetid': 'AssetID',
    'timestamp': 'Timestamp',
    'action': 'Action',
    'user': 'User'
  };

  Object.keys(data).forEach(key => {
    const mapped = mappings[key];
    if (mapped && mapped !== key) {
      result[mapped] = data[key];
    }
  });

        // 2. Specialized Logic
        if (result.PayloadJSON && typeof result.PayloadJSON === 'string') {
            try { result.PayloadJSON = JSON.parse(result.PayloadJSON); } catch(e) {}
        }
        if (result.metadata_json && typeof result.metadata_json === 'string') {
            try { result.metadata = JSON.parse(result.metadata_json); } catch(e) {}
        }

        // 3. Runtime Repair: Check for corrupted icons in the result
        if (result.Icon && (result.Icon.includes('?') || result.Icon.includes('�'))) {
            // If it's a known kind, we could repair it here too, 
            // but usually startup repair is enough.
            // For now, just fallback to a safe emoji if still corrupted.
            result.Icon = '📦';
        }

        return result;
    }

function isInventoryPreviewPort() {
    const disabled = String(process.env.FEATURE_INVENTORY_ENABLED || '').trim().toLowerCase() === 'false';
    return !disabled;
}

function rejectInventoryPreviewOnNonTest(res) {
    const allow = isInventoryPreviewPort();
    if (!allow) {
        res.status(404).json({ error: 'Inventory feature is disabled via FEATURE_INVENTORY_ENABLED=false.' });
        return true;
    }
    return false;
}

/**
 * ATOMIC PROMOTION LOGIC: Moves an item from 'components' to 'assets'.
 * Ensures the move is permanent, atomic, and logged in history.
 * Prevents duplicates by checking existence in both tables.
 * INTERNAL: Projects component assignment. Not a public physical-birth path.
 */
async function promoteToAsset(targetId, targetData, trx, user = 'system') {
    console.log(`[PROMOTION] Starting atomic promotion for ${targetId}`);
    
    // 1. Check if it already exists as a full asset
    const existingAsset = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [targetId.toLowerCase()]).first();
    if (existingAsset) {
        console.warn(`[PROMOTION] Asset ${targetId} already exists in 'assets' table. Updating instead.`);
        await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [targetId.toLowerCase()]).update({
            ...targetData,
            noqr: 0,
            lastupdated: new Date().toISOString()
        });
        // Delete from components if it was there
        await trx('components').whereRaw('LOWER(id) = LOWER(?)', [targetId.toLowerCase()]).del();
        return targetId;
    }

    // 2. Insert into assets
    await trx('assets').insert({
        ...targetData,
        id: targetId,
        noqr: 0, // Logic: Promoted means it's now a tracked asset with QR
        lastupdated: new Date().toISOString()
    });

    // 3. Delete from components (The cleanup)
    const deleted = await trx('components').whereRaw('LOWER(id) = LOWER(?)', [targetId.toLowerCase()]).del();
    
    // 4. Log the life-long history
    await logAssetHistory(targetId, 'PROMOTED', 'COMPONENT', 'ASSET', user, `Permanently promoted to full asset. Table cleanup performed: ${deleted > 0}`, trx);
    
    console.log(`[PROMOTION] Success: ${targetId} is now a full asset.`);
    return targetId;
}

/**
 * RELIABLE STATUS TRANSITION HELPER
 * Ensures status updates are atomic, logged, and propagated to children.
 * Forces cache invalidation to prevent "disappearing" assets.
 * Optional projectId: If provided, also handles project_assets linking/unlinking.
 */
async function updateAssetStatus(assetId, newStatus, updates, trx, user = 'system', historyDetails = '', recursive = true, projectId = null) {
    console.log(`[STATUS] Transitioning ${assetId}: Status -> ${newStatus}. Project: ${projectId || 'N/A'}`);
    
    const assetRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [assetId.toLowerCase()]).first();
    const asset = normalizeResult(assetRow);
    if (!asset) {
        console.warn(`[STATUS] Asset ${assetId} not found. Skipping status update.`);
        return;
    }

    const oldStatus = asset.Status || asset.status;

    // 1. Perform the update
    await trx('assets')
        .whereRaw('LOWER(id) = LOWER(?)', [assetId.toLowerCase()])
        .update({
            ...updates,
            status: newStatus,
            lastupdated: new Date().toISOString()
        });

    // 2. Project Linking Logic
    if (projectId) {
        if (newStatus === 'Project') {
            // Link to project
            await trx('project_assets').insert({
                projectid: projectId,
                assetid: asset.id || asset.ID,
                assigneddate: new Date().toISOString(),
                type: 'Permanent'
            }).onConflict(['projectid', 'assetid']).merge();
        } else if (newStatus === 'Under Inspection' || newStatus === 'In Store') {
            // Unlink from project (Note: usually unassign-asset handles this, but here for safety)
            await trx('project_assets').where({ projectid: projectId, assetid: asset.id || asset.ID }).delete();
        }
    }

    // 3. Log History
    await logAssetHistory(assetId, 'STATUS_CHANGE', oldStatus, newStatus, user, historyDetails || `Status updated to ${newStatus}`, trx);

    // 4. Recursive Propagation (for Sets/Supersets)
    if (recursive && (asset.IsSet || asset.is_set)) {
        const children = await trx('assets').whereRaw('LOWER(parentid) = LOWER(?)', [assetId.toLowerCase()]).select('id');
        for (const child of children) {
            await updateAssetStatus(child.id, newStatus, updates, trx, user, historyDetails ? `Propagated: ${historyDetails}` : `Propagated from parent set ${assetId}`, true, projectId);
        }
    }
}


/**
 * Executes a query against the active database (Knex).
 * Automatically normalizes results.
 */
async function executeQuery(tableName, callback) {
  try {
    const result = await callback(db(tableName));
    return normalizeResult(result);
  } catch (err) {
    console.error(`[DB] Query Error on ${tableName}:`, err.message);
    throw err;
  }
}

// --- CACHE INVALIDATION HELPERS ---

async function invalidateAssetKindsCache() {
  console.log('[CACHE] Invalidating asset kinds cache');
  await cache.delPattern('asset:kinds:*');
}

async function loadHierarchyCatalog() {
  const [folders, kinds] = await Promise.all([
    db('asset_folders').select('id', 'name', 'parentid', 'module'),
    db('asset_kinds').select('id', 'name', 'parentname', 'kind_role', 'module')
  ]);
  return { folders, kinds };
}

function whereKindNotDeleted(qb) {
  qb.where(function () {
    this.where('is_deleted', 0).orWhereNull('is_deleted');
  });
}

function idsEqual(left, right) {
  return String(left || '').trim().toLowerCase() === String(right || '').trim().toLowerCase();
}

function kindStoredParentId(row) {
  return String(row?.parent_id || '').trim();
}

/**
 * Live kinds that actually sit in this folder.
 * Match parent_id to the folder id. Do not treat parentname as identity — a sibling
 * category may share the folder's display name (Hardware folder vs Hardware category).
 */
async function liveOccupancyUnderFolder(folder) {
  const folderId = String(folder?.id || '').trim();
  const folderName = String(folder?.name || '').trim();
  const nestedFolders = folderId
    ? await db('asset_folders').whereRaw("LOWER(coalesce(parentid, '')) = LOWER(?)", [folderId]).select('id', 'name')
    : [];
  const kinds = await db('asset_kinds').select('id', 'name', 'parentname', 'parent_id', 'is_deleted');
  const siblingCategoryName = kinds.some((row) => {
    if (Number(row.is_deleted || 0) === 1) return false;
    return idsEqual(row.name, folderName) || idsEqual(row.id, folderName);
  });
  const liveKinds = kinds.filter((row) => {
    if (Number(row.is_deleted || 0) === 1) return false;
    const parentId = kindStoredParentId(row);
    if (parentId) return idsEqual(parentId, folderId);
    if (siblingCategoryName) return false;
    return idsEqual(row.parentname, folderName);
  });
  return {
    folders: nestedFolders.map((row) => String(row.name || row.id)),
    kinds: liveKinds.map((row) => String(row.name || row.id))
  };
}

function kindMatchesParentRow(kind, parentName, parentId) {
  const storedId = kindStoredParentId(kind);
  const wantedId = String(parentId || '').trim();
  if (storedId) return Boolean(wantedId) && idsEqual(storedId, wantedId);
  return Boolean(parentName) && idsEqual(kind.parentname, parentName);
}

function newAssetKindId() {
  return `K${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;
}

async function findAssetKindByKey(key) {
  const raw = String(key || '').trim();
  if (!raw) return null;
  const byId = await db('asset_kinds').where('id', raw).first();
  if (byId) return byId;
  const byName = await db('asset_kinds').whereRaw('LOWER(name) = LOWER(?)', [raw]).where(whereKindNotDeleted);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    const err = new Error(`“${raw}” exists in more than one folder. Use the card in that folder.`);
    err.statusCode = 409;
    throw err;
  }
  return db('asset_kinds').whereRaw('LOWER(name) = LOWER(?)', [raw]).first();
}

function assetPathBelongsToKind(folderPath, kind) {
  const parts = String(folderPath || '').split(/[/|>]+/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return false;
  const last = parts[parts.length - 1].toLowerCase();
  const parent = (parts.length > 1 ? parts[parts.length - 2] : '').toLowerCase();
  return last === String(kind.name || '').toLowerCase()
    && parent === String(kind.parentname || '').toLowerCase();
}

function splitAssetFolderPath(text) {
  return String(text || '').split(/[/|>]+/).map((part) => part.trim()).filter(Boolean);
}

function pathResolveError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/** Walk an existing folder → category → make chain. Never creates missing nodes. */
async function resolveLiveAssetFolderPath(folderPath, moduleName) {
  const parts = splitAssetFolderPath(folderPath);
  if (parts.length < 2) {
    throw pathResolveError('Folder path needs a folder and at least one existing category. Example: Cineom Assets / Accessories / URSA / Case');
  }
  const module = String(moduleName || '').trim();
  let folderQuery = db('asset_folders').where(function () {
    this.whereRaw('LOWER(id) = LOWER(?)', [parts[0]]).orWhereRaw('LOWER(name) = LOWER(?)', [parts[0]]);
  });
  if (module) {
    folderQuery = folderQuery.andWhere(function () {
      this.where('module', module).orWhereNull('module').orWhere('module', '');
    });
  }
  const folderHits = await folderQuery;
  if (!folderHits.length) {
    throw pathResolveError(`“${parts[0]}” is not an existing folder${module ? ` in ${module}` : ''}.`);
  }
  let folder = folderHits.find((row) => !row.parentid) || folderHits[0];

  const names = [folder.name];
  let parentId = folder.id;
  let parentName = folder.name;
  let index = 1;

  while (index < parts.length) {
    const wanted = parts[index];
    const nested = await db('asset_folders')
      .where('parentid', parentId)
      .where(function () {
        this.whereRaw('LOWER(name) = LOWER(?)', [wanted]).orWhereRaw('LOWER(id) = LOWER(?)', [wanted]);
      })
      .first();
    const kindHits = await db('asset_kinds')
      .where(whereKindNotDeleted)
      .whereRaw('LOWER(name) = LOWER(?)', [wanted]);
    const matchingKinds = kindHits.filter((row) => kindMatchesParentRow(row, parentName, parentId));
    if (nested && matchingKinds.length) {
      const nextWanted = parts[index + 1];
      if (!nextWanted) break;
      const kindId = matchingKinds[0].id || matchingKinds[0].name;
      const nextKinds = await db('asset_kinds')
        .where(whereKindNotDeleted)
        .whereRaw('LOWER(name) = LOWER(?)', [nextWanted]);
      const nextUnderKind = nextKinds.some((row) => kindMatchesParentRow(row, matchingKinds[0].name, kindId));
      const nextNestedFolder = await db('asset_folders')
        .where('parentid', nested.id)
        .whereRaw('LOWER(name) = LOWER(?)', [nextWanted])
        .first();
      const nextUnderFolder = Boolean(nextNestedFolder)
        || nextKinds.some((row) => kindMatchesParentRow(row, nested.name, nested.id));
      if (nextUnderKind || !nextUnderFolder) break;
    }
    if (!nested) break;
    names.push(nested.name);
    parentId = nested.id;
    parentName = nested.name;
    index += 1;
  }

  for (; index < parts.length; index += 1) {
    const wanted = parts[index];
    const hits = await db('asset_kinds')
      .where(whereKindNotDeleted)
      .whereRaw('LOWER(name) = LOWER(?)', [wanted]);
    const matching = hits.filter((row) => kindMatchesParentRow(row, parentName, parentId));
    if (!matching.length) {
      throw pathResolveError(`“${wanted}” is not an existing category or make under “${parentName}”. Create it in the hierarchy first.`);
    }
    const kind = matching.find((row) => idsEqual(row.parent_id, parentId)) || matching[0];
    names.push(kind.name);
    parentId = kind.id || kind.name;
    parentName = kind.name;
  }

  return names.join(' / ');
}

function hoistKindParentOverDeleted(kind, byName, folderNames) {
  let parent = String(kind.parentname || '');
  const seen = new Set();
  while (parent && !folderNames.has(parent) && !seen.has(parent)) {
    seen.add(parent);
    const node = byName.get(parent);
    if (!node) break;
    if (Number(node.is_deleted || 0) === 1) {
      parent = String(node.parentname || '');
      continue;
    }
    break;
  }
  return parent;
}

async function invalidateEmployeesCache() {
  console.log('[CACHE] Invalidating employees cache');
  await cache.delPattern('employees:all:*');
}

async function invalidateAssetsCache() {
  console.log('[CACHE] Performing FULL cache flush');
  try {
    // Clear all asset-related patterns
    await cache.delPattern('assets:*');
    await cache.delPattern('projects:*');
    // If user is really suspicious of Redis, we can do a full flush
    // await cache.flush(); 
  } catch (err) {
    console.error('[CACHE] Invalidation failed:', err);
  }
}

// --- Automated Backup System ---
function performDatabaseBackup() {
  try {
    const runtimeEnv = String(process.env.NODE_ENV || '').toLowerCase();
    const runtimePort = String(process.env.PORT || '').trim();
    const isProd = runtimeEnv === 'production' || runtimePort === '8080';
    // Use a relative path to ensure backups work regardless of the drive (C: or F:)
    const backupBaseDir = path.resolve(__dirname, '../../backups');
    const subDir = isProd ? '8080_prod' : '9090_dev';
    const targetDir = path.join(backupBaseDir, subDir);
    
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const now = new Date();
    const ts = now.getFullYear() + 
               String(now.getMonth() + 1).padStart(2, '0') + 
               String(now.getDate()).padStart(2, '0') + '_' + 
               String(now.getHours()).padStart(2, '0') + 
               String(now.getMinutes()).padStart(2, '0');
    
    const filename = `pg_backup_${ts}.sql`;
    const backupPath = path.join(targetDir, filename);
    
    // Use pg_dump directly (now installed in container)
    const dbName = process.env.DB_NAME || 'asset_manager';
    const dbUser = process.env.DB_USER || 'postgres';
    const dbPassword = process.env.DB_PASSWORD || 'password';
    const dbHost = process.env.DB_HOST || 'postgres';

    console.log(`[BACKUP] Starting PostgreSQL backup for ${dbName}...`);
    console.log(`[BACKUP] Target directory: ${targetDir}`);
    
    try {
      const absoluteBackupPath = path.resolve(backupPath);
      // Use pg_dump with environment variables for credentials
      execSync(`PGPASSWORD="${dbPassword}" pg_dump -h ${dbHost} -U ${dbUser} ${dbName} > "${absoluteBackupPath}"`);
      console.log(`[BACKUP] Success! Saved to: ${absoluteBackupPath}`);
    } catch (dumpErr) {
      console.error('[BACKUP] pg_dump failed:', dumpErr.message);
      // Fallback for non-docker environments if docker is available on host
      try {
        console.log('[BACKUP] Retrying with docker exec fallback...');
        execSync(`docker exec asset-manager-db pg_dump -U ${dbUser} ${dbName} > "${path.resolve(backupPath)}"`);
      } catch (dockerErr) {
        console.error('[BACKUP] All backup methods failed.');
      }
      return;
    }
    
    // Cleanup: Keep only last 30 backups
    const files = fs.readdirSync(targetDir)
      .filter(f => f.startsWith('pg_backup_') && f.endsWith('.sql'))
      .map(f => ({ name: f, time: fs.statSync(path.join(targetDir, f)).mtime.getTime() }))
      .sort((a, b) => b.time - a.time);

    if (files.length > 30) {
      files.slice(30).forEach(f => {
        fs.unlinkSync(path.join(targetDir, f.name));
        console.log(`[BACKUP] Cleaned up old backup: ${f.name}`);
      });
    }
  } catch (err) {
    console.error('[BACKUP] Global Backup Error:', err);
  }
}

// 1. Run on Restart
performDatabaseBackup();

// 2. Schedule every 12 hours (at 00:00 and 12:00)
cron.schedule('0 0,12 * * *', () => {
  console.log('[CRON] Starting scheduled 12-hour backup...');
  performDatabaseBackup();
});

// --- Soft Delete retention: do NOT hard-purge this sprint (foundation only) ---
async function performPermanentDeletionCleanup() {
  try {
    console.log('[CLEANUP] Automatic permanent purge is DISABLED (Soft Delete & Recovery foundation). Soft-deleted rows are retained.');
  } catch (err) {
    console.error('[CLEANUP] Permanent deletion failed:', err);
  }
}

// Run cleanup on restart and every 24 hours
performPermanentDeletionCleanup();
cron.schedule('0 2 * * *', () => { // Every day at 2 AM
  performPermanentDeletionCleanup();
});

// --- Asset History System ---
// --- Asset History System ---
async function initializeHistory() {
  try {
    const hasTable = await db.schema.hasTable('asset_history');
    
    if (hasTable) {
      // Check if columns are lowercase or PascalCase
      const columns = await db('asset_history').columnInfo();
      if (columns['AssetID']) {
        console.log('[MIGRATION] asset_history has PascalCase columns. Dropping for recreation...');
        await db.schema.dropTable('asset_history');
        return initializeHistory(); // Re-run to create new table
      }
    }

    if (!hasTable) {
      await db.schema.createTable('asset_history', table => {
        table.increments('id').primary();
        table.string('assetid').notNullable();
        table.string('action').notNullable();
        table.text('oldvalue');
        table.text('newvalue');
        table.string('user');
        table.timestamp('timestamp').defaultTo(db.fn.now());
        table.text('details');
      });
      console.log('Created asset_history table');
    }

    // Ensure temporary_assets has soft delete columns
    const hasTempTable = await db.schema.hasTable('temporary_assets');
    if (hasTempTable) {
      const tempColumns = await db('temporary_assets').columnInfo();
      if (!tempColumns['is_deleted']) {
        await db.schema.table('temporary_assets', table => {
          table.integer('is_deleted').defaultTo(0);
          table.string('deleted_at');
        });
        console.log('Added soft delete columns to temporary_assets');
      }
    }
  } catch (err) {
    console.error('Migration error (initialization):', err);
  }
}
initializeHistory();

// Unified logAssetHistory
async function logAssetHistory(assetId, action, oldValue, newValue, user, details = '', trx = null) {
  try {
    const timestamp = new Date().toISOString();
    const query = trx || db;
    await query('asset_history').insert(normalizeDBData({
      AssetID: assetId,
      Action: action,
      OldValue: oldValue,
      NewValue: newValue,
      User: user || 'web',
      Timestamp: timestamp,
      Details: details
    }));
  } catch (err) {
    console.error('[HISTORY] Failed to log:', err);
  }
}

// Unified logAudit
async function logAudit(user, action, details, assetId = 'N/A', severity = 'INFO', trx = null) {
    try {
        const timestamp = new Date().toISOString();
        const query = trx || db;
        await query('audit_log').insert(normalizeDBData({
            User: user || 'web',
            Action: action,
            Details: details,
            AssetId: assetId,
            Severity: severity,
            Timestamp: timestamp
        }));
    } catch (err) {
        console.error('[AUDIT] Failed to log audit:', err.message);
    }
}

function formatDisplayDate(val) {
    if (val == null || val === '') return '-';
    if (val instanceof Date && !isNaN(val.getTime())) {
        const d = String(val.getUTCDate()).padStart(2, '0');
        const m = String(val.getUTCMonth() + 1).padStart(2, '0');
        return `${d}-${m}-${val.getUTCFullYear()}`;
    }
    const text = String(val).trim();
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}-${iso[2]}-${iso[1]}`;
    const dmy = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
    if (dmy) return `${String(dmy[1]).padStart(2, '0')}-${String(dmy[2]).padStart(2, '0')}-${dmy[3]}`;
    return text;
}

// Helper to normalize Excel date numbers or various date formats to YYYY-MM-DD for DB
const normalizeDate = (val) => {
    if (val == null || val === '') return null;
    const pad = (n) => String(n).padStart(2, '0');
    const ymd = (year, month, day) => {
        const y = Number(year);
        const m = Number(month);
        const d = Number(day);
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
        return `${y}-${pad(m)}-${pad(d)}`;
    };
    if (val instanceof Date && !isNaN(val.getTime())) {
        return ymd(val.getUTCFullYear(), val.getUTCMonth() + 1, val.getUTCDate());
    }
    const text = String(val).trim();
    const dmy = text.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (dmy) return ymd(dmy[3], dmy[2], dmy[1]);
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return ymd(iso[1], iso[2], iso[3]);
    if (/^\d+(\.\d+)?$/.test(text)) {
        const serial = Math.floor(Number(text));
        if (serial > 20000 && serial < 80000) {
            const utc = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
            return ymd(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
        }
    }
    console.warn(`[DATE] Failed to normalize date value: "${val}"`);
    return null;
};

// QA Test Route
app.get('/api/test-ping', (req, res) => res.json({ pong: true, time: new Date().toISOString() }));

// Debug Endpoint
app.get('/api/debug/diagnose/:id', async (req, res) => {
  const id = req.params.id;
  
  let asset = null;
  let recent = [];
  let error = null;

  try {
    asset = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [id]).first();
    recent = await db('assets').select('id', 'itemname', 'lastupdated').orderBy('lastupdated', 'desc').limit(5);
    asset = normalizeResult(asset);
    recent = normalizeResult(recent);
  } catch (err) {
    error = err.message;
  }

  res.json({
    requested_id: id,
    found: !!asset,
    asset_data: asset,
    recent_assets: recent,
    error: error,
    env_port: process.env.PORT || 'default(8080)',
    cwd: process.cwd()
  });
});

// Increase payload limit for OCR uploads
app.use(express.json({ limit: '100mb' }));
app.use(express.urlencoded({ extended: true, limit: '100mb' }));

// DEBUG: Log all requests
app.use((req, res, next) => {
    // console.log(`[Request] ${req.method} ${req.url}`);
    // console.log(`[Cookies]`, req.headers.cookie);
    next();
});

// DEBUG Endpoint
app.get('/api/debug/cookies', (req, res) => {
    res.json({
        cookies: req.headers.cookie || '',
        parsed: parseCookies(req.headers.cookie || ''),
        ip: req.ip
    });
});

// --- Asset Lifecycle Endpoints ---
app.post('/api/assets/:id/sell', authenticateJWT, requirePermission('asset.sell'), async (req, res) => {
    try {
        const { id } = req.params;
        const { buyerName, saleDate, salePrice, invoiceNo, remarks } = req.body;
        const username = req.user.user_id || 'web';
        const overrideReason = manualOverride.requireOverride(req, {
            summary: 'Direct sale bypasses the Delivery Challan. Use a DC with Dispatch Reason = Sale.',
            changes: ['Status → Sold']
        });

        await db.transaction(async (trx) => {
            const asset = await trx('assets').where('id', id).first();
            if (!asset) throw new Error('Asset not found');
            if (Number(asset.is_retired || 0) === 1) {
                const err = new Error(`Asset is already ${asset.status || 'retired'}.`);
                err.status = 409;
                throw err;
            }

            const saleDetails = JSON.stringify({
                buyer: buyerName,
                date: saleDate,
                price: salePrice,
                invoice: invoiceNo,
                remarks: remarks
            });

            await trx('assets')
                .where('id', id)
                .update({
                    status: 'Sold',
                    is_retired: 1,
                    sale_details: saleDetails,
                    lastupdated: new Date().toISOString()
                });

            await logAssetHistory(id, 'ASSET_SOLD', asset.status, 'Sold', username, `Sold to ${buyerName} for ${salePrice}. Invoice: ${invoiceNo}`, trx);
            await logAssetHistory(id, 'MANUAL_OVERRIDE', asset.status, 'Sold', req.user?.username || username,
                `Reason: ${overrideReason}. Direct sale without a DC.`, trx);
        });

        await invalidateAssetsCache();
        res.json({ success: true });
    } catch (err) {
        if (manualOverride.isOverrideError(err)) return manualOverride.sendOverrideError(res, err);
        if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
        console.error('Sell asset error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/assets/:id/retire', authenticateJWT, requirePermission('asset.retire'), async (req, res) => {
    try {
        const { reason, note } = req.body || {};
        const result = await assetRetireService.retireAsset({
            assetId: req.params.id,
            reason,
            note,
            actor: req.user?.username || req.user?.user_id || 'web',
            logHistory: logAssetHistory
        });
        await invalidateAssetsCache();
        res.json({ success: true, ...result });
    } catch (err) {
        const status = err.status || 500;
        if (status >= 500) console.error('Retire asset error:', err);
        res.status(status).json({ success: false, error: err.message, reasonCode: err.reasonCode, details: err.details });
    }
});

app.post('/api/assets/:id/release-to-store', authenticateJWT, requirePermission('asset.release_to_store'), async (req, res) => {
    try {
        const { id } = req.params;
        const { condition, remarks } = req.body;
        const username = req.user.user_id || 'web';

        await db.transaction(async (trx) => {
            const assetRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [id.toLowerCase()]).first();
            const asset = normalizeResult(assetRow);
            if (!asset) return;

            // Use the Reliable Status Helper
            await updateAssetStatus(
                id,
                'In Store',
                {
                    condition: condition || 'Good',
                    currentlocation: 'Mumbai', // Reset to main hub on release
                    remarks: remarks ? `${asset.remarks || ''}\n[Inspection]: ${remarks}` : asset.remarks
                },
                trx,
                username,
                `Passed inspection. Condition: ${condition}. ${remarks}`,
                true // Recursive for sets
            );
        });

        await invalidateAssetsCache();
        res.json({ success: true });
    } catch (err) {
        console.error('Release asset error:', err);
        res.status(500).json({ error: err.message });
    }
});


app.get('/api/assets/retired', authenticateJWT, requirePermission('asset.view'), async (req, res) => {
    try {
        const assets = await db('assets')
            .where(function() {
                // An asset is retired if it's explicitly sold/scraped OR marked retired BUT NOT 'In Store'
                this.whereRaw('LOWER(status) = ?', ['sold'])
                    .orWhereRaw('LOWER(status) = ?', ['scraped'])
                    .orWhere(function() {
                        this.where('is_retired', 1)
                            .andWhereRaw('LOWER(status) != ?', ['in store']);
                    });
            })
            .andWhere(function () {
                this.where('is_deleted', 0).orWhereNull('is_deleted');
            })
            .orderBy('lastupdated', 'desc');
        
        const normalizedAssets = normalizeResult(assets).map(a => {
            // Force status to "Retired" if it's not Sold/Scraped but is in this list
            const currentStatus = (a.Status || a.status || '').toLowerCase();
            if (currentStatus !== 'sold' && currentStatus !== 'scraped') {
                return { ...a, Status: 'Retired', status: 'Retired' };
            }
            return a;
        });

        console.log(`[RETIRED] Found ${normalizedAssets.length} retired assets`);
        res.json(normalizedAssets);
    } catch (err) {
        console.error('Fetch retired assets error:', err);
        res.status(500).json({ error: err.message });
    }
});

/**
 * Recovery Center — platform soft-delete browse (multi-entity).
 * Phase 1 lists enabled entity types only (Assets).
 */
app.get('/api/recovery-center/entity-types', authenticateJWT, requirePermission('recovery.view'), async (req, res) => {
  try {
    res.json({
      entities: recoveryCenter.listEntityTypes({ includeDisabled: String(req.query.all || '') === '1' }),
      permanentDeleteEnabled: false
    });
  } catch (err) {
    console.error('Recovery Center entity-types error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/recovery-center/items', authenticateJWT, requirePermission('recovery.view'), async (req, res) => {
  try {
    const filters = {
      q: String(req.query.q || req.query.search || '').trim(),
      entityType: String(req.query.entityType || req.query.entity_type || '').trim() || null,
      deletedBy: String(req.query.deletedBy || req.query.deleted_by || '').trim() || null,
      deletedFrom: String(req.query.deletedFrom || req.query.deleted_from || '').trim() || null,
      deletedTo: String(req.query.deletedTo || req.query.deleted_to || '').trim() || null,
      sort: String(req.query.sort || 'deleted_at').trim(),
      sortDir: String(req.query.sortDir || 'desc').trim()
    };
    const items = await recoveryCenter.listDeletedItems(db, filters);
    res.json({ items, count: items.length, permanentDeleteEnabled: false });
  } catch (err) {
    console.error('Recovery Center list error:', err);
    res.status(500).json({ error: err.message });
  }
});

/** Badge total — sums recoverable counts across all enabled entity types. */
app.get('/api/recovery-center/summary', authenticateJWT, requirePermission('recovery.view'), async (req, res) => {
  try {
    const summary = await recoveryCenter.getRecoverableSummary(db);
    res.json(summary);
  } catch (err) {
    console.error('Recovery Center summary error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Authorization is entity-scoped inside recoveryCenter.restoreEntity (not hardcoded here).
app.post('/api/recovery-center/:entityType/:id/restore', authenticateJWT, requirePermission('recovery.restore'), async (req, res) => {
  try {
    const entityType = String(req.params.entityType || '').trim();
    const id = String(req.params.id || '').trim();
    const username = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';
    if (!entityType || !id) return res.status(400).json({ error: 'entityType and id are required.' });

    const result = await recoveryCenter.restoreEntity(db, entityType, id, {
      actor: username,
      user: req.user,
      recordDomainEvent,
      appendAudit,
      invalidateAssetsCache,
      applyQuantityEvent
    });
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('Recovery Center restore error:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

/**
 * Legacy asset recycle-bin endpoint — delegates to Recovery Center (Assets only).
 */
app.get('/api/assets/recycle-bin', authenticateJWT, requirePermission('recovery.view'), async (req, res) => {
  try {
    const items = await recoveryCenter.listDeletedItems(db, {
      entityType: INV_ENTITY_TYPES.ASSET,
      q: String(req.query.q || req.query.search || '').trim()
    });
    const assets = items.map((i) => ({
      ...(i.raw || {}),
      ID: i.entity_id,
      ItemName: i.name,
      DeletedAt: i.deleted_at,
      DeletedBy: i.deleted_by,
      CurrentLocation: i.original_location,
      Category: i.raw?.category || i.raw?.Category || i.raw?.type || ''
    }));
    res.json({ assets, count: assets.length });
  } catch (err) {
    console.error('Fetch recycle bin error:', err);
    res.status(500).json({ error: err.message });
  }
});

// --- Asset History Endpoint ---
app.get('/api/assets/:id/history', authenticateJWT, requireAnyPermission('view.assets', 'view.history'), async (req, res) => {
  try {
    const { id } = req.params;
    const history = await db('asset_history').whereRaw('LOWER(assetid) = LOWER(?)', [id]).orderBy('timestamp', 'desc');
    res.json({ success: true, history: normalizeResult(history) });
  } catch (err) {
    console.error('[HISTORY] Fetch error:', err);
    res.status(500).json({ error: err.message });
  }
});

function parseCookies(header) {
  const list = {};
  if (!header) return list;
  header.split(';').forEach(cookie => {
    const parts = cookie.split('=');
    const key = parts.shift();
    const value = parts.join('=');
    if (!key) return;
    list[key.trim()] = decodeURIComponent((value || '').trim());
  });
  return list;
}

// ... (existing helper functions) ...

// --- DB Migrations for Auth ---
async function initializeAuthTables() {
    // Do not FLUSHALL / wipe all Redis DBs on startup — auth (DB1) and products (DB2)
    // live there. Zoho keys on DB0 already carry TTLs.
    try {
        console.log('[STARTUP] Skipping full Redis flush (auth/product caches preserved).');
    } catch (e) {
        console.warn('[STARTUP] Cache startup note failed (non-critical):', e.message);
    }

    try {
        const hasTokens = await db.schema.hasTable('auth_tokens');
        if (!hasTokens) {
            await db.schema.createTable('auth_tokens', table => {
                table.increments('id').primary();
                table.string('user_id').notNullable();
                table.text('token_hash').notNullable();
                table.string('expires_at').notNullable();
                table.string('created_at').notNullable();
            });
            await db.schema.table('auth_tokens', table => {
                table.index('token_hash', 'idx_auth_tokens_hash');
            });
        }

        const hasResets = await db.schema.hasTable('password_resets');
        if (!hasResets) {
            await db.schema.createTable('password_resets', table => {
                table.increments('id').primary();
                table.string('email').notNullable();
                table.text('token_hash').notNullable();
                table.string('expires_at').notNullable();
                table.string('created_at').notNullable();
            });
            await db.schema.table('password_resets', table => {
                table.index('token_hash', 'idx_password_resets_hash');
            });
        }

        if (await db.schema.hasTable('users') && !(await db.schema.hasColumn('users', 'status'))) {
            await db.schema.alterTable('users', (table) => {
                table.string('status', 16).notNullable().defaultTo('ACTIVE');
            });
        }
        if (await db.schema.hasTable('password_resets') && !(await db.schema.hasColumn('password_resets', 'used_at'))) {
            await db.schema.alterTable('password_resets', (table) => {
                table.timestamp('used_at').nullable();
            });
        }
        console.log('Auth tables checked/created in Knex');
    } catch (err) {
        console.error('Auth migration error:', err);
    }
}
initializeAuthTables();

async function initializeHierarchyFolders() {
    try {
        const itRoot = await db('asset_folders').where('name', 'IT Assets').first();
        if (!itRoot) return;

        const foldersToEnsure = [
            { id: 'Hardware', name: 'Hardware', parentid: itRoot.id, module: 'IT', icon: '💻' },
            { id: 'Networking', name: 'Networking', parentid: itRoot.id, module: 'IT', icon: '🌐' },
            { id: 'Media & Others', name: 'Media & Others', parentid: itRoot.id, module: 'IT', icon: '📁' }
        ];

        for (const f of foldersToEnsure) {
            const exists = await db('asset_folders').where('id', f.id).first();
            if (!exists) {
                console.log(`[STARTUP] Creating hierarchy folder: ${f.name}`);
                await db('asset_folders').insert({
                    id: f.id,
                    name: f.name,
                    parentid: f.parentid,
                    module: f.module,
                    icon: f.icon,
                    timestamp: new Date().toISOString()
                });
            } else if (!exists.icon || exists.icon.includes('?')) {
                console.log(`[STARTUP] Repairing corrupted/missing icon for folder: ${f.name}`);
                await db('asset_folders').where('id', f.id).update({ icon: f.icon });
            }
        }


        // --- SELF-HEALING: Repair corrupted asset_kinds icons ---
        const corruptedKinds = await db('asset_kinds').where('icon', 'like', '%?%').orWhereNull('icon');
        if (corruptedKinds.length > 0) {
            console.log(`[STARTUP] Found ${corruptedKinds.length} corrupted/missing asset_kinds icons. Repairing...`);
            
            const repairMap = {
                'Laptop': '/static/icons/laptop.svg',
                'Desktop': '/static/icons/desktop.svg',
                'Monitor': '/static/icons/monitor.svg',
                'Server': '/static/icons/server.svg',
                'Switch': '/static/icons/switch.svg',
                'Camera': '/static/icons/camera.svg',
                'Keyboard': '⌨️',
                'Mouse': '🖱️',
                'License': '🔑',
                'Router': '📶',
                'Networking': '/static/icons/networking.svg',
                'Hardware': '/static/icons/hardware.svg',
                'Software': '/static/icons/software.svg',
                'Cables': '🔌',
                'Cable': '🔌',
                'Accessory': '⌨️',
                'Printer': '🖨️',
                'Projector': '📽️',
                'Scanner': '📠',
                'UPS': '🔋',
                'Rack': '🗄️',
                'Data Drives': '💾'
            };


            for (const kind of corruptedKinds) {
                const repairIcon = repairMap[kind.name] || '📦';
                console.log(`[STARTUP] Repairing Kind ${kind.name}: ${kind.icon || 'NULL'} -> ${repairIcon}`);
                await db('asset_kinds').where('name', kind.name).update({ icon: repairIcon });
            }
            console.log('[STARTUP] Asset kinds icons repaired.');
        }

    } catch (err) {
        console.error('Hierarchy initialization error:', err);
    }
}
initializeHierarchyFolders();

// --- SERVICE PORTAL: Job Card API ---
app.post('/api/service/job-cards', authenticateJWT, async (req, res) => {
    try {
        const { category } = req.user;
        const targetDb = getDbForCategory(category);
        
        const jobData = {
            job_card_no: req.body.jobCardNo,
            job_date: req.body.jobDate,
            customer_name: req.body.customerName,
            customer_address: req.body.customerAddress,
            contact_person: req.body.contactPerson,
            contact_no: req.body.contactNo,
            brand_make: req.body.brandMake,
            model_name: req.body.modelName,
            serial_no: req.body.serialNo,
            acc1: req.body.acc1,
            acc2: req.body.acc2,
            acc3: req.body.acc3,
            acc4: req.body.acc4,
            receiving_engineer: req.body.receivingEngineer,
            type_amc: req.body.typeAMC === 'on' || req.body.typeAMC === true,
            type_warranty: req.body.typeWarranty === 'on' || req.body.typeWarranty === true,
            type_no_warranty: req.body.typeNoWarranty === 'on' || req.body.typeNoWarranty === true,
            type_other: req.body.typeOther === 'on' || req.body.typeOther === true,
            reported_problem: req.body.reportedProblem,
            action_taken: req.body.actionTaken,
            fault_found: req.body.faultFound,
            fault_sn: req.body.faultSN,
            parts_replaced: req.body.partsReplaced,
            parts_sn: req.body.partsSN,
            conclusion: req.body.conclusion,
            status: 'Pending',
            created_at: new Date().toISOString()
        };

        const [id] = await targetDb('job_cards').insert(jobData).returning('id');
        
        await logAudit(req.user.username, 'CREATE_JOB_CARD', `Created job card ${jobData.job_card_no} for ${jobData.customer_name}`);
        
        res.status(201).json({ success: true, id, jobCardNo: jobData.job_card_no });
    } catch (err) {
        console.error('[SERVICE] Failed to save job card:', err);
        res.status(500).json({ error: 'Database error', details: err.message });
    }
});

app.get('/api/service/job-cards', authenticateJWT, async (req, res) => {
    try {
        const { category } = req.user;
        const targetDb = getDbForCategory(category);
        const cards = await targetDb('job_cards').orderBy('created_at', 'desc');
        res.json(cards);
    } catch (err) {
        console.error('[SERVICE] Failed to fetch job cards:', err);
        res.status(500).json({ error: 'Database error' });
    }
});

app.get('/api/service/next-job-number', authenticateJWT, async (req, res) => {
    try {
        const { category } = req.user;
        const targetDb = getDbForCategory(category);
        
        // Find the highest counter for the current year
        const currentYear = new Date().getFullYear().toString().slice(-2);
        const prefix = `JC_%_%_${currentYear}`;
        
        const lastCard = await targetDb('job_cards')
            .where('job_card_no', 'like', prefix)
            .orderBy('job_card_no', 'desc')
            .first();
            
        let nextNo = 1;
        if (lastCard) {
            // Extract the XXXX part from JC_XXXX_YY
            const parts = lastCard.job_card_no.split('_');
            if (parts.length === 3) {
                nextNo = parseInt(parts[1]) + 1;
            }
        }
        
        res.json({ nextNo });
    } catch (err) {
        console.error('[SERVICE] Failed to get next job number:', err);
        res.status(500).json({ error: 'Database error' });
    }
});

// --- CUSTOMERS API ---
app.get('/api/service/customers', authenticateJWT, async (req, res) => {
    try {
        const { category } = req.user;
        const targetDb = getDbForCategory(category);
        const customers = await targetDb('customers').orderBy('name', 'asc');
        res.json(customers);
    } catch (err) {
        console.error('[SERVICE] Failed to fetch customers:', err);
        res.status(500).json({ error: 'Database error' });
    }
});

app.post('/api/service/customers', authenticateJWT, async (req, res) => {
    try {
        const { category } = req.user;
        const targetDb = getDbForCategory(category);
        const customerData = {
            name: req.body.name,
            address: req.body.address,
            contact_person: req.body.contactPerson,
            contact_no: req.body.contactNo,
            email: req.body.email,
            created_at: new Date().toISOString()
        };
        const [id] = await targetDb('customers').insert(customerData).returning('id');
        res.status(201).json({ success: true, id });
    } catch (err) {
        console.error('[SERVICE] Failed to save customer:', err);
        res.status(500).json({ error: 'Database error' });
    }
});

// --- Auth Endpoints ---

app.post('/api/auth/login', ...authWriteGuards(), async (req, res) => {
  const { username, password, category, rememberMe } = req.body || {};
  const loginCategory = normalizeLoginCategory(category);
  const remember = isRememberMeRequested(rememberMe);
  console.log(`[AUTH] Login attempt for: ${String(username || '').slice(0, 80)} (${loginCategory}) rememberMe=${remember}`);

  if (!consumeAuthRateLimit(`login:${authClientKey(req)}`, 20, 15 * 60 * 1000)) {
    return res.status(429).json({ error: 'Too many attempts. Please try again later.', message: 'Too many attempts. Please try again later.' });
  }

  if (!username || !password) {
    return res.status(400).json({ error: AUTH_INVALID_CREDENTIALS, message: AUTH_INVALID_CREDENTIALS });
  }
  try {
    const user = await getUserFromDb(username, loginCategory);
    if (!user || isAccountDisabled(user)) {
      return res.status(401).json({ error: AUTH_INVALID_CREDENTIALS, message: AUTH_INVALID_CREDENTIALS });
    }

    const targetDb = getDbForCategory(loginCategory);
    const stored = user.password || '';
    let passwordMatch = false;

    if (passwordService.looksLikeBcrypt(stored)) {
      passwordMatch = await passwordService.comparePassword(password, stored);
    } else {
      passwordMatch = stored === password;
      if (passwordMatch) {
        console.log(`[AUTH] Upgrading legacy password hash for ${user.username}`);
        const newHash = await passwordService.hashPassword(password);
        await targetDb('users').whereRaw('LOWER(username) = LOWER(?)', [user.username]).update({ password: newHash });
      }
    }

    if (!passwordMatch) {
      return res.status(401).json({ error: AUTH_INVALID_CREDENTIALS, message: AUTH_INVALID_CREDENTIALS });
    }

    if (isMustChangePassword(user)) {
      if (!consumeAuthRateLimit(`forgot:${authClientKey(req)}`, 8, 15 * 60 * 1000)) {
        return res.status(429).json({ error: 'Too many attempts. Please try again later.', message: 'Too many attempts. Please try again later.' });
      }
      const issued = await issuePasswordResetMail(req, user, 'setup');
      if (issued.stored === false) {
        return res.status(500).json({ ok: false, mustChangePassword: true, message: 'Failed to issue reset token.' });
      }
      const hint = issued.toAddress ? maskEmailAddress(issued.toAddress) : '';
      const payload = {
        ok: true,
        mustChangePassword: true,
        setupToken: issued.resetToken,
        emailSent: Boolean(issued.emailSent),
        message: issued.emailSent && hint
          ? `Check ${hint} for a link, or set a new password on this screen.`
          : 'Set a new password to continue. A confirmation email could not be sent until SMTP is updated in Settings.'
      };
      if (!issued.emailSent) {
        payload.reasonCode = 'FORGOT_PASSWORD_EMAIL_DELIVERY_NOT_CONFIGURED';
      }
      if (issued.devFallback && !issued.emailSent) {
        payload.devResetLink = issued.resetLink;
      }
      console.log(`[AUTH] Login deferred pending password setup for: ${user.username} emailSent=${Boolean(issued.emailSent)}`);
      return res.json(payload);
    }

    const { token, claims } = signJwtForUser(user, loginCategory);

    // Session cookie: omitted Max-Age so a browser restart drops auth unless Remember Me is set.
    res.cookie(JWT_COOKIE_NAME, token, getAuthCookieOptions(req));

    if (remember) {
        const rememberToken = tokenService.generateToken();
        await tokenService.storeRememberToken(user.username, rememberToken, AUTH_REMEMBER_DAYS);
        res.cookie(REMEMBER_COOKIE_NAME, rememberToken, getAuthCookieOptions(req, AUTH_REMEMBER_MAX_AGE_MS));
    } else {
        res.cookie(REMEMBER_COOKIE_NAME, '', getAuthCookieOptions(req, 0));
    }

    console.log(`[AUTH] Login successful for: ${user.username}`);
    const permissionsSet = new Set(rolePermissionCache[user.role] || []);
    const permissions = Array.from(permissionsSet);

    res.json({
      ok: true,
      user: {
        id: claims.user_id,
        username: user.username,
        fullname: user.fullname,
        role: claims.role,
        projectId: user.project_id,
        clientId: user.client_id,
        department: user.department,
        permissions: permissions,
        category: loginCategory
      }
    });
  } catch (err) {
    console.error('[AUTH] Login error:', err);
    res.status(500).json({ error: 'Internal server error', message: 'Internal server error' });
  }
});

app.post('/api/auth/logout', ...authWriteGuards(), async (req, res) => {
  const cookies = parseCookies(req.headers.cookie || '');
  if (cookies[REMEMBER_COOKIE_NAME]) {
      await tokenService.invalidateRememberToken(cookies[REMEMBER_COOKIE_NAME]);
  }

  res.cookie(JWT_COOKIE_NAME, '', getAuthCookieOptions(req, 0));
  res.cookie(REMEMBER_COOKIE_NAME, '', getAuthCookieOptions(req, 0));

  res.json({ ok: true, message: 'Logged out' });
});

app.get('/api/auth/me', async (req, res) => {
    try {
        const cookies = parseCookies(req.headers.cookie || '');

        // 1. Try standard JWT check first
        let token = null;
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
            token = authHeader.slice(7).trim();
        } else {
            token = cookies[JWT_COOKIE_NAME];
        }

        if (token) {
            try {
                const decoded = jwt.verify(token, JWT_SECRET);
                let user = await db('users').whereRaw('LOWER(username) = LOWER(?)', [decoded.user_id]).first();
                user = normalizeResult(user);

                if (user) {
                    if (isAccountDisabled(user)) {
                        return res.status(401).json({ error: AUTH_INVALID_CREDENTIALS, message: AUTH_INVALID_CREDENTIALS });
                    }
                    if (rejectIfMustChangePassword(req, res, user)) return;
                    if (!authHeader && sessionRenewalDue(decoded)) {
                        const { token: renewed } = signJwtForUser(user, decoded.category || null);
                        res.cookie(JWT_COOKIE_NAME, renewed, getAuthCookieOptions(req));
                    }
                    const permissionsSet = new Set(rolePermissionCache[decoded.role] || []);
                    const permissions = Array.from(permissionsSet);
                    return res.json({
                        ok: true,
                        user: {
                            id: decoded.user_id,
                            username: user.username,
                            fullname: user.fullname,
                            role: decoded.role,
                            permissions: permissions,
                            projectId: user.project_id,
                            clientId: user.client_id,
                            category: decoded.category || decoded.company_id
                        }
                    });
                }
            } catch (e) {}
        }

        // 2. Try Remember Me
        const rememberToken = cookies[REMEMBER_COOKIE_NAME];
        if (rememberToken) {
            const userId = await tokenService.verifyRememberToken(rememberToken);
            if (userId) {
                let user = await db('users').whereRaw('LOWER(username) = LOWER(?)', [userId]).first();
                user = normalizeResult(user);

                if (user) {
                    if (isAccountDisabled(user)) {
                        return res.status(401).json({ error: AUTH_INVALID_CREDENTIALS, message: AUTH_INVALID_CREDENTIALS });
                    }
                    if (rejectIfMustChangePassword(req, res, user)) return;
                    const category = 'IT';
                    const { token: newToken, claims } = signJwtForUser(user, category);
                    
                    res.cookie(JWT_COOKIE_NAME, newToken, getAuthCookieOptions(req));

                    const permissionsSet = new Set(rolePermissionCache[claims.role] || []);
                    const permissions = Array.from(permissionsSet);

                    return res.json({
                        ok: true,
                        user: {
                            id: claims.user_id,
                            username: user.username,
                            fullname: user.fullname,
                            role: claims.role,
                            permissions: permissions,
                            projectId: user.project_id,
                            clientId: user.client_id,
                            category: category
                        }
                    });
                }
            }
        }

        return res.status(401).json({ error: 'Not authenticated', message: 'Your session has expired. Please sign in again.' });
    } catch (err) {
        console.error('Session check error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.post('/api/auth/forgot-password', ...authWriteGuards(), async (req, res) => {
    try {
        if (!consumeAuthRateLimit(`forgot:${authClientKey(req)}`, 8, 15 * 60 * 1000)) {
            return res.status(429).json({ ok: false, message: 'Too many attempts. Please try again later.' });
        }

        const smtpReady = emailService.isConfigured();
        const devFallback = allowAuthDevResetLink(req);
        if (!smtpReady && !devFallback) {
            console.error('FORGOT_PASSWORD_EMAIL_DELIVERY_NOT_CONFIGURED');
            return res.status(503).json({
                ok: false,
                message: 'Password reset is temporarily unavailable.',
                reasonCode: 'FORGOT_PASSWORD_EMAIL_DELIVERY_NOT_CONFIGURED'
            });
        }

        const needle = String((req.body && (req.body.email || req.body.username)) || '').trim();
        let user = null;
        if (needle) {
            user = await db('users')
                .where(function () {
                    this.whereRaw('LOWER(username) = LOWER(?)', [needle])
                        .orWhereRaw(`LOWER(COALESCE(email, '')) = LOWER(?)`, [needle]);
                })
                .first();
            user = normalizeResult(user);
        }

        const payload = { ok: true, message: AUTH_FORGOT_NEUTRAL };
        if (!smtpReady) {
            payload.reasonCode = 'FORGOT_PASSWORD_EMAIL_DELIVERY_NOT_CONFIGURED';
        }

        if (!user || isAccountDisabled(user)) {
            return res.json(payload);
        }

        const issued = await issuePasswordResetMail(req, user, 'reset');
        if (issued.stored === false) {
            console.error('[AUTH] Failed to persist password reset token; aborting.');
            return res.status(500).json({ ok: false, message: 'Failed to issue reset token.' });
        }

        if (devFallback && !issued.emailSent) {
            payload.devResetLink = issued.resetLink;
        }
        res.json(payload);
    } catch (err) {
        console.error('Forgot password error:', err);
        res.status(500).json({ ok: false, message: 'Internal server error' });
    }
});

app.post('/api/auth/reset-password', ...authWriteGuards(), async (req, res) => {
    try {
        const { token, newPassword, confirmPassword } = req.body || {};
        const passwordError = passwordService.validatePassword(newPassword, confirmPassword);
        if (passwordError) {
            return res.status(400).json({ error: passwordError, message: passwordError });
        }
        const inspected = await tokenService.inspectResetToken(token);
        if (inspected.status === 'expired') {
            return res.status(400).json({ error: 'This password reset link has expired.', message: 'This password reset link has expired.' });
        }
        if (inspected.status === 'used' || inspected.status === 'invalid' || !inspected.username) {
            return res.status(400).json({ error: 'This password reset link is no longer valid.', message: 'This password reset link is no longer valid.' });
        }
        const username = inspected.username;
        const current = normalizeResult(await db('users').whereRaw('LOWER(username) = LOWER(?)', [username]).first());
        if (current && current.password && await passwordService.comparePassword(newPassword, current.password)) {
            return res.status(400).json({
                error: 'Choose a new password that is different from your current password.',
                message: 'Choose a new password that is different from your current password.'
            });
        }
        const passwordHash = await passwordService.hashPassword(newPassword);
        const updateData = { password: passwordHash };
        if (await db.schema.hasColumn('users', 'must_change_password')) {
            updateData.must_change_password = false;
        }
        await db('users').whereRaw('LOWER(username) = LOWER(?)', [username]).update(updateData);
        await tokenService.invalidateAllUserTokens(username);
        await tokenService.consumeResetToken(token);
        await invalidateAuthUserCache(username);
        res.json({ ok: true, message: 'Your password has been reset. Please sign in.' });
    } catch (err) {
        console.error('Reset password error:', err);
        res.status(500).json({ error: 'Internal server error', message: 'Internal server error' });
    }
});

function buildUserClaims(user, category) {
  const companyId = user.company_id || user.client_id || DEFAULT_COMPANY_ID || DEFAULT_COMPANY_NAME;
  return {
    user_id: String(user.username || user.id),
    role: user.role || 'employee',
    company_id: String(companyId),
    category: category || null,
    department: user.department || null
  };
}

function signJwtForUser(user, category) {
  const claims = buildUserClaims(user, category);
  const payload = {
    user_id: claims.user_id,
    role: claims.role,
    company_id: claims.company_id,
    department: claims.department,
    category: claims.category
  };
  const token = jwt.sign(payload, JWT_SECRET, {
    algorithm: 'HS256',
    // Renewal waits up to SESSION_RENEW_AFTER_SECONDS, so add it to guarantee the full idle window.
    expiresIn: JWT_EXPIRES_IN_SECONDS + SESSION_RENEW_AFTER_SECONDS
  });
  return { token, claims };
}

function sessionRenewalDue(decoded) {
  const issuedAt = Number(decoded && decoded.iat);
  if (!Number.isFinite(issuedAt)) return false;
  return (Date.now() / 1000) - issuedAt >= SESSION_RENEW_AFTER_SECONDS;
}

/**
 * Re-issue the auth cookie from the current user row (same claims as login).
 * @returns {Promise<'renewed'|'disabled'>}
 */
async function renewSessionCookie(req, res, decoded) {
  const user = await getUserFromDb(decoded.user_id, normalizeLoginCategory(decoded.category || 'IT'));
  if (!user || isAccountDisabled(user)) return 'disabled';
  const { token } = signJwtForUser(user, decoded.category || null);
  res.cookie(JWT_COOKIE_NAME, token, getAuthCookieOptions(req));
  return 'renewed';
}

function authenticateJWT(req, res, next) {
  try {
    let token = null;
    let fromCookie = false;
    const authHeader = req.headers.authorization || req.headers.Authorization;
    if (authHeader && typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      const cookies = parseCookies(req.headers.cookie || '');
      if (cookies[JWT_COOKIE_NAME]) {
        token = cookies[JWT_COOKIE_NAME];
        fromCookie = true;
      }
    }
    if (!token) {
      console.log(`[AUTH] No token found for request to ${req.path}`);
      return res.status(401).json({ error: 'Authentication required' });
    }
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded || !decoded.user_id || !decoded.role || !decoded.company_id) {
      console.log(`[AUTH] Invalid token payload for ${req.path}`);
      return res.status(401).json({ error: 'Invalid token payload' });
    }
    req.user = {
      user_id: String(decoded.user_id),
      role: String(decoded.role),
      company_id: String(decoded.company_id),
      department: decoded.department || null,
      category: decoded.category || null
    };
    if (fromCookie && sessionRenewalDue(decoded)) {
      return renewSessionCookie(req, res, decoded)
        .then((outcome) => {
          if (outcome === 'disabled') {
            res.cookie(JWT_COOKIE_NAME, '', getAuthCookieOptions(req, 0));
            return res.status(401).json({ error: 'Invalid token', message: AUTH_INVALID_CREDENTIALS });
          }
          return next();
        })
        .catch((renewErr) => {
          console.warn(`[AUTH] Session renewal skipped for ${req.path}: ${renewErr.message}`);
          return next();
        });
    }
    return next();
  } catch (err) {
    console.log(`[AUTH] Token verification failed for ${req.path}: ${err.message}`);
    if (err && err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired', message: 'Your session has expired. Please sign in again.' });
    }
    return res.status(401).json({ error: 'Invalid token', message: 'Invalid token' });
  }
}

function authorizeRoles() {
  const allowedRoles = Array.from(arguments);
  return function (req, res, next) {
    if (!req.user || !req.user.role) {
      console.log(`[AUTH] authorizeRoles: No user/role for ${req.path}`);
      return res.status(401).json({ error: 'Authentication required' });
    }
    // superuser bypasses all role checks
    if (req.user.role === 'superuser') {
      return next();
    }
    const aliases = ROLE_AUTHORIZE_ALIASES[req.user.role] || [req.user.role];
    const matched = allowedRoles.length === 0 || allowedRoles.some((allowed) => allowed === req.user.role || aliases.includes(allowed));
    if (!matched) {
      console.log(`[AUTH] authorizeRoles: Access denied for ${req.user.user_id}. Role: ${req.user.role}. Allowed: ${allowedRoles}`);
      return res.status(403).json({ error: 'Forbidden' });
    }
    return next();
  };
}

let rolePermissionCache = {};

const AUTH_ROLE_PERMS_KEY = 'auth:role_perms';
const AUTH_ROLE_PERMS_TTL_SEC = 24 * 60 * 60; // 24h; explicit reload on RBAC writes
const AUTH_USER_TTL_SEC = 180;

function rolePermsMapToPlain(map) {
  const plain = {};
  for (const [role, set] of Object.entries(map || {})) {
    plain[role] = Array.from(set || []);
  }
  return plain;
}

function plainToRolePermsMap(plain) {
  const map = {};
  for (const [role, keys] of Object.entries(plain || {})) {
    map[role] = new Set(Array.isArray(keys) ? keys : []);
  }
  return map;
}

async function persistRolePermissionsToRedis(map) {
  try {
    await cache.auth.set(AUTH_ROLE_PERMS_KEY, rolePermsMapToPlain(map), AUTH_ROLE_PERMS_TTL_SEC);
  } catch (err) {
    console.warn('[AUTH] Failed to write role permissions to Redis:', err.message);
  }
}

async function loadRolePermissionsIntoCache() {
  try {
    const rows = await db('role_permissions').select('role_name', 'permission_key');
      
    const map = {};
    rows.forEach(row => {
      const normalized = normalizeResult(row);
      const roleName = normalized.role_name; 
      const permKey = normalized.permission_key;
      
      if (!map[roleName]) {
        map[roleName] = new Set();
      }
      map[roleName].add(permKey);
    });
    rolePermissionCache = map;
    await persistRolePermissionsToRedis(map);
    console.log(`[AUTH] Loaded ${rows.length} permissions for ${Object.keys(map).length} roles into cache (memory + Redis DB ${cache.AUTH_DB}).`);
  } catch (err) {
    console.error('Error loading role permissions into cache:', err);
    // Fall back to Redis copy if Postgres load failed mid-flight
    try {
      const cached = await cache.auth.get(AUTH_ROLE_PERMS_KEY);
      if (cached && typeof cached === 'object') {
        rolePermissionCache = plainToRolePermsMap(cached);
        console.warn('[AUTH] Using Redis-backed role permissions after Postgres load failure.');
        return;
      }
    } catch (_) { /* ignore */ }
    rolePermissionCache = {};
  }
}

function hasPermission(roleName, permissionKey) {
  // Centralized superuser bypass only — admin uses stored role_permissions.
  if (roleName === 'superuser') return true;
  const set = rolePermissionCache[roleName];
  if (!set) return false;
  return permissionEquivalents(permissionKey).some((k) => set.has(k));
}

async function invalidateAuthUserCache(username) {
  const key = String(username || '').trim();
  if (!key) return;
  await cache.auth.del(`auth:user:${key.toLowerCase()}`);
}

/** Async: permission keys for a username from role cache (no login injection). */
async function getPermissionsForUser(userIdOrName) {
  const key = String(userIdOrName || '').trim();
  if (!key) return [];
  const cacheKey = `auth:user:${key.toLowerCase()}`;
  let snap = await cache.auth.get(cacheKey);
  if (!snap || !snap.role) {
    let user = await db('users').whereRaw('LOWER(username) = LOWER(?)', [key]).first();
    if (!user) {
      user = await db('users').where({ username: key }).first();
    }
    user = normalizeResult(user);
    if (!user) return [];
    snap = {
      username: user.username,
      role: String(user.role || '').trim(),
      category: user.category || user.department || null
    };
    await cache.auth.set(cacheKey, snap, AUTH_USER_TTL_SEC);
  }
  const role = String(snap.role || '').trim();
  if (role === 'superuser') return ['*'];
  return Array.from(rolePermissionCache[role] || []);
}

function requirePermission(permissionKey) {
  return function (req, res, next) {
    if (!req.user || !req.user.role) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!hasPermission(req.user.role, permissionKey)) {
      return res.status(403).json({ error: 'Forbidden', required: permissionKey });
    }
    return next();
  };
}

function requireAnyPermission() {
  const keys = Array.from(arguments);
  return function (req, res, next) {
    if (!req.user || !req.user.role) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (keys.some((key) => hasPermission(req.user.role, key))) {
      return next();
    }
    return res.status(403).json({ error: 'Forbidden' });
  };
}

try {
  require('./project-map/routes')({ app, authenticateJWT, requirePermission });
  require('./project-map/db').ready()
    .then(() => {
      require('./project-map/jobRunner').start();
      console.log('[ProjectMap] module ready');
    })
    .catch((err) => {
      console.warn('[ProjectMap] database not ready:', err.message);
    });
} catch (err) {
  console.warn('[ProjectMap] routes not mounted:', err.message);
}

// --- Initialize Permissions Cache ---
loadRolePermissionsIntoCache().then(() => {
  console.log('[AUTH] Permissions cache initialized from PostgreSQL');
});
// ---------------------------

// App and middleware initialized at top of file
// const app = express()
// app.use(express.json({ limit: '100mb' }))
// app.use(express.urlencoded({ limit: '100mb', extended: true }))

function parseQtyNumber(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

function normalizeQtyUnit(unit) {
  const u = String(unit || '').trim()
  return u.length ? u : null
}

function getRequestActor(req) {
  return req.headers['x-user'] || 'web'
}

async function getUserFromDb(username, category = 'IT') {
  const needle = String(username || '').trim();
  if (!needle) return null
  const targetDb = getDbForCategory(category);
  const hasEmail = await targetDb.schema.hasColumn('users', 'email');
  let query = targetDb('users').whereRaw('LOWER(username) = LOWER(?)', [needle]);
  if (hasEmail) {
    query = query.orWhereRaw(`LOWER(COALESCE(email, '')) = LOWER(?)`, [needle]);
  }
  const user = await query.first();
  return normalizeResult(user);
}

// Helper to require admin role
async function requireAdmin(req) {
  // Try to use req.user from JWT first
  if (req.user && (req.user.role === 'admin' || req.user.role === 'superuser' || req.user.role === 'it_manager')) {
    return req.user;
  }
  // Fallback to DB lookup via x-user header for backward compatibility
  const username = String(req.headers['x-user'] || '')
  if (!username) return null;
  const user = await getUserFromDb(username)
  if (!user || (user.role !== 'admin' && user.role !== 'superuser' && user.role !== 'it_manager')) return null
  return user
}

// Helper to require superuser role
async function requireSuperuser(req) {
  // Try to use req.user from JWT first
  if (req.user && req.user.role === 'superuser') {
    return req.user;
  }
  // Fallback to DB lookup via x-user header
  const username = String(req.headers['x-user'] || '')
  if (!username) return null;
  const user = await getUserFromDb(username)
  if (!user || user.role !== 'superuser') return null
  return user
}

// User Management Endpoints
app.get('/api/users', authenticateJWT, async (req, res) => {
    try {
        let users = await db('users').select('id', 'username', 'fullname', 'role', 'company_id', 'client_id', 'project_id', 'department', 'designation');
        res.json(normalizeResult(users));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/users', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
    try {
        const admin = await requireAdmin(req);
        if (!admin) return res.status(403).json({ error: 'Forbidden: Admin access required' });

        const { username, password, fullname, role, company_id, client_id, project_id, department, designation } = req.body;
        if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });

        // Check if user already exists
        const existing = await db('users').whereRaw('LOWER(username) = LOWER(?)', [username]).first();
        if (existing) return res.status(400).json({ error: 'Username already exists' });

        const passwordHash = await bcrypt.hash(password, 12);
        const userData = {
            username,
            password: passwordHash,
            fullname: fullname || username,
            role: role || 'user',
            company_id: company_id || admin.company_id || DEFAULT_COMPANY_ID,
            client_id: client_id || null,
            project_id: project_id || null,
            department: department || null,
            designation: designation || null
        };
        if (await db.schema.hasColumn('users', 'must_change_password')) {
            userData.must_change_password = true;
        }

        await db('users').insert(normalizeDBData(userData));

        await invalidateAuthUserCache(username);
        res.json({ success: true, message: 'User created successfully' });
    } catch (err) {
        console.error('Create user error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/users/:username', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
    try {
        const admin = await requireAdmin(req);
        if (!admin) return res.status(403).json({ error: 'Forbidden: Admin access required' });

        const { username } = req.params;
        const { password, fullname, role, company_id, client_id, project_id, department, designation } = req.body;

        const updateData = {
            fullname,
            role,
            company_id,
            client_id,
            project_id,
            department,
            designation
        };

        // Clean undefined
        Object.keys(updateData).forEach(key => updateData[key] === undefined && delete updateData[key]);

        if (password) {
            updateData.password = await bcrypt.hash(password, 12);
            if (await db.schema.hasColumn('users', 'must_change_password')) {
                updateData.must_change_password = true;
            }
        }

        await db('users').whereRaw('LOWER(username) = LOWER(?)', [username]).update(normalizeDBData(updateData));

        await invalidateAuthUserCache(username);
        res.json({ success: true, message: 'User updated successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/users/:username', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
    try {
        const admin = await requireSuperuser(req);
        if (!admin) return res.status(403).json({ error: 'Forbidden: Superuser access required' });

        const { username } = req.params;
        if (username === admin.username) return res.status(400).json({ error: 'Cannot delete yourself' });

        await db('users').whereRaw('LOWER(username) = LOWER(?)', [username]).delete();

        await invalidateAuthUserCache(username);
        res.json({ success: true, message: 'User deleted successfully' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/roles', authenticateJWT, async (req, res) => {
    try {
        const roles = await db('roles').select('*');
        res.json(normalizeResult(roles));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/permissions', authenticateJWT, async (req, res) => {
    try {
        const perms = await db('permissions').select('*');
        res.json(normalizeResult(perms));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/role-permissions', authenticateJWT, async (req, res) => {
    try {
        const rows = await db('role_permissions').select('*');
        res.json(normalizeResult(rows));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/role-permissions', authenticateJWT, requirePermission('role.manage'), async (req, res) => {
    try {
        const admin = await requireSuperuser(req);
        if (!admin) return res.status(403).json({ error: 'Forbidden: Superuser access required' });

        const { role_name, permission_key } = req.body;
        if (!role_name || !permission_key) return res.status(400).json({ error: 'role_name and permission_key required' });

        await db('role_permissions').insert({ role_name, permission_key }).onConflict(['role_name', 'permission_key']).ignore();

        await loadRolePermissionsIntoCache();
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/role-permissions', authenticateJWT, requirePermission('role.manage'), async (req, res) => {
    try {
        const admin = await requireSuperuser(req);
        if (!admin) return res.status(403).json({ error: 'Forbidden: Superuser access required' });

        const { role_name, permission_key } = req.body;
        if (!role_name || !permission_key) return res.status(400).json({ error: 'role_name and permission_key required' });

        await db('role_permissions').where({ role_name, permission_key }).delete();

        await loadRolePermissionsIntoCache();
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Enhanced RBAC Management Endpoints ---

// Get all roles with their permissions
app.get('/api/rbac/roles', authenticateJWT, authorizeRoles('superuser'), async (req, res) => {
    try {
        console.log(`[RBAC] Fetching roles for user: ${req.user.user_id} (${req.user.role})`);
        const roles = await db('roles').select('*');
        const rolePermissions = await db('role_permissions').select('*');
        
        console.log(`[RBAC] Found ${roles.length} roles and ${rolePermissions.length} mappings`);

        const rolesWithPerms = roles.map(role => {
            try {
                const normalized = normalizeResult(role);
                return {
                    ...normalized,
                    permissions: rolePermissions
                        .filter(rp => rp.role_name === role.name)
                        .map(rp => rp.permission_key)
                };
            } catch (e) {
                console.error('[RBAC] Error normalizing role:', role, e);
                return null;
            }
        }).filter(r => r !== null);
        
        res.json({ success: true, roles: rolesWithPerms });
    } catch (err) {
        console.error('[RBAC] Critical Error in GET /api/rbac/roles:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Create or Update a Role with Permissions
app.post('/api/rbac/roles', authenticateJWT, requirePermission('role.manage'), async (req, res) => {
    const { name, description, permissions } = req.body;
    if (!name) return res.status(400).json({ success: false, error: 'Role name is required' });

    try {
        await db.transaction(async (trx) => {
            // 1. Upsert Role
            await trx('roles')
                .insert({ name, description })
                .onConflict('name')
                .merge();

            // 2. Update Permissions
            if (Array.isArray(permissions)) {
                // Remove existing
                await trx('role_permissions').where('role_name', name).delete();
                
                // Add new
                if (permissions.length > 0) {
                    const toInsert = permissions.map(pk => ({
                        role_name: name,
                        permission_key: pk
                    }));
                    await trx('role_permissions').insert(toInsert);
                }
            }
        });

        await loadRolePermissionsIntoCache();
        res.json({ success: true, message: `Role '${name}' updated successfully` });
    } catch (err) {
        console.error('RBAC Role Update Error:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Delete a Role
app.delete('/api/rbac/roles/:name', authenticateJWT, requirePermission('role.manage'), async (req, res) => {
    const { name } = req.params;
    if (['superuser', 'admin', 'user'].includes(name.toLowerCase())) {
        return res.status(400).json({ success: false, error: 'Cannot delete system-critical roles' });
    }

    try {
        await db('roles').where('name', name).delete();
        await loadRolePermissionsIntoCache();
        res.json({ success: true, message: `Role '${name}' deleted successfully` });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Helper to get quantity-tracked asset (Async)
async function getQuantityAsset(id) {
  const asset = await db('assets as a')
    .leftJoin('project_assets as pa', 'a.id', 'pa.assetid')
    .select(
      'a.id as ID',
      'a.itemname as ItemName',
      'a.status as Status',
      'a.currentlocation as CurrentLocation',
      'a.quantity_parent_id',
      'a.quantity_root_id',
      'a.quantity_unit',
      'a.quantity_total',
      'a.quantity_available',
      'a.quantity_precision',
      'a.conversion_unit',
      'a.conversion_factor',
      'pa.projectid as ProjectID'
    )
    .whereRaw('LOWER(a.id) = LOWER(?)', [id])
    .first();
    
  return normalizeResult(asset);
}

const applyQuantityEvent = async (event, externalTrx = null) => {
  const runInTrx = async (trx) => {
    const now = new Date().toISOString()
    const root = await getQuantityAsset(event.rootId);
    
    if (!root || !root.quantity_root_id || String(root.quantity_root_id).toLowerCase() !== String(event.rootId).toLowerCase()) {
      throw new Error(`Invalid quantity root: ${event.rootId}. Expected root: ${root ? root.quantity_root_id : 'none'}`)
    }
    const unit = normalizeQtyUnit(root.quantity_unit)
    if (!unit) throw new Error('Root asset is missing quantity unit')

    const metadataJson = event.metadata ? JSON.stringify(event.metadata) : null
    const note = event.note ? String(event.note) : null
    const actor = event.actor ? String(event.actor) : null

    const insertResult = await trx('quantity_events').insert({
      root_id: event.rootId,
      type: event.type,
      actor: actor,
      timestamp: now,
      note: note,
      metadata_json: metadataJson
    }).returning('id');
    
    const eventId = insertResult[0].id || insertResult[0];

    for (const line of event.lines) {
      const lineUnit = normalizeQtyUnit(line.unit) || unit
      if (lineUnit !== unit) throw new Error('Unit mismatch')

      const deltaAvailable = parseQtyNumber(line.deltaAvailable) ?? 0
      const deltaTotal = parseQtyNumber(line.deltaTotal) ?? 0
      if (!Number.isFinite(deltaAvailable) || !Number.isFinite(deltaTotal)) throw new Error('Invalid quantity delta')

      await trx('quantity_event_lines').insert({
        event_id: eventId,
        asset_id: line.assetId,
        unit: unit,
        delta_available: deltaAvailable,
        delta_total: deltaTotal
      });

      const precision = Number.isFinite(line.precision) ? line.precision : (root.quantity_precision ?? null)
      
      const updateResult = await trx('assets')
        .whereRaw('LOWER(id) = LOWER(?)', [line.assetId])
        .andWhereRaw('LOWER(quantity_root_id) = LOWER(?)', [event.rootId])
        .update({
          quantity_unit: db.raw('COALESCE(quantity_unit, ?)', [unit]),
          quantity_available: db.raw('COALESCE(quantity_available, 0) + ?', [deltaAvailable]),
          quantity_total: db.raw('COALESCE(quantity_total, 0) + ?', [deltaTotal]),
          quantity_updated_at: now,
          quantity_precision: db.raw('COALESCE(quantity_precision, ?)', [precision])
        });

      if (updateResult !== 1) {
        throw new Error(`Quantity update failed: Asset ${line.assetId} not found or mismatch.`)
      }
    }

    return { eventId: Number(eventId), timestamp: now, unit }
  };

  if (externalTrx) {
    return await runInTrx(externalTrx);
  } else {
    return await db.transaction(async (trx) => {
      return await runInTrx(trx);
    });
  }
};

// API Key for external integrations (Zoho, Odoo, etc.)
// In a production environment, this should be moved to an environment variable or database.
const EXTERNAL_API_KEY = process.env.EXTERNAL_API_KEY || 'AM-EXTERNAL-API-KEY-2026';

// Middleware to check for API Key in external routes
const checkApiKey = (req, res, next) => {
  const apiKey = req.headers['x-api-key'];
  if (apiKey && apiKey === EXTERNAL_API_KEY) {
    return next();
  }
  res.status(401).json({ error: 'Unauthorized: Invalid or missing API Key' });
};

// API to get recent activity log
app.get('/api/recent-activity', async (req, res) => {
    try {
        const rows = await db('audit_log')
            .select('action as Action', 'user as User', 'assetid as AssetId', 'details as Details', 'timestamp as Timestamp')
            .orderBy('timestamp', 'desc')
            .limit(10);
        res.json(normalizeResult(rows));
    } catch (err) {
        console.error('Error fetching recent activity:', err);
        res.status(500).json({ error: 'Failed to fetch activity log' });
    }
});

// API to get all audit logs
app.get('/api/audit-logs', async (req, res) => {
    try {
        const rows = await db('audit_log')
            .orderBy('timestamp', 'desc')
            .limit(1000);
        res.json(normalizeResult(rows));
    } catch (err) {
        console.error('Error fetching audit logs:', err);
        res.status(500).json({ error: 'Failed to fetch audit logs' });
    }
});

// API to export audit logs as JSON
app.get('/api/audit-logs/export/json', async (req, res) => {
    try {
        const rows = await db('audit_log').orderBy('timestamp', 'desc');
        const normalized = normalizeResult(rows);
        
        const filename = 'audit_logs_' + Date.now() + '.json';
        fs.writeFileSync(path.join(exportDir, filename), JSON.stringify(normalized, null, 2));

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.json"');
        res.send(JSON.stringify(normalized, null, 2));
    } catch (err) {
        console.error('Error exporting audit logs JSON:', err);
        res.status(500).json({ error: 'Failed to export logs' });
    }
});

// API to export audit logs as Excel
app.get('/api/audit-logs/export/excel', async (req, res) => {
    try {
        const rows = await db('audit_log').orderBy('timestamp', 'desc');
        const normalized = normalizeResult(rows);

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(normalized);
        XLSX.utils.book_append_sheet(wb, ws, 'Audit Logs');

        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

        const filename = 'audit_logs_' + Date.now() + '.xlsx';
        fs.writeFileSync(path.join(exportDir, filename), buffer);

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="audit_logs.xlsx"');
        res.send(buffer);
    } catch (err) {
        console.error('Error exporting audit logs Excel:', err);
        res.status(500).json({ error: 'Failed to export logs' });
    }
});

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PUT, PATCH, DELETE');
  res.setHeader('Access-Control-Allow-Headers', 'X-Requested-With,content-type,x-user,x-api-key,authorization');
  res.setHeader('Access-Control-Allow-Credentials', true);
  
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }

  // Never log query strings (OAuth code/state and other secrets). Path + status + duration only.
  const startedAt = Date.now();
  const pathOnly = requestPathForLog(req);
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    console.log(`${new Date().toISOString()} - ${req.method} ${pathOnly} ${res.statusCode} ${durationMs}ms`);
  });

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// --- Email Notification System ---

/**
 * Sends a warranty expiration notification email
 */
async function sendWarrantyEmail(asset, daysLeft, settings, recipientEmail = null) {
    const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
    const parseRecipients = (value) => {
        if (!value) return [];
        if (Array.isArray(value)) return value.flatMap(v => parseRecipients(v));
        return String(value)
            .split(/[;,]/g)
            .map(s => s.trim())
            .filter(Boolean);
    };

    const recipients = Array.from(new Set(parseRecipients(recipientEmail || settings.notification_email).map(normalizeEmail)))
        .filter(e => e.includes('@') && e.includes('.'));

    const assetId = asset.id || asset.ID;
    const itemName = asset.itemname || asset.ItemName;
    console.log(`Attempting to send warranty email for asset ${assetId} to ${recipients.join(', ')}`);
    
    if (!settings.smtp_host || !settings.smtp_user || !settings.smtp_pass || recipients.length === 0) {
        const missing = [];
        if (!settings.smtp_host) missing.push('SMTP Host');
        if (!settings.smtp_user) missing.push('SMTP User');
        if (!settings.smtp_pass) missing.push('SMTP Pass');
        if (recipients.length === 0) missing.push('Recipient Email');
        console.warn(`Email settings incomplete. Missing: ${missing.join(', ')}`);
        return false;
    }

    const transporter = nodemailer.createTransport({
        host: settings.smtp_host,
        port: settings.smtp_port || 587,
        secure: settings.smtp_port == 465,
        auth: {
            user: settings.smtp_user,
            pass: settings.smtp_pass
        }
    });

    const status = daysLeft < 0 ? 'EXPIRED' : 'EXPIRING SOON';
    const subject = `[WARRANTY ALERT] Asset ${assetId} - ${itemName} is ${status}`;
    
    // Determine Project Context using Knex
    let projectContext = '';
    const projectId = asset.projectid || asset.ProjectID;
    if (projectId) {
         const project = await db('projects').where('id', projectId).first();
         if (project) {
             projectContext = `
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Project:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${project.projectname} (${project.clientname})</td></tr>
             `;
         }
    }

    const html = `
        <div style="font-family: sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 8px;">
            <h2 style="color: ${daysLeft < 0 ? '#dc3545' : '#ff8c00'};">${status}</h2>
            <p>The warranty for the following asset is ${daysLeft < 0 ? 'already expired' : 'expiring soon'}:</p>
            <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Asset ID:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${assetId}</td></tr>
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Item Name:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${itemName}</td></tr>
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Model:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${asset.model || asset.Model || '-'}</td></tr>
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Serial No:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${asset.serialno || asset.SerialNo || asset.srno || asset.SrNo || '-'}</td></tr>
                ${projectContext}
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Purchase Date:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${formatDisplayDate(asset.purchasedate || asset.PurchaseDate) || '-'}</td></tr>
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Warranty:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${asset.warranty_months} months</td></tr>
                <tr><td style="padding: 8px; border-bottom: 1px solid #eee;"><strong>Days Remaining:</strong></td><td style="padding: 8px; border-bottom: 1px solid #eee;">${Math.round(daysLeft)} days</td></tr>
            </table>
            <p style="margin-top: 30px; font-size: 12px; color: #888;">This is an automated notification from your Asset Management System.</p>
        </div>
    `;

    try {
        const info = await transporter.sendMail({
            from: `"Asset Manager Alerts" <${settings.smtp_user}>`,
            to: recipients,
            subject: subject,
            html: html
        });
        
        const acceptedCount = Array.isArray(info.accepted) ? info.accepted.length : 0;
        const rejectedCount = Array.isArray(info.rejected) ? info.rejected.length : 0;
        const delivered = acceptedCount > 0 || rejectedCount === 0;

        await logAudit('SYSTEM', 'WARRANTY_ALERT_SENT', `Sent ${status} email notification to ${recipients.join(', ')}`, assetId);
        
        console.log(`Notification sent for asset ${assetId} to ${recipients.join(', ')}`);
        return delivered;
    } catch (err) {
        console.error(`Failed to send email for asset ${assetId} to ${recipients.join(', ')}:`, err);
        return false;
    }
}

/**
 * Main warranty check task
 */
async function checkWarrantyStatuses() {
    console.log('Running daily warranty status check...');
    const dynamic = readDynamic();
    const settings = dynamic.email_settings || {};
    
    if (!settings.enabled) {
        console.log('Warranty notifications are disabled.');
        return;
    }

    try {
        const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
        const parseEmails = (value) => {
            if (!value) return [];
            if (Array.isArray(value)) return value.flatMap(v => parseEmails(v));
            return String(value)
                .split(/[;,]/g)
                .map(s => s.trim())
                .filter(Boolean);
        };

        const sendToAdmin = settings.send_to_admin !== false;
        const sendToProjectEmails = settings.send_to_project_emails !== false;
        const sendToEmployeeEmails = settings.send_to_employee_emails !== false;

        // Fetch assets joined with project assignments using Knex
        const assets = await db('assets as a')
            .leftJoin('project_assets as pa', 'a.id', 'pa.assetid')
            .where('a.is_deleted', 0)
            .select('a.*', 'pa.projectid');
        
        const now = new Date();
        const thresholdDays = settings.threshold_days || 30;
        
        // Track notified assets in dynamic.json to avoid duplicate emails
        const notified = dynamic.notified_assets || {};
        let changed = false;

        for (const asset of assets) {
            if (!asset.purchasedate || !asset.warranty_months) continue;

            const pMonths = parseInt(asset.warranty_months);
            if (isNaN(pMonths)) continue;

            const pDate = new Date(asset.purchasedate);
            if (isNaN(pDate.getTime())) continue;

            const expiryDate = new Date(pDate);
            expiryDate.setMonth(pDate.getMonth() + pMonths);
            
            const diffTime = expiryDate - now;
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
            
            // Notify if expired or expiring within threshold
            if (diffDays <= thresholdDays) {
                const notifiedKey = `${asset.id}_${expiryDate.getTime()}`;
                
                if (!notified[notifiedKey]) {
                    console.log(`Warranty Alert: Asset ${asset.id} expires in ${diffDays} days.`);

                    const recipientEmails = [];

                    if (sendToAdmin && settings.notification_email) {
                        recipientEmails.push(settings.notification_email);
                    }

                    if (sendToProjectEmails && asset.projectid) {
                        const project = await db('projects').where('id', asset.projectid).first();
                        if (project) {
                            if (project.owneremail && project.owneremail.trim() !== '') recipientEmails.push(project.owneremail);
                            if (project.coordinatoremail && project.coordinatoremail.trim() !== '') recipientEmails.push(project.coordinatoremail);
                        }
                    }

                    if (sendToEmployeeEmails) {
                        const tokens = [];
                        if (asset.assignedto && String(asset.assignedto).trim() !== '') tokens.push(...parseEmails(asset.assignedto));

                        const it = await db('asset_it_details').where('assetid', asset.id).first();
                        if (it && it.userid && String(it.userid).trim() !== '') tokens.push(...parseEmails(it.userid));

                        for (const token of tokens) {
                            const t = String(token).trim();
                            if (!t) continue;

                            if (t.includes('@') && t.includes('.')) {
                                recipientEmails.push(t);
                                continue;
                            }

                            const rows = await db('employees')
                                .whereRaw('LOWER(id) = LOWER(?)', [t])
                                .orWhereRaw('LOWER(employeeid) = LOWER(?)', [t])
                                .orWhereRaw('LOWER(name) = LOWER(?)', [t])
                                .orWhereRaw('LOWER(email) = LOWER(?)', [t]);
                                
                            for (const row of rows) {
                                if (row && row.email) recipientEmails.push(row.email);
                            }
                        }
                    }

                    const dedupedRecipients = Array.from(new Set(recipientEmails.map(normalizeEmail)))
                        .filter(e => e.includes('@') && e.includes('.'));

                    let emailSent = false;
                    if (dedupedRecipients.length > 0) {
                        emailSent = await sendWarrantyEmail(asset, diffDays, settings, dedupedRecipients);
                    }

                    if (emailSent) {
                        notified[notifiedKey] = new Date().toISOString();
                        changed = true;
                    }
                }
            }
        }

        if (changed) {
            dynamic.notified_assets = notified;
            writeDynamic(dynamic);
        }
    } catch (err) {
        console.error('Error checking warranty statuses:', err);
    }
}

// Run daily at 9:00 AM
cron.schedule('0 9 * * *', checkWarrantyStatuses);

// API Endpoints for Email Settings
app.get('/api/settings/email', authenticateJWT, requirePermission('settings.view'), (req, res) => {
    const dynamic = readDynamic();
    const defaults = {
        enabled: false,
        smtp_host: '',
        smtp_port: 587,
        smtp_user: '',
        smtp_pass: '',
        notification_email: '',
        threshold_days: 30,
        send_to_admin: true,
        send_to_project_emails: true,
        send_to_employee_emails: true
    };
    const settings = { ...defaults, ...(dynamic.email_settings || {}) };
    // Hide password for security
    const safeSettings = { ...settings };
    if (safeSettings.smtp_pass) safeSettings.smtp_pass = '********';
    res.json(safeSettings);
});

app.post('/api/settings/email', authenticateJWT, requirePermission('settings.edit'), (req, res) => {
    const dynamic = readDynamic();
    const newSettings = req.body;
    
    // If password is '********', keep the old password
    if (newSettings.smtp_pass === '********' && dynamic.email_settings) {
        newSettings.smtp_pass = dynamic.email_settings.smtp_pass;
    }
    
    dynamic.email_settings = { ...(dynamic.email_settings || {}), ...(newSettings || {}) };
    writeDynamic(dynamic);
    
    res.json({ success: true, message: 'Email settings saved successfully' });
});

// Test Email Endpoint
app.post('/api/settings/email/test', authenticateJWT, requirePermission('settings.edit'), async (req, res) => {
    const settings = req.body;
    const dynamic = readDynamic();
    
    if (settings.smtp_pass === '********' && dynamic.email_settings) {
        settings.smtp_pass = dynamic.email_settings.smtp_pass;
    }

    const testAsset = {
        ID: 'TEST-ASSET',
        ItemName: 'Test Notification System',
        Model: 'N/A',
        SrNo: 'N/A',
        PurchaseDate: new Date().toISOString().split('T')[0],
        warranty_months: 12
    };

    try {
        const success = await sendWarrantyEmail(testAsset, 365, settings);
        if (success) {
            res.json({ success: true, message: 'Test email sent successfully' });
        } else {
            // Check if it was a config issue or a connection issue
            const missing = [];
            if (!settings.smtp_host) missing.push('SMTP Host');
            if (!settings.smtp_user) missing.push('SMTP User');
            if (!settings.smtp_pass) missing.push('SMTP Password');
            if (!settings.notification_email) missing.push('Notification Email');
            
            let errorMsg = 'Failed to send email.';
            if (missing.length > 0) {
                errorMsg = `Configuration incomplete. Missing: ${missing.join(', ')}`;
            } else {
                errorMsg = 'SMTP Connection failed. Please check your host, port, and credentials. If using Gmail, ensure you use an App Password.';
            }
            res.status(400).json({ success: false, error: errorMsg });
        }
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Run Warranty Check Now Endpoint
app.post('/api/settings/email/run-check', authenticateJWT, requirePermission('settings.edit'), async (req, res) => {
    try {
        await checkWarrantyStatuses();
        res.json({ success: true, message: 'Warranty status check completed' });
    } catch (err) {
        console.error('Manual warranty check failed:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Environment-based static file serving
const currentPort = process.env.PORT || 8080;

// Small ICO from favicon_io — not the 1.3MB app logo
app.get('/favicon.ico', (req, res) => {
    res.sendFile(path.join(__dirname, '../asset-manager-frontend/static/favicon_io/favicon.ico'));
});

const distPath = path.join(__dirname, '../asset-manager-frontend/dist');
const useDist = false; // Force source assets to prevent 404s during rapid development

// Shared modules (inventory event system SSOT) — browsable by frontend ESM
app.use('/shared', express.static(path.join(__dirname, '../shared')));
app.use('/templates', express.static(path.join(__dirname, '../asset-manager-frontend/templates')));

// Setup Icons Directory (Serve from Source or DIST based on environment)
const sourceIconsDir = path.join(__dirname, '../asset-manager-frontend/static/icons');
const distIconsDir = path.join(__dirname, '../asset-manager-frontend/dist/static/icons');

// Port-specific static file serving
// FORCE SOURCE ASSETS FOR ALL PORTS (Development Mode)
const forceSource = true; 

if (!forceSource && currentPort == 8080 && fs.existsSync(distPath)) {
    // Port 8080: Serve from DIST (Minified/Obfuscated/Hidden)
    console.log('[ENV] Serving minified assets from DIST folder on port 8080');
    app.use('/js', express.static(path.join(__dirname, '../asset-manager-frontend/dist/js')));
    app.use('/static', express.static(path.join(__dirname, '../asset-manager-frontend/dist/static')));
    app.use('/icons', express.static(distIconsDir));
    app.use(express.static(path.join(__dirname, '../asset-manager-frontend/dist')));
} else {
    // Port 9090 or Force Source: Serve from source (Easier debugging)
    console.log(`[ENV] Serving source assets from JS/STATIC folders on port ${currentPort}`);
    app.use('/js', express.static(path.join(__dirname, '../asset-manager-frontend/js')));
    app.use('/static', express.static(path.join(__dirname, '../asset-manager-frontend/static')));
    app.use('/icons', express.static(sourceIconsDir));
    app.use(express.static(path.join(__dirname, '../asset-manager-frontend')));
}

const iconsDir = (currentPort == 8080 && fs.existsSync(distPath)) ? distIconsDir : sourceIconsDir;

// Ensure icons directory exists
if (!fs.existsSync(iconsDir)) {
  console.log(`[STARTUP] Creating missing icons directory: ${iconsDir}`);
  fs.mkdirSync(iconsDir, { recursive: true });
}



app.use('/uploads', express.static(uploadsDir));
app.use('/input', express.static(uploadsDir));
// app.use('/icons', express.static(path.join(__dirname, '../asset-manager-frontend/dist/assets/icons'))); // REMOVED: Handled above

app.get('/api/icons', (req, res) => {
  if (!fs.existsSync(iconsDir)) {
    return res.json([]);
  }
  const files = fs.readdirSync(iconsDir).filter(f => f.endsWith('.png') || f.endsWith('.jpg') || f.endsWith('.svg') || f.endsWith('.webp'));
  res.json(files.map(f => `/icons/${f}`));
});

app.post('/api/icons/upload', upload.single('icon'), (req, res) => {
  if (!req.file) {
    return res.status(400).send('No file uploaded');
  }
  
  const tempPath = req.file.path;
  const targetPath = path.join(iconsDir, req.file.originalname);
  
  fs.rename(tempPath, targetPath, err => {
    if (err) {
      console.error('Failed to move icon:', err);
      return res.status(500).send('Error saving icon');
    }
    res.json({ success: true, path: `/icons/${req.file.originalname}` });
  });
});

app.post('/api/asset_kinds/upload-image', upload.single('image'), (req, res) => {
  if (!req.file) {
    return res.status(400).send('No file uploaded');
  }
  res.json({ success: true, url: `/uploads/${req.file.filename}` });
});

app.get('/', (req, res) => {
  const rootPath = useDist ? '../asset-manager-frontend/dist' : '../asset-manager-frontend';
  res.sendFile(path.join(__dirname, rootPath, 'index.html'));
});

// Serve Asset Details View
app.get('/asset/:id', (req, res) => {
    const rootPath = useDist ? '../asset-manager-frontend/dist' : '../asset-manager-frontend';
    const filePath = path.join(__dirname, rootPath, 'asset-view.html');
    if (fs.existsSync(filePath)) {
        res.sendFile(filePath);
    } else {
        res.status(404).send('Asset View file not found on server.');
    }
});

// Inventory Details View — alias to asset-view.html (client-side does double lookup: assets + inventory_items)
// Added because inventory links used to 404 ("Cannot GET /inventory/INV-MUM-0726-JALDY0-R") when
// front-end mistakenly routed to /inventory/:id instead of /asset/:id.  This way URLs/QRs for either
// pattern both open the same SPA detail view that resolves the ID against both DB tables.
app.get('/inventory/:id', (req, res) => {
    const rootPath = useDist ? '../asset-manager-frontend/dist' : '../asset-manager-frontend';
    const filePath = path.join(__dirname, rootPath, 'asset-view.html');
    if (fs.existsSync(filePath)) {
        res.sendFile(filePath);
    } else {
        res.status(404).send('Asset View file not found on server.');
    }
});


// Helper to check asset assignment status
async function getAssetAssignmentStatus(assetId) {
    // 1. Check user assignment
    const asset = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [assetId]).select('assignedto').first();
    const normalizedAsset = normalizeResult(asset);
    
    const assignedTo = normalizedAsset?.assignedto;
    if (assignedTo && assignedTo.trim() !== '') {
        return { type: 'user', assignedTo };
    }

    // 2. Check project assignment
    const projectLink = await db('project_assets as pa')
        .join('projects as p', 'pa.projectid', 'p.id')
        .whereRaw('LOWER(pa.assetid) = LOWER(?)', [assetId])
        .select('pa.projectid as ProjectID', 'p.projectname as ProjectName', 'p.status as Status')
        .first();

    const normalizedLink = normalizeResult(projectLink);
    if (normalizedLink) {
        return { 
            type: 'project', 
            projectId: normalizedLink.ProjectID || normalizedLink.projectId, 
            projectName: normalizedLink.ProjectName || normalizedLink.projectName,
            status: normalizedLink.Status || normalizedLink.status 
        };
    }

    return null;
}

// --- Public Asset View API ---
// This endpoint is for client-facing barcode scans. 
// It redacts sensitive internal information and enforces access via ClientLabel only.
app.get('/api/public/assets/:label', async (req, res) => {
    try {
        const { label } = req.params;

        // Security check: Only allow lookup by client_label, never by internal ID
        if (label.includes('-MUM-') || label.includes('SET-')) {
            return res.status(403).json({ error: 'Direct internal ID access is restricted for security.' });
        }

        const asset = await db('assets as a')
            .leftJoin('project_assets as pa', 'a.id', 'pa.assetid')
            .leftJoin('projects as p', 'pa.projectid', 'p.id')
            .whereRaw('LOWER(a.client_label) = LOWER(?)', [label])
            .select(
                'a.*',
                'p.projectname as project_name'
            )
            .first();

        if (!asset) {
            return res.status(404).json({ error: 'Asset not found' });
        }

        const normalized = normalizeResult(asset);

        // Redact internal data (Sanctity Check)
        const publicAsset = {
            ClientLabel: normalized.client_label,
            ItemName: normalized.itemname,
            ItemDescription: normalized.itemdescription,
            Make: normalized.make,
            Model: normalized.model,
            SerialNo: normalized.serialno || normalized.srno,
            Type: normalized.type,
            Category: normalized.category,
            AssignedProject: normalized.project_name || 'N/A',
            CurrentLocation: normalized.currentlocation,
            WarrantyMonths: normalized.warranty_months,
            Department: normalized.department,
            // Include specifications but strictly exclude Pricing, Vendor, and Purchase Date
            Specifications: normalized.remarks
        };

        res.json(publicAsset);
    } catch (err) {
        console.error('Public asset fetch error:', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// --- ZOHO CRM INTEGRATION ENDPOINTS ---

/**
 * LEGACY: Pushes an Asset to Zoho CRM as a Product.
 * Contained in Phase 8. Prefer POST /api/products/:id/publish.
 * Not used by Product UI or Set UI.
 */
app.post('/api/zoho/sync-asset/:id', authenticateJWT, requirePermission('zoho.sync'), async (req, res) => {
    return sendLifecycleContained(
        res,
        410,
        'LEGACY_ASSET_ZOHO_PUSH_CONTAINED',
        'Products are published from the Product workspace. Asset-to-Zoho push is disabled.'
    );
    const assetId = req.params.id;
    console.log(`[ZOHO-SYNC] LEGACY asset push for: ${assetId}`);

    try {
        const result = await zohoService.syncAssetToZoho(assetId);
        res.json({
            success: true,
            legacy: true,
            message: `LEGACY: Successfully ${result.mode}d record in Zoho`,
            zohoId: result.zohoId != null ? String(result.zohoId) : null
        });
    } catch (error) {
        console.error(`[ZOHO-SYNC] Error syncing asset ${assetId}:`, error.message);
        res.status(500).json({
            success: false,
            legacy: true,
            error: error.message || 'Failed to sync with Zoho'
        });
    }
});

/**
 * Pulls recent Deals from Zoho and syncs them to the local Projects table.
 */
app.post('/api/zoho/sync-deals', authenticateJWT, requirePermission('zoho.sync'), async (req, res) => {
    console.log('[ZOHO-SYNC] Triggering Deals sync from Zoho...');

    try {
        const result = await zohoService.syncDealsFromZoho();
        if (!result || typeof result.syncCount !== 'number') {
            throw new Error('Zoho deal sync returned an incomplete result');
        }
        res.json({
            success: true,
            message: `Successfully synced ${result.syncCount} new deals from Zoho.`,
            totalFound: result.totalFound
        });
    } catch (error) {
        console.error('[ZOHO-SYNC] Error syncing deals:', error.message);
        res.status(500).json({
            success: false,
            error: error.message || 'Failed to sync deals'
        });
    }
});

/**
 * Pulls Products from Zoho CRM into zoho_catalog only.
 * Does not create AssetEngine Products.
 */
/**
 * Pull Zoho CRM Accounts into utility.zoho_account.
 * Does not link Purchase Orders.
 */
app.post('/api/zoho/sync-deal-projects', authenticateJWT, requirePermission('zoho.sync'), async (req, res) => {
    try {
        const result = await zohoDealProjectService.syncDealProjectsFromZoho();
        res.json({
            success: true,
            message: `Synced ${result.upserted} Zoho Deal Projects.`,
            ...result
        });
    } catch (error) {
        const code = error.statusCode || 500;
        res.status(code).json({
            success: false,
            error: error.message || 'Failed to sync Zoho Deal Projects',
            reasonCode: error.reasonCode || error.code || null
        });
    }
});

app.post('/api/zoho/sync-accounts', authenticateJWT, requirePermission('zoho.sync'), async (req, res) => {
    try {
        const result = await zohoAccountService.syncAccountsFromZoho();
        res.json({
            success: true,
            message: `Synced ${result.upserted} Zoho accounts.`,
            ...result
        });
    } catch (error) {
        const code = error.statusCode || 500;
        res.status(code).json({
            success: false,
            error: error.message || 'Failed to sync Zoho accounts',
            reasonCode: error.reasonCode || error.code || null
        });
    }
});

app.post('/api/zoho/sync-products', authenticateJWT, requirePermission('zoho.sync'), async (req, res) => {
    console.log('[ZOHO-SYNC] Triggering Products sync from Zoho...');

    try {
        const result = await zohoService.syncProductsFromZoho();
        if (!result || typeof result.syncCount !== 'number') {
            throw new Error('Zoho product sync returned an incomplete result');
        }
        res.json({
            success: true,
            message: `Successfully synced ${result.syncCount} products from Zoho.`,
            totalFound: result.totalFound
        });
    } catch (error) {
        console.error('[ZOHO-SYNC] Error syncing products:', error.message);
        res.status(500).json({
            success: false,
            error: error.message || 'Failed to sync products'
        });
    }
});

/**
 * Returns the non-native Zoho Catalog (Reference only)
 */
app.get('/api/zoho/catalog', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const unlinked = req.query.unlinked === '1' || String(req.query.unlinked || '').toLowerCase() === 'true';
        if (unlinked) {
            const catalog = await productService.listUnlinkedCatalog();
            return res.json({ success: true, catalog });
        }
        const catalog = await db('zoho_catalog').orderBy('product_name', 'asc');
        res.json({ success: true, catalog });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/zoho/products/fields', authenticateJWT, authorizeRoles('admin', 'superuser'), async (req, res) => {
    try {
        const result = await productService.inspectProductFields();
        res.json({ success: true, ...result });
    } catch (err) {
        const code = err.statusCode || 502;
        res.status(code).json({ success: false, error: err.message, reasonCode: err.reasonCode || err.code });
    }
});

app.get('/api/zoho/legacy-asset-product-report', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const rows = await productService.listLegacyAssetZohoReport();
        res.json({ success: true, rows });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

function sendKitSetError(res, err) {
    const code = err.statusCode || 500;
    console.error('[managed-sets]', err.message);
    return res.status(code).json({ success: false, error: err.message });
}

app.get('/api/managed-sets', authenticateJWT, async (req, res) => {
    try {
        const sets = await kitSetService.listSets({
            q: req.query.q,
            composition: req.query.composition || req.query.set_type,
            status: req.query.status
        });
        res.json({ success: true, sets });
    } catch (err) {
        sendKitSetError(res, err);
    }
});

app.get('/api/managed-sets/eligible-assets', authenticateJWT, async (req, res) => {
    try {
        const assets = await kitSetService.listEligibleAssets({ q: req.query.q, limit: req.query.limit });
        res.json({ success: true, assets });
    } catch (err) {
        sendKitSetError(res, err);
    }
});

app.get('/api/managed-sets/eligible-inventory', authenticateJWT, async (req, res) => {
    try {
        const items = await kitSetService.listEligibleInventory({ q: req.query.q, limit: req.query.limit });
        res.json({ success: true, items });
    } catch (err) {
        sendKitSetError(res, err);
    }
});

app.get('/api/managed-sets/:id', authenticateJWT, async (req, res) => {
    try {
        const set = await kitSetService.getSet(req.params.id);
        res.json({ success: true, set });
    } catch (err) {
        sendKitSetError(res, err);
    }
});

app.post('/api/managed-sets', authenticateJWT, requirePermission('set.create'), async (req, res) => {
    return sendManagedSetWriteDisabled(res);
});

app.put('/api/managed-sets/:id', authenticateJWT, requirePermission('set.edit'), async (req, res) => {
    return sendManagedSetWriteDisabled(res);
});

app.post('/api/managed-sets/:id/components', authenticateJWT, requirePermission('set.edit'), async (req, res) => {
    return sendManagedSetWriteDisabled(res);
});

app.delete('/api/managed-sets/:id/components/:componentId', authenticateJWT, requirePermission('set.edit'), async (req, res) => {
    return sendManagedSetWriteDisabled(res);
});

app.post('/api/managed-sets/:id/archive', authenticateJWT, requirePermission('set.archive'), async (req, res) => {
    return sendManagedSetWriteDisabled(res);
});

app.post('/api/managed-sets/:id/restore', authenticateJWT, requirePermission('set.restore'), async (req, res) => {
    return sendManagedSetWriteDisabled(res);
});

function sendManagedSetWriteDisabled(res) {
    return res.status(410).json({
        success: false,
        error: 'Legacy Managed Set writes are disabled. Use /api/sets.',
        reasonCode: 'LEGACY_MANAGED_SET_WRITES_DISABLED'
    });
}

/**
 * P0 physical-creation authority (containment, not a redesign).
 *
 * PATH                         STATUS
 * ReceiptService               CANONICAL
 * BreakService                 CANONICAL
 * ConversionService            CANONICAL
 * ReservationService           NO PHYSICAL CREATE
 * SetService                   NO DIRECT PHYSICAL CREATE
 * Inventory POST               CONTAINED
 * Asset POST / bulk            CONTAINED
 * Catalog Instantiate          CONTAINED (same Inventory POST)
 * Make Set                     CONTAINED
 * Legacy Split (quantity)      DELEGATE to Break only (no auto-assign / project)
 * Legacy Split (serial)        CONTAINED
 * Legacy Unsplit               CONTAINED (Phase 5 classification)
 * Make Permanent               CONTAINED
 * Asset → Zoho                 CONTAINED
 * Sheets-sync new insert       CONTAINED
 */
function sendLifecycleContained(res, statusCode, reasonCode, error) {
    return res.status(statusCode).json({
        success: false,
        error,
        reasonCode
    });
}

function sendSetError(res, err) {
    const code = err.statusCode || 500;
    console.error('[sets]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function setActor(req) {
    return req.user?.username || req.user?.user_id || null;
}

function setIdempotencyKey(req) {
    const body = req.body || {};
    return body.idempotencyKey || body.idempotency_key || req.get('Idempotency-Key');
}

app.get('/api/sets', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const result = await setService.listSets({
            q: req.query.q,
            status: req.query.status,
            composition: req.query.composition,
            completeness: req.query.completeness,
            engine: req.query.engine
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets', authenticateJWT, requirePermission('set.create'), async (req, res) => {
    try {
        const body = req.body || {};
        const set = await setService.createSet({
            name: body.name,
            description: body.description,
            setCode: body.set_code || body.setCode,
            requirements: body.requirements,
            actor: setActor(req)
        });
        res.json({ success: true, set });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets/absorb', authenticateJWT, requirePermission('set.create'), async (req, res) => {
    try {
        await setService.absorb();
        res.status(501).json({ success: false, error: 'ABSORB is not implemented in Phase 6', reasonCode: 'NOT_IMPLEMENTED' });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.get('/api/sets/:id/commercialize/preview', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const preview = await setService.previewCommercialize(req.params.id);
        res.json({ success: true, preview });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets/:id/commercialize', authenticateJWT, requirePermission('set.edit'), async (req, res) => {
    try {
        const result = await setService.commercializeSet(req.params.id, req.body || {}, setActor(req));
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.get('/api/sets/:id/requirements', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const result = await setService.listRequirements(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

// PHYSICAL_TALLY_AUTHORITY_ADR §10: a Set is a product recipe; units are picked on the DC.
// New Set allocations / replacements are refused; releasing an earlier allocation stays open.
const SET_ALLOCATION_RETIRED_MESSAGE = 'Sets no longer hold physical units. Add the Set to a Delivery Challan (DC → + Add Set) and pick the units there.';

app.post('/api/sets/:id/allocations', authenticateJWT, requirePermission('set.allocate'), (req, res) => {
    res.status(410).json({ success: false, error: SET_ALLOCATION_RETIRED_MESSAGE, reasonCode: 'SET_ALLOCATION_RETIRED' });
});

app.delete('/api/sets/:id/allocations/:allocationId', authenticateJWT, requirePermission('set.allocate'), async (req, res) => {
    try {
        const result = await setService.deallocate(req.params.id, req.params.allocationId, {
            reason: (req.body || {}).reason,
            actor: setActor(req),
            idempotencyKey: setIdempotencyKey(req) || req.query.idempotencyKey
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets/:id/allocations/:allocationId/replace', authenticateJWT, requirePermission('set.allocate'), (req, res) => {
    res.status(410).json({ success: false, error: SET_ALLOCATION_RETIRED_MESSAGE, reasonCode: 'SET_ALLOCATION_RETIRED' });
});

app.get('/api/sets/:id/completeness', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const result = await setService.getCompleteness(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets/:id/disband', authenticateJWT, requirePermission('set.archive'), async (req, res) => {
    try {
        const result = await setService.disband(req.params.id, {
            reason: (req.body || {}).reason,
            actor: setActor(req),
            idempotencyKey: setIdempotencyKey(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets/:id/archive', authenticateJWT, requirePermission('set.archive'), async (req, res) => {
    try {
        const result = await setService.archiveSet(req.params.id, {
            reason: (req.body || {}).reason,
            actor: setActor(req),
            idempotencyKey: setIdempotencyKey(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets/:id/delete', authenticateJWT, requirePermission('set.archive'), async (req, res) => {
    try {
        const result = await setService.deleteSet(req.params.id, {
            reason: (req.body || {}).reason,
            actor: setActor(req),
            idempotencyKey: setIdempotencyKey(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.get('/api/sets/:id/history', authenticateJWT, requireAnyPermission('view.sets', 'view.history'), async (req, res) => {
    try {
        const result = await setService.listHistory(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.get('/api/sets/:id/eligible-assets', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const result = await setService.listEligibleAssets(req.params.id, {
            requirementId: req.query.requirementId || req.query.requirement_id,
            q: req.query.q,
            limit: req.query.limit
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.get('/api/sets/:id/eligible-inventory', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const result = await setService.listEligibleInventory(req.params.id, {
            requirementId: req.query.requirementId || req.query.requirement_id,
            q: req.query.q,
            limit: req.query.limit
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.post('/api/sets/:id/disassemble', authenticateJWT, requirePermission('set.archive'), async (req, res) => {
    try {
        await setService.disassemble();
        res.status(501).json({ success: false, error: 'DISASSEMBLE is not implemented in Phase 6', reasonCode: 'NOT_IMPLEMENTED' });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.put('/api/sets/:id', authenticateJWT, requirePermission('set.edit'), async (req, res) => {
    try {
        const set = await setService.updateSet(req.params.id, req.body || {}, setActor(req));
        res.json({ success: true, set });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.get('/api/sets/:id/procurement-need', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const result = await procurementService.getSetProcurementNeed(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendSetError(res, err);
    }
});

app.get('/api/sets/:id', authenticateJWT, requirePermission('set.view'), async (req, res) => {
    try {
        const set = await setService.getSet(req.params.id);
        res.json({ success: true, set });
    } catch (err) {
        sendSetError(res, err);
    }
});

function sendProductError(res, err) {
    const code = err.statusCode || 500;
    console.error('[products]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function productActor(req) {
    return req.user?.username || req.user?.user_id || null;
}

app.get('/api/products', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const result = await productService.listProducts({
            q: req.query.q,
            status: req.query.status,
            origin: req.query.origin,
            source: req.query.source,
            linked: req.query.linked,
            limit: req.query.limit,
            offset: req.query.offset
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/bulk', authenticateJWT, requirePermission('product.create'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await productService.bulkCreateProducts(body.rows, productActor(req), {
            dryRun: body.dryRun === true || body.dry_run === true
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/match', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const rows = await productService.matchProducts((req.body || {}).rows);
        res.json({ success: true, rows });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/from-catalog', authenticateJWT, requirePermission('product.create'), async (req, res) => {
    try {
        const result = await productService.createProductFromCatalog(
            (req.body || {}).external_id || (req.body || {}).zoho_product_id,
            productActor(req)
        );
        res.json({ success: true, ...result });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/:id/publish', authenticateJWT, requirePermission('product.zoho_publish'), async (req, res) => {
    try {
        const result = await productService.publishProduct(req.params.id, productActor(req));
        res.json({
            success: true,
            ...result,
            zohoId: result.zohoId != null ? String(result.zohoId) : null
        });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/:id/refresh-zoho', authenticateJWT, requirePermission('product.zoho_refresh'), async (req, res) => {
    try {
        const result = await productService.refreshProductFromZoho(req.params.id, productActor(req));
        res.json({ success: true, ...result, zohoId: result.zohoId != null ? String(result.zohoId) : null });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.get('/api/products/:id/conflicts', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const conflicts = await productService.listNameConflicts(req.params.id);
        res.json({ success: true, conflicts });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/:id/conflicts/:conflictId/resolve', authenticateJWT, requirePermission('product.zoho_conflict_resolve'), async (req, res) => {
    try {
        const resolution = (req.body || {}).resolution;
        const result = await productService.resolveNameConflict(
            req.params.id,
            req.params.conflictId,
            resolution,
            productActor(req)
        );
        res.json({ success: true, ...result });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.get('/api/products/:id/external-refs', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const refs = await productService.listExternalRefs(req.params.id);
        res.json({ success: true, refs });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/:id/external-refs', authenticateJWT, requirePermission('product.edit'), async (req, res) => {
    try {
        const ref = await productService.createExternalRef(req.params.id, req.body || {}, productActor(req));
        res.json({ success: true, ref });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/:id/archive', authenticateJWT, requirePermission('product.archive'), async (req, res) => {
    try {
        const product = await productService.archiveProduct(req.params.id, productActor(req));
        res.json({ success: true, product });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/:id/restore', authenticateJWT, requirePermission('product.restore'), async (req, res) => {
    try {
        const product = await productService.restoreProduct(req.params.id, productActor(req));
        res.json({ success: true, product });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.get('/api/products/:id', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const product = await productService.getProduct(req.params.id);
        res.json({ success: true, product });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.get('/api/products/:id/holdings', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const data = await productService.listProductHoldings(req.params.id, { mode: req.query.mode });
        res.json({ success: true, ...data });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.get('/api/products/:id/physical-links', authenticateJWT, requirePermission('product.view'), async (req, res) => {
    try {
        const data = await productService.listProductPhysicalLinks(req.params.id);
        res.json({ success: true, ...data });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products/:id/physical-links', authenticateJWT, requirePermission('product.edit'), async (req, res) => {
    try {
        const body = req.body || {};
        const data = await productService.linkHoldingToProduct(req.params.id, {
            resourceType: body.resourceType || body.resource_type,
            resourceId: body.resourceId || body.resource_id
        }, productActor(req));
        res.json({ success: true, ...data });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.delete('/api/products/:id/physical-links/:resourceType/:resourceId', authenticateJWT, requirePermission('product.edit'), async (req, res) => {
    try {
        const data = await productService.unlinkHoldingFromProduct(req.params.id, {
            resourceType: req.params.resourceType,
            resourceId: req.params.resourceId
        });
        res.json({ success: true, ...data });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.post('/api/products', authenticateJWT, requirePermission('product.create'), async (req, res) => {
    try {
        const product = await productService.createProduct(req.body || {}, productActor(req));
        res.json({ success: true, product });
    } catch (err) {
        sendProductError(res, err);
    }
});

app.put('/api/products/:id', authenticateJWT, requirePermission('product.edit'), async (req, res) => {
    try {
        const allowed = ['name', 'description', 'make', 'model', 'manufacturer', 'hsn_code', 'unit', 'product_code', 'price'];
        const body = req.body || {};
        const patch = {};
        for (const key of allowed) {
            if (Object.prototype.hasOwnProperty.call(body, key)) patch[key] = body[key];
        }
        const product = await productService.updateProduct(req.params.id, patch, productActor(req));
        res.json({ success: true, product });
    } catch (err) {
        sendProductError(res, err);
    }
});

function sendBreakError(res, err) {
    const code = err.statusCode || 500;
    console.error('[break]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function sendLegacyBreakError(res, err) {
    const code = err.statusCode || 500;
    console.error('[legacy-break]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function resolveRequestHost(req) {
    return req.get('host')
        || process.env.PUBLIC_HOST
        || process.env.STATIC_IP
        || `${getLocalIP()}:${process.env.PORT || 8080}`;
}

app.post('/api/break', authenticateJWT, requirePermission('asset.break'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await breakService.breakQuantity({
            holdingType: body.holdingType || body.holding_type,
            parentId: body.parentId || body.parent_id,
            mode: body.mode || 'BREAK',
            amount: body.amount,
            children: body.children,
            actor: productActor(req),
            host: resolveRequestHost(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendBreakError(res, err);
    }
});

app.post('/api/break/inactivate', authenticateJWT, requirePermission('asset.break'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await breakService.inactivateChild({
            holdingType: body.holdingType || body.holding_type,
            childId: body.childId || body.child_id,
            actor: productActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendBreakError(res, err);
    }
});

app.get('/api/break/tree/:holdingType/:id', authenticateJWT, async (req, res) => {
    try {
        const tree = await breakService.getLineageTree(req.params.holdingType, req.params.id);
        res.json({ success: true, ...tree });
    } catch (err) {
        sendBreakError(res, err);
    }
});

function sendReservationError(res, err) {
    const code = err.statusCode || 500;
    console.error('[reservations]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

app.post('/api/reservations', authenticateJWT, requirePermission('reservation.create'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await reservationService.reserve({
            resourceType: body.resourceType || body.resource_type,
            resourceId: body.resourceId || body.resource_id,
            quantity: body.quantity,
            ownerType: body.ownerType || body.owner_type,
            ownerId: body.ownerId || body.owner_id,
            reason: body.reason,
            reasonCode: body.reasonCode || body.reason_code,
            reference: body.reference,
            idempotencyKey: body.idempotencyKey || body.idempotency_key || req.get('Idempotency-Key'),
            actor: productActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReservationError(res, err);
    }
});

app.post('/api/reservations/:id/release', authenticateJWT, requirePermission('reservation.release'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await reservationService.release({
            id: req.params.id,
            quantity: body.quantity,
            reason: body.reason,
            reasonCode: body.reasonCode || body.reason_code,
            actor: productActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReservationError(res, err);
    }
});

app.post('/api/reservations/:id/transfer', authenticateJWT, requirePermission('reservation.transfer'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await reservationService.transfer({
            id: req.params.id,
            ownerType: body.ownerType || body.owner_type,
            ownerId: body.ownerId || body.owner_id,
            reason: body.reason,
            reasonCode: body.reasonCode || body.reason_code,
            actor: productActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReservationError(res, err);
    }
});

app.get('/api/reservations/resource/:resourceType/:resourceId', authenticateJWT, requirePermission('reservation.view'), async (req, res) => {
    try {
        const result = await reservationService.listForResource(req.params.resourceType, req.params.resourceId);
        res.json({ success: true, ...result });
    } catch (err) {
        sendReservationError(res, err);
    }
});

app.get('/api/reservations/:id', authenticateJWT, requirePermission('reservation.view'), async (req, res) => {
    try {
        const result = await reservationService.getById(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendReservationError(res, err);
    }
});

app.get('/api/reservations', authenticateJWT, requirePermission('reservation.view'), async (req, res) => {
    try {
        const result = await reservationService.list(req.query || {});
        res.json({ success: true, ...result });
    } catch (err) {
        sendReservationError(res, err);
    }
});

/** Current-usage snapshot for Assets/Inventory list "where used" expand (reporting foundation). */
app.get('/api/holdings/:resourceType/:resourceId/usage', authenticateJWT, requireAnyPermission('view.assets', 'view.inventory'), async (req, res) => {
    try {
        const snapshot = await holdingsUsageService.getUsageSnapshot(req.params.resourceType, req.params.resourceId);
        res.json({ success: true, ...snapshot });
    } catch (err) {
        const code = err.statusCode || 500;
        if (code >= 500) console.error('[holdings-usage]', err.message);
        const body = { success: false, error: err.message };
        if (err.reasonCode) body.reasonCode = err.reasonCode;
        return res.status(code).json(body);
    }
});

function sendConversionError(res, err) {
    const code = err.statusCode || 500;
    console.error('[conversions]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

app.post('/api/conversions', authenticateJWT, requirePermission('asset.convert'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await conversionService.createConversion({
            direction: body.direction,
            sourceId: body.sourceId || body.source_id,
            quantity: body.quantity,
            granularity: body.granularity,
            condition: body.condition,
            reason: body.reason,
            reasonCode: body.reasonCode || body.reason_code,
            reference: body.reference,
            idempotencyKey: body.idempotencyKey || body.idempotency_key || req.get('Idempotency-Key'),
            actor: productActor(req),
            host: resolveRequestHost(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendConversionError(res, err);
    }
});

function requireSuperuserForReclassify(req, res, next) {
    if (String(req.user?.role || '').trim().toLowerCase() !== 'superuser') {
        return res.status(403).json({
            success: false,
            error: 'Only a superuser can reclassify an asset as inventory.',
            reasonCode: 'RECLASSIFY_SUPERUSER_ONLY'
        });
    }
    next();
}

app.get('/api/assets/:id/reclassify-to-inventory', authenticateJWT, requireSuperuserForReclassify, async (req, res) => {
    try {
        const result = await conversionService.reclassifyOptions(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendConversionError(res, err);
    }
});

app.post('/api/assets/:id/reclassify-to-inventory', authenticateJWT, requireSuperuserForReclassify, async (req, res) => {
    try {
        const body = req.body || {};
        const result = await conversionService.reclassifyAssetToInventory({
            assetId: req.params.id,
            target: body.target,
            inventoryId: body.inventoryId,
            kindId: body.kindId,
            reason: body.reason,
            idempotencyKey: body.idempotencyKey || req.get('Idempotency-Key'),
            actor: productActor(req),
            host: resolveRequestHost(req)
        });
        await invalidateAssetsCache();
        res.json({ success: true, ...result });
    } catch (err) {
        sendConversionError(res, err);
    }
});

app.get('/api/conversions/resource/:resourceType/:resourceId', authenticateJWT, async (req, res) => {
    try {
        const result = await conversionService.listForResource(req.params.resourceType, req.params.resourceId);
        res.json({ success: true, ...result });
    } catch (err) {
        sendConversionError(res, err);
    }
});

app.get('/api/conversions/:id', authenticateJWT, async (req, res) => {
    try {
        const result = await conversionService.getById(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendConversionError(res, err);
    }
});

app.get('/api/conversions', authenticateJWT, async (req, res) => {
    try {
        const result = await conversionService.list(req.query || {});
        res.json({ success: true, ...result });
    } catch (err) {
        sendConversionError(res, err);
    }
});

function sendReceiptError(res, err) {
    const code = err.statusCode || 500;
    console.error('[receipt-notes]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function receiptActor(req) {
    return req.user?.username || req.user?.user_id || null;
}

function receiptIdempotencyKey(req) {
    const body = req.body || {};
    return body.idempotencyKey || body.idempotency_key || req.get('Idempotency-Key');
}

app.get('/api/purchase-orders/:id/receipt-balance', authenticateJWT, async (req, res) => {
    try {
        const result = await receiptService.getPoBalance(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

function sendProcurementError(res, err) {
    const code = err.statusCode || 500;
    console.error('[procurement]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function procurementActor(req) {
    return req.user?.username || req.user?.user_id || null;
}

app.get('/api/procurement/scope', authenticateJWT, requirePermission('purchase_order.view'), async (req, res) => {
    try {
        const result = await procurementService.probeZohoScope();
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.get('/api/purchase-orders/preview-zoho', authenticateJWT, requirePermission('purchase_order.view'), async (req, res) => {
    try {
        const zohoPoId = req.query.opoId || req.query.outboundPoNumber || req.query.zohoPoId || req.query.zoho_po_id || req.query.external_id;
        const result = await procurementService.previewPurchaseOrder(zohoPoId);
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.get('/api/procurement/pos', authenticateJWT, requirePermission('purchase_order.view'), async (req, res) => {
    try {
        const result = await procurementService.listUnified({
            q: req.query.q,
            status: req.query.status,
            limit: req.query.limit
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.get('/api/procurement/pos/:id/history', authenticateJWT, requireAnyPermission('view.purchase_orders', 'view.history'), async (req, res) => {
    try {
        const result = await procurementService.listHistory(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.get('/api/procurement/sync-events', authenticateJWT, requireAnyPermission('view.purchase_orders', 'view.history'), async (req, res) => {
    try {
        const result = await procurementService.listRecentSyncEvents({ limit: req.query.limit });
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.get('/api/procurement/pos/:id', authenticateJWT, requirePermission('purchase_order.view'), async (req, res) => {
    try {
        const po = await procurementService.getPurchaseOrder(req.params.id);
        res.json({ success: true, purchaseOrder: po });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.post('/api/purchase-orders/import-zoho', authenticateJWT, requirePermission('purchase_order.import'), async (req, res) => {
    try {
        const body = req.body || {};
        const zohoPoId = body.opoId || body.outboundPoNumber || body.zohoPoId || body.zoho_po_id || body.external_id;
        const result = await procurementService.importPurchaseOrder(zohoPoId, procurementActor(req));
        res.json({
            success: true,
            ...result,
            zohoPoId: result.po && result.po.zohoPoId != null ? String(result.po.zohoPoId) : null
        });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

function zohoEventAuthorized(req) {
    const expected = String(process.env.ZOHO_PO_WEBHOOK_TOKEN || '').trim();
    const got = String(req.get('X-AssetEngine-Webhook-Token') || '').trim();
    if (!expected || !got) return false;
    const a = Buffer.from(expected);
    const b = Buffer.from(got);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

app.post('/api/procurement/pos/zoho-event', async (req, res) => {
    try {
        await zohoService.init();
        if (!String(process.env.ZOHO_PO_WEBHOOK_TOKEN || '').trim()) {
            return res.status(503).json({
                success: false,
                error: 'ZOHO_PO_WEBHOOK_TOKEN is not configured',
                reasonCode: 'WEBHOOK_NOT_CONFIGURED'
            });
        }
        if (!zohoEventAuthorized(req)) {
            return res.status(401).json({ success: false, error: 'Invalid webhook token', reasonCode: 'WEBHOOK_UNAUTHORIZED' });
        }
        const body = req.body || {};
        const result = await procurementService.ingestZohoPurchaseOrderEvent({
            event: body.event,
            moduleName: body.module,
            zohoPoId: body.zohoPoId || body.zoho_po_id,
            opoId: body.opoId || body.outboundPoIdentifier || body.opo_id,
            actor: 'zoho-event'
        });
        res.json({
            success: true,
            id: result.po && result.po.id,
            poNumber: result.po && result.po.poNumber,
            skipped: !!result.skipped,
            event: body.event || null
        });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.post('/api/procurement/pos/import', authenticateJWT, requirePermission('purchase_order.import'), async (req, res) => {
    try {
        const body = req.body || {};
        const zohoPoId = body.opoId || body.outboundPoNumber || body.zohoPoId || body.zoho_po_id || body.external_id;
        const result = await procurementService.importPurchaseOrder(zohoPoId, procurementActor(req));
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.post('/api/procurement/pos/:id/void-documents', authenticateJWT, async (req, res) => {
    try {
        if (!req.user || !req.user.role) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        const role = req.user.role;
        const allowed = ['receipt_note.cancel', 'receipt_note.reverse', 'purchase_book.void'].every((key) => hasPermission(role, key))
            && (hasPermission(role, 'dc.void') || hasPermission(role, 'dc.cancel'));
        if (!allowed) {
            return res.status(403).json({
                error: 'Forbidden',
                required: ['receipt_note.cancel', 'receipt_note.reverse', 'purchase_book.void', 'dc.void']
            });
        }
        const result = await procurementService.voidDocumentsForCurrentVersion(req.params.id, {
            actor: procurementActor(req),
            reason: req.body && req.body.reason
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.post('/api/procurement/pos/:id/refresh', authenticateJWT, requirePermission('purchase_order.refresh'), async (req, res) => {
    try {
        const result = await procurementService.refreshPurchaseOrder(req.params.id, procurementActor(req));
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.post('/api/purchase-orders/:id/refresh-zoho', authenticateJWT, requirePermission('purchase_order.refresh'), async (req, res) => {
    try {
        const result = await procurementService.refreshPurchaseOrder(req.params.id, procurementActor(req));
        res.json({ success: true, ...result });
    } catch (err) {
        sendProcurementError(res, err);
    }
});

app.get('/api/procurement/reconciliations', authenticateJWT, requirePermission('procurement_reconciliation.view'), async (req, res) => {
  try {
    const result = await procurementReconciliationService.listReconciliations(req.query || {});
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.get('/api/procurement/reconciliations/:id', authenticateJWT, requirePermission('procurement_reconciliation.view'), async (req, res) => {
  try {
    const result = await procurementReconciliationService.getReconciliation(req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.post('/api/procurement/reconciliations/:id/retain', authenticateJWT, requirePermission('procurement_reconciliation.resolve'), async (req, res) => {
  try {
    const reconciliation = await procurementReconciliationService.retainInCineom(req.params.id, {
      actor: req.user?.username || 'web',
      quantity: req.body?.quantity,
      reason: req.body?.reason
    });
    await logAudit(req.user?.username || 'web', 'RECON_RETAIN', `Retained excess on ${req.params.id}`, req.params.id);
    res.json({ success: true, reconciliation });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode, details: err.details });
  }
});

app.post('/api/procurement/pos/:id/sync-reconciliations', authenticateJWT, requirePermission('procurement_reconciliation.view'), async (req, res) => {
  try {
    const result = await procurementReconciliationService.syncPoReconciliations(req.params.id, req.user?.username || 'web');
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.get('/api/vendor-returns', authenticateJWT, requirePermission('vendor_return.view'), async (req, res) => {
  try {
    const result = await vendorReturnService.listVendorReturns(req.query || {});
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.get('/api/vendor-returns/eligible/:poLineId', authenticateJWT, requirePermission('vendor_return.view'), async (req, res) => {
  try {
    const result = await vendorReturnService.listEligibleHoldings(req.params.poLineId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.get('/api/vendor-returns/:id', authenticateJWT, requirePermission('vendor_return.view'), async (req, res) => {
  try {
    const vendorReturn = await vendorReturnService.getVendorReturn(req.params.id);
    res.json({ success: true, vendorReturn });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.post('/api/vendor-returns', authenticateJWT, requirePermission('vendor_return.create'), async (req, res) => {
  try {
    const vendorReturn = await vendorReturnService.createVendorReturn({
      ...req.body,
      actor: req.user?.username || 'web'
    });
    await logAudit(req.user?.username || 'web', 'VENDOR_RETURN_CREATED', `Created ${vendorReturn.id}`, vendorReturn.id);
    res.status(201).json({ success: true, vendorReturn });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode, details: err.details });
  }
});

app.post('/api/vendor-returns/:id/ready', authenticateJWT, requirePermission('vendor_return.ready'), async (req, res) => {
  try {
    const vendorReturn = await vendorReturnService.markReady(req.params.id, req.user?.username || 'web');
    res.json({ success: true, vendorReturn });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.post('/api/vendor-returns/:id/dispatch', authenticateJWT, requirePermission('vendor_return.dispatch'), async (req, res) => {
  try {
    const vendorReturn = await vendorReturnService.dispatch(req.params.id, req.user?.username || 'web');
    await logAudit(req.user?.username || 'web', 'VENDOR_RETURN_DISPATCHED', `Dispatched ${vendorReturn.id}`, vendorReturn.id);
    res.json({ success: true, vendorReturn });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode, details: err.details });
  }
});

app.post('/api/vendor-returns/:id/cancel', authenticateJWT, requirePermission('vendor_return.cancel'), async (req, res) => {
  try {
    const vendorReturn = await vendorReturnService.cancel(req.params.id, req.user?.username || 'web', req.body?.reason);
    res.json({ success: true, vendorReturn });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.get('/api/receipt-notes', authenticateJWT, requirePermission('receipt_note.view'), async (req, res) => {
    try {
        const result = await receiptService.listReceiptNotes(req.query || {});
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.post('/api/receipt-notes', authenticateJWT, requirePermission('receipt_note.create'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await receiptService.createReceiptNote({
            ...body,
            actor: receiptActor(req),
            idempotencyKey: receiptIdempotencyKey(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.get('/api/receipt-notes/:id/history', authenticateJWT, requireAnyPermission('view.receipt_notes', 'view.history'), async (req, res) => {
    try {
        const result = await receiptService.listHistory(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.post('/api/receipt-notes/:id/post', authenticateJWT, requirePermission('receipt_note.post'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await receiptService.postReceipt(req.params.id, {
            ...body,
            actor: receiptActor(req),
            host: resolveRequestHost(req),
            idempotencyKey: receiptIdempotencyKey(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.post('/api/receipt-notes/:id/cancel', authenticateJWT, requirePermission('receipt_note.cancel'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await receiptService.cancelReceipt(req.params.id, {
            reason: body.reason,
            actor: receiptActor(req),
            idempotencyKey: receiptIdempotencyKey(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.post('/api/receipt-notes/:id/reverse', authenticateJWT, requirePermission('receipt_note.reverse'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await receiptService.reverseReceipt(req.params.id, {
            reason: body.reason,
            actor: receiptActor(req),
            idempotencyKey: receiptIdempotencyKey(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.post('/api/receipt-notes/:id/project-to-zoho', authenticateJWT, requirePermission('receipt_note.edit'), async (req, res) => {
    try {
        const result = await receiptProjectionService.projectToZoho(req.params.id, receiptActor(req));
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.put('/api/receipt-notes/:id', authenticateJWT, requirePermission('receipt_note.edit'), async (req, res) => {
    try {
        const result = await receiptService.updateReceiptNote(req.params.id, {
            ...(req.body || {}),
            actor: receiptActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

app.get('/api/receipt-notes/:id', authenticateJWT, requirePermission('receipt_note.view'), async (req, res) => {
    try {
        const result = await receiptService.getReceiptNote(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendReceiptError(res, err);
    }
});

function sendPurchaseBookError(res, err) {
    const code = err.statusCode || 500;
    console.error('[purchase-books]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function purchaseBookActor(req) {
    return req.user?.username || req.user?.user_id || null;
}

app.get('/api/purchase-books', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.purchase_orders'), async (req, res) => {
    try {
        const result = await purchaseBookService.listBooks({
            poId: req.query.poId || req.query.procurementPoId,
            status: req.query.status,
            q: req.query.q,
            limit: req.query.limit,
            offset: req.query.offset
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.get('/api/purchase-books/po-capacity/:poId', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.purchase_orders'), async (req, res) => {
    try {
        const result = await purchaseBookService.getPoBookCapacity(req.params.poId);
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.get('/api/purchase-books/po-dc-books/:poId', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.purchase_orders', 'view.dc'), async (req, res) => {
    try {
        const result = await purchaseBookService.getPoBooksForDc(req.params.poId);
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.get('/api/purchase-books/holdings-for-product/:productId', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.assets', 'view.inventory'), async (req, res) => {
    try {
        const result = await purchaseBookPhysicalService.searchHoldingsForProduct(req.params.productId, {
            q: req.query.q,
            limit: req.query.limit
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.get('/api/purchase-books/recent-events', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.purchase_orders', 'view.history'), async (req, res) => {
    try {
        const result = await purchaseBookService.listRecentEvents({ limit: req.query.limit });
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.post('/api/purchase-books/physical', authenticateJWT, requirePermission('purchase_book.physical'), async (req, res) => {
    try {
        const result = await purchaseBookPhysicalService.allocate({
            ...(req.body || {}),
            actor: purchaseBookActor(req)
        });
        res.status(201).json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.post('/api/purchase-books/physical/:physId/release', authenticateJWT, requirePermission('purchase_book.physical'), async (req, res) => {
    try {
        const result = await purchaseBookPhysicalService.release(req.params.physId, {
            actor: purchaseBookActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.get('/api/purchase-books/:id/physical', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.purchase_orders'), async (req, res) => {
    try {
        const result = await purchaseBookPhysicalService.listForBook(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.get('/api/purchase-books/:id/history', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.purchase_orders', 'view.history'), async (req, res) => {
    try {
        const result = await purchaseBookService.listHistory(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.get('/api/purchase-books/:id', authenticateJWT, requireAnyPermission('view.purchase_books', 'view.purchase_orders'), async (req, res) => {
    try {
        const result = await purchaseBookService.getBook(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.post('/api/purchase-books', authenticateJWT, requirePermission('purchase_book.create'), async (req, res) => {
    try {
        const body = req.body || {};
        const poId = body.procurementPoId || body.poId;
        const result = await purchaseBookService.createFromPo(poId, {
            ...body,
            actor: purchaseBookActor(req)
        });
        res.status(201).json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.put('/api/purchase-books/:id', authenticateJWT, requirePermission('purchase_book.edit'), async (req, res) => {
    try {
        const result = await purchaseBookService.updateDraft(req.params.id, {
            ...(req.body || {}),
            actor: purchaseBookActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.post('/api/purchase-books/:id/post', authenticateJWT, requirePermission('purchase_book.post'), async (req, res) => {
    try {
        const result = await purchaseBookService.postBook(req.params.id, {
            ...(req.body || {}),
            actor: purchaseBookActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

app.post('/api/purchase-books/:id/void', authenticateJWT, requirePermission('purchase_book.void'), async (req, res) => {
    try {
        const result = await purchaseBookService.voidBook(req.params.id, {
            ...(req.body || {}),
            actor: purchaseBookActor(req)
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendPurchaseBookError(res, err);
    }
});

function sendSerialIdentityError(res, err) {
    const code = err.statusCode || 500;
    console.error('[serials]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

/** Keep serial_identity in sync when legacy srno text is written. No-ops if table missing. */
async function syncSerialIdentityFromPlaintext(resourceType, resourceId, plainSrno, actor, source = 'MANUAL') {
    try {
        if (!(await db.schema.hasTable('serial_identity'))) return null;
        return await serialIdentityService.replaceSerialsFromText(resourceType, resourceId, plainSrno || '', {
            actor: actor || 'web',
            source
        });
    } catch (err) {
        console.error('[serials] sync mirror failed:', err.message);
        return null;
    }
}

app.get('/api/serials', authenticateJWT, requireAnyPermission('view.assets', 'view.inventory'), async (req, res) => {
    try {
        const result = await serialIdentityService.listForHolding(req.query.resourceType, req.query.resourceId, {
            includeInactive: String(req.query.includeInactive || '') === '1'
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSerialIdentityError(res, err);
    }
});

app.get('/api/serials/search', authenticateJWT, requireAnyPermission('view.assets', 'view.inventory'), async (req, res) => {
    try {
        const result = await serialIdentityService.findBySerialValue(req.query.q, { limit: req.query.limit });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSerialIdentityError(res, err);
    }
});

app.post('/api/serials', authenticateJWT, requirePermission('asset.edit'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await serialIdentityService.addSerial({
            ...body,
            actor: req.user?.username || 'web'
        });
        res.status(201).json({ success: true, ...result });
    } catch (err) {
        sendSerialIdentityError(res, err);
    }
});

app.post('/api/serials/retire', authenticateJWT, requirePermission('asset.edit'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await serialIdentityService.retireSerial({
            resourceType: body.resourceType,
            resourceId: body.resourceId,
            sortOrder: body.sortOrder,
            status: body.status,
            actor: req.user?.username || 'web'
        });
        res.json({ success: true, ...result });
    } catch (err) {
        sendSerialIdentityError(res, err);
    }
});

function sendPhysicalIntakeError(res, err) {
    const code = err.statusCode || 500;
    console.error('[physical-intakes]', err.message);
    const body = { success: false, error: err.message };
    if (err.reasonCode) body.reasonCode = err.reasonCode;
    if (err.details) body.details = err.details;
    return res.status(code).json(body);
}

function physicalIntakeActor(req) {
    return req.user?.username || req.user?.user_id || null;
}

function physicalIntakeIdempotencyKey(req) {
    const body = req.body || {};
    return body.idempotencyKey || body.idempotency_key || req.get('Idempotency-Key');
}

app.get('/api/physical-intakes', authenticateJWT, requirePermission('physical_intake.view'), async (req, res) => {
    try {
        const result = await physicalIntakeService.listPhysicalIntakes(req.query || {});
        res.json({ success: true, ...result });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.get('/api/physical-intakes/linkable-pos', authenticateJWT, requirePermission('physical_intake.view'), async (req, res) => {
    try {
        const result = await commercialProvenanceService.listLinkablePurchaseOrders(req.query || {});
        res.json({ success: true, ...result });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.get('/api/physical-intakes/linkable-pos/:id', authenticateJWT, requirePermission('physical_intake.view'), async (req, res) => {
    try {
        const purchaseOrder = await commercialProvenanceService.getLinkablePurchaseOrder(req.params.id);
        res.json({ success: true, purchaseOrder });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.get('/api/physical-intakes/provenance', authenticateJWT, requirePermission('physical_intake.view'), async (req, res) => {
    try {
        const result = await commercialProvenanceService.listByState(req.query || {});
        res.json({ success: true, ...result });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.get('/api/physical-intakes/holdings/:resourceType/:resourceId/provenance', authenticateJWT, requirePermission('physical_intake.view'), async (req, res) => {
    try {
        const commercialProvenance = await commercialProvenanceService.getHoldingProvenance(req.params.resourceType, req.params.resourceId);
        const intake = await physicalIntakeService.getProvenanceForHolding(req.params.resourceType, req.params.resourceId);
        res.json({ success: true, commercialProvenance, intake });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.post('/api/physical-intakes/link-po', authenticateJWT, requirePermission('physical_intake.link_po'), async (req, res) => {
    try {
        const body = req.body || {};
        const commercialProvenance = await commercialProvenanceService.linkPurchaseOrder({
            ...body,
            actor: physicalIntakeActor(req)
        });
        await invalidateAssetsCache();
        res.json({ success: true, commercialProvenance });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.post('/api/physical-intakes/mark-not-required', authenticateJWT, requirePermission('physical_intake.link_po'), async (req, res) => {
    try {
        const body = req.body || {};
        const actor = physicalIntakeActor(req);
        if (Array.isArray(body.items)) {
            const result = await commercialProvenanceService.markNotRequiredMany({
                items: body.items,
                actor
            });
            await invalidateAssetsCache();
            return res.json({ success: true, ...result });
        }
        const commercialProvenance = await commercialProvenanceService.markNotRequired({
            ...body,
            actor
        });
        await invalidateAssetsCache();
        res.json({ success: true, commercialProvenance });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.get('/api/operations/dashboard', authenticateJWT, requirePermission('dashboard.view'), async (req, res) => {
    try {
        const snapshot = await operationsDashboardService.dashboardSnapshot({
            period: req.query.period,
            metric: req.query.metric
        });
        res.json({ success: true, ...snapshot });
    } catch (err) {
        const code = err.statusCode || 500;
        console.error('[operations-dashboard]', err.message);
        res.status(code).json({ success: false, error: err.message, reasonCode: err.reasonCode || null });
    }
});

app.get('/api/reports/tally', authenticateJWT, requirePermission('dashboard.view'), async (req, res) => {
    try {
        const summary = await tallyReportService.getTallySummary({
            q: req.query.q,
            mismatchOnly: String(req.query.mismatchOnly || '') === '1',
            type: req.query.type
        });
        res.json({ success: true, ...summary });
    } catch (err) {
        console.error('[tally-report]', err.message);
        res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
});

app.get('/api/reports/tally/period', authenticateJWT, requirePermission('dashboard.view'), async (req, res) => {
    try {
        const grain = String(req.query.grain || 'fy').toLowerCase();
        const type = req.query.type;
        let payload;
        if (grain === 'fq' || grain === 'quarter') {
            payload = await tallyPeriodService.listQuarters({ fy: req.query.fy, type });
        } else if (grain === 'month') {
            payload = await tallyPeriodService.listMonths({ fy: req.query.fy, type });
        } else {
            payload = await tallyPeriodService.listFinancialYears({ type });
        }
        res.json({ success: true, ...payload });
    } catch (err) {
        console.error('[tally-period]', err.message);
        res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode || null });
    }
});

app.get('/api/reports/tally/period/products', authenticateJWT, requirePermission('dashboard.view'), async (req, res) => {
    try {
        const payload = await tallyPeriodService.listProducts({
            from: req.query.from,
            to: req.query.to,
            type: req.query.type,
            q: req.query.q
        });
        res.json({ success: true, ...payload });
    } catch (err) {
        console.error('[tally-period]', err.message);
        res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode || null });
    }
});

app.get('/api/reports/tally/period/vouchers', authenticateJWT, requirePermission('dashboard.view'), async (req, res) => {
    try {
        const payload = await tallyPeriodService.listVouchers({
            productId: req.query.productId,
            from: req.query.from,
            to: req.query.to,
            type: req.query.type
        });
        res.json({ success: true, ...payload });
    } catch (err) {
        console.error('[tally-period]', err.message);
        res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode || null });
    }
});

app.get('/api/reports/tally/:productId', authenticateJWT, requirePermission('dashboard.view'), async (req, res) => {
    try {
        const detail = await tallyReportService.getProductTally(req.params.productId, { type: req.query.type });
        res.json({ success: true, ...detail });
    } catch (err) {
        console.error('[tally-report]', err.message);
        res.status(err.statusCode || 500).json({ success: false, error: err.message });
    }
});

app.post('/api/physical-intakes/bulk', authenticateJWT, requirePermission('physical_intake.create'), async (req, res) => {
    try {
        const body = req.body || {};
        const actor = physicalIntakeActor(req);
        const dryRun = body.dryRun === true || body.dry_run === true;
        const result = await physicalIntakeService.createPhysicalIntakesBulk({
            header: { ...(body.header || {}), approvingActor: actor },
            rows: body.rows,
            actor,
            host: resolveRequestHost(req),
            batchKey: body.batchKey || req.get('Idempotency-Key'),
            dryRun
        });
        if (!dryRun) await invalidateAssetsCache();
        res.json({ success: true, ...result });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.post('/api/physical-intakes', authenticateJWT, requirePermission('physical_intake.create'), async (req, res) => {
    try {
        const body = req.body || {};
        const result = await physicalIntakeService.createPhysicalIntake({
            ...body,
            actor: physicalIntakeActor(req),
            approvingActor: physicalIntakeActor(req),
            host: resolveRequestHost(req),
            idempotencyKey: physicalIntakeIdempotencyKey(req)
        });
        await invalidateAssetsCache();
        res.json({ success: true, ...result });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.get('/api/physical-intakes/:id/history', authenticateJWT, requireAnyPermission('view.physical_intake', 'view.history'), async (req, res) => {
    try {
        const result = await physicalIntakeService.listHistory(req.params.id);
        res.json({ success: true, ...result });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});

app.get('/api/physical-intakes/:id', authenticateJWT, requirePermission('physical_intake.view'), async (req, res) => {
    try {
        const result = await physicalIntakeService.getPhysicalIntake(req.params.id);
        res.json({ success: true, intake: result });
    } catch (err) {
        sendPhysicalIntakeError(res, err);
    }
});


app.get('/api/zoho/accounts', authenticateJWT, requirePermission('dc.view'), async (req, res) => {
    try {
        const result = await zohoService.listAccounts({ q: req.query.q });
        res.json({ success: true, accounts: result.accounts, totalCached: result.totalCached });
    } catch (err) {
        const code = err.statusCode || 502;
        res.status(code).json({
            success: false,
            error: err.message,
            reasonCode: err.reasonCode || err.code || 'ZOHO_ACCOUNTS_ERROR'
        });
    }
});

/**
 * Returns the health status of the Zoho CRM connection and recent sync logs.
 */
app.get('/api/zoho/status', authenticateJWT, async (req, res) => {
    try {
        const health = await zohoService.checkConnection();
        const logs = await db('zoho_sync_logs')
            .orderBy('created_at', 'desc')
            .limit(10);

        // Safe UI helpers only — no secrets
        const crmOrgId = String(process.env.ZOHO_CRM_ORG_ID || '60021949576').trim();
        res.json({
            success: true,
            health,
            logs,
            oauth: {
                authorizePath: '/api/zoho/oauth/authorize',
                callbackPath: '/api/zoho/oauth/callback',
                redirectUrlConfigured: health.config?.ZOHO_REDIRECT_URL === 'PRESENT',
                scopes: zohoService.getOAuthScopes()
            },
            crmUi: {
                orgId: crmOrgId,
                productUrlTemplate: `https://crm.zoho.in/crm/org${crmOrgId}/tab/Products/{id}`
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/**
 * Start Server-Based Zoho OAuth (admin/superuser only).
 * Redirects browser to Zoho India accounts authorize URL.
 */
app.get('/api/zoho/oauth/authorize', authenticateJWT, authorizeRoles('admin', 'superuser'), async (req, res) => {
    try {
        const state = await zohoService.createOAuthState(req.user.user_id);
        const url = zohoService.buildAuthorizationUrl(state);
        return res.redirect(302, url);
    } catch (err) {
        const code = err.code || '';
        if (code === 'ZOHO_NOT_CONFIGURED') {
            return res.status(400).json({
                success: false,
                error: 'Zoho OAuth is not configured. Set ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, and ZOHO_REDIRECT_URL.'
            });
        }
        console.error('[ZOHO-OAUTH] authorize failed:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to start Zoho authorization' });
    }
});

/**
 * Zoho OAuth callback (public — Zoho redirects here).
 * Validates state, exchanges code via SDK, never returns tokens to the browser.
 */
app.get('/api/zoho/oauth/callback', async (req, res) => {
    const sendResultPage = (ok, title, detail) => {
        const color = ok ? '#065f46' : '#991b1b';
        const bg = ok ? '#ecfdf5' : '#fef2f2';
        res.status(ok ? 200 : 400).type('html').send(`<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${title}</title>
<meta http-equiv="refresh" content="3;url=/" />
<style>
 body{font-family:system-ui,sans-serif;background:#111827;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
 .card{background:${bg};color:${color};padding:28px 32px;border-radius:12px;max-width:520px;box-shadow:0 10px 30px rgba(0,0,0,.35)}
 a{color:#1d4ed8}
</style></head><body><div class="card">
<h1 style="margin-top:0">${title}</h1>
<p>${detail}</p>
<p><a href="/">Return to AssetEngine</a></p>
</div></body></html>`);
    };

    try {
        const { code, state, error, error_description: errorDescription } = req.query || {};
        if (error) {
            // Log Zoho error code only (e.g. access_denied) — never query secrets or error_description
            console.error('[ZOHO-OAUTH] callback error from Zoho:', String(error).slice(0, 64));
            return sendResultPage(false, 'Zoho authorization denied', 'The authorization request was cancelled or rejected.');
        }

        const stateCheck = await zohoService.consumeOAuthState(String(state || ''));
        if (!stateCheck.ok) {
            console.error('[ZOHO-OAUTH] invalid state:', stateCheck.reason);
            return sendResultPage(false, 'Invalid OAuth state', 'The authorization request could not be verified. Please try Connect Zoho again.');
        }

        if (!code) {
            return sendResultPage(false, 'Missing authorization code', 'Zoho did not return an authorization code.');
        }

        await zohoService.completeOAuthWithCode(String(code));
        // Optional smoke: do not fail the page if API probe fails after token save
        try {
            await zohoService.checkConnection();
        } catch (_) { /* ignore */ }

        return sendResultPage(true, 'Zoho connected', 'Authorization completed. Existing sync features can use the stored tokens. Redirecting…');
    } catch (err) {
        console.error('[ZOHO-OAUTH] callback failed:', err.code || err.message);
        return sendResultPage(false, 'Zoho authorization failed', 'Token exchange failed. Check server configuration and try again.');
    }
});

/**
 * Disconnect Zoho OAuth (removes token file only; preserves local Zoho IDs / catalog).
 */
app.post('/api/zoho/oauth/disconnect', authenticateJWT, requirePermission('zoho.oauth.manage'), async (req, res) => {
    try {
        await zohoService.disconnect();
        return res.json({
            success: true,
            message: 'Zoho authorization removed. Local catalog and asset Zoho IDs were preserved.'
        });
    } catch (err) {
        console.error('[ZOHO-OAUTH] disconnect failed:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to disconnect Zoho authorization' });
    }
});

app.get('/api/assets', authenticateJWT, requirePermission('asset.view'), async (req, res) => {
  try {
    const { projectId, all } = req.query;
    const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';
    const hasViewPrice = hasPermission(req.user.role, 'asset.view_price');
    const userDept = req.user.department;

    // 1. Try Cache First
    const currentPort = process.env.PORT || 8080;
    const cacheKey = `assets:list:${currentPort}:${hasViewPrice}:${projectId || 'all'}`;
    const cachedData = await cache.get(cacheKey);
    if (cachedData) {
        console.log(`[CACHE] Serving assets from cache for key: ${cacheKey}`);
        if (cachedData.data) {
            cachedData.data = await kitSetService.attachManagedSetToAssets(cachedData.data);
        } else if (Array.isArray(cachedData)) {
            return res.json(await kitSetService.attachManagedSetToAssets(cachedData));
        }
        return res.json(cachedData);
    }

    // Helper for processing assets (decrypting and redacting)
    const processAssets = async (assets) => {
      console.log(`[DB] Processing ${assets.length} assets. Using DB: ${process.env.DB_NAME || 'default'}`);
      try {
        const components = await db('components').select('id');
        const componentIds = new Set(components.map(c => c.id));
        
        return assets.map(a => {
          const isTrueComponent = componentIds.has(a.id);
          const hasParent = a.parentid !== null && a.parentid !== undefined && a.parentid !== '';
          
          // Comprehensive mapping from lowercase Postgres columns to CamelCase/PascalCase frontend keys
          const decrypted = {
            ...a,
            ID: a.id,
            ItemName: a.itemname,
            ItemDescription: a.itemdescription || a.ItemDescription || '',
            Category: a.category,
            SubCategory: a.sub_category,
            sub_category: a.sub_category,
            Status: a.status || 'In Store',
            Make: a.make,
            Model: a.model,
            Type: a.type,
            ParentFolder: a.parent_folder,
            FolderPath: a.folder_path,
            ParentId: a.parentid,
            LastUpdated: a.lastupdated,
            SrNo: a.srno,
            SerialNo: a.serialno,
            CurrentLocation: a.currentlocation,
            AssignedTo: a.assignedto,
            ProjectID: a.projectid,
            PurchaseDate: a.purchasedate,
            BoughtAgainstPO: a.boughtagainstpo,
            SentAgainstDC: a.sentagainstdc,
            Remarks: a.remarks,
            WarrantyMonths: a.warranty_months,
            AssetValue: a.asset_value,
            IsRetired: a.is_retired || 0,
            Weight: a.weight,
            HSNCode: a.hsn_code,
            Condition: a.condition || 'Good',
            SaleDetails: a.sale_details,
            IsSet: a.is_set === 1 || a.is_set === true,
            is_set: a.is_set === 1 || a.is_set === true,
            SetPriceMode: a.set_price_mode || 'SUM_OF_CHILDREN',
            set_price_mode: a.set_price_mode || 'SUM_OF_CHILDREN',
            // isComponent should ONLY be true for items in the components table
            // Items with a parentid but NOT in the components table are "Split Assets" or "Sub-Assets"
            // which should be counted as real assets in the dashboard.
            isComponent: isTrueComponent,
            isSplitChild: hasParent && !isTrueComponent,
            isQuantitySubAsset: a.quantity_root_id != null && String(a.quantity_root_id).trim() !== ''
          };
          
          // Decrypt sensitive fields
          try {
              if (a.serialno) {
                const val = encryptionService.universalDecrypt(a.serialno);
                decrypted.serialno = val;
                decrypted.SerialNo = val;
              }
              if (a.srno) {
                const val = encryptionService.universalDecrypt(a.srno);
                decrypted.srno = val;
                decrypted.SrNo = val;
              }
              if (a.macaddress) {
                const val = encryptionService.universalDecrypt(a.macaddress);
                decrypted.macaddress = val;
                decrypted.MACAddress = val;
              }
              if (a.ipaddress) {
                const val = encryptionService.universalDecrypt(a.ipaddress);
                decrypted.ipaddress = val;
                decrypted.IPAddress = val;
              }
              if (a.socketid) {
                const val = encryptionService.universalDecrypt(a.socketid);
                decrypted.socketid = val;
                decrypted.SocketID = val;
              }
          } catch (e) {
              // Only log if it looks like it should have been encrypted but failed
              if (a.serialno && a.serialno.includes(':')) {
                console.warn(`[ENCRYPT] Failed to decrypt asset ${a.id}:`, e.message);
              }
          }
          
          // Redact Price if unauthorized
          if (!hasViewPrice) {
            delete decrypted.asset_value;
            delete decrypted.AssetValue;
            delete decrypted.unitprice;
            delete decrypted.currency;
            delete decrypted.UnitPrice;
            delete decrypted.Currency;
          } else {
            decrypted.AssetValue = a.asset_value;
            decrypted.asset_value = a.asset_value;
            decrypted.UnitPrice = a.unitprice;
            decrypted.Currency = a.currency;
          }
          return decrypted;
        });
      } catch (err) {
        console.error('[DB] Error in processAssets:', err.message);
        return assets.map(a => {
            const hasParent = a.parentid !== null && a.parentid !== '';
            return {
                ...a,
                ID: a.id,
                ItemName: a.itemname,
                ItemDescription: a.itemdescription || a.ItemDescription || '',
                Category: a.category,
                Status: a.status || 'In Store',
                ParentId: a.parentid,
                PurchaseDate: a.purchasedate,
                BoughtAgainstPO: a.boughtagainstpo,
                SentAgainstDC: a.sentagainstdc,
                Remarks: a.remarks,
                IsRetired: a.is_retired || 0,
                isComponent: false, // In fallback, we don't know for sure, so don't exclude
                isSplitChild: hasParent,
                isQuantitySubAsset: a.quantity_root_id != null && String(a.quantity_root_id).trim() !== ''
            };
        });
      }
    };

    // If 'all' is requested, return all assets (flat array) for global cache
    if (all === 'true') {
        let query = db('assets as a')
          .leftJoin('asset_it_details as it', 'a.id', 'it.assetid')
          .leftJoin('project_assets as pa', 'a.id', 'pa.assetid')
          .leftJoin('projects as p', 'pa.projectid', 'p.id')
          .where(function() {
            this.where('a.is_deleted', 0).orWhereNull('a.is_deleted');
          });
        
        if (projectId) {
            query.where('pa.projectid', projectId);
        }

        // Apply Department Segregation for non-admins
        if (!isAdmin && userDept) {
            query.where(function() {
              this.where('a.department', userDept).orWhereNull('a.department').orWhere('a.department', '');
            });
        }

        const assets = await query
          .select(
            'a.*',
            'it.macaddress', 
            'it.ipaddress', 
            'it.networktype', 
            'it.physicalport', 
            'it.vlan', 
            'it.socketid', 
            'it.userid', 
            'p.projectname as AssignedProjectName', 
            'p.id as AssignedProjectID'
          )
          .orderBy('a.lastupdated', 'desc');
        
        const processed = await kitSetService.attachManagedSetToAssets(await processAssets(assets));
        return res.json(processed);
    }

    const page = parseInt(req.query.page) || 1;
    const size = parseInt(req.query.size) || 50;
    
    // Tabulator sends sorters and filters
    let sorters = req.query.sorters || [];
    if (typeof sorters === 'string') sorters = JSON.parse(sorters);
    let filters = req.query.filters || [];
    if (typeof filters === 'string') filters = JSON.parse(filters);

    // Build the dynamic query using Knex
    // ADVANCED SQL: Using a CTE and Window Function to get the LATEST project for every asset
    // This is much more efficient than the previous subquery/max/groupby approach.
    let query = db.with('latest_project_assignments', (qb) => {
        qb.select('assetid', 'projectid')
          .from('project_assets')
          .select(db.raw('ROW_NUMBER() OVER (PARTITION BY assetid ORDER BY projectid DESC) as rn'));
    })
    .from('assets as a')
    .leftJoin('asset_it_details as it', 'a.id', 'it.assetid')
    .leftJoin('latest_project_assignments as lpa', function() {
        this.on('a.id', '=', 'lpa.assetid').andOn('lpa.rn', '=', db.raw(1));
    })
    .leftJoin('projects as p', 'lpa.projectid', 'p.id')
    .where(function() {
      this.where('a.is_deleted', 0).orWhereNull('a.is_deleted');
    });

    // Apply Department Segregation for non-admins
    if (!isAdmin && userDept) {
        query.where(function() {
          this.where('a.department', userDept).orWhereNull('a.department').orWhere('a.department', '');
        });
    }

    // 1. Project Filter
    if (projectId) {
      query.where('lpa.projectid', projectId);
    }

    // 1.2 Status Filter
    const statusFilter = req.query.status;
    if (statusFilter) {
        const statuses = statusFilter.split(',').map(s => s.trim());
        query.whereIn('a.status', statuses);
    }

    // 1.3 Availability Filter (Strict for Workspace)
    if (req.query.availableOnly === 'true') {
        query.where(function() {
            this.where('a.quantity_available', '>', 0)
                .orWhereNull('a.quantity_available');
        });
    }

    // 1.5 Global Search
    const search = req.query.search;
    if (search) {
        const terms = search.trim().split(/\s+/);
        terms.forEach(term => {
            const searchParam = `%${term}%`;
            const encryptedTerm = encryptionService.encryptDeterministic(term);
            query.where(function() {
              this.where('a.id', 'like', searchParam)
                  .orWhere('a.itemname', 'like', searchParam)
                  .orWhere('a.make', 'like', searchParam)
                  .orWhere('a.model', 'like', searchParam)
                  .orWhere('a.srno', 'like', searchParam)
                  .orWhere('a.srno', encryptedTerm)
                  .orWhere('it.ipaddress', encryptedTerm)
                  .orWhere('a.currentlocation', 'like', searchParam)
                  .orWhere('a.assignedto', 'like', searchParam)
                  .orWhere('a.hsn_code', 'like', searchParam)
                  .orWhere('a.type', 'like', searchParam)
                  .orWhere('a.category', 'like', searchParam)
                  .orWhere('a.status', 'like', searchParam);
            });
        });
    }

    // 2. Apply Tabulator Filters
    if (Array.isArray(filters)) {
      filters.forEach(f => {
        const { field, value, type } = f;
        const allowedFields = ['id', 'itemname', 'status', 'type', 'category', 'make', 'model', 'serialno', 'currentlocation', 'assignedto', 'weight', 'hsn_code'];
        const lowerField = field.toLowerCase();
        if (allowedFields.includes(lowerField)) {
            if (type === 'like') {
              query.where(`a.${lowerField}`, 'like', `%${value}%`);
            } else if (type === '=') {
              query.where(`a.${lowerField}`, value);
            } else if (type === '!=') {
              query.where(`a.${lowerField}`, '!=', value);
            }
        }
      });
    }

    // 3. Count Total for Pagination
    const countResult = await query.clone().count('* as count').first();
    const totalRecords = countResult ? parseInt(countResult.count) : 0;
    const last_page = Math.ceil(totalRecords / size);

    // 4. Apply Sorters
    if (Array.isArray(sorters) && sorters.length > 0) {
        sorters.forEach(s => {
            const field = s.field.toLowerCase();
            const dir = s.dir.toUpperCase() === 'DESC' ? 'desc' : 'asc';
            if (/^[a-zA-Z0-9_]+$/.test(field)) {
                query.orderBy(`a.${field}`, dir);
            }
        });
    } else {
        query.orderBy('a.lastupdated', 'desc');
    }

    // 5. Fetch Data with Pagination
    const offset = (page - 1) * size;
    const assets = await query
      .select('a.*', 'it.macaddress', 'it.ipaddress', 'it.networktype', 'it.physicalport', 'it.vlan', 'it.socketid', 'it.userid', 'p.projectname as AssignedProjectName', 'p.id as AssignedProjectID')
      .limit(size)
      .offset(offset);

    const processedAssets = await kitSetService.attachManagedSetToAssets(await processAssets(assets));

    const response = {
        last_page: last_page,
        data: processedAssets,
        total_records: totalRecords
    };

    // Only cache the first page of "all" or "project" requests to keep cache size manageable
    if (page === 1 && !req.query.search && !req.query.filters) {
        await cache.set(cacheKey, response, 300); // Cache for 5 mins
    }

    res.json(response);

  } catch (err) {
    console.error('Failed to fetch assets:', err);
    res.status(500).send('Database error');
  }
});

app.get('/api/asset-details/:id', async (req, res) => {
  const id = req.params.id;
  
  // Try to authenticate but don't fail if token is missing
  let user = null;
  try {
    const authHeader = req.headers.authorization || req.headers.Authorization;
    let token = null;
    if (authHeader && typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      const cookies = parseCookies(req.headers.cookie || '');
      if (cookies[JWT_COOKIE_NAME]) token = cookies[JWT_COOKIE_NAME];
    }
    if (token) {
      user = jwt.verify(token, JWT_SECRET);
    }
  } catch (err) {
    // Ignore invalid tokens for this endpoint to allow guest view
    console.warn(`[API] Guest access for ${id} (Invalid token)`);
  }

  const role = user ? user.role : 'guest';
  const hasViewPrice = hasPermission(role, 'asset.view_price');
  console.log(`[API] Fetching details for ID: ${id} (Role: ${role})`);
  
  try {
    let asset = await db('assets as a')
      .leftJoin('asset_it_details as it', 'a.id', 'it.assetid')
      .leftJoin(
        db('project_assets')
          .select('assetid')
          .max('projectid as projectid')
          .groupBy('assetid')
          .as('pa_raw'),
        'a.id',
        'pa_raw.assetid'
      )
      .leftJoin('projects as p', 'pa_raw.projectid', 'p.id')
      .select('a.*', 'it.macaddress', 'it.ipaddress', 'it.networktype', 'it.physicalport', 'it.vlan', 'it.socketid', 'it.userid', 'p.projectname as AssignedProjectName', 'p.id as AssignedProjectID')
      .whereRaw('LOWER(a.id) = LOWER(?)', [id])
      .first();
      
    if (!asset) {
        asset = await db('components').whereRaw('LOWER(id) = LOWER(?)', [id]).first();
        if (asset) asset.isComponent = true;
    }

    // Final fallback: inventory_items table (inventory IDs like INV-MUM-0726-JALDY0-R, COM-MUM etc.)
    // Required because asset-view.html serves BOTH /asset/:id and /inventory/:id URL patterns now;
    // entity may live in inventory_items instead of assets table.
    if (!asset) {
        asset = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [id]).first();
        if (asset) {
            asset.isInventory = true;
            // Mark kind so UI knows (inventory rows often have folder_id / kind_id conventions from Inventory module)
            if (!asset.kind) asset.kind = asset.folder_id ? 'Inventory Item' : 'Inventory Item';
        }
    }

    if (!asset) {
      console.warn(`[API] Asset/Component/Inventory not found: ${id}`);
      return res.status(404).send('Asset not found');
    }

    const normalizedAsset = normalizeResult(asset);

    // Redact Price if unauthorized
    if (!hasViewPrice) {
      delete normalizedAsset.asset_value;
      delete normalizedAsset.unitprice;
      delete normalizedAsset.currency;
    }

    // Decrypt sensitive fields
    try {
        if (normalizedAsset.serialno) {
            const val = encryptionService.universalDecrypt(normalizedAsset.serialno);
            normalizedAsset.serialno = val;
            normalizedAsset.SerialNo = val;
        }
        if (normalizedAsset.srno) {
            const val = encryptionService.universalDecrypt(normalizedAsset.srno);
            normalizedAsset.srno = val;
            normalizedAsset.SrNo = val;
        }
        if (normalizedAsset.macaddress) {
            const val = encryptionService.universalDecrypt(normalizedAsset.macaddress);
            normalizedAsset.macaddress = val;
            normalizedAsset.MACAddress = val;
        }
        if (normalizedAsset.ipaddress) {
            const val = encryptionService.universalDecrypt(normalizedAsset.ipaddress);
            normalizedAsset.ipaddress = val;
            normalizedAsset.IPAddress = val;
        }
        if (normalizedAsset.socketid) {
            const val = encryptionService.universalDecrypt(normalizedAsset.socketid);
            normalizedAsset.socketid = val;
            normalizedAsset.SocketID = val;
        }
    } catch (e) {
        console.warn(`[ENCRYPT] Failed to decrypt sensitive fields for ${id}:`, e.message);
    }

    // Fetch True Components (from components table)
    const trueComponents = await db('components').whereRaw('LOWER(parentid) = LOWER(?)', [id.toLowerCase()]);
    // Fetch Split Children (from assets table where parentid is this id)
    const splitChildren = await db('assets').whereRaw('LOWER(parentid) = LOWER(?)', [id.toLowerCase()]);
    
    // --- ROBUST CHILD FETCHING: Ensure unique IDs across both tables ---
    const childMap = new Map();
    
    // 1. Add split children (real assets) first - they take priority
    normalizeResult(splitChildren).forEach(c => {
        childMap.set((c.id || c.ID).toLowerCase(), { ...c, isComponent: false, isSplitChild: true });
    });
    
    // 2. Add true components only if not already present as a full asset
    normalizeResult(trueComponents).forEach(c => {
        const cId = (c.id || c.ID).toLowerCase();
        if (!childMap.has(cId)) {
            childMap.set(cId, { ...c, isComponent: true });
        }
    });

    const children = Array.from(childMap.values());
    normalizedAsset.components = children;

    // --- SET PRICE CALCULATION ---
    if (normalizedAsset.IsSet && normalizedAsset.SetPriceMode === 'SUM_OF_CHILDREN') {
        let calculatedValue = 0;
        children.forEach(c => {
            // Only add assets that are not components of other sub-items (to avoid double counting if nested)
            // For now, just sum all direct split children that have a value
            if (c.AssetValue) {
                calculatedValue += parseFloat(c.AssetValue);
            }
        });
        // Add parent's own value if it has one (though usually the parent is just a container)
        // calculatedValue += parseFloat(normalizedAsset.asset_value || 0);
        
        normalizedAsset.AssetValue = calculatedValue;
        normalizedAsset.asset_value = calculatedValue;
    }

    const auditHistory = await db('audit_log').whereRaw('LOWER(assetid) = LOWER(?)', [id]).orderBy('timestamp', 'desc');
    const structuredHistory = await db('asset_history').whereRaw('LOWER(assetid) = LOWER(?)', [id]).orderBy('timestamp', 'desc');
    // Parent lookup: try assets first, fallback to inventory_items (inventory rows can have parentid too)
    let parent = null;
    if (normalizedAsset.parentid) {
        parent = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [normalizedAsset.parentid]).first();
        if (!parent) {
            parent = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [normalizedAsset.parentid]).first();
            if (parent) parent.isInventory = true;
        }
    }

    console.log(`[API] Asset History fetch for ${id}: audit_log=${auditHistory.length}, asset_history=${structuredHistory.length}`);

    let quantity = null
    let quantityChildren = []
    let quantityParent = null
    let quantityRoot = null
    let quantityEvents = []
    
    if (normalizedAsset.quantity_root_id) {
      quantity = {
        rootId: normalizedAsset.quantity_root_id,
        parentId: normalizedAsset.quantity_parent_id || null,
        unit: normalizedAsset.quantity_unit || null,
        total: normalizedAsset.quantity_total ?? null,
        available: normalizedAsset.quantity_available ?? null,
        precision: normalizedAsset.quantity_precision ?? null
      }

      // Quantity family lookups: try assets table first, fallback to inventory_items table for inventory qty groups
      let qtyChildrenAssets = [];
      let qtyChildrenInv = [];
      try { qtyChildrenAssets = await db('assets').whereRaw('LOWER(quantity_parent_id) = LOWER(?)', [id]).orderBy('lastupdated', 'desc'); } catch(e){}
      try { qtyChildrenInv = await db('inventory_items').whereRaw('LOWER(quantity_parent_id) = LOWER(?)', [id]).orderBy('lastupdated', 'desc').select('*'); } catch(e){}
      quantityChildren = [ ...qtyChildrenAssets, ...qtyChildrenInv.map(r => ({...r, isInventory: true})) ];

      quantityParent = null;
      if (normalizedAsset.quantity_parent_id) {
        quantityParent = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [normalizedAsset.quantity_parent_id]).first();
        if (!quantityParent) {
          quantityParent = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [normalizedAsset.quantity_parent_id]).first();
          if (quantityParent) quantityParent.isInventory = true;
        }
      }
      quantityRoot = null;
      if (normalizedAsset.quantity_root_id) {
        quantityRoot = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [normalizedAsset.quantity_root_id]).first();
        if (!quantityRoot) {
          quantityRoot = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [normalizedAsset.quantity_root_id]).first();
          if (quantityRoot) quantityRoot.isInventory = true;
        }
      }
      
      quantityEvents = await db('quantity_events')
        .whereRaw('LOWER(root_id) = LOWER(?)', [normalizedAsset.quantity_root_id])
        .orderBy('timestamp', 'desc')
        .limit(50);
    }

    console.log(`[API] Successfully fetched details for ${id}`);
    if (normalizedAsset.isInventory) {
      const wrapped = await kitSetService.attachManagedSetToInventory([normalizedAsset]);
      Object.assign(normalizedAsset, wrapped[0]);
    } else {
      const wrapped = await kitSetService.attachManagedSetToAssets([normalizedAsset]);
      Object.assign(normalizedAsset, wrapped[0]);
    }
    const payload = { 
      asset: normalizedAsset, 
      children: children || [], 
      history: normalizeResult(auditHistory) || [], 
      structuredHistory: normalizeResult(structuredHistory) || [],
      parent: normalizeResult(parent) || null, 
      quantity: quantity || null, 
      quantityChildren: normalizeResult(quantityChildren) || [], 
      quantityParent: normalizeResult(quantityParent) || null, 
      quantityRoot: normalizeResult(quantityRoot) || null, 
      quantityEvents: normalizeResult(quantityEvents) || [] 
    };
    res.json(payload);
  } catch (err) {
    console.error(`[API] Error fetching asset details for ${id}:`, err);
    res.status(500).json({ error: 'Database error', message: err.message });
  }
});

const QRCode = require('qrcode')

// Tally Settings Endpoints
app.get('/api/settings/tally', authenticateJWT, requirePermission('settings.view'), (req, res) => {
    try {
        const config = getTallyConfig();
        res.json(config);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/settings/tally', authenticateJWT, requirePermission('settings.edit'), (req, res) => {
    try {
        const { host, port } = req.body;
        if (!host || !port) return res.status(400).json({ error: 'Host and port are required' });
        
        const dynamic = readDynamic();
        dynamic.tally_settings = { host, port: parseInt(port) };
        writeDynamic(dynamic);
        
        res.json({ success: true, message: 'Tally settings saved' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Tally Sync Endpoint
app.post('/api/tally/sync', async (req, res) => {
  try {
    const { reportName = 'Stock Summary' } = req.body;
    
    // Construct Tally XML Request
    const xmlRequest = `
      <ENVELOPE>
        <HEADER>
          <TALLYREQUEST>Export Data</TALLYREQUEST>
        </HEADER>
        <BODY>
          <EXPORTDATA>
            <REQUESTDESC>
              <REPORTNAME>${reportName}</REPORTNAME>
              <STATICVARIABLES>
                <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
              </STATICVARIABLES>
            </REQUESTDESC>
          </EXPORTDATA>
        </BODY>
      </ENVELOPE>
    `;

    const config = getTallyConfig();
    console.log(`Syncing with Tally server at ${config.host}:${config.port}...`);
    const tallyResponse = await sendTallyRequest(xmlRequest);
    
    // Parse Stock Items (Tally typically uses <STOCKITEM> tags in Stock Summary)
    // Note: Tag names might vary depending on the specific Tally report/version
    const stockItems = parseTallyXml(tallyResponse, 'STOCKITEM');
    
    if (stockItems.length === 0) {
      // Try alternative tags if STOCKITEM not found
      const ledgers = parseTallyXml(tallyResponse, 'LEDGER');
      if (ledgers.length > 0) {
        return res.json({ message: 'Sync successful (Ledgers)', count: ledgers.length, data: ledgers });
      }
      return res.status(404).json({ message: 'No data found in Tally response', raw: tallyResponse.substring(0, 500) });
    }

    // Process and save items to database
    let importedCount = 0;
    const assets = await db('assets').select('id');
    const existingIds = new Set(assets.map(a => a.id || a.ID));
    
    const now = new Date().toISOString();
    const toInsert = [];

    stockItems.forEach(item => {
      const name = item.NAME || item.NAME_ATTRIBUTE || 'Unknown Tally Item';
      const id = `TALLY_${name.replace(/\s+/g, '_')}`;
      
      if (!existingIds.has(id)) {
        toInsert.push(normalizeDBData({
          ID: id,
          ItemName: name,
          Status: 'In Store',
          Type: 'Tally Item',
          Category: 'Imported',
          LastUpdated: now,
          Remarks: `Imported from Tally (${reportName})`
        }));
        importedCount++;
      }
    });

    if (toInsert.length > 0) {
      // Chunk inserts for Postgres performance and safety
      const chunkSize = 50;
      for (let i = 0; i < toInsert.length; i += chunkSize) {
        await db.withSchema('assets').table('assets').insert(toInsert.slice(i, i + chunkSize)).onConflict('id').ignore();
      }
    }

    appendAudit({ 
      Action: 'TALLY_SYNC', 
      User: req.headers['x-user'] || 'system', 
      AssetId: 'N/A', 
      Severity: 'INFO', 
      Details: `Synced ${stockItems.length} items from Tally (${importedCount} new)` 
    });

    res.json({ 
      success: true, 
      message: `Sync successful. Imported ${importedCount} new items from ${stockItems.length} total.`,
      items: stockItems.slice(0, 10) // Return first 10 for preview
    });

  } catch (error) {
    console.error('Tally Sync Error:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to sync with Tally server', 
      error: error.message,
      tip: 'Ensure Tally is running and its HTTP server is enabled (usually port 9000)'
    });
  }
});

app.get('/api/holdings/:resourceType/:id/hsn-history', authenticateJWT, requireAnyPermission('asset.view', 'inventory.view'), async (req, res) => {
    try {
        const type = String(req.params.resourceType || '').toUpperCase() === 'INVENTORY' ? 'INVENTORY' : 'ASSET';
        const need = type === 'INVENTORY' ? 'inventory.view' : 'asset.view';
        if (!hasPermission(req.user.role, need)) {
            return res.status(403).json({ success: false, error: 'Forbidden', required: need });
        }
        const payload = await hsnHistoryService.listHistory(type, req.params.id, {
            fy: req.query.fy,
            month: req.query.month,
            asOf: req.query.asOf || req.query.as_of
        });
        res.json({ success: true, ...payload });
    } catch (err) {
        res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode || null });
    }
});

// HSN Endpoints
app.get('/api/hsn', async (req, res) => {
    try {
        const query = req.query.q || '';
        let q = db('hsn_codes');
        if (query) {
            const searchParam = `%${query}%`;
            q.where('code', 'ilike', searchParam).orWhere('description', 'ilike', searchParam);
        }
        const rows = await q.orderBy('code', 'asc').limit(50);
        res.json({ success: true, data: normalizeResult(rows) });
    } catch (err) {
        console.error('HSN Fetch Error:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Apply a Set to a DC (PHYSICAL_TALLY_AUTHORITY_ADR §10) — registered before /api/dc/:id
app.get('/api/dc/sets', authenticateJWT, requirePermission('dc.create'), async (req, res) => {
  try {
    res.json({ success: true, sets: await dcSetService.listSets({ q: req.query.q }) });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.get('/api/dc/sets/:setId/pick-options', authenticateJWT, requirePermission('dc.create'), async (req, res) => {
  try {
    res.json({ success: true, ...(await dcSetService.pickOptions(req.params.setId, { kits: req.query.kits })) });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

// DC dispatch reason catalog (PHYSICAL_TALLY_AUTHORITY_ADR §9) — registered before /api/dc/:id
app.get('/api/dc/reasons', authenticateJWT, async (req, res) => {
  try {
    const manage = String(req.query.manage || '') === '1';
    if (manage && !hasPermission(req.user.role, 'dc.reason.manage')) {
      return res.status(403).json({ error: 'Forbidden', required: 'dc.reason.manage' });
    }
    const data = manage
      ? await dcReasonCatalog.listForManagement()
      : await dcReasonCatalog.list({ includeInactive: String(req.query.includeInactive || '') === '1' });
    res.json({
      success: true,
      data,
      behaviours: dcReasonCatalog.SELECTABLE_BEHAVIOURS.map((code) => ({
        code,
        label: dcReasonCatalog.BEHAVIOURS[code].label,
        returnable: dcReasonCatalog.BEHAVIOURS[code].returnable,
        requiresDestination: dcReasonCatalog.BEHAVIOURS[code].destination,
        tallyColumn: dcReasonCatalog.BEHAVIOURS[code].tally
      }))
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.post('/api/dc/reasons', authenticateJWT, requirePermission('dc.reason.manage'), async (req, res) => {
  try {
    const actor = req.user?.username || req.user?.user_id || 'web';
    const reason = await dcReasonCatalog.create(req.body || {}, actor);
    await logAudit(actor, 'DC_REASON_CREATED', `Created DC dispatch reason ${reason.code} (${reason.label}, ${reason.behaviour}, status "${reason.assetStatus}")`, reason.code);
    res.status(201).json({ success: true, data: reason });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.patch('/api/dc/reasons/:code', authenticateJWT, requirePermission('dc.reason.manage'), async (req, res) => {
  try {
    const actor = req.user?.username || req.user?.user_id || 'web';
    const reason = await dcReasonCatalog.update(req.params.code, req.body || {}, actor);
    const changed = Object.keys(req.body || {}).join(', ') || 'nothing';
    await logAudit(actor, 'DC_REASON_UPDATED', `Updated DC dispatch reason ${reason.code} (${changed})`, reason.code);
    res.json({ success: true, data: reason });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

// Delivery Challan Endpoints
app.get('/api/dc/holdings-search', authenticateJWT, requirePermission('dc.view'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ success: true, holdings: [] });
    const like = `%${q}%`;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);

    // Physical Tally Authority ADR §3: any in-store holding is DC-able regardless of
    // origin. Eligibility is physical (not sold/retired/out, owned and available qty > 0;
    // a serial number is optional). Reservations already reduce quantity_available.
    // Origin is informational only.
    const OUT_OR_EXITED_STATUSES = [...new Set([
      'sold', 'scraped', 'retired', 'consumed',
      'replaced', 'issued foc', 'returned to vendor',
      'out on demo', 'out on rental', 'out for repair',
      'demo', 'rental', 'in-repair',
      ...(await dcReasonCatalog.assetStatuses())
    ])];
    const excludeOutStatuses = function () {
      this.whereNull('status').orWhereRaw(
        `LOWER(TRIM(status)) NOT IN (${OUT_OR_EXITED_STATUSES.map(() => '?').join(', ')})`,
        OUT_OR_EXITED_STATUSES
      );
    };
    const hasAvailableQty = function () {
      this.where('quantity_total', '>', 0).andWhere('quantity_available', '>', 0);
    };

    const assets = await db('assets')
      .where(function () {
        this.where('is_deleted', 0).orWhereNull('is_deleted');
      })
      .andWhere(function () {
        this.where('is_retired', 0).orWhereNull('is_retired');
      })
      .andWhere(excludeOutStatuses)
      .andWhere(hasAvailableQty)
      .andWhere(function () {
        this.whereILike('id', like)
          .orWhereILike('itemname', like)
          .orWhereILike('srno', like)
          .orWhereILike('model', like);
      })
      .select('id', 'itemname', 'srno', 'status', 'currentlocation', 'product_id', 'quantity_available', 'quantity_unit', 'boughtagainstpo')
      .orderBy('itemname')
      .limit(limit);

    let inventory = [];
    if (await db.schema.hasTable('inventory_items')) {
      inventory = await db('inventory_items')
        .where(function () {
          this.where('is_deleted', 0).orWhereNull('is_deleted');
        })
        .andWhere(excludeOutStatuses)
        .andWhere(hasAvailableQty)
        .andWhere(function () {
          this.whereILike('id', like)
            .orWhereILike('itemname', like)
            .orWhereILike('model', like);
        })
        .select('id', 'itemname', 'status', 'currentlocation', 'product_id', 'quantity_available', 'quantity_unit')
        .orderBy('itemname')
        .limit(limit);
    }

    const holdingKey = (type, id) => `${String(type).toUpperCase()}:${String(id || '').trim().toLowerCase()}`;
    const assetIds = assets.map((a) => a.id);
    const inventoryIds = inventory.map((a) => a.id);
    const scopeToHits = (q) => q.where(function () {
      if (assetIds.length) this.orWhere((w) => w.where('resource_type', 'ASSET').whereIn('resource_id', assetIds));
      if (inventoryIds.length) this.orWhere((w) => w.where('resource_type', 'INVENTORY').whereIn('resource_id', inventoryIds));
    });
    const receiptBorn = new Set();
    const provenanceState = new Map();
    const bookLinked = new Set();
    if (assetIds.length || inventoryIds.length) {
      if (await db.schema.hasTable('receipt_physical_output')) {
        const outs = await scopeToHits(db('receipt_physical_output')).select('resource_type', 'resource_id');
        outs.forEach((r) => receiptBorn.add(holdingKey(r.resource_type, r.resource_id)));
      }
      if (await db.schema.hasTable('commercial_provenance')) {
        const prov = await scopeToHits(db('commercial_provenance')).select('resource_type', 'resource_id', 'state');
        prov.forEach((r) => provenanceState.set(holdingKey(r.resource_type, r.resource_id), String(r.state || '').toUpperCase()));
      }
      if (await db.schema.hasTable('purchase_book_physical')) {
        const links = await scopeToHits(db('purchase_book_physical').where('status', 'ACTIVE')).select('resource_type', 'resource_id');
        links.forEach((r) => bookLinked.add(holdingKey(r.resource_type, r.resource_id)));
      }
    }
    const originOf = (type, id, boughtAgainstPo) => {
      const key = holdingKey(type, id);
      if (receiptBorn.has(key)) return 'RECEIPT_NOTE';
      const state = provenanceState.get(key);
      if (state === 'PO_LINKED' || (boughtAgainstPo && String(boughtAgainstPo).trim())) return 'PO_LINKED';
      if (state === 'AWAITING_PO') return 'AWAITING_PO';
      if (state === 'NOT_REQUIRED') return 'PHYSICAL_INTAKE';
      return 'DIRECT';
    };

    const holdings = [
      ...assets.map((a) => ({
        resourceType: 'ASSET',
        resourceId: a.id,
        name: a.itemname || a.id,
        status: a.status,
        location: a.currentlocation,
        productId: a.product_id || null,
        quantityAvailable: a.quantity_available,
        unit: a.quantity_unit || 'Nos',
        srNo: a.srno || '',
        origin: originOf('ASSET', a.id, a.boughtagainstpo),
        purchaseBookLinked: bookLinked.has(holdingKey('ASSET', a.id))
      })),
      ...inventory.map((a) => ({
        resourceType: 'INVENTORY',
        resourceId: a.id,
        name: a.itemname || a.id,
        status: a.status,
        location: a.currentlocation,
        productId: a.product_id || null,
        quantityAvailable: a.quantity_available,
        unit: a.quantity_unit || 'Nos',
        srNo: '',
        origin: originOf('INVENTORY', a.id, null),
        purchaseBookLinked: bookLinked.has(holdingKey('INVENTORY', a.id))
      }))
    ].slice(0, limit);
    res.json({ success: true, holdings });
  } catch (err) {
    console.error('[dc holdings-search]', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dc', authenticateJWT, requirePermission('dc.view'), async (req, res) => {
  try {
    const dcs = await db('delivery_challans').orderBy('timestamp', 'desc');
    if (await db.schema.hasTable('delivery_challan_version')) {
      const counts = await db('delivery_challan_version')
        .select('delivery_challan_id')
        .count({ n: '*' })
        .groupBy('delivery_challan_id');
      const versionCounts = new Map(counts.map((row) => [row.delivery_challan_id, Number(row.n) || 0]));
      const postedRows = await db('delivery_challan_version').where({ lifecycle_status: 'DISPATCHED' }).select('delivery_challan_id');
      const postedIds = new Set(postedRows.map((row) => row.delivery_challan_id));
      dcs.forEach((dc) => {
        let n = versionCounts.get(dc.id) || 0;
        if (String(dc.lifecycle_status || '').toUpperCase() === 'DISPATCHED' && !postedIds.has(dc.id)) n += 1;
        dc.version_count = n;
      });
    }
    if (await db.schema.hasTable('dc_disposition_line')) {
      const sums = await db('dc_disposition_line')
        .select('delivery_challan_id')
        .sum({ dispatched: 'quantity' })
        .sum({ returned: 'quantity_returned' })
        .groupBy('delivery_challan_id');
      const positions = new Map(sums.map((row) => {
        const dispatched = Number(row.dispatched) || 0;
        const returned = Number(row.returned) || 0;
        let position = 'NO_RETURN';
        if (returned > 0 && returned + 1e-9 < dispatched) position = 'PARTIALLY_RETURNED';
        if (dispatched > 0 && returned + 1e-9 >= dispatched) position = 'FULLY_RETURNED';
        return [row.delivery_challan_id, position];
      }));
      dcs.forEach((dc) => { dc.return_position = positions.get(dc.id) || 'NO_RETURN'; });
    }
    const normalizedDcs = normalizeResult(dcs);
    
    // Enrich with serial numbers for display if missing in payload
    const enrichedDcs = await Promise.all(normalizedDcs.map(async (dc) => {
      let payload = null;
      try {
        payload = dc.PayloadJSON ? (typeof dc.PayloadJSON === 'string' ? JSON.parse(dc.PayloadJSON) : dc.PayloadJSON) : null;
      } catch (e) {}

      // If payload items already have srNo, just return
      if (payload && payload.items && payload.items.some(it => it.srNo)) {
        return dc;
      }

      // Otherwise, fetch asset IDs and their serial numbers
      let assetIds = [];
      try {
        assetIds = dc.AssetIds ? (typeof dc.AssetIds === 'string' ? JSON.parse(dc.AssetIds) : dc.AssetIds) : [];
      } catch (e) {}

      if (assetIds.length > 0) {
        const assets = await db('assets').select('id', 'srno').whereIn('id', assetIds);
        const srMap = {};
        assets.forEach(a => srMap[a.id.toLowerCase()] = a.srno);

        if (payload && payload.items) {
          payload.items = payload.items.map(it => ({
            ...it,
            srNo: srMap[String(it.assetId).toLowerCase()] || ''
          }));
          dc.PayloadJSON = payload; // Update the object for the response
        }
      }
      return dc;
    }));

    res.json(enrichedDcs);
  } catch (err) {
    console.error('DC Fetch Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dc/recent-events', authenticateJWT, requireAnyPermission('view.dc', 'view.history'), async (req, res) => {
  try {
    const result = await deliveryChallanEventService.listRecentEvents({ limit: req.query.limit });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.get('/api/dc/:id/versions', authenticateJWT, requirePermission('dc.view'), async (req, res) => {
  try {
    const result = await dcVersionService.listVersions(req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.get('/api/dc/:id/history', authenticateJWT, requireAnyPermission('view.dc', 'view.history'), async (req, res) => {
  try {
    const result = await deliveryChallanEventService.listHistory(req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.get('/api/dc/return-places', authenticateJWT, requirePermission('dc.view'), async (req, res) => {
  try {
    const places = async (table) => {
      if (!(await db.schema.hasTable(table))) return [];
      const rows = await db(table)
        .distinct('currentlocation')
        .whereNotNull('currentlocation')
        .orderBy('currentlocation');
      return rows.map((row) => String(row.currentlocation || '').trim()).filter(Boolean);
    };
    res.json({ success: true, places: { asset: await places('assets'), inventory: await places('inventory_items') } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/dc/:id', authenticateJWT, requirePermission('dc.view'), async (req, res) => {
  try {
    const id = req.params.id;
    let row = await db('delivery_challans').where({ id }).first();
    if (!row) {
      const matches = await db('delivery_challans').where({ challanno: id });
      const rank = (status) => {
        const life = String(status || '').toUpperCase();
        if (life === 'DISPATCHED') return 0;
        if (life === 'READY') return 1;
        if (life === 'DRAFT') return 2;
        if (life === 'LEGACY') return 3;
        return 4;
      };
      matches.sort((a, b) => rank(a.lifecycle_status) - rank(b.lifecycle_status));
      row = matches[0] || null;
    }
    
    const normalized = normalizeResult(row);

    if (!normalized) return res.status(404).json({ success: false, error: 'DC not found' });

    let payload = null;
    try {
      payload = normalized.payloadjson ? (typeof normalized.payloadjson === 'string' ? JSON.parse(normalized.payloadjson) : normalized.payloadjson) : null;
    } catch {
      payload = null;
    }

    let assetIds = [];
    try {
      assetIds = normalized.assetids ? (typeof normalized.assetids === 'string' ? JSON.parse(normalized.assetids) : normalized.assetids) : [];
    } catch {
      assetIds = [];
    }

    res.json({
      success: true,
      dc: normalized,
      payload,
      assetIds,
      lifecycleStatus: normalized.lifecycle_status || normalized.Lifecycle_status || null,
      dispatchReason: normalized.dispatch_reason || normalized.Dispatch_reason || null,
      dispatchReasonLabel: (await dcReasonCatalog.get(normalized.dispatch_reason || normalized.Dispatch_reason).catch(() => null))?.label || null,
      transferDestination: normalized.transfer_destination || null,
      disposition: await dcDispositionService.listDispositionLines(normalized.id || normalized.ID),
      returnPosition: (await dcReturnInwardSchemaReady())
        ? await dcReturnInwardService.getReturnPosition(normalized.id || normalized.ID)
        : null,
      returnLogs: (await dcReturnInwardSchemaReady())
        ? await dcReturnInwardService.listReturnLogsForDc(normalized.id || normalized.ID)
        : []
    });
  } catch (error) {
    console.error('DC Fetch Error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/api/dc/:id/dispatch-reason', authenticateJWT, requirePermission('dc.create'), async (req, res) => {
  try {
    if (!(await dcDispositionSchemaReady())) {
      return res.status(503).json({ success: false, error: 'DC disposition schema not migrated', reasonCode: 'SCHEMA_PENDING' });
    }
    const actor = req.user?.username || 'web';
    const dc = await dcDispositionService.setDispatchReason(req.params.id, req.body?.dispatchReason, actor, {
      transferDestination: req.body?.transferDestination
    });
    res.json({ success: true, dc });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode });
  }
});

app.post('/api/dc/:id/ready', authenticateJWT, requirePermission('dc.ready'), async (req, res) => {
  try {
    if (!(await dcDispositionSchemaReady())) {
      return res.status(503).json({ success: false, error: 'DC disposition schema not migrated', reasonCode: 'SCHEMA_PENDING' });
    }
    const actor = req.user?.username || 'web';
    const dc = await dcDispositionService.markReady(req.params.id, actor, {
      dispatchReason: req.body?.dispatchReason,
      transferDestination: req.body?.transferDestination
    });
    await logAudit(actor, 'DC_READY', `Marked DC ${dc.challanNo} READY (${dc.dispatchReason || '—'})`, dc.id);
    res.json({ success: true, dc });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
      reasonCode: err.reasonCode,
      details: err.details
    });
  }
});

app.post('/api/dc/:id/dispatch', authenticateJWT, requirePermission('dc.dispatch'), async (req, res) => {
  try {
    if (!(await dcDispositionSchemaReady())) {
      return res.status(503).json({ success: false, error: 'DC disposition schema not migrated', reasonCode: 'SCHEMA_PENDING' });
    }
    const actor = req.user?.username || 'web';
    const dc = await dcDispositionService.dispatch(req.params.id, actor, {
      dispatchReason: req.body?.dispatchReason
    });
    await logAudit(
      actor,
      'DC_DISPATCHED',
      `Dispatched DC ${dc.challanNo} reason=${dc.dispatchReason || 'NONE'}`,
      dc.id
    );
    res.json({ success: true, dc });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
      reasonCode: err.reasonCode,
      details: err.details
    });
  }
});

app.post('/api/dc/:id/return', authenticateJWT, requirePermission('return_log.create'), async (req, res) => {
  try {
    if (!(await dcDispositionSchemaReady()) || !(await dcReturnInwardSchemaReady())) {
      return res.status(503).json({ success: false, error: 'DC return inward schema not migrated', reasonCode: 'SCHEMA_PENDING' });
    }
    const actor = req.user?.username || 'web';
    const result = await dcReturnInwardService.createReturnLog({
      dcId: req.params.id,
      returnReason: req.body?.returnReason,
      returnedByParty: req.body?.returnedByParty || req.body?.returnedBy,
      receivedByUser: req.body?.receivedByUser || req.body?.receivedBy,
      notes: req.body?.notes,
      returnHome: req.body?.returnHome,
      returnLocation: req.body?.returnLocation,
      returnDate: req.body?.returnDate,
      location: req.body?.location,
      vendorInvoiceNo: req.body?.vendorInvoiceNo,
      actor,
      lines: req.body?.lines
    });
    await logAudit(
      actor,
      'RETURN_LOG_CREATED',
      `Return Log ${result.returnLog.id} → RN ${result.receiptNoteId} for DC ${req.params.id}`,
      result.returnLog.id
    );
    res.status(201).json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
      reasonCode: err.reasonCode,
      details: err.details
    });
  }
});

app.get('/api/dc/:id/returns', authenticateJWT, requirePermission('return_log.view'), async (req, res) => {
  try {
    if (!(await dcReturnInwardSchemaReady())) {
      return res.json({ success: true, returnLogs: [], returnPosition: null });
    }
    const [returnLogs, returnPosition] = await Promise.all([
      dcReturnInwardService.listReturnLogsForDc(req.params.id),
      dcReturnInwardService.getReturnPosition(req.params.id)
    ]);
    res.json({ success: true, returnLogs, returnPosition });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.get('/api/return-logs/:id', authenticateJWT, requirePermission('return_log.view'), async (req, res) => {
  try {
    if (!(await dcReturnInwardSchemaReady())) {
      return res.status(503).json({ success: false, error: 'Schema pending', reasonCode: 'SCHEMA_PENDING' });
    }
    const log = await db('dc_return_log').where({ id: req.params.id }).first();
    if (!log) return res.status(404).json({ success: false, error: 'Return Log not found' });
    const lines = await db('dc_return_log_line').where({ return_log_id: log.id });
    res.json({ success: true, returnLog: dcReturnInwardService.publicReturnLog(log, lines) });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.post('/api/dc', authenticateJWT, requirePermission('dc.create'), async (req, res) => {
  try {
    const { CustomerName, DeliveryDate, AssetIds, CreatedBy, POReference, payload, PurchaseBookConsumptions, dispatchReason, transferDestination } = req.body || {};
    
    // 1. Prepare Data
    const normalizedAssetIds = Array.isArray(AssetIds) ? AssetIds : [];
    const bookConsumptions = Array.isArray(PurchaseBookConsumptions) ? PurchaseBookConsumptions : [];
    let normalizedDispatchReason = null;
    let dispatchReasonDef = null;
    if (dispatchReason != null && String(dispatchReason).trim() !== '') {
      try {
        dispatchReasonDef = await dcReasonCatalog.requireUsable(dispatchReason);
      } catch (e) {
        return res.status(e.statusCode || 400).json({ success: false, error: e.message, reasonCode: e.reasonCode || 'INVALID_DISPATCH_REASON' });
      }
      normalizedDispatchReason = dispatchReasonDef.code;
    }
    const normalizedTransferDestination = dispatchReasonDef?.requiresDestination
      ? String(transferDestination || '').trim().slice(0, 255)
      : '';
    if (dispatchReasonDef?.requiresDestination && !normalizedTransferDestination) {
      return res.status(400).json({ success: false, error: `Destination location is required for a ${dispatchReasonDef.label} DC`, reasonCode: 'TRANSFER_DESTINATION_REQUIRED' });
    }
    const assetsForDc = await Promise.all(normalizedAssetIds.map(async (assetId) => {
      const row = await db('assets')
        .select('id', 'itemname', 'srno', 'weight', 'is_set', 'quantity_root_id', 'quantity_parent_id', 'quantity_unit', 'quantity_total', 'quantity_available', 'quantity_precision')
        .whereRaw('LOWER(id) = LOWER(?)', [assetId])
        .first();
      
      const asset = normalizeResult(row) || { id: assetId };
      
      // If it's a set, fetch components for the "Hybrid" view
      if (asset.IsSet) {
          const children = await db('assets')
            .whereRaw('LOWER(parentid) = LOWER(?)', [assetId])
            .select('id', 'itemname', 'srno', 'make', 'model');
          asset.components = normalizeResult(children);
      }
      
      return asset;
    }));

    // 2. Atomic Transaction
    const runCreateTransaction = async (trx) => {
        const now = new Date();
        const shortYear = String(now.getFullYear()).slice(-2);
        let nextSeq = 1;

        try {
            const lastDc = await trx('delivery_challans')
                .whereRaw('challanno LIKE ?', [`${shortYear}/%`])
                .whereNull('voided_at')
                .orderBy('timestamp', 'desc')
                .first();
            
            const normalizedLastDc = normalizeResult(lastDc);

            if (normalizedLastDc && normalizedLastDc.challanno) {
                const parts = normalizedLastDc.challanno.split('/');
                if (parts.length === 2) {
                    const lastSeq = parseInt(parts[1], 10);
                    if (!isNaN(lastSeq)) nextSeq = lastSeq + 1;
                }
            }
        } catch (err) {
            console.error('Error fetching last DC number:', err);
            nextSeq = Math.floor(1000 + Math.random() * 9000); 
        }

        const challanNo = `${shortYear}/${String(nextSeq).padStart(4, '0')}`;
        const id = `DC${Date.now()}`;
        const timestamp = now.toISOString();

        // Physical stock is NOT moved on create (DRAFT). Disposition commits on DISPATCH.
        // Optional PO serial linkage only (no sentagainstdc / project assign here).
        if (normalizedAssetIds.length > 0 && POReference) {
            for (const assetId of normalizedAssetIds) {
                const asset = assetsForDc.find(a => a.id === assetId);
                const itemName = asset?.itemname || '';
                
                const matchingItem = await trx('project_order_items')
                    .where('orderid', POReference.OrderID)
                    .andWhere(function() {
                        this.where('itemdescription', itemName).orWhere('itemdescription', 'like', `%${itemName}%`);
                    })
                    .select('srno')
                    .first();

                const normalizedMatch = normalizeResult(matchingItem);
                if (normalizedMatch) {
                    await trx('project_order_items')
                        .where({ orderid: POReference.OrderID, srno: normalizedMatch.srno })
                        .update({ assetid: assetId });
                }
            }
            await trx('assets')
                .whereIn('id', normalizedAssetIds)
                .update({
                    boughtagainstpo: POReference.PONumber || null
                });
        }

        // 4. Initial Payload (without QR)
        let finalPayload;
        if (payload && typeof payload === 'object') {
            finalPayload = payload;
            // Enrich descriptions for sets if not already manually edited
            if (Array.isArray(finalPayload.items)) {
                finalPayload.items = finalPayload.items.map(item => {
                    const asset = assetsForDc.find(a => (a.id || a.ID).toLowerCase() === (item.assetId || '').toLowerCase());
                    if (asset && asset.IsSet && Array.isArray(asset.components) && asset.components.length > 0) {
                        const compList = asset.components.map(c => c.itemname || c.ItemName).join(', ');
                        const suffix = `\nwith: ${compList}`;
                        if (!item.description.includes('with:')) {
                            item.description += suffix;
                        }
                    }
                    return item;
                });
            }
        } else {
            finalPayload = {
              company: {},
              consignee: { name: CustomerName || '' },
              buyer: { name: CustomerName || '' },
              meta: {
                deliveryNoteNo: challanNo,
                dated: DeliveryDate || ''
              },
              items: assetsForDc.map((a) => {
                let description = a.itemname || a.id;
                
                // Hybrid View: Append components to description if it's a set
                if (a.IsSet && Array.isArray(a.components) && a.components.length > 0) {
                    const compList = a.components.map(c => c.itemname || c.ItemName).join(', ');
                    description += `\nwith: ${compList}`;
                }

                return {
                  assetId: a.id,
                  description: description,
                  srNo: a.srno || '',
                  hsn: '',
                  qty: 1,
                  per: 'NO',
                  rate: '',
                  amount: '',
                  isSet: a.IsSet ? 1 : 0,
                  quantity: a.quantity_root_id ? {
                    rootId: a.quantity_root_id,
                    parentId: a.quantity_parent_id || null,
                    unit: a.quantity_unit || null,
                    available: a.quantity_available ?? null,
                    total: a.quantity_total ?? null,
                    precision: a.quantity_precision ?? null
                  } : null
                };
              })
            };
        }

        // Before Purchase Book planning so any Break-split child ids are what gets linked.
        if (Array.isArray(finalPayload.items) && finalPayload.items.some(dcSetService.isSetItem)) {
          const { splits } = await dcSetService.prepareSetItems(trx, finalPayload.items, {
            actor: CreatedBy || req.user?.username || 'web',
            host: resolveRequestHost(req)
          });
          for (const split of splits) {
            const idx = normalizedAssetIds.findIndex((a) => String(a).toLowerCase() === split.from.toLowerCase());
            if (idx >= 0) normalizedAssetIds[idx] = split.to;
          }
        }

        if (!finalPayload.meta) finalPayload.meta = {};
        finalPayload.meta.deliveryNoteNo = challanNo;
        if (normalizedDispatchReason) {
          finalPayload.meta.dispatchReason = normalizedDispatchReason;
          finalPayload.meta.dispatchReasonLabel = dispatchReasonDef.label;
        }
        if (normalizedTransferDestination) {
          finalPayload.meta.transferDestination = normalizedTransferDestination;
        }
        const autoBookConsumptions = await purchaseBookService.planAutoBookConsumptions(
          trx,
          Array.isArray(finalPayload.items) ? finalPayload.items : [],
          bookConsumptions
        );
        if (autoBookConsumptions.length) {
          bookConsumptions.push(...autoBookConsumptions);
        }
        if (bookConsumptions.length) {
          finalPayload.meta.purchaseBookConsumptions = bookConsumptions;
        }

        await dcDispositionService.assertLinesHaveQuantity(
          trx,
          dcDispositionService.extractLines({ payloadjson: finalPayload, assetids: normalizedAssetIds }),
          { checkAvailable: true }
        );

        const insertData = {
          id: id,
          challanno: challanNo,
          customername: CustomerName || '',
          deliverydate: DeliveryDate || '',
          assetids: JSON.stringify(normalizedAssetIds),
          status: 'DRAFT',
          qrcode: '',
          createdby: CreatedBy || 'System',
          timestamp: timestamp,
          payloadjson: JSON.stringify(finalPayload)
        };
        if (await dcDispositionSchemaReady()) {
          insertData.lifecycle_status = 'DRAFT';
          insertData.dispatch_reason = normalizedDispatchReason;
          if (normalizedTransferDestination && await db.schema.hasColumn('delivery_challans', 'transfer_destination')) {
            insertData.transfer_destination = normalizedTransferDestination;
          }
        } else if (normalizedDispatchReason) {
          // Schema not migrated yet — keep reason in payload only
          finalPayload.meta.dispatchReason = normalizedDispatchReason;
          insertData.payloadjson = JSON.stringify(finalPayload);
        }

        await trx('delivery_challans').insert(insertData);

        await dcVersionService.recordFromRow(trx, {
          id,
          challanno: challanNo,
          customername: CustomerName || '',
          deliverydate: DeliveryDate || '',
          assetids: JSON.stringify(normalizedAssetIds),
          status: 'DRAFT',
          lifecycle_status: 'DRAFT',
          dispatch_reason: normalizedDispatchReason,
          transfer_destination: normalizedTransferDestination || null,
          payloadjson: JSON.stringify(finalPayload)
        }, {
          reason: 'Created as draft',
          actor: CreatedBy || req.user?.username || 'System',
          lifecycleStatus: 'DRAFT'
        });

        if (bookConsumptions.length) {
          await purchaseBookService.recordDcBookConsumption(trx, id, bookConsumptions, {
            actor: CreatedBy || req.user?.username || 'web'
          });
        }

        return { id, challanNo, payload: finalPayload };
    };

    const createResult = await db.transaction(runCreateTransaction);
    const { id, challanNo, payload: dcPayload } = createResult;

    // Project assignment is deferred to DISPATCH (physical commit). Create = DRAFT only.

    // 4. Generate QR Code (document identity — does not change lifecycle)
    const qrData = JSON.stringify({
      id: id,
      no: challanNo,
      customer: CustomerName,
      date: DeliveryDate,
      assets: normalizedAssetIds,
      Type: "DC",
      ID: id
    });
    
    const qrCode = await qrcode.toDataURL(qrData);
    await db('delivery_challans').where('id', id).update({ qrcode: qrCode });

    // 5. Update PO Item Status
    if (POReference && POReference.OrderID) {
        for (const assetId of normalizedAssetIds) {
            const asset = await db('assets').where('id', assetId).select('linked_po_item_id').first();
            if (asset && asset.linked_po_item_id) {
                await db('project_order_items').where('id', asset.linked_po_item_id).update({ status: 'Shipped' });
                console.log(`[DC] Explicitly marked PO Item ${asset.linked_po_item_id} as Shipped via DC ${challanNo}`);
            }
        }
    }

    // 6. History: record DC creation against each holding (assets + inventory if present)
    const actor = CreatedBy || req.user?.username || req.user?.user_id || 'System';
    const assetHoldings = [];
    const inventoryHoldings = [];
    for (const holdingId of normalizedAssetIds) {
      const asAsset = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [holdingId]).select('id', 'itemname').first();
      if (asAsset) {
        assetHoldings.push({ id: asAsset.id, name: asAsset.itemname || asAsset.id });
        continue;
      }
      if (await db.schema.hasTable('inventory_items')) {
        const asInv = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [holdingId]).select('id', 'itemname').first();
        if (asInv) {
          inventoryHoldings.push({ id: asInv.id, name: asInv.itemname || asInv.id });
        }
      }
    }
    const formatHoldingList = (rows) => (rows.length
      ? rows.map((r) => `${r.id}${r.name && r.name !== r.id ? ` (${r.name})` : ''}`).join(', ')
      : 'none');
    const holdingsSummary = `Assets: ${formatHoldingList(assetHoldings)}; Inventory: ${formatHoldingList(inventoryHoldings)}`;
    const poBit = POReference?.PONumber ? `; PO ${POReference.PONumber}` : '';
    const historyDetails = `Delivery Challan ${challanNo} for ${CustomerName || '—'}${poBit}. ${holdingsSummary}`;

    for (const holding of assetHoldings) {
      await logAssetHistory(
        holding.id,
        'DC_CREATED',
        null,
        challanNo,
        actor,
        historyDetails
      );
    }

    if (inventoryHoldings.length > 0 && (await db.schema.hasTable('inventory_quantity_events'))) {
      const nowIso = new Date().toISOString();
      for (const holding of inventoryHoldings) {
        const inserted = await db('inventory_quantity_events')
          .insert({
            root_id: holding.id,
            type: 'STATUS_CHANGE',
            actor,
            timestamp: nowIso,
            note: historyDetails,
            metadata_json: JSON.stringify({
              delivery_challan_id: id,
              challan_no: challanNo,
              customer: CustomerName || null,
              po_number: POReference?.PONumber || null,
              action: 'DC_CREATED',
              assets: assetHoldings.map((h) => h.id),
              inventory: inventoryHoldings.map((h) => h.id)
            })
          })
          .returning('id');
        const eventId = Array.isArray(inserted) ? (inserted[0]?.id ?? inserted[0]) : inserted?.id;
        if (eventId && (await db.schema.hasTable('inventory_quantity_event_lines'))) {
          await db('inventory_quantity_event_lines').insert({
            event_id: eventId,
            item_id: holding.id,
            unit: null,
            delta_available: 0,
            delta_total: 0
          }).catch(() => {});
        }
      }
    }

    await logAudit(
      actor,
      'DC_CREATED',
      `Created Delivery Challan ${challanNo} for ${CustomerName || '—'}. ${holdingsSummary}`,
      id
    );
    await deliveryChallanEventService.writeDcEvent(db, {
      deliveryChallanId: id,
      type: 'CREATED',
      actor,
      note: `Created ${challanNo} for ${CustomerName || '—'}. Holdings: ${[
        ...assetHoldings.map((h) => `ASSET ${h.id}`),
        ...inventoryHoldings.map((h) => `INVENTORY ${h.id}`)
      ].join(', ') || 'none'}`,
      metadata: {
        challanNo,
        customerName: CustomerName || null,
        purchaseBookConsumptions: bookConsumptions,
        assetCount: Array.isArray(normalizedAssetIds) ? normalizedAssetIds.length : 0,
        holdings: [
          ...assetHoldings.map((h) => ({ resourceType: 'ASSET', resourceId: h.id })),
          ...inventoryHoldings.map((h) => ({ resourceType: 'INVENTORY', resourceId: h.id }))
        ]
      }
    }).catch((err) => console.error('[dc-event]', err.message));

    res.json({ success: true, id, challanNo, qrCode, payload: dcPayload });
  } catch (error) {
    console.error('DC Creation Error:', error);
    const status = error.statusCode || 500;
    res.status(status).json({
      success: false,
      error: error.message,
      reasonCode: error.reasonCode || undefined,
      details: error.details || undefined
    });
  }
});

app.put('/api/dc/:id', authenticateJWT, requirePermission('dc.create'), async (req, res) => {
  try {
    const body = req.body || {};
    const actor = req.user?.username || body.CreatedBy || 'web';
    const result = await dcDispositionService.reviseOpenDc(req.params.id, actor, {
      reason: body.reason,
      customerName: body.CustomerName,
      deliveryDate: body.DeliveryDate,
      assetIds: body.AssetIds,
      payload: body.payload,
      bookConsumptions: body.PurchaseBookConsumptions,
      dispatchReason: body.dispatchReason,
      transferDestination: body.transferDestination
    });
    await logAudit(
      actor,
      'DC_REVISED',
      `Saved version ${result.version.versionNo} of DC ${result.dc.challanNo} while ${result.version.lifecycleStatus}: ${result.version.reason}`,
      result.dc.id
    );
    res.json({
      success: true,
      id: result.dc.id,
      challanNo: result.dc.challanNo,
      payload: result.dc.payload,
      lifecycleStatus: result.dc.lifecycleStatus,
      version: result.version
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      success: false,
      error: err.message,
      reasonCode: err.reasonCode || undefined,
      details: err.details || undefined
    });
  }
});

app.post('/api/dc/:id/void', authenticateJWT, requireAnyPermission('dc.void', 'dc.cancel'), async (req, res) => {
  try {
    const actor = req.user?.username || req.body?.actor || 'web';
    const reason = req.body?.reason ? String(req.body.reason).trim() : null;
    const result = await dcDispositionService.voidChallan(req.params.id, { actor, reason });
    await logAudit(actor, 'DC_VOIDED', `Voided Delivery Challan ${result.challanNo}${reason ? `: ${reason}` : ''}`, result.id);
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('[dc void]', err.message);
    res.status(err.statusCode || 500).json({ success: false, error: err.message, reasonCode: err.reasonCode || undefined });
  }
});

// --- Logo Upload Endpoint ---
app.post('/api/upload-logo', upload.single('logo'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, error: 'No logo file uploaded' });
    }
    // Correct URL mapping: /input/ filename, since the static middleware maps /input to ../../input
    const logoUrl = `/input/${req.file.filename}`;
    res.json({ success: true, url: logoUrl });
});

// DC Remarks Templates Endpoints
app.get('/api/dc-remarks', authenticateJWT, requirePermission('dc.view'), async (req, res) => {
    try {
        const hasTable = await db.schema.hasTable('dc_remark_templates');
        if (!hasTable) {
            await db.schema.createTable('dc_remark_templates', table => {
                table.increments('id').primary();
                table.string('title').notNullable();
                table.text('content').notNullable();
                table.timestamp('created_at').defaultTo(db.fn.now());
                table.timestamp('updated_at').defaultTo(db.fn.now());
            });
        }
        const templates = await db('dc_remark_templates').orderBy('title', 'asc');
        res.json({ success: true, templates: normalizeResult(templates) });
    } catch (err) {
        console.error('Error fetching remark templates:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/dc-remarks', authenticateJWT, requirePermission('dc.remarks'), async (req, res) => {
    try {
        const { title, content } = req.body;
        if (!title || !content) {
            return res.status(400).json({ success: false, error: 'Title and content are required' });
        }
        const now = new Date().toISOString();
        const ids = await db('dc_remark_templates').insert({
            title,
            content,
            created_at: now,
            updated_at: now
        }).returning('id');
        
        res.json({ success: true, id: ids[0].id || ids[0] });
    } catch (err) {
        console.error('Error creating remark template:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/dc-remarks/:id', authenticateJWT, requirePermission('dc.remarks'), async (req, res) => {
    try {
        const { id } = req.params;
        const { title, content } = req.body;
        if (!title || !content) {
            return res.status(400).json({ success: false, error: 'Title and content are required' });
        }
        const now = new Date().toISOString();
        const changes = await db('dc_remark_templates')
            .where('id', id)
            .update({ title, content, updated_at: now });
            
        if (changes > 0) {
            res.json({ success: true });
        } else {
            res.status(404).json({ success: false, error: 'Template not found' });
        }
    } catch (err) {
        console.error('Error updating remark template:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/dc-remarks/:id', authenticateJWT, requirePermission('dc.remarks'), async (req, res) => {
    try {
        const { id } = req.params;
        const changes = await db('dc_remark_templates').where('id', id).delete();
        if (changes > 0) {
            res.json({ success: true });
        } else {
            res.status(404).json({ success: false, error: 'Template not found' });
        }
    } catch (err) {
        console.error('Error deleting remark template:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Employee API Endpoints
app.get('/api/employees', async (req, res) => {
  try {
    const { page, size, search, all, department } = req.query;

    // 1. Try Cache First for "all" request
    if (all === 'true') {
        const port = process.env.PORT || 8080;
        const cacheKey = `employees:all:${port}`;
        const cached = await cache.get(cacheKey);
        if (cached) {
            console.log(`[CACHE] Serving all employees from cache for port ${port}`);
            return res.json(cached);
        }

        const employees = await db('employees')
            .select('id as ID', 'employeeid as EmployeeID', 'name as Name', 'department as Department', 'designation as Designation', 'email as Email', 'phone as Phone', 'status as Status', 'lastupdated as LastUpdated')
            .orderBy('name', 'asc');
            
        const normalized = normalizeResult(employees);
        await cache.set(cacheKey, normalized, 300); // Cache for 5 mins
        return res.json(normalized);
    }

    // Pagination logic
    const pageNum = parseInt(page) || 1;
    const sizeNum = parseInt(size) || 20; // Default to 20 for cards view
    const offset = (pageNum - 1) * sizeNum;
    
    let query = db('employees');
    
    if (search) {
        const searchParam = `%${search}%`;
        query.where(function() {
            this.where('name', 'ilike', searchParam)
                .orWhere('employeeid', 'ilike', searchParam)
                .orWhere('department', 'ilike', searchParam)
                .orWhere('designation', 'ilike', searchParam);
        });
    }

    if (department && department !== 'all') {
        query.where('department', department);
    }

    const countResult = await query.clone().count('* as count').first();
    const totalRecords = countResult ? parseInt(countResult.count) : 0;
    const lastPage = Math.ceil(totalRecords / sizeNum);

    const employees = await query
        .select('id as ID', 'employeeid as EmployeeID', 'name as Name', 'department as Department', 'designation as Designation', 'email as Email', 'phone as Phone', 'status as Status', 'lastupdated as LastUpdated')
        .orderBy('name', 'asc')
        .limit(sizeNum)
        .offset(offset);

    return res.json({
        data: normalizeResult(employees),
        last_page: lastPage,
        total_records: totalRecords,
        page: pageNum,
        size: sizeNum
    });
  } catch (err) {
    console.error('Failed to fetch employees:', err);
    res.status(500).send('Database error');
  }
});

// --- Department Quotas ---
app.get('/api/quotas', async (req, res) => {
    try {
        const quotas = await db('department_quotas').select('*');
        res.json(normalizeResult(quotas));
    } catch (err) {
        res.status(500).send(err.message);
    }
});

app.post('/api/quotas', async (req, res) => {
    const { department, category, quota } = req.body;
    try {
        await db('department_quotas')
            .insert(normalizeDBData({ department, category, quota }))
            .onConflict(['department', 'category'])
            .merge();
        res.json({ success: true });
    } catch (err) {
        res.status(500).send(err.message);
    }
});

app.delete('/api/quotas/:dept/:cat', async (req, res) => {
    try {
        await db('department_quotas')
            .where({ department: req.params.dept, category: req.params.cat })
            .delete();
        res.json({ success: true });
    } catch (err) {
        res.status(500).send(err.message);
    }
});

// Get employee asset history
app.get('/api/employees/:name/history', async (req, res) => {
    const name = req.params.name;
    console.log(`[DEBUG] Fetching history for employee: [${name}]`);
    try {
        const history = await db('audit_log as a')
            .leftJoin('assets as assets', 'a.assetid', 'assets.id')
            .where(function() {
                this.whereIn('a.action', ['ASSIGN', 'BULK_ASSIGN', 'RETURN']);
            })
            .andWhere(function() {
                const searchParam = `%${name}%`;
                const searchParam2 = `% "${name}" %`;
                this.where('a.details', 'ilike', searchParam)
                    .orWhere('a.details', 'ilike', searchParam2);
            })
            .select('a.assetid as AssetId', 'a.timestamp as Timestamp', 'a.details as Details', 'assets.itemname as ItemName', 'assets.model as Model')
            .orderBy('a.timestamp', 'desc');
        
        console.log(`[DEBUG] Found ${history.length} history records for employee: ${name}`);
        res.json(normalizeResult(history));
    } catch (err) {
        console.error('[ERROR] Error fetching employee history:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/employees', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
  try {
    const { EmployeeID, Name, Department, Designation, Email, Phone, Status } = req.body;
    if (!Name || !EmployeeID) return res.status(400).send('Name and EmployeeID are required');

    // UPSERT LOGIC: Check if EmployeeID already exists
    const existing = await db('employees').where('employeeid', EmployeeID).first();
    
    const data = {
        employeeid: EmployeeID,
        name: Name,
        department: Department || '',
        designation: Designation || '',
        email: Email || '',
        phone: Phone || '',
        status: Status || 'ACTIVE',
        lastupdated: new Date().toISOString()
    };

    if (existing) {
        // Update existing
        await db('employees').where('employeeid', EmployeeID).update(data);
        await invalidateEmployeesCache();
        return res.json({ success: true, id: existing.id, updated: true });
    } else {
        // Create new
        const id = `EMP${Date.now()}`;
        await db('employees').insert({ ...data, id });
        await invalidateEmployeesCache();
        return res.json({ success: true, id, created: true });
    }
  } catch (err) {
    console.error('Failed to save employee:', err);
    res.status(500).send('Database error: ' + err.message);
  }
});

app.post('/api/employees/bulk', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
  try {
    const employees = req.body;
    if (!Array.isArray(employees)) {
      return res.status(400).send('Expected an array of employees');
    }

    console.log(`[BULK EMPLOYEES] Processing ${employees.length} records...`);
    const timestamp = new Date().toISOString();
    let createdCount = 0;
    let updatedCount = 0;

    for (const emp of employees) {
        if (!emp.EmployeeID) continue; // Skip records without an ID anchor

        const data = {
            employeeid: emp.EmployeeID,
            name: emp.Name || '',
            department: emp.Department || '',
            designation: emp.Designation || '',
            email: emp.Email || '',
            phone: emp.Phone || '',
            status: emp.Status || 'ACTIVE',
            lastupdated: timestamp
        };

        // Check if exists
        const existing = await db('employees').where('employeeid', emp.EmployeeID).first();
        if (existing) {
            await db('employees').where('employeeid', emp.EmployeeID).update(data);
            updatedCount++;
        } else {
            const id = `EMP${Date.now()}${createdCount}`;
            await db('employees').insert({ ...data, id });
            createdCount++;
        }
    }

    await invalidateEmployeesCache();
    res.json({ success: true, created: createdCount, updated: updatedCount, total: employees.length });
  } catch (err) {
    console.error('Bulk employee upload error:', err);
    res.status(500).send('Database error: ' + err.message);
  }
});

app.put('/api/employees/:id', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const { EmployeeID, Name, Department, Designation, Email, Phone, Status } = req.body;

    const result = await db('employees')
        .where('id', id)
        .update({
            employeeid: EmployeeID,
            name: Name,
            department: Department,
            designation: Designation,
            email: Email,
            phone: Phone,
            status: Status,
            lastupdated: new Date().toISOString()
        });
    if (result === 0) return res.status(404).send('Employee not found');
    await invalidateEmployeesCache();
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to update employee:', err);
    res.status(500).send('Database error');
  }
});

app.delete('/api/employees/:id', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const changes = await db('employees').where('id', id).del();
    if (changes === 0) return res.status(404).send('Employee not found');
    await invalidateEmployeesCache();
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to delete employee:', err);
    res.status(500).send('Database error');
  }
});

app.get('/api/asset_kinds', async (req, res) => {
  try {
    const port = process.env.PORT || 8080;
    const cacheKey = `asset:kinds:${port}`;
    const cached = await cache.get(cacheKey);
    if (cached) {
        console.log('[CACHE] Serving asset kinds from cache');
        return res.json(cached);
    }

    const kinds = await db('asset_kinds').orderBy('name', 'asc');
    const folders = await db('asset_folders').select('name');
    const folderNames = new Set(folders.map((f) => String(f.name || '')));
    const byName = new Map();
    kinds.forEach((k) => {
      const key = String(k.name || '');
      if (!key) return;
      const existing = byName.get(key);
      const incomingLive = Number(k.is_deleted || 0) !== 1;
      const existingLive = existing && Number(existing.is_deleted || 0) !== 1;
      if (!existing || (incomingLive && !existingLive)) byName.set(key, k);
    });
    const live = kinds
        .filter((k) => Number(k.is_deleted || 0) !== 1)
        .map((k) => {
            const parentname = hoistKindParentOverDeleted(k, byName, folderNames);
            if (parentname === k.parentname) return k;
            return { ...k, parentname };
        });

    const normalized = normalizeResult(live);
    await cache.set(cacheKey, normalized, 86400); // Cache for 24 hours
    res.json(normalized);
  } catch (err) {
    console.error('Failed to fetch asset kinds:', err);
    res.status(500).send('Database error');
  }
});

app.delete('/api/asset_kinds/:name', authenticateJWT, requirePermission('manage.hierarchy'), async (req, res) => {
  try {
    const kind = await findAssetKindByKey(req.params.name);
    if (!kind) return res.status(404).json({ error: 'Asset Category not found' });
    const now = new Date().toISOString();
    const subCategories = await db('asset_kinds')
      .where(whereKindNotDeleted)
      .where(function () {
        this.where('parent_id', kind.id).orWhere(function () {
          this.whereNull('parent_id').whereRaw('LOWER(parentname) = LOWER(?)', [kind.name]);
        });
      })
      .count('name as count')
      .first();
    if (parseInt(subCategories.count, 10) > 0) {
      return res.status(400).send(`Cannot delete category. It has ${subCategories.count} sub-categories (Brands).`);
    }

    const changes = await db('asset_kinds').where('id', kind.id || kind.name).update({ is_deleted: 1, deleted_at: now });

    if (changes > 0) {
      await invalidateAssetKindsCache();
      res.json({ success: true, message: 'Asset Category marked for deletion' });
    } else {
      res.status(404).json({ error: 'Asset Category not found' });
    }
  } catch (err) {
    console.error('Failed to delete asset kind:', err);
    const code = err.statusCode || 500;
    res.status(code).json({ error: err.message });
  }
});

app.get('/api/folders', async (req, res) => {
  try {
    const folders = await db('asset_folders').orderBy('id', 'asc');
    res.json(normalizeResult(folders));
  } catch (err) {
    console.error('Failed to fetch folders:', err);
    res.status(500).send('Database error');
  }
});

app.post('/api/folders', authenticateJWT, requirePermission('manage.hierarchy'), async (req, res) => {
  try {
    const { ID, Name, ParentID, Icon, Module, Order } = req.body;
    if (!Name) return res.status(400).send('Name is required');
    
    const id = ID || `F${Date.now()}`;
    if (req.body.ParentName || req.body.parentname) {
        return res.status(400).send('A folder can only be created inside another folder, not inside a category or make.');
    }
    const parentId = ParentID || req.body.parentid || null;
    if (parentId) {
        const parentFolder = await db('asset_folders').whereRaw('LOWER(id) = LOWER(?)', [String(parentId)]).first();
        if (!parentFolder) {
            return res.status(400).send('A folder can only be created inside another folder.');
        }
    }
    const folderModule = Module || 'IT';
    const siblingFolder = await db('asset_folders')
        .whereRaw('LOWER(name) = LOWER(?)', [Name])
        .whereRaw('LOWER(coalesce(module, \'\')) = LOWER(?)', [folderModule])
        .modify((qb) => {
            if (parentId) qb.where('parentid', parentId);
            else qb.where(function () { this.whereNull('parentid').orWhere('parentid', ''); });
        })
        .first();
    if (siblingFolder && String(siblingFolder.id) !== String(id)) {
        return res.status(409).send(`A folder named “${Name}” already exists in that parent.`);
    }
    const dataToInsert = {
        id: id,
        name: Name,
        parentid: parentId || null,
        icon: Icon || '📂',
        module: Module || 'IT',
        createdby: req.user ? req.user.username : 'system',
        timestamp: new Date().toISOString()
    };

    console.log('[FOLDERS] Saving folder:', dataToInsert);

    await db('asset_folders')
        .insert(dataToInsert)
        .onConflict('id')
        .merge();
    
    res.json({ ok: true, id });
  } catch (err) {
    console.error('Failed to save folder:', err);
    res.status(500).send('Database error: ' + err.message);
  }
});

app.get('/api/inventory/folders', authenticateJWT, requireAnyPermission('view.inventory', 'view.assets'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const folders = await db('inventory_folders')
      .where(function () {
        this.where('is_deleted', 0).orWhereNull('is_deleted');
      })
      .orderBy('name', 'asc');

    res.json({ folders: normalizeResult(folders) });
  } catch (err) {
    console.error('Failed to fetch inventory folders:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/inventory/folders', authenticateJWT, requirePermission('manage.hierarchy'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const { Name, ParentID, Icon } = req.body;
    if (!Name) return res.status(400).json({ error: 'Name is required' });

    const id = `IF-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await db('inventory_folders')
      .insert(normalizeDBData({
        ID: id,
        Name,
        ParentId: ParentID || null,
        Icon: Icon || '📦',
        Module: 'INVENTORY',
        CreatedBy: req.user?.username || req.user?.user_id || 'system',
        Timestamp: new Date().toISOString()
      }));

    res.json({ success: true, id });
  } catch (err) {
    console.error('Failed to save inventory folder:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/inventory/kinds', authenticateJWT, requireAnyPermission('view.inventory', 'view.assets'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const kinds = await db('inventory_kinds')
      .where(function () {
        this.where('is_deleted', 0).orWhereNull('is_deleted');
      })
      .orderBy('name', 'asc');

    res.json({ kinds: normalizeResult(kinds) });
  } catch (err) {
    console.error('Failed to fetch inventory kinds:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/inventory/kinds', authenticateJWT, requirePermission('manage.hierarchy'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const { Name, FolderID, ParentID, Icon } = req.body;
    if (!Name) return res.status(400).json({ error: 'Name is required' });

    const id = `IK-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const parentKind = ParentID
      ? await db('inventory_kinds').where('id', ParentID).first()
      : null;
    const actualFolderId = FolderID || parentKind?.folderid || null;
    if (!actualFolderId) {
      return res.status(400).json({ error: 'Folder is required for inventory categories.' });
    }

    await db('inventory_kinds')
      .insert(normalizeDBData({
        ID: id,
        Name,
        FolderId: actualFolderId,
        ParentId: ParentID || null,
        Module: 'INVENTORY',
        Icon: Icon || '📦',
        LastUpdated: new Date().toISOString()
      }));

    res.json({ success: true, id });
  } catch (err) {
    console.error('Failed to save inventory kind:', err);
    res.status(500).json({ error: err.message });
  }
});

async function recordInventoryQuantityEvent({
  rootId,
  type,
  actor,
  note,
  metadata,
  lines,
  entityType,
  entityId,
  previousValue,
  newValue,
  trx = null
}) {
  const timestamp = new Date().toISOString();
  const canonicalType = assertInventoryEventType(type);
  const resolvedEntityId = entityId != null ? String(entityId) : String(rootId);
  const structuredMeta = buildInventoryEventMetadata({
    entityType: entityType || INV_ENTITY_TYPES.INVENTORY_ITEM,
    entityId: resolvedEntityId,
    previousValue: previousValue !== undefined ? previousValue : (metadata && metadata.previous_value) || null,
    newValue: newValue !== undefined ? newValue : (metadata && metadata.new_value) || null,
    extra: metadata && typeof metadata === 'object'
      ? Object.fromEntries(
          Object.entries(metadata).filter(([k]) => !['previous_value', 'new_value', 'entity_type', 'entity_id', 'schema_version'].includes(k))
        )
      : null
  });
  const metadataJson = JSON.stringify(structuredMeta);
  const resolvedNote = note || defaultInventoryEventNote(canonicalType);
  const runner = trx || db;

  const inserted = await runner('inventory_quantity_events')
    .insert({
      root_id: rootId,
      type: canonicalType,
      actor: actor || null,
      timestamp,
      note: resolvedNote,
      metadata_json: metadataJson
    })
    .returning('id');

  const eventId = Array.isArray(inserted)
    ? (inserted[0]?.id ?? inserted[0])
    : (inserted?.id ?? inserted);

  if (eventId && Array.isArray(lines) && lines.length > 0) {
    await runner('inventory_quantity_event_lines').insert(
      lines.map(line => ({
        event_id: eventId,
        item_id: line.itemId,
        unit: line.unit || null,
        delta_available: Number(line.deltaAvailable || 0),
        delta_total: Number(line.deltaTotal || 0)
      }))
    );
  }

  return eventId;
}

/**
 * Generic domain event writer (assets / future project / procurement).
 * Uses shared EVENT_TYPES — does not mutate quantity totals.
 * Issue 4 inventory qty events remain on inventory_quantity_events.
 */
async function recordDomainEvent({
  entityType,
  entityId,
  type,
  actor,
  note,
  previousValue,
  newValue,
  extra
}) {
  const envelope = createEventEnvelope({
    type,
    entityType,
    entityId,
    actor,
    note,
    previousValue,
    newValue,
    extra
  });

  const hasTable = await db.schema.hasTable('domain_events');
  if (!hasTable) {
    console.warn('[domain_events] table missing — event not persisted:', envelope.type, entityId);
    return null;
  }

  const inserted = await db('domain_events')
    .insert({
      entity_type: envelope.entity_type,
      entity_id: envelope.entity_id,
      type: envelope.type,
      actor: envelope.actor,
      timestamp: envelope.timestamp,
      note: envelope.note,
      metadata_json: JSON.stringify(envelope.metadata)
    })
    .returning('id');

  return Array.isArray(inserted) ? (inserted[0]?.id ?? inserted[0]) : (inserted?.id ?? inserted);
}

// Wire Asset restore strategy into Recovery Center (platform registry)
recoveryCenter.setAssetRestoreHandler(async (id, ctx) => {
  const actor = ctx.actor || 'web';
  const asset = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [id]).first();
  if (!asset) {
    const err = new Error('Asset not found');
    err.status = 404;
    throw err;
  }
  if (Number(asset.is_deleted || 0) !== 1) {
    return { id, alreadyActive: true };
  }

  const now = new Date().toISOString();
  const prevSnap = snapshotAsset(asset);

  const lastDelete = await db('domain_events')
    .where({ entity_type: INV_ENTITY_TYPES.ASSET, entity_id: id, type: INV_EVENT_TYPES.DELETE })
    .orderBy('timestamp', 'desc')
    .first()
    .catch(() => null);

  let deleteMeta = null;
  if (lastDelete?.metadata_json) {
    try { deleteMeta = JSON.parse(lastDelete.metadata_json); } catch { deleteMeta = null; }
  }
  const qtyReturned = Number(deleteMeta?.qty_returned_to_parent || 0);
  const parentId = deleteMeta?.parent_id || asset.quantity_parent_id;
  const rootId = deleteMeta?.quantity_root_id || asset.quantity_root_id;
  if (qtyReturned > 0 && parentId && rootId && typeof applyQuantityEvent === 'function') {
    try {
      await applyQuantityEvent({
        rootId,
        type: INV_EVENT_TYPES.RESTORE,
        actor,
        note: `Reversed quantity return on restore of ${id}`,
        metadata: createEventEnvelope({
          type: INV_EVENT_TYPES.RESTORE,
          entityType: INV_ENTITY_TYPES.ASSET,
          entityId: id,
          actor,
          previousValue: prevSnap,
          newValue: { ...prevSnap, is_deleted: 0 }
        }).metadata,
        lines: [
          { assetId: parentId, deltaAvailable: -qtyReturned, deltaTotal: 0 },
          { assetId: id, deltaAvailable: qtyReturned, deltaTotal: qtyReturned }
        ]
      });
    } catch (qtyErr) {
      console.warn('[RecoveryCenter] Quantity reverse skipped:', qtyErr.message);
    }
  }

  await db('assets')
    .whereRaw('LOWER(id) = LOWER(?)', [id])
    .update({
      is_deleted: 0,
      deleted_at: null,
      deleted_by: null,
      lastupdated: now
    });

  await recordDomainEvent({
    entityType: INV_ENTITY_TYPES.ASSET,
    entityId: id,
    type: INV_EVENT_TYPES.RESTORE,
    actor,
    note: defaultInventoryEventNote(INV_EVENT_TYPES.RESTORE),
    previousValue: prevSnap,
    newValue: { ...prevSnap, is_deleted: 0, deleted_at: null, deleted_by: null }
  });
  await appendAudit({ Action: 'RESTORE', User: actor, AssetId: id, Severity: 'INFO', Details: 'Asset restored from Recovery Center' });
  if (typeof invalidateAssetsCache === 'function') await invalidateAssetsCache();
  return { id, restored: true };
});

app.get('/api/inventory/items', authenticateJWT, requirePermission('inventory.view'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const includeConsumed = String(req.query.includeConsumed || '') === '1';
    let query = db('inventory_items')
      .where(function () {
        this.where('is_deleted', 0).orWhereNull('is_deleted');
      });

    // Default workspace excludes Consumed status (use /api/inventory/consumed)
    if (!includeConsumed) {
      query = query.andWhere(function () {
        this.whereNull('status')
          .orWhereRaw('LOWER(COALESCE(status, \'\')) <> ?', [inventoryMovement.CONSUMED_STATUS.toLowerCase()]);
      });
    }

    const items = await query.orderBy('itemname', 'asc');

    res.json({ items: await kitSetService.attachManagedSetToInventory(normalizeResult(items)) });
  } catch (err) {
    console.error('Failed to fetch inventory items:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Inventory Movement System — type registry, apply CONSUME, consumed browse, movement history.
 * Future movement types enable via inventoryMovementService registry (not new UI redesign).
 */
app.get('/api/inventory/movements/types', authenticateJWT, requirePermission('inventory.view'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;
    res.json({
      movements: inventoryMovement.listMovementTypes({
        includeDisabled: String(req.query.all || '') === '1'
      })
    });
  } catch (err) {
    console.error('Inventory movement types error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/inventory/movements', authenticateJWT, requirePermission('inventory.view'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;
    const filters = {
      movementType: String(req.query.type || req.query.movementType || '').trim() || null,
      entityId: String(req.query.entityId || req.query.itemId || '').trim() || null,
      actor: String(req.query.actor || req.query.user || '').trim() || null,
      from: String(req.query.from || '').trim() || null,
      to: String(req.query.to || '').trim() || null,
      q: String(req.query.q || req.query.search || '').trim() || null,
      limit: req.query.limit
    };
    const movements = await inventoryMovement.listMovements(db, filters);
    res.json({ movements, count: movements.length });
  } catch (err) {
    console.error('Inventory movements list error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/inventory/movements', authenticateJWT, requirePermission('inventory.adjust'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;
    const actor = req.user?.username || req.user?.user_id || getRequestActor(req);
    const movementType = String(req.body?.type || req.body?.movementType || '').trim().toUpperCase();
    const movementReason = manualOverride.requireReason(req, {
      summary: `Inventory ${movementType || 'movement'} is a controlled stock exit.`
    });
    const userNote = req.body?.note ? String(req.body.note).trim() : '';
    const result = await inventoryMovement.applyMovement(db, {
      type: req.body?.type || req.body?.movementType,
      itemId: req.body?.itemId || req.body?.entityId || req.body?.id,
      amount: req.body?.amount ?? req.body?.quantity,
      note: `Reason: ${movementReason}${userNote ? ` — ${userNote}` : ''}`,
      actor
    }, {
      recordInventoryQuantityEvent,
      appendAudit,
      actor
    });
    appendAudit({
      Action: `INVENTORY_${movementType || 'MOVEMENT'}`,
      User: actor,
      AssetId: String(req.body?.itemId || req.body?.entityId || req.body?.id || ''),
      Severity: 'INFO',
      Details: `Inventory ${movementType} ${req.body?.amount ?? req.body?.quantity ?? ''} — ${movementReason}`
    });
    res.json(result);
  } catch (err) {
    if (manualOverride.isOverrideError(err)) return manualOverride.sendOverrideError(res, err);
    console.error('Inventory movement apply error:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

app.get('/api/inventory/consumed', authenticateJWT, requirePermission('inventory.view'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;
    const filters = {
      q: String(req.query.q || req.query.search || '').trim() || null,
      location: String(req.query.location || '').trim() || null,
      folderId: String(req.query.folderId || req.query.folderid || '').trim() || null,
      kindId: String(req.query.kindId || req.query.kindid || '').trim() || null,
      sort: String(req.query.sort || 'lastupdated').trim(),
      sortDir: String(req.query.sortDir || 'desc').trim()
    };
    const rows = await inventoryMovement.listConsumedItems(db, filters);
    res.json({ items: normalizeResult(rows), count: rows.length, status: inventoryMovement.CONSUMED_STATUS });
  } catch (err) {
    console.error('Inventory consumed list error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/inventory/item-details/:id', authenticateJWT, requirePermission('inventory.view'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const itemId = String(req.params.id || '').trim();
    if (!itemId) return res.status(400).json({ error: 'Inventory ID is required.' });

    const itemRow = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [itemId]).first();
    if (!itemRow) return res.status(404).json({ error: `Inventory item ${itemId} not found.` });

    const item = normalizeResult(itemRow);

    const childItems = await db('inventory_items')
      .where('parentid', itemId)
      .where(function () {
        this.where('is_deleted', 0).orWhereNull('is_deleted');
      })
      .orderBy('itemname', 'asc');

    const childComponents = await db('inventory_components')
      .where('parentid', itemId)
      .where(function () {
        this.where('is_deleted', 0).orWhereNull('is_deleted');
      })
      .orderBy('itemname', 'asc');

    const mergedChildren = [...normalizeResult(childItems), ...normalizeResult(childComponents)];

    const rootId = item.quantity_root_id || item.QuantityRootId || itemId;
    const events = await db('inventory_quantity_events')
      .where('root_id', rootId)
      .orderBy('timestamp', 'desc')
      .limit(50);

    const quantityEvents = normalizeResult(events).map(e => presentInventoryEvent(e));

    const [itemWithSet] = await kitSetService.attachManagedSetToInventory([item]);

    res.json({
      item: itemWithSet,
      children: mergedChildren,
      quantityEvents
    });
  } catch (err) {
    console.error('Failed to fetch inventory item details:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/inventory/quantity/events/:rootId', authenticateJWT, requirePermission('inventory.view'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const rootId = String(req.params.rootId || '').trim();
    if (!rootId) return res.status(400).json({ error: 'Root ID is required.' });

    const events = await db('inventory_quantity_events')
      .where('root_id', rootId)
      .orderBy('timestamp', 'desc')
      .limit(2000);

    const eventIds = events.map(e => e.id);
    const lines = eventIds.length
      ? await db('inventory_quantity_event_lines').whereIn('event_id', eventIds)
      : [];

    const byEventId = new Map();
    lines.forEach(line => {
      const key = String(line.event_id);
      const existing = byEventId.get(key) || [];
      existing.push(line);
      byEventId.set(key, existing);
    });

    const payload = normalizeResult(events).map(e => {
      const presented = presentInventoryEvent(e);
      return {
        ...presented,
        lines: (byEventId.get(String(e.ID || e.id)) || []).map(l => normalizeResult(l))
      };
    });

    res.json({ events: payload });
  } catch (err) {
    console.error('Failed to fetch inventory quantity events:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/inventory/items', authenticateJWT, requirePermission('inventory.create'), async (req, res) => {
  return sendLifecycleContained(
    res,
    409,
    'PHYSICAL_CREATION_VIA_RECEIPT_REQUIRED',
    'New Inventory must be created through a Receipt Note (procurement) or Physical Intake (non-procurement).'
  );
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const item = req.body || {};
    if (!item.ItemName && !item.itemname) {
      return res.status(400).json({ error: 'Item Name is required' });
    }

    const kindId = item.KindID || item.kindid || null;
    const folderId = item.FolderID || item.folderid || null;
    if (!folderId) return res.status(400).json({ error: 'Folder is required for inventory items.' });
    if (!kindId) return res.status(400).json({ error: 'Category is required for inventory items.' });

    const kindRow = await db('inventory_kinds').where('id', kindId).first();
    if (!kindRow) return res.status(400).json({ error: 'Invalid inventory category.' });

    const normalizedKind = normalizeResult(kindRow);
    const kindFolderId = normalizedKind?.FolderId || normalizedKind?.folderid || null;
    if (kindFolderId && String(kindFolderId) !== String(folderId)) {
      return res.status(400).json({ error: 'Selected category does not belong to the selected folder.' });
    }
    const resolvedFolderId = folderId;
    const resolvedType = item.Type || item.type || normalizedKind?.Name || normalizedKind?.name || 'Inventory';
    const resolvedCategory = item.Category || item.category || normalizedKind?.Name || normalizedKind?.name || 'Inventory';
    const location = item.CurrentLocation || item.currentlocation || 'Mumbai';
    const isQtyTracked = Number(item.IsQuantityTracked ?? item.is_quantity_tracked ?? 0) === 1;
    const normalizedQtyUnit = isQtyTracked ? normalizeQtyUnit(item.quantity_unit || item.QuantityUnit || 'Nos') : null;
    const normalizedQtyTotal = isQtyTracked ? Number(item.QuantityTotal || item.quantity_total || 1) : 0;
    const normalizedQtyAvailable = isQtyTracked ? Number(item.QuantityAvailable || item.quantity_available || normalizedQtyTotal || 0) : 0;
    const inventoryIsBatch = Number(item.IsBatch ?? item.is_batch ?? 0);

    let newId = item.ID || item.id || item.Id;
    if (!newId) {
      newId = generateModernAssetId(location, resolvedType);
    }

    const existing = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [String(newId).toLowerCase()]).first();
    if (existing) {
      return res.status(409).json({ error: `Inventory ID ${newId} already exists.` });
    }

    const invParts = String(newId).split('-');
    const inventoryClientLabel = `${invParts[0] || 'INV'}-${invParts[1] || 'LOC'}-${invParts[3] || '000000'}`;
    let inventoryQr = null;
    const inventoryNoQr = Number(item.NoQR ?? item.noqr ?? 0) === 1;
    if (!inventoryNoQr) {
      const invUrl = `http://${resolveRequestHost(req)}/inventory/${encodeURIComponent(newId)}`;
      inventoryQr = await qrcode.toDataURL(invUrl, { width: 512, margin: 2 });
    }

    const inventoryDescription = String(item.ItemDescription || item.itemdescription || '').trim();
    if (!inventoryDescription) {
      return res.status(400).json({
        error: 'Inventory description is required. It is separate from Product description unless you port it.'
      });
    }

    await db('inventory_items').insert({
      id: newId,
      itemname: item.ItemName || item.itemname,
      itemdescription: inventoryDescription,
      icon: item.Icon || item.icon || '📦',
      status: item.Status || item.status || 'In Store',
      make: item.Make || item.make || '',
      model: item.Model || item.model || '',
      srno: item.SrNo || item.srno || null,
      type: resolvedType,
      category: resolvedCategory,
      parentid: item.ParentId || item.parentid || null,
      folderid: resolvedFolderId,
      kindid: kindId,
      currentlocation: location,
      dispatchreceivedt: item.DispatchReceiveDt || item.dispatchreceivedt || null,
      purchasedetails: item.PurchaseDetails || item.purchasedetails || '',
      purpose: item.Purpose || item.purpose || 'Owned',
      remarks: item.Remarks || item.remarks || '',
      lastupdated: new Date().toISOString(),
      currency: item.Currency || item.currency || 'INR',
      asset_value: Number(item.AssetValue || item.asset_value || 0),
      purchasedate: item.PurchaseDate || item.purchasedate || null,
      warranty_tracking: Number(item.warranty_tracking ?? item.WarrantyTracking ?? 1),
      quantity_total: normalizedQtyTotal,
      quantity_available: normalizedQtyAvailable,
      quantity_precision: Number(item.QuantityPrecision || item.quantity_precision || 0),
      is_quantity_tracked: Number(item.IsQuantityTracked ?? item.is_quantity_tracked ?? 0),
      quantity_unit: normalizedQtyUnit,
      quantity_note: item.quantity_note || item.QuantityNote || null,
      conversion_unit: item.conversion_unit || item.ConversionUnit || null,
      conversion_factor: item.conversion_factor !== undefined ? Number(item.conversion_factor) : (item.ConversionFactor !== undefined ? Number(item.ConversionFactor) : null),
      conversion_mode: item.conversion_mode || item.ConversionMode || null,
      is_batch: inventoryIsBatch,
      is_set: Number(item.IsSet ?? item.is_set ?? 0),
      set_price_mode: item.SetPriceMode || item.set_price_mode || null,
      hsn_code: item.HSNCode || item.hsn_code || null,
      weight: Number(item.Weight || item.weight || 0),
      warranty_months: Number(item.warranty_months ?? item.WarrantyMonths ?? 0),
      amc_months: Number(item.amc_months ?? item.AMCMonths ?? 0),
      macaddress: item.MACAddress || item.macaddress || null,
      ipaddress: item.IPAddress || item.ipaddress || null,
      networktype: item.NetworkType || item.networktype || null,
      physicalport: item.PhysicalPort || item.physicalport || null,
      vlan: item.VLAN || item.vlan || null,
      socketid: item.SocketID || item.socketid || null,
      userid: item.UserID || item.userid || null,
      zoho_product_id: item.ZohoProductId || item.zoho_product_id || null,
      catalog_uuid: item.CatalogUUID || item.catalog_uuid || null,
      quantity_parent_id: null,
      quantity_root_id: isQtyTracked ? newId : null,
      quantity_original: isQtyTracked ? normalizedQtyTotal : null,
      lineage_status: 'ACTIVE',
      qrcode: inventoryQr,
      noqr: inventoryNoQr ? 1 : 0,
      client_label: inventoryClientLabel,
      quantity_updated_at: new Date().toISOString()
    });

    await syncSerialIdentityFromPlaintext(
      'INVENTORY',
      newId,
      item.SrNo || item.srno || '',
      req.user?.username || req.headers['x-user'] || 'web',
      'MANUAL'
    );

    if (Array.isArray(item.components) && item.components.length > 0) {
      for (const comp of item.components) {
        const compId = generateModernAssetId(location, comp.Type || comp.type || 'Component');
        await db('inventory_components').insert({
          id: compId,
          parentid: newId,
          itemname: comp.ItemName || comp.itemname || '',
          itemdescription: comp.ItemDescription || comp.itemdescription || '',
          status: comp.Status || comp.status || item.Status || item.status || 'In Store',
          make: comp.Make || comp.make || '',
          model: comp.Model || comp.model || '',
          srno: comp.SrNo || comp.srno || '',
          type: comp.Type || comp.type || 'Component',
          category: comp.Category || comp.category || resolvedCategory,
          lastupdated: new Date().toISOString(),
          noqr: 1
        });
      }
    }

    if (Array.isArray(item.linkedIds) && item.linkedIds.length > 0) {
      for (const linkId of item.linkedIds) {
        const child = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [String(linkId).trim().toLowerCase()]).first();
        if (!child) continue;
        if (child.parentid && String(child.parentid) !== String(newId)) {
          return res.status(400).json({ error: `Inventory item ${linkId} is already assigned to parent ${child.parentid}.` });
        }
        await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [String(linkId).trim().toLowerCase()]).update({ parentid: newId });
      }
    }

    if (isQtyTracked) {
      const initSnap = snapshotInventoryItem({
        quantity_total: normalizedQtyTotal,
        quantity_available: normalizedQtyAvailable,
        is_quantity_tracked: 1,
        is_batch: inventoryIsBatch,
        status: item.Status || item.status || 'In Store',
        is_deleted: 0
      });
      await recordInventoryQuantityEvent({
        rootId: newId,
        type: INV_EVENT_TYPES.INIT,
        actor: req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web',
        note: defaultInventoryEventNote(INV_EVENT_TYPES.INIT),
        entityType: INV_ENTITY_TYPES.INVENTORY_ITEM,
        entityId: newId,
        previousValue: null,
        newValue: initSnap,
        metadata: {
          quantity_total: normalizedQtyTotal,
          quantity_available: normalizedQtyAvailable
        },
        lines: [{ itemId: newId, unit: normalizedQtyUnit, deltaTotal: normalizedQtyTotal, deltaAvailable: normalizedQtyAvailable }]
      });
    }

    res.json({ success: true, id: newId });
  } catch (err) {
    console.error('Failed to save inventory item:', err);
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/inventory/items/:id', authenticateJWT, requirePermission('inventory.edit'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const originalId = String(req.params.id || '').trim();
    if (!originalId) return res.status(400).json({ error: 'Inventory ID is required.' });

    const item = req.body || {};
    if (!item.ItemName && !item.itemname) {
      return res.status(400).json({ error: 'Item Name is required' });
    }

    const existing = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [originalId]).first();
    if (!existing) {
      return res.status(404).json({ error: `Inventory item ${originalId} not found.` });
    }

    const kindId = item.KindID || item.kindid || null;
    const folderId = item.FolderID || item.folderid || null;
    if (!folderId) return res.status(400).json({ error: 'Folder is required for inventory items.' });
    if (!kindId) return res.status(400).json({ error: 'Category is required for inventory items.' });

    const kindRow = await db('inventory_kinds').where('id', kindId).first();
    if (!kindRow) return res.status(400).json({ error: 'Invalid inventory category.' });

    const normalizedKind = normalizeResult(kindRow);
    const kindFolderId = normalizedKind?.FolderId || normalizedKind?.folderid || null;
    if (kindFolderId && String(kindFolderId) !== String(folderId)) {
      return res.status(400).json({ error: 'Selected category does not belong to the selected folder.' });
    }

    const resolvedType = item.Type || item.type || normalizedKind?.Name || normalizedKind?.name || existing.type || 'Inventory';
    const resolvedCategory = item.Category || item.category || normalizedKind?.Name || normalizedKind?.name || existing.category || 'Inventory';
    const location = item.CurrentLocation || item.currentlocation || existing.currentlocation || 'Mumbai';
    const isQtyTracked = Number(item.IsQuantityTracked ?? item.is_quantity_tracked ?? 0) === 1;
    const existingWasQtyTracked = Number(existing.is_quantity_tracked || 0) === 1;
    const prevQtyTotal = Number(existing.quantity_total || 0);
    const prevQtyAvailable = Number(existing.quantity_available || 0);
    const normalizedQtyUnit = isQtyTracked ? normalizeQtyUnit(item.quantity_unit || item.QuantityUnit || existing.quantity_unit || 'Nos') : null;

    // NOTE qty floor override (same as assets PUT handler): Do NOT silent-floor to 1 via || operator
    // because || treats 0 as falsy! Use explicit !== undefined checks so user can save qty=0
    // (for consumables that ran out etc.) or qty=0.25 with precision >0. Default to 1 only when
    // user sent NOTHING and existing has no good value (new qty-tracked item first save).
    let nextQtyTotal = 0;
    if (isQtyTracked) {
      if (item.quantity_total !== undefined && item.quantity_total !== null) {
        nextQtyTotal = Number(item.quantity_total || 0);
      } else if (item.QuantityTotal !== undefined && item.QuantityTotal !== null) {
        nextQtyTotal = Number(item.QuantityTotal || 0);
      } else if (existing.quantity_total !== null && existing.quantity_total !== undefined && Number(existing.quantity_total) > 0) {
        nextQtyTotal = Number(existing.quantity_total);
      } else {
        nextQtyTotal = 1;
      }
    }

    // Available: prefer explicit client value; otherwise KEEP previous available (do not
    // silently remap to total — that falsely creates ADJUST history on metadata-only saves).
    // Only default available=total when newly enabling quantity tracking.
    let nextQtyAvailable = 0;
    if (isQtyTracked) {
      if (item.quantity_available !== undefined && item.quantity_available !== null) {
        nextQtyAvailable = Number(item.quantity_available || 0);
      } else if (item.QuantityAvailable !== undefined && item.QuantityAvailable !== null) {
        nextQtyAvailable = Number(item.QuantityAvailable || 0);
      } else if (!existingWasQtyTracked) {
        nextQtyAvailable = Number(nextQtyTotal || 0);
      } else {
        nextQtyAvailable = Number(prevQtyAvailable || 0);
      }
    }
    const inventoryIsBatch = Number(item.IsBatch ?? item.is_batch ?? existing.is_batch ?? 0);
    const nextStatus = item.Status || item.status || existing.status || 'In Store';
    const shouldInitRoot = isQtyTracked && !existing.quantity_root_id;

    const inventoryUnitConversion = !isQtyTracked ? null : manualOverride.matchUnitConversion({
      existingTotal: existing.quantity_total,
      existingUnit: existing.quantity_unit,
      nextTotal: nextQtyTotal,
      nextUnit: normalizedQtyUnit || item.quantity_unit || item.quantityUnit || existing.quantity_unit,
      body: item
    });
    if (inventoryUnitConversion && manualOverride.canConvertUnits(req)) {
      nextQtyAvailable = Number(prevQtyAvailable || 0) + (Number(nextQtyTotal || 0) - Number(prevQtyTotal || 0));
      if (nextQtyAvailable < 0) nextQtyAvailable = 0;
    }

    const inventoryOverrideChanges = manualOverride.detectInventoryOverrideChanges(existing, {
      isQtyTracked,
      total: nextQtyTotal,
      available: nextQtyAvailable
    });
    let inventoryOverrideReason = null;
    if (inventoryOverrideChanges.length > 0 && !(inventoryUnitConversion && manualOverride.canConvertUnits(req))) {
      try {
        inventoryOverrideReason = manualOverride.requireOverride(req, {
          summary: 'Inventory quantity changes come from stock documents (Receipt Note, Physical Intake, DC).',
          changes: inventoryOverrideChanges
        });
      } catch (overrideErr) {
        return manualOverride.sendOverrideError(res, overrideErr);
      }
    }

    const nextInventoryDescription = String(
      item.ItemDescription !== undefined || item.itemdescription !== undefined
        ? (item.ItemDescription || item.itemdescription || '')
        : (existing.itemdescription || '')
    ).trim();
    if (!nextInventoryDescription) {
      return res.status(400).json({
        error: 'Inventory description is required. It is separate from Product description unless you port it.'
      });
    }

    await db('inventory_items')
      .whereRaw('LOWER(id) = LOWER(?)', [originalId])
      .update({
        itemname: item.ItemName || item.itemname,
        itemdescription: nextInventoryDescription,
        icon: item.Icon || item.icon || '📦',
        status: nextStatus,
        make: item.Make || item.make || '',
        model: item.Model || item.model || '',
        srno: item.SrNo || item.srno || null,
        type: resolvedType,
        category: resolvedCategory,
        parentid: item.ParentId || item.parentid || null,
        folderid: folderId,
        kindid: kindId,
        folder_path: item.FolderPath || item.folder_path || item.folderPath || existing.folder_path || null,
        currentlocation: location,
        dispatchreceivedt: item.DispatchReceiveDt || item.dispatchreceivedt || null,
        purchasedetails: item.PurchaseDetails || item.purchasedetails || '',
        purpose: existing.purpose || existing.Purpose || 'Owned',
        remarks: item.Remarks || item.remarks || '',
        lastupdated: new Date().toISOString(),
        currency: item.Currency || item.currency || 'INR',
        asset_value: Number(item.AssetValue || item.asset_value || 0),
        purchasedate: item.PurchaseDate || item.purchasedate || null,
        warranty_tracking: Number(item.warranty_tracking ?? item.WarrantyTracking ?? 1),
        quantity_total: nextQtyTotal,
        quantity_available: nextQtyAvailable,
        quantity_precision: Number(item.QuantityPrecision || item.quantity_precision || 0),
        is_quantity_tracked: Number(item.IsQuantityTracked ?? item.is_quantity_tracked ?? 0),
        quantity_unit: normalizedQtyUnit,
        quantity_note: item.quantity_note || item.QuantityNote || null,
        conversion_unit: item.conversion_unit || item.ConversionUnit || null,
        conversion_factor: item.conversion_factor !== undefined ? Number(item.conversion_factor) : (item.ConversionFactor !== undefined ? Number(item.ConversionFactor) : null),
        conversion_mode: item.conversion_mode || item.ConversionMode || null,
        is_batch: inventoryIsBatch,
        is_set: Number(item.IsSet ?? item.is_set ?? 0),
        set_price_mode: item.SetPriceMode || item.set_price_mode || null,
        hsn_code: item.HSNCode || item.hsn_code || item.itemHsnCode || null,
        weight: Number(item.Weight || item.weight || 0),
        warranty_months: Number(item.warranty_months ?? item.WarrantyMonths ?? 0),
        amc_months: Number(item.amc_months ?? item.AMCMonths ?? 0),
        macaddress: item.MACAddress || item.macaddress || null,
        ipaddress: item.IPAddress || item.ipaddress || null,
        networktype: item.NetworkType || item.networktype || null,
        physicalport: item.PhysicalPort || item.physicalport || null,
        vlan: item.VLAN || item.vlan || null,
        socketid: item.SocketID || item.socketid || null,
        userid: item.UserID || item.userid || null,
        zoho_product_id: item.ZohoProductId || item.zoho_product_id || null,
        catalog_uuid: item.CatalogUUID || item.catalog_uuid || null,
        quantity_root_id: shouldInitRoot ? originalId : existing.quantity_root_id,
        quantity_updated_at: new Date().toISOString()
      });

    // Keep Break conservation (root.quantity_original == active tree total) after a direct total edit.
    const inventoryTotalDelta = Number(nextQtyTotal || 0) - Number(existing.quantity_total || 0);
    if (isQtyTracked && existingWasQtyTracked && existing.quantity_root_id && Math.abs(inventoryTotalDelta) > 1e-9) {
      await db('inventory_items')
        .whereRaw('LOWER(id) = LOWER(?)', [String(existing.quantity_root_id).trim()])
        .whereNotNull('quantity_original')
        .update({ quantity_original: db.raw('quantity_original + ?', [inventoryTotalDelta]) });
    }

    const hsnProvided = item.HSNCode !== undefined || item.hsn_code !== undefined || item.itemHsnCode !== undefined;
    const nextHsn = String((item.HSNCode || item.hsn_code || item.itemHsnCode || '')).trim();
    const prevHsn = String(existing.hsn_code == null ? '' : existing.hsn_code).trim();
    if (hsnProvided && nextHsn !== prevHsn) {
      const hsnActor = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';
      await hsnHistoryService.recordChange({
        resourceType: 'INVENTORY',
        resourceId: existing.id || existing.ID || originalId,
        previous: prevHsn,
        next: nextHsn,
        actor: hsnActor
      });
    }

    if (item.SrNo !== undefined || item.srno !== undefined) {
      await syncSerialIdentityFromPlaintext(
        'INVENTORY',
        originalId,
        item.SrNo || item.srno || '',
        req.user?.username || req.headers['x-user'] || 'web',
        'MANUAL'
      );
    }

    if (Array.isArray(item.components)) {
      const current = await db('inventory_components')
        .where('parentid', originalId)
        .where(function () {
          this.where('is_deleted', 0).orWhereNull('is_deleted');
        });

      const currentIds = new Set(current.map(c => String(c.id)));
      const incoming = item.components || [];
      const incomingIds = new Set(incoming.map(c => String(c.ID || c.id || '')).filter(Boolean));

      for (const comp of incoming) {
        const compId = String(comp.ID || comp.id || '').trim();
        if (compId && currentIds.has(compId)) {
          await db('inventory_components')
            .where('id', compId)
            .update({
              itemname: comp.ItemName || comp.itemname || '',
              itemdescription: comp.ItemDescription || comp.itemdescription || '',
              status: comp.Status || comp.status || item.Status || item.status || 'In Store',
              make: comp.Make || comp.make || '',
              model: comp.Model || comp.model || '',
              srno: comp.SrNo || comp.srno || '',
              type: comp.Type || comp.type || 'Component',
              category: comp.Category || comp.category || resolvedCategory,
              lastupdated: new Date().toISOString(),
              noqr: 1
            });
        } else {
          const newCompId = generateModernAssetId(location, comp.Type || comp.type || 'Component');
          await db('inventory_components').insert({
            id: newCompId,
            parentid: originalId,
            itemname: comp.ItemName || comp.itemname || '',
            itemdescription: comp.ItemDescription || comp.itemdescription || '',
            status: comp.Status || comp.status || item.Status || item.status || 'In Store',
            make: comp.Make || comp.make || '',
            model: comp.Model || comp.model || '',
            srno: comp.SrNo || comp.srno || '',
            type: comp.Type || comp.type || 'Component',
            category: comp.Category || comp.category || resolvedCategory,
            lastupdated: new Date().toISOString(),
            noqr: 1
          });
        }
      }

      const toDelete = current.filter(c => !incomingIds.has(String(c.id)));
      if (toDelete.length > 0) {
        await db('inventory_components').whereIn('id', toDelete.map(c => c.id)).del();
      }
    }

    if (Array.isArray(item.linkedIds)) {
      const linkedIds = item.linkedIds.map(x => String(x || '').trim()).filter(Boolean);
      const currentLinkedRows = await db('inventory_items').where('parentid', originalId).select('id');
      const currentLinked = currentLinkedRows.map(r => String(r.id));

      const toUnlink = currentLinked.filter(id => !linkedIds.includes(id));
      if (toUnlink.length > 0) {
        await db('inventory_items').whereIn('id', toUnlink).update({ parentid: null });
      }

      const toLink = linkedIds.filter(id => !currentLinked.includes(id));
      for (const linkId of toLink) {
        const child = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [linkId.toLowerCase()]).first();
        if (!child) continue;
        if (child.parentid && String(child.parentid) !== String(originalId)) {
          return res.status(400).json({ error: `Inventory item ${linkId} is already assigned to parent ${child.parentid}.` });
        }
        await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [linkId.toLowerCase()]).update({ parentid: originalId });
      }
    }

    // Meaningful operational history only (one event per save — no metadata noise / no duplicates)
    const changeProbe = detectInventoryMeaningfulChanges({
      existing,
      next: {
        quantity_total: nextQtyTotal,
        quantity_available: nextQtyAvailable,
        is_quantity_tracked: isQtyTracked ? 1 : 0,
        is_batch: inventoryIsBatch,
        status: nextStatus,
        is_deleted: existing.is_deleted
      }
    });
    let primaryType = resolvePrimaryInventoryEventType(changeProbe);
    if (!primaryType && shouldInitRoot && isQtyTracked) {
      primaryType = INV_EVENT_TYPES.INIT;
    }
    if (primaryType) {
      const rootId = existing.quantity_root_id || originalId;
      const actor = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';
      const deltaTotal = nextQtyTotal - prevQtyTotal;
      const deltaAvailable = nextQtyAvailable - prevQtyAvailable;
      const lines = (changeProbe.totalChanged || changeProbe.availableChanged || changeProbe.qtyTrackedOn)
        ? [{
            itemId: originalId,
            unit: normalizedQtyUnit,
            deltaTotal: changeProbe.qtyTrackedOn ? nextQtyTotal : deltaTotal,
            deltaAvailable: changeProbe.qtyTrackedOn ? nextQtyAvailable : deltaAvailable
          }]
        : [];

      await recordInventoryQuantityEvent({
        rootId,
        type: primaryType,
        actor,
        note: inventoryUnitConversion && manualOverride.canConvertUnits(req)
          ? `Unit conversion: ${manualOverride.unitConversionHistoryDetails(inventoryUnitConversion)}`
          : (inventoryOverrideReason
          ? `Manual override: ${inventoryOverrideReason}`
          : defaultInventoryEventNote(primaryType)),
        entityType: INV_ENTITY_TYPES.INVENTORY_ITEM,
        entityId: originalId,
        previousValue: changeProbe.previousValue,
        newValue: changeProbe.newValue,
        metadata: {
          prev_quantity_total: prevQtyTotal,
          new_quantity_total: nextQtyTotal,
          prev_quantity_available: prevQtyAvailable,
          new_quantity_available: nextQtyAvailable,
          prev_status: existing.status,
          new_status: nextStatus,
          prev_is_batch: Number(existing.is_batch || 0),
          new_is_batch: inventoryIsBatch,
          ...(inventoryUnitConversion && manualOverride.canConvertUnits(req) ? {
            unit_conversion: true,
            conversion: inventoryUnitConversion
          } : {}),
          ...(inventoryOverrideReason ? {
            manual_override: true,
            override_reason: inventoryOverrideReason,
            override_changes: inventoryOverrideChanges
          } : {})
        },
        lines
      });
    }

    if (inventoryOverrideReason) {
      appendAudit({
        Action: 'MANUAL_OVERRIDE',
        User: req.user?.username || req.user?.user_id || 'web',
        AssetId: originalId,
        Severity: 'WARN',
        Details: `${inventoryOverrideChanges.join('; ')} — ${inventoryOverrideReason}`
      });
    }

    res.json({ success: true, id: originalId });
  } catch (err) {
    console.error('Failed to update inventory item:', err);
    res.status(500).json({ error: err.message });
  }
});


app.post('/api/inventory/items/:id/delete', authenticateJWT, requirePermission('inventory.delete'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const originalId = String(req.params.id || '').trim();
    if (!originalId) return res.status(400).json({ error: 'Inventory ID is required.' });

    const existing = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [originalId]).first();
    if (!existing) return res.status(404).json({ error: `Inventory item ${originalId} not found.` });
    if (Number(existing.is_deleted || 0) === 1) {
      try {
        await commercialProvenanceService.closeAwaitingOnRemoval({
          resourceType: 'INVENTORY',
          resourceId: originalId,
          actor: req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web'
        });
      } catch (provErr) {
        console.error('[INVENTORY DELETE] closeAwaitingOnRemoval', originalId, provErr.message);
      }
      return res.json({ success: true, id: originalId, alreadyDeleted: true });
    }

    const now = new Date().toISOString();
    const prevSnap = snapshotInventoryItem(existing);
    await db('inventory_items')
      .whereRaw('LOWER(id) = LOWER(?)', [originalId])
      .update({ is_deleted: 1, deleted_at: now, lastupdated: now });

    const newSnap = { ...prevSnap, is_deleted: 1 };
    const actor = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';
    await recordInventoryQuantityEvent({
      rootId: existing.quantity_root_id || originalId,
      type: INV_EVENT_TYPES.DELETE,
      actor,
      note: req.body?.note || defaultInventoryEventNote(INV_EVENT_TYPES.DELETE),
      entityType: INV_ENTITY_TYPES.INVENTORY_ITEM,
      entityId: originalId,
      previousValue: prevSnap,
      newValue: newSnap,
      lines: []
    });
    try {
      await commercialProvenanceService.closeAwaitingOnRemoval({
        resourceType: 'INVENTORY',
        resourceId: originalId,
        actor
      });
    } catch (provErr) {
      console.error('[INVENTORY DELETE] closeAwaitingOnRemoval', originalId, provErr.message);
    }

    res.json({ success: true, id: originalId });
  } catch (err) {
    console.error('Failed to delete inventory item:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/inventory/items/:id/restore', authenticateJWT, requirePermission('inventory.restore'), async (req, res) => {
  try {
    if (rejectInventoryPreviewOnNonTest(res)) return;

    const originalId = String(req.params.id || '').trim();
    if (!originalId) return res.status(400).json({ error: 'Inventory ID is required.' });

    const existing = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [originalId]).first();
    if (!existing) return res.status(404).json({ error: `Inventory item ${originalId} not found.` });
    if (Number(existing.is_deleted || 0) !== 1) {
      return res.json({ success: true, id: originalId, alreadyActive: true });
    }

    const now = new Date().toISOString();
    const prevSnap = snapshotInventoryItem(existing);
    await db('inventory_items')
      .whereRaw('LOWER(id) = LOWER(?)', [originalId])
      .update({ is_deleted: 0, deleted_at: null, lastupdated: now });

    const newSnap = { ...prevSnap, is_deleted: 0 };
    await recordInventoryQuantityEvent({
      rootId: existing.quantity_root_id || originalId,
      type: INV_EVENT_TYPES.RESTORE,
      actor: req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web',
      note: req.body?.note || defaultInventoryEventNote(INV_EVENT_TYPES.RESTORE),
      entityType: INV_ENTITY_TYPES.INVENTORY_ITEM,
      entityId: originalId,
      previousValue: prevSnap,
      newValue: newSnap,
      lines: []
    });

    res.json({ success: true, id: originalId });
  } catch (err) {
    console.error('Failed to restore inventory item:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * ADVANCED SQL EXAMPLE: Recursive CTE for Hierarchy
 * Fetches the entire folder/category tree with flattened paths in one query.
 * Offloads tree-building logic from Node.js to PostgreSQL.
 */
app.get('/api/hierarchy/tree', authenticateJWT, async (req, res) => {
    try {
        const module = req.query.module || 'IT';
        
        const rawQuery = `
            WITH RECURSIVE folder_tree AS (
                -- Base Case: Top-level folders
                SELECT id, name, parentid, icon, 1 as depth, CAST(name AS TEXT) as path
                FROM assets.asset_folders
                WHERE parentid IS NULL AND module = ?
                
                UNION ALL
                
                -- Recursive Step: Subfolders
                SELECT f.id, f.name, f.parentid, f.icon, ft.depth + 1, ft.path || ' > ' || f.name
                FROM assets.asset_folders f
                JOIN folder_tree ft ON f.parentid = ft.id
            )
            SELECT * FROM folder_tree ORDER BY path;
        `;

        const tree = await db.raw(rawQuery, [module]);
        res.json({ success: true, tree: tree.rows });
    } catch (err) {
        console.error('[CTE-ERROR]', err);
        res.status(500).json({ error: 'Failed to fetch hierarchy tree' });
    }
});

app.post('/api/asset_kinds', authenticateJWT, requirePermission('category.create'), async (req, res) => {
  try {
    const { Name, Module, Icon, ParentName, ParentID, DisplayImage, Identifier } = req.body;
    
    if (!Name) return res.status(400).send('Name is required');

    // Accept both ParentName or ParentID for hierarchy flexibility
    const actualParent = String(ParentID || ParentName || req.body.parentname || '').trim() || null;
    const requestedRole = String(req.body.KindRole || req.body.kind_role || 'CATEGORY').trim().toUpperCase();
    const kindRole = requestedRole === 'MAKE' ? 'MAKE' : 'CATEGORY';

    if (!actualParent) {
        return res.status(400).send(kindRole === 'MAKE'
            ? 'A Make can only be created inside a Category or Sub-category.'
            : 'A Category must be created inside a Folder, Subfolder, Category, or Sub-category.');
    }

    const parentFolder = await db('asset_folders').whereRaw('LOWER(id) = LOWER(?)', [actualParent]).first()
        || await db('asset_folders').whereRaw('LOWER(name) = LOWER(?)', [actualParent]).first();
    const parentKindById = await db('asset_kinds').where('id', actualParent).where(whereKindNotDeleted).first();
    const parentKindsByName = parentKindById
        ? []
        : await db('asset_kinds').whereRaw('LOWER(name) = LOWER(?)', [actualParent]).where(whereKindNotDeleted);
    if (parentKindsByName.length > 1) {
        return res.status(409).send(`“${actualParent}” exists in more than one place. Pick the parent from the list.`);
    }
    const parentKind = parentKindById || parentKindsByName[0] || null;
    const parentKindRole = parentKind && String(parentKind.kind_role || 'CATEGORY').toUpperCase() === 'MAKE'
        ? 'MAKE'
        : (parentKind ? 'CATEGORY' : null);
    const parentLabel = parentKind ? parentKind.name : (parentFolder ? parentFolder.name : actualParent);
    const parentKey = parentKind ? (parentKind.id || parentKind.name) : (parentFolder ? parentFolder.id : actualParent);

    if (kindRole === 'MAKE') {
        if (!parentKind || parentKindRole !== 'CATEGORY') {
            return res.status(400).send('A Make can only be created inside a Category or Sub-category.');
        }
    } else {
        if (parentKindRole === 'MAKE') {
            return res.status(400).send('A Category cannot be created inside a Make.');
        }
        if (!parentFolder && !parentKind) {
            return res.status(400).send('A Category must be created inside a Folder, Subfolder, Category, or Sub-category.');
        }
    }

    const moduleName = Module || '';
    const sibling = await db('asset_kinds')
        .where(whereKindNotDeleted)
        .whereRaw('LOWER(name) = LOWER(?)', [Name])
        .whereRaw('LOWER(coalesce(parent_id, parentname, \'\')) = LOWER(?)', [parentKey])
        .whereRaw('LOWER(coalesce(module, \'\')) = LOWER(?)', [moduleName])
        .first();
    if (sibling) {
        const label = kindRole === 'MAKE' ? 'Make' : 'Category';
        return res.status(409).send(`A ${label} named “${Name}” already exists in “${parentLabel}”.`);
    }

    const newId = newAssetKindId();
    await db('asset_kinds').insert({
            ...normalizeDBData({
                Name,
                Module: moduleName,
                Icon: Icon || (kindRole === 'MAKE' ? '™' : '📦'),
                ParentName: parentLabel,
                LastUpdated: new Date().toISOString(),
                DisplayImage: DisplayImage || null,
                Identifier: Identifier || null
            }),
            id: newId,
            parent_id: parentKey,
            kind_role: kindRole,
            is_deleted: 0,
            deleted_at: null
        });
    
    await invalidateAssetKindsCache();
    res.json({ ok: true, id: newId });
  } catch (err) {
    console.error('Failed to save asset kind:', err);
    res.status(500).send('Database error');
  }
});

app.delete('/api/folders/:id', authenticateJWT, requirePermission('manage.hierarchy'), async (req, res) => {
  try {
    if (!hasPermission(req.user.role, 'manage.hierarchy')) {
        return res.status(403).send('Unauthorized: You do not have permission to delete folders.');
    }

    const { id } = req.params;
    
    // Check if there are any child kinds (categories) linked to this folder
    const folder = await db('asset_folders').where('id', id).first();
    if (!folder) return res.status(404).send('Folder not found');

    const occupancy = await liveOccupancyUnderFolder(folder);
    const blockers = [
      ...occupancy.folders.map((name) => `folder “${name}”`),
      ...occupancy.kinds.map((name) => `category “${name}”`)
    ];
    if (blockers.length > 0) {
        const preview = blockers.slice(0, 8).join(', ');
        const extra = blockers.length > 8 ? ` (+${blockers.length - 8} more)` : '';
        return res.status(400).send(`Cannot delete folder. It still contains ${blockers.length} item${blockers.length === 1 ? '' : 's'} (${preview}${extra}). Move or delete those that are inside this folder first. Categories that sit beside it in the parent folder are not a reason to block delete.`);
    }

    await db('asset_folders').where('id', id).del();
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete folder:', err);
    res.status(500).send('Database error');
  }
});

app.delete('/api/asset_kinds/:name', authenticateJWT, requirePermission('manage.hierarchy'), async (req, res) => {
  try {
    const { name } = req.params;

    // Check if any assets are using this category
    const assetsCount = await db('assets').where('type', name).count('id as count').first();
    if (parseInt(assetsCount.count) > 0) {
        return res.status(400).send(`Cannot delete category. It is currently assigned to ${assetsCount.count} assets.`);
    }

    // Check for sub-categories (Brands)
    const subCategories = await db('asset_kinds').where('parentname', name).count('name as count').first();
    if (parseInt(subCategories.count) > 0) {
        return res.status(400).send(`Cannot delete category. It has ${subCategories.count} sub-categories (Brands).`);
    }

    await db('asset_kinds').where('name', name).del();
    await invalidateAssetKindsCache();
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete asset kind:', err);
    res.status(500).send('Database error');
  }
});

// Projects API
app.get('/api/projects', authenticateJWT, requirePermission('project.view'), authorizeRoles('superuser', 'admin', 'manager', 'user', 'it_user', 'it_manager'), async (req, res) => {
    try {
        const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';
        const userDept = req.user.department;
        const userProjectId = req.user.projectId; 
        
        let query = db('projects').where(function() {
            this.where('is_deleted', 0).orWhereNull('is_deleted');
        });

        // Apply Department/Project Segregation for non-admins
        if (!isAdmin) {
            if (userProjectId) {
                query.where('id', userProjectId);
            } else if (userDept) {
                query.where(function() {
                    this.where('location', userDept).orWhereNull('location').orWhere('location', '');
                });
            }
        }

        const projects = await query.orderBy('timestamp', 'desc');
        res.json(normalizeResult(projects));
    } catch (err) {
        console.error('Failed to fetch projects:', err);
        res.status(500).json({ error: 'Failed to fetch projects' });
    }
});

app.delete('/api/projects/:id', authenticateJWT, requirePermission('project.delete'), async (req, res) => {
    try {
        const { id } = req.params;
        const now = new Date().toISOString();
        
        await db.transaction(async (trx) => {
            // 1. Mark Project as Deleted
            await trx('projects')
                .where('id', id)
                .update({ is_deleted: 1, deleted_at: now });

            // 2. Identify linked Regular Assets
            const linkedAssets = await trx('project_assets')
                .whereRaw('LOWER(projectid) = LOWER(?)', [id])
                .select('assetid');
            
            const assetIds = linkedAssets.map(a => a.assetid);

            if (assetIds.length > 0) {
                // 3. Reset Asset Status to "In-Stock" and remove project link
                // We only reset if they are currently "In-Use" or "Project Assigned"
                await trx('assets')
                    .whereIn('id', assetIds)
                    .whereIn('status', ['In-Use', 'Project Assigned', 'Shipped'])
                    .update({ 
                        status: 'In-Stock', 
                        lastupdated: now 
                    });

                // 4. Remove project_assets entries
                await trx('project_assets')
                    .whereRaw('LOWER(projectid) = LOWER(?)', [id])
                    .delete();
            }

            // 5. Handle Temporary Assets linked to this project
            await trx('temporary_assets')
                .whereRaw('LOWER(projectid) = LOWER(?)', [id])
                .update({ 
                    is_deleted: 1, 
                    deleted_at: now 
                });

            // 6. Log the action
            await appendAudit({
                Action: 'PROJECT_DELETED',
                User: req.user ? req.user.fullname || req.user.username : 'Admin',
                AssetId: id,
                Severity: 'WARNING',
                Details: `Project ${id} deleted. ${assetIds.length} regular assets unassigned and returned to stock. Linked temporary assets marked as deleted.`
            });
        });

        res.json({ success: true, message: 'Project deleted and assets unassigned successfully' });
    } catch (err) {
        console.error('Failed to delete project and cleanup assets:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/projects', authenticateJWT, requirePermission('project.create'), async (req, res) => {
    try {
        const { 
            ProjectName, ClientName, Description, Status, StartDate, EndDate, 
            OwnerEmail, CoordinatorEmail, ConsigneeName, ConsigneeAddress, 
            ConsigneeGSTIN, ConsigneeState, ConsigneeStateCode, 
            BuyerName, BuyerAddress, BuyerGSTIN, BuyerState, BuyerStateCode, 
            Location, Currency, Initials 
        } = req.body;
        
        if (!ProjectName || !ClientName) {
            return res.status(400).json({ error: 'Project Name and Client Name are required' });
        }

        // Auto-generate initials if not provided
        let projectInitials = Initials;
        if (!projectInitials) {
            projectInitials = ProjectName.split(/\s+/).map(word => word[0]).join('').toUpperCase().slice(0, 5);
        }

        // Use standardized ID generator if available
        let id;
        if (typeof generateProjectId === 'function') {
            id = generateProjectId(Location || 'MUMBAI');
        } else {
            id = 'PRJ' + Date.now();
        }

        const timestamp = new Date().toISOString();
        const createdBy = req.user ? req.user.fullname || req.user.username || req.user.user_id : 'System';

        // Generate QR Code if possible
        let qrCode = null;
        try {
            if (typeof generateProjectQRPayload === 'function' && typeof qrcode !== 'undefined') {
                const ip = getLocalIP();
                const port = process.env.PORT || 9090;
                const qrPayload = generateProjectQRPayload({
                    ID: id,
                    Name: ProjectName,
                    Client: ClientName,
                    Status: Status || 'Planning',
                    Location: Location || 'MUMBAI',
                    Description: Description || '',
                    StartDate: StartDate || '',
                    EndDate: EndDate || '',
                    OwnerEmail: OwnerEmail || '',
                    CoordinatorEmail: CoordinatorEmail || ''
                }, ip, port);
                qrCode = await qrcode.toDataURL(qrPayload, { width: 512 });
            }
        } catch (qrErr) {
            console.error('QR Generation failed:', qrErr);
        }

        const projectRecord = {
            id: id, 
            projectname: ProjectName, 
            clientname: ClientName, 
            description: Description || null, 
            status: Status || 'Planning', 
            startdate: StartDate || null, 
            enddate: EndDate || null, 
            createdby: createdBy, 
            timestamp: timestamp, 
            owneremail: OwnerEmail || null, 
            coordinatoremail: CoordinatorEmail || null,
            consigneename: ConsigneeName || null, 
            consigneeaddress: ConsigneeAddress || null, 
            consigneegstin: ConsigneeGSTIN || null, 
            consigneestate: ConsigneeState || null, 
            consigneestatecode: ConsigneeStateCode || null,
            buyername: BuyerName || null, 
            buyeraddress: BuyerAddress || null, 
            buyergstin: BuyerGSTIN || null, 
            buyerstate: BuyerState || null, 
            buyerstatecode: BuyerStateCode || null, 
            location: Location || 'MUMBAI', 
            qrcode: qrCode, 
            currency: Currency || 'INR',
            initials: projectInitials
        };

        await db('projects').insert(normalizeDBData(projectRecord));

        // Record project history if table exists
        try {
            const hasHistoryTable = await db.schema.hasTable('project_history');
            if (hasHistoryTable) {
                const historyRecord = {
                    projectid: id, 
                    status: Status || 'Planning', 
                    note: 'Project initialized', 
                    timestamp: timestamp
                };
                await db('project_history').insert(normalizeDBData(historyRecord));
            }
        } catch (histErr) {
            console.warn('Could not record project history:', histErr.message);
        }
        
        res.json({ success: true, id, message: 'Project created successfully' });
    } catch (err) {
        console.error('Failed to create project:', err);
        res.status(500).json({ error: 'Failed to create project: ' + err.message });
    }
});

app.get('/api/tenant/users', authenticateJWT, authorizeRoles('admin', 'superuser', 'HR', 'it_manager'), requirePermission('user.manage'), async (req, res) => {
  try {
    const companyId = req.user.company_id;
    let query = db('users').select('username', 'fullname', 'role');
    
    // Superusers can see all users, others only their company
    if (req.user.role !== 'superuser') {
        query = query.where('company_id', companyId);
    }
    
    const users = await query;

    // Also fetch available roles for the dropdown
    const availableRoles = await db('roles').select('name', 'description');
    
    return res.json({ 
        ok: true, 
        users: normalizeResult(users),
        roles: normalizeResult(availableRoles)
    });
  } catch (err) {
    console.error('Tenant users error:', err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/tenant/users', authenticateJWT, authorizeRoles('admin', 'superuser', 'HR', 'it_manager'), requirePermission('user.manage'), async (req, res) => {
  try {
    const { username, password, fullname, role, employeeId } = req.body || {};
    if (!username || !password) {
      return res.status(400).json({ ok: false, message: 'Username and password are required' });
    }
    const requestedRole = String(role || AUTH_PUBLIC_SIGNUP_ROLE).trim();
    if (!canAssignRole(req.user.role, requestedRole)) {
      return res.status(403).json({ ok: false, message: 'You cannot assign that role' });
    }
    const existing = await db('users').whereRaw('LOWER(username) = LOWER(?)', [username]).first();

    if (existing) {
      return res.status(409).json({ ok: false, message: 'Username already exists' });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const companyId = req.user.company_id || DEFAULT_COMPANY_ID || DEFAULT_COMPANY_NAME;
    
    const tenantUser = {
        username,
        password: passwordHash,
        fullname: fullname || username,
        role: requestedRole,
        employee_id: employeeId || null,
        company_id: companyId,
        client_id: companyId
    };
    if (await db.schema.hasColumn('users', 'must_change_password')) {
        tenantUser.must_change_password = true;
    }
    await db('users').insert(normalizeDBData(tenantUser));
    
    await logAudit(req.user.user_id, 'USER_CREATE', `Created user ${username} with role ${requestedRole}`, username);

    return res.json({ ok: true, message: 'User created successfully' });
  } catch (err) {
    console.error('Tenant user create error:', err);
    return res.status(500).json({ ok: false, message: 'Internal server error while creating user' });
  }
});

app.put('/api/tenant/users/:username/role', authenticateJWT, authorizeRoles('admin', 'superuser', 'HR', 'it_manager'), requirePermission('user.manage'), async (req, res) => {
  try {
    const targetUsername = req.params.username;
    const { role } = req.body || {};
    if (!targetUsername || !role) {
      return res.status(400).json({ ok: false, message: 'Username and role are required' });
    }
    const companyId = req.user.company_id;

    if (!canAssignRole(req.user.role, role)) {
      return res.status(403).json({ ok: false, message: 'You cannot assign that role' });
    }

    const changes = await db('users').whereRaw('LOWER(username) = LOWER(?)', [targetUsername]).update({ role });

    if (!changes) {
      return res.status(404).json({ ok: false, message: 'User not found' });
    }

    await logAudit(req.user.user_id, 'USER_ROLE_UPDATE', `Updated role for ${targetUsername} to ${role}`, targetUsername);

    return res.json({ ok: true, message: 'Role updated successfully' });
  } catch (err) {
    console.error('Tenant user role update error:', err);
    return res.status(500).json({ ok: false, message: 'Internal server error while updating role' });
  }
});

app.delete('/api/tenant/users/:username', authenticateJWT, authorizeRoles('admin', 'superuser', 'HR', 'it_manager'), requirePermission('user.manage'), async (req, res) => {
  try {
    const targetUsername = req.params.username;
    if (!targetUsername) {
      return res.status(400).json({ ok: false, message: 'Username is required' });
    }
    if (String(req.user.user_id) === String(targetUsername)) {
      return res.status(400).json({ ok: false, message: 'You cannot delete your own account' });
    }
    const companyId = req.user.company_id;

    const changes = await db('users').whereRaw('LOWER(username) = LOWER(?)', [targetUsername]).andWhere('company_id', companyId).del();
    
    if (!changes) {
      return res.status(404).json({ ok: false, message: 'User not found for this company' });
    }

    await logAudit(req.user.user_id, 'USER_DELETE', `Deleted user ${targetUsername}`, targetUsername);

    return res.json({ ok: true, message: 'User deleted successfully' });
  } catch (err) {
    console.error('Tenant user delete error:', err);
    return res.status(500).json({ ok: false, message: 'Internal server error while deleting user' });
  }
});

app.get('/api/company', authenticateJWT, async (req, res) => {
  try {
    const companyId = req.user.company_id;
    if (!companyId) {
      return res.status(400).json({ ok: false, message: 'Missing company id in token' });
    }
    const row = await db('companies').where('id', companyId).first();
    const normalized = normalizeResult(row);
    
    if (!normalized) {
      return res.json({
        ok: true,
        company: { name: DEFAULT_COMPANY_NAME }
      });
    }
    return res.json({
      ok: true,
      company: {
        name: normalized.name,
        createdAt: normalized.created_at
      }
    });
  } catch (err) {
    console.error('Company lookup error:', err);
    return res.status(500).json({ ok: false, message: 'Internal server error while fetching company' });
  }
});

async function handlePublicSignup(req, res) {
  if (!consumeAuthRateLimit(`signup:${authClientKey(req)}`, 10, 15 * 60 * 1000)) {
    return res.status(429).json({ ok: false, message: 'Too many attempts. Please try again later.' });
  }

  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const username = String(body.username || email).trim();
  const password = body.password;
  const confirmPassword = body.confirmPassword;
  const fullname = String(body.fullname || body.name || username).trim();
  const employeeId = body.employeeId || null;
  const signupTeam = resolvePublicSignupTeam(body.team || body.role);

  if (!username || !password) {
    return res.status(400).json({ ok: false, message: 'Username/email and password are required.' });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, message: 'Enter a valid email address.' });
  }

  const passwordError = passwordService.validatePassword(password, confirmPassword);
  if (passwordError) {
    return res.status(400).json({ ok: false, message: passwordError });
  }

  try {
    const hasEmail = await db.schema.hasColumn('users', 'email');
    const existingUser = await db('users')
      .where(function () {
        this.whereRaw('LOWER(username) = LOWER(?)', [username]);
        if (hasEmail && email) {
          this.orWhereRaw(`LOWER(COALESCE(email, '')) = LOWER(?)`, [email]);
        }
      })
      .first();

    if (existingUser) {
      return res.status(400).json({ ok: false, message: 'Could not create this account.' });
    }

    const passwordHash = await passwordService.hashPassword(password);
    let companyId = DEFAULT_COMPANY_ID;
    if (!companyId) {
      const company = await db('companies').select('id').first();
      companyId = company ? company.id : null;
    }
    const row = {
      username,
      password: passwordHash,
      fullname: fullname || username,
      role: signupTeam,
      employee_id: employeeId || null,
      company_id: companyId,
      client_id: companyId
    };
    if (hasEmail && email) row.email = email;
    if (await db.schema.hasColumn('users', 'status')) row.status = 'ACTIVE';
    if (await db.schema.hasColumn('users', 'created_at')) row.created_at = new Date().toISOString();
    if (await db.schema.hasColumn('users', 'must_change_password')) row.must_change_password = false;

    await db('users').insert(row);

    console.log(`User ${username} created successfully`);
    return res.json({ ok: true, message: 'User registered successfully' });
  } catch (err) {
    console.error('Signup error:', err);
    return res.status(500).json({ ok: false, message: 'Could not create this account.' });
  }
}

app.post('/api/signup', ...authWriteGuards(), handlePublicSignup);
app.post('/api/auth/signup', ...authWriteGuards(), handlePublicSignup);

// Network Credentials API
app.get('/api/network/credentials', authenticateJWT, authorizeRoles('superuser', 'admin', 'it_user', 'it_manager'), async (req, res) => {
  try {
    const creds = await db('network_credentials').orderBy('device_name', 'asc');
    res.json({ ok: true, credentials: normalizeResult(creds) });
  } catch (err) {
    console.error('Error fetching credentials:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

app.post('/api/network/credentials', authenticateJWT, requirePermission('network.credentials.manage'), async (req, res) => {
  try {
    const { device_name, ip_address, type, username, password, notes } = req.body;
    if (!device_name) {
      return res.status(400).json({ ok: false, message: 'Device name is required' });
    }
    const id = 'NC-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    const now = new Date().toISOString();
    
    await db('network_credentials').insert({
        id, device_name, ip_address, type, username, password, notes, created_by: req.user.user_id, created_at: now, updated_at: now
    });

    await logAudit(req.user.user_id, 'NETWORK_CRED_CREATE', `Created network credential for ${device_name}`, id);

    res.json({ ok: true, message: 'Credential created', id });
  } catch (err) {
    console.error('Error creating credential:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

app.put('/api/network/credentials/:id', authenticateJWT, requirePermission('network.credentials.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const { device_name, ip_address, type, username, password, notes } = req.body;
    const now = new Date().toISOString();

    const changes = await db('network_credentials')
        .where('id', id)
        .update({ device_name, ip_address, type, username, password, notes, updated_at: now });

    if (!changes) {
      return res.status(404).json({ ok: false, message: 'Credential not found' });
    }

    await logAudit(req.user.user_id, 'NETWORK_CRED_UPDATE', `Updated network credential for ${device_name}`, id);

    res.json({ ok: true, message: 'Credential updated' });
  } catch (err) {
    console.error('Error updating credential:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

app.delete('/api/network/credentials/:id', authenticateJWT, requirePermission('network.credentials.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const changes = await db('network_credentials').where('id', id).del();

    if (!changes) {
      return res.status(404).json({ ok: false, message: 'Credential not found' });
    }

    await logAudit(req.user.user_id, 'NETWORK_CRED_DELETE', `Deleted network credential ${id}`, id);

    res.json({ ok: true, message: 'Credential deleted' });
  } catch (err) {
    console.error('Error deleting credential:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

// Network Contacts API
app.get('/api/network/contacts', authenticateJWT, authorizeRoles('superuser', 'admin', 'it_user', 'it_manager'), async (req, res) => {
  try {
    const contacts = await db('network_contacts').orderBy('service', 'asc');
    res.json({ ok: true, contacts: normalizeResult(contacts) });
  } catch (err) {
    console.error('Error fetching contacts:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

app.post('/api/network/contacts', authenticateJWT, requirePermission('network.contacts.manage'), async (req, res) => {
  try {
    const { service, provider, contact, email } = req.body;
    if (!service) {
      return res.status(400).json({ ok: false, message: 'Service name is required' });
    }
    const id = 'NC-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
    const now = new Date().toISOString();
    
    await db('network_contacts').insert({
        id, service, provider, contact, email, created_by: req.user.user_id, created_at: now, updated_at: now
    });

    await logAudit(req.user.user_id, 'NETWORK_CONTACT_CREATE', `Created network contact for ${service}`, id);

    res.json({ ok: true, message: 'Contact created', id });
  } catch (err) {
    console.error('Error creating contact:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

app.put('/api/network/contacts/:id', authenticateJWT, requirePermission('network.contacts.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const { service, provider, contact, email } = req.body;
    const now = new Date().toISOString();

    const changes = await db('network_contacts')
        .where('id', id)
        .update({ service, provider, contact, email, updated_at: now });

    if (!changes) {
      return res.status(404).json({ ok: false, message: 'Contact not found' });
    }

    await logAudit(req.user.user_id, 'NETWORK_CONTACT_UPDATE', `Updated network contact for ${service}`, id);

    res.json({ ok: true, message: 'Contact updated' });
  } catch (err) {
    console.error('Error updating contact:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

app.delete('/api/network/contacts/:id', authenticateJWT, requirePermission('network.contacts.manage'), async (req, res) => {
  try {
    const { id } = req.params;
    const changes = await db('network_contacts').where('id', id).del();

    if (!changes) {
      return res.status(404).json({ ok: false, message: 'Contact not found' });
    }

    await logAudit(req.user.user_id, 'NETWORK_CONTACT_DELETE', `Deleted network contact ${id}`, id);

    res.json({ ok: true, message: 'Contact deleted' });
  } catch (err) {
    console.error('Error deleting contact:', err);
    res.status(500).json({ ok: false, message: 'Internal server error' });
  }
});

// --- Project Search API for DC ---

app.get('/api/projects/search', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { q } = req.query;
        if (!q) {
            return res.json({ success: true, projects: [] });
        }

        const searchTerm = `%${q}%`;
        const projects = await db('projects')
            .where('projectname', 'ilike', searchTerm)
            .orWhere('id', 'ilike', searchTerm)
            .select(
                'id', 'projectname', 
                'buyername', 'buyeraddress', 'buyergstin', 'buyerstate', 'buyerstatecode',
                'consigneename', 'consigneeaddress', 'consigneegstin', 'consigneestate', 'consigneestatecode'
            )
            .limit(10);

        res.json({ success: true, projects: normalizeResult(projects) });
    } catch (err) {
        console.error('Error searching projects:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// --- User Management API ---
app.post('/api/users/create', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
  const { username, password, fullname, role, employeeId } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ ok: false, message: 'Username and password are required' });
  }
  const requestedRole = role || 'user';
  if (requestedRole === 'superuser' && req.user.role !== 'superuser') {
    return res.status(403).json({ ok: false, message: 'Only superuser can create superuser accounts' });
  }
  try {
    const existingUser = await db('users').whereRaw('LOWER(username) = LOWER(?)', [username]).first();
    if (existingUser) {
      return res.status(409).json({ ok: false, message: 'Username already exists' });
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const companyId = req.user.company_id || DEFAULT_COMPANY_ID || DEFAULT_COMPANY_NAME;
    
    const createdUser = {
        username,
        password: passwordHash,
        fullname: fullname || username,
        role: requestedRole,
        employee_id: employeeId || null,
        company_id: companyId,
        client_id: companyId
    };
    if (await db.schema.hasColumn('users', 'must_change_password')) {
        createdUser.must_change_password = true;
    }
    await db('users').insert(normalizeDBData(createdUser));
    
    return res.json({ ok: true, message: 'User created successfully' });
  } catch (err) {
    console.error('Error creating user:', err);
    return res.status(500).json({ ok: false, message: 'Internal server error while creating user' });
  }
});

app.get('/api/users', authenticateJWT, authorizeRoles('superuser', 'admin'), async (req, res) => {
    try {
        const users = await db('users').select('username', 'fullname', 'role', 'department');
        res.json({ ok: true, users });
    } catch (err) {
        console.error('Error fetching users:', err);
        res.status(500).json({ ok: false, message: 'Database error' });
    }
});

app.post('/api/users/update-role', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
    const { username, role } = req.body;
    if (!username || !role) {
        return res.status(400).json({ ok: false, message: 'Username and role are required' });
    }
    
    try {
        const result = await db('users').where('username', username).update({ role });
        
        if (result > 0) {
            res.json({ ok: true, message: 'Role updated successfully' });
        } else {
            res.status(404).json({ ok: false, message: 'User not found' });
        }
    } catch (err) {
        console.error('Error updating role:', err);
        res.status(500).json({ ok: false, message: 'Database error' });
    }
});
app.get('/api/qr/generate/:text', async (req, res) => {
  try {
    const text = req.params.text;
    const size = parseInt(req.query.size) || 300; // Allow size override
    const qrImage = await qrcode.toDataURL(text, { width: size, margin: 2 });
    // Convert base64 to binary
    const base64Data = qrImage.replace(/^data:image\/png;base64,/, "");
    const img = Buffer.from(base64Data, 'base64');
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': img.length,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
    });
    res.end(img);
  } catch (err) {
    console.error('QR API error:', err);
    res.status(500).send('Error generating QR');
  }
});

const STATIC_IP = process.env.STATIC_IP; // User preferred static IP (optional)

app.get('/api/qr/dynamic/asset/:id', async (req, res) => {
  try {
    const id = req.params.id;
    // Prefer the current host header for dynamic links, or fallback to STATIC_IP / detected IP
    const host = req.get('host') || STATIC_IP || `${getLocalIP()}:${process.env.PORT || 8080}`;
    
    // Generate URL-based QR code for compatibility with standard camera apps
    const urlText = `http://${host}/asset/${encodeURIComponent(id)}`;
    
    const size = parseInt(req.query.size) || 300;
    const qrImage = await qrcode.toDataURL(urlText, { width: size, margin: 2 });
    
    const base64Data = qrImage.replace(/^data:image\/png;base64,/, "");
    const img = Buffer.from(base64Data, 'base64');
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': img.length,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
    });
    res.end(img);
  } catch (err) {
    console.error('Dynamic QR API error:', err);
    res.status(500).send('Error generating dynamic QR');
  }
});

app.get('/api/qr/dynamic/inventory/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const host = req.get('host') || STATIC_IP || `${getLocalIP()}:${process.env.PORT || 8080}`;
    const urlText = `http://${host}/inventory/${encodeURIComponent(id)}`;
    const size = parseInt(req.query.size) || 300;
    const qrImage = await qrcode.toDataURL(urlText, { width: size, margin: 2 });
    const base64Data = qrImage.replace(/^data:image\/png;base64,/, "");
    const img = Buffer.from(base64Data, 'base64');
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': img.length,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
    });
    res.end(img);
  } catch (err) {
    console.error('Dynamic inventory QR API error:', err);
    res.status(500).send('Error generating dynamic inventory QR');
  }
});

app.get('/api/qr/dynamic/project/:id', async (req, res) => {
  try {
    const id = req.params.id;
    // Prefer the current host header for dynamic links
    const host = req.get('host') || STATIC_IP || `${getLocalIP()}:${process.env.PORT || 8080}`;
    
    // URL for project details (Public View)
    const urlText = `http://${host}/project/${encodeURIComponent(id)}`;
    
    const size = parseInt(req.query.size) || 300;
    const qrImage = await qrcode.toDataURL(urlText, { width: size, margin: 2 });
    
    const base64Data = qrImage.replace(/^data:image\/png;base64,/, "");
    const img = Buffer.from(base64Data, 'base64');
    res.writeHead(200, {
      'Content-Type': 'image/png',
      'Content-Length': img.length,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
    });
    res.end(img);
  } catch (err) {
    console.error('Dynamic Project QR API error:', err);
    res.status(500).send('Error generating dynamic Project QR');
  }
});

app.post('/api/assets', authenticateJWT, requirePermission('asset.create'), async (req, res) => {
  return sendLifecycleContained(
    res,
    409,
    'PHYSICAL_CREATION_VIA_RECEIPT_REQUIRED',
    'New Assets must be created through a Receipt Note (procurement) or Physical Intake (non-procurement).'
  );
  try {
    const asset = req.body;
    const hasEditPrice = hasPermission(req.user.role, 'asset.edit_price');
    const userDept = req.user.department;
    const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';

    // RBAC: Force department if not admin
    if (!isAdmin && userDept) {
        asset.department = userDept;
    }

    // RBAC: Clear price if not allowed to set it
    if (!hasEditPrice) {
        asset.asset_value = 0;
        asset.unitprice = 0;
    }
    
    // Basic Validation
    if (!asset.ItemName && !asset.itemname) {
      return res.status(400).json({ success: false, error: 'Item Name is required' });
    }
    const itemName = asset.ItemName || asset.itemname || '';

    if (!asset.Category && !asset.category) {
      return res.status(400).json({ success: false, error: 'Category is required' });
    }
    const category = asset.Category || asset.category || '';

    if (!asset.Type && !asset.type) {
      return res.status(400).json({ success: false, error: 'Type (Kind) is required' });
    }
    const type = asset.Type || asset.type || '';

    console.log('Adding new asset:', itemName);
    
    // Generate unique ID if not present
    let newId = asset.id || asset.ID || asset.Id;
    if (!newId) {
      newId = generateModernAssetId(asset.CurrentLocation || asset.currentlocation || '', type);
      console.log('Generated Modern ID:', newId);
    } else {
      // --- CROSS-TABLE EXISTENCE GUARD ---
      const existingAsset = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [newId.toLowerCase()]).first();
      if (existingAsset) {
        return res.status(400).json({ success: false, error: `Asset ID ${newId} already exists in full inventory.` });
      }
      const existingComp = await db('components').whereRaw('LOWER(id) = LOWER(?)', [newId.toLowerCase()]).first();
      if (existingComp) {
        return res.status(400).json({ success: false, error: `Asset ID ${newId} already exists as a No-QR component. Please promote it instead of creating a duplicate.` });
      }
    }

    // Generate Initial Client Label (Location-based)
    // Format: (Kind)-(Location)-(6DigitCode)
    const assetParts = newId.split('-');
    const assetKind = assetParts[0] || 'AST';
    const locCode = assetParts[1] || 'LOC';
    const sixDigitCode = assetParts[3] || '000000';
    const initialClientLabel = `${assetKind}-${locCode}-${sixDigitCode}`;

    // Generate QR Code if not present and NoQR is not true
    let qrCode = asset.QRCode || asset.qrcode;
    const noQR = asset.NoQR || asset.noqr;
    if (!qrCode && !noQR) {
      // Use STATIC_IP if configured, otherwise detected local IP
      const ip = STATIC_IP || getLocalIP();
      // Use configured PORT or default to 9090 (Test Server)
      const port = process.env.PORT || 9090;
      
      const urlText = `http://${ip}:${port}/asset/${encodeURIComponent(newId)}`;

      console.log(`Generating QR for Port ${port} with URL: ${urlText}`);
      qrCode = await qrcode.toDataURL(urlText, { width: 512 });
    }

    const normalizedCreateIsQtyTracked = asset.is_quantity_tracked !== undefined ? (asset.is_quantity_tracked ? 1 : 0) : 1;
    const normalizedCreateQtyUnit = normalizedCreateIsQtyTracked
      ? normalizeQtyUnit(asset.quantity_unit || asset.quantityUnit || asset.qty_unit || asset.qtyUnit || 'Nos')
      : null;
    const normalizedCreateQtyTotal = normalizedCreateIsQtyTracked
      ? Math.max(1, (parseQtyNumber(asset.quantity_total ?? asset.quantityTotal ?? asset.qty_total ?? asset.qtyTotal) ?? 1))
      : 0;
    const normalizedCreateQtyPrecision = normalizedCreateIsQtyTracked
      ? (parseQtyNumber(asset.quantity_precision ?? asset.quantityPrecision ?? asset.qty_precision ?? asset.qtyPrecision) ?? 0)
      : 0;

    const createDescription = String(asset.ItemDescription || asset.itemdescription || '').trim();
    if (!createDescription) {
      return res.status(400).json({
        error: 'Asset description is required. It is separate from Product description unless you port it.'
      });
    }

    await db('assets').insert(normalizeDBData({
      ID: newId,
      ItemName: itemName,
      ItemDescription: createDescription,
      Status: asset.Status || asset.status || 'In Store',
      Make: asset.Make || asset.make || '',
      Model: asset.Model || asset.model || '',
      SrNo: encryptionService.encryptDeterministic(asset.SrNo || asset.srno || ''),
      Type: type,
      Category: category,
      parent_folder: asset.itemFolder || '',
      folder_path: asset.folder_path || asset.folderPath || '',
      Icon: asset.Icon || asset.icon || '',
      isPlaceholder: 0,
      ParentId: asset.ParentId || asset.parentid || null,
      CurrentLocation: asset.CurrentLocation || asset.currentlocation || '',
      DispatchReceiveDt: asset.DispatchReceiveDt || asset.dispatchreceivedt || '',
      PurchaseDetails: asset.PurchaseDetails || asset.purchasedetails || '',
      Remarks: asset.Remarks || asset.remarks || '',
      LastUpdated: new Date().toISOString(),
      QRCode: qrCode || null,
      AssignedTo: asset.AssignedTo || asset.assignedto || '',
      client_label: initialClientLabel,
      NoQR: noQR ? 1 : 0,
      warranty_months: asset.warranty_months || 0,
      amc_months: asset.amc_months || 0,
      warranty_tracking: asset.warranty_tracking !== undefined ? (asset.warranty_tracking ? 1 : 0) : 0,
      asset_value: asset.asset_value || 0,
      Currency: asset.Currency || asset.currency || 'USD',
      PurchaseDate: asset.PurchaseDate || asset.purchasedate || '',
      conversion_unit: asset.conversion_unit || null,
      conversion_factor: asset.conversion_factor || null,
      conversion_mode: asset.conversion_mode || 'multiply',
      is_quantity_tracked: normalizedCreateIsQtyTracked,
      is_batch: asset.is_batch || 0,
      is_set: asset.is_set || 0,
      set_price_mode: asset.set_price_mode || 'SUM_OF_CHILDREN'
    }));

    await syncSerialIdentityFromPlaintext(
      'ASSET',
      newId,
      asset.SrNo || asset.srno || '',
      req.headers['x-user'] || req.user?.username || 'web',
      'MANUAL'
    );

    appendAudit({
      Action: 'CREATE',
      User: req.headers['x-user'] || 'web',
      AssetId: newId,
      Severity: 'INFO',
      Details: `Asset created: ${itemName} (${type})`
    });

    // Log to asset history
    await logAssetHistory(newId, 'CREATE', null, asset.Status || asset.status || 'In Store', req.headers['x-user'] || 'web', `Initial assignment to: ${asset.AssignedTo || asset.assignedto || 'None'}`);

    const qtyUnit = normalizedCreateQtyUnit
    const qtyTotal = normalizedCreateQtyTotal
    const qtyPrecision = normalizedCreateQtyPrecision
    const isQtyTracked = normalizedCreateIsQtyTracked;

    if (isQtyTracked && qtyUnit && qtyTotal !== null && qtyTotal > 0) {
      await db('assets')
        .where('id', newId)
        .update({
          quantity_root_id: newId,
          quantity_unit: qtyUnit,
          quantity_total: 0,
          quantity_available: 0,
          quantity_precision: qtyPrecision || 0,
          quantity_original: qtyTotal,
          lineage_status: 'ACTIVE',
          quantity_updated_at: new Date().toISOString(),
          is_quantity_tracked: 1
        });

      await applyQuantityEvent({
        rootId: newId,
        type: 'INIT',
        actor: getRequestActor(req),
        note: asset.quantity_note || asset.quantityNote || null,
        metadata: { source: 'asset_create' },
        lines: [
          { assetId: newId, unit: qtyUnit, deltaAvailable: qtyTotal, deltaTotal: qtyTotal, precision: qtyPrecision || 0 }
        ]
      })
    }

    // Save IT details to separate table if any exist
    if (asset.MACAddress || asset.macaddress || asset.IPAddress || asset.ipaddress || asset.NetworkType || asset.networktype || asset.PhysicalPort || asset.physicalport || asset.VLAN || asset.vlan || asset.SocketID || asset.socketid || asset.UserID || asset.userid) {
      await db('asset_it_details').insert(normalizeDBData({
        AssetID: newId,
        MACAddress: encryptionService.encrypt(asset.MACAddress || asset.macaddress || ''),
        IPAddress: encryptionService.encryptDeterministic(asset.IPAddress || asset.ipaddress || ''),
        NetworkType: asset.NetworkType || asset.networktype || '',
        PhysicalPort: asset.PhysicalPort || asset.physicalport || '',
        VLAN: asset.VLAN || asset.vlan || '',
        SocketID: encryptionService.encrypt(asset.SocketID || asset.socketid || ''),
        UserID: asset.UserID || asset.userid || ''
      })).onConflict('assetid').merge();
    }

    // Handle nested components (new child assets)
    if (Array.isArray(asset.components) && asset.components.length > 0) {
      for (const comp of asset.components) {
        const compId = generateModernAssetId(asset.CurrentLocation || asset.currentlocation || '');
        await db('components').insert(normalizeDBData({
          ID: compId,
          ParentId: newId, 
          ItemName: comp.ItemName || comp.itemname || '',
          Make: comp.Make || comp.make || '',
          Model: comp.Model || comp.model || '',
          SrNo: comp.SrNo || comp.srno || '',
          Status: comp.Status || comp.status || asset.Status || asset.status || 'In Store',
          Type: comp.Type || comp.type || 'Component',
          Category: comp.Category || comp.category || category || '',
          LastUpdated: new Date().toISOString(),
          NoQR: 1 
        }));
      }
    }

    // Handle linked existing assets
    if (Array.isArray(asset.linkedIds) && asset.linkedIds.length > 0) {
      for (const linkId of asset.linkedIds) {
        const existingAsset = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [linkId]).first();
        if (!existingAsset) continue;

        // Validation: Check if asset is already assigned to a parent
        const existingParentInAssets = existingAsset.parentid;
        const existingComp = await db('components').whereRaw('LOWER(id) = LOWER(?)', [linkId]).first();
        const existingParentInComps = existingComp ? existingComp.parentid : null;

        if ((existingParentInAssets && existingParentInAssets !== newId) || 
            (existingParentInComps && existingParentInComps !== newId)) {
          const actualParent = existingParentInAssets || existingParentInComps;
          return res.status(400).send(`Asset ${linkId} is already assigned to parent ${actualParent}. Remove it from its current parent first.`);
        }
        
        await db('assets').where('id', linkId).update({ parentid: newId });
      }
    }

    // 6. Link back to PO if applicable
    if (asset.linked_po_item_id) {
        try {
            await db('project_order_items')
              .where('id', asset.linked_po_item_id)
              .update({ assetid: newId, status: "Asset Created" });
            
            // Also update the asset record with PO linking info if not already set
            await db('assets')
              .where('id', newId)
              .update({
                linked_po_item_id: asset.linked_po_item_id,
                boughtagainstpo: asset.BoughtAgainstPO || null
              });
              
            console.log(`[PO Link] Linked Asset ${newId} to PO Item ${asset.linked_po_item_id}`);
        } catch (linkErr) {
            console.error('[PO Link] Failed to link back to PO item:', linkErr);
        }
    }

    appendAudit({ 
      Action: 'CREATE', 
      User: req.headers['x-user'] || 'web', 
      AssetId: newId, 
      Severity: 'INFO', 
      Details: `Asset created: ${itemName}` 
    });

    await invalidateAssetsCache();
    res.json({ success: true, ID: newId });
  } catch (err) {
    console.error('Failed to create asset:', err);
    res.status(500).send('Error creating asset: ' + err.message);
  }
});

app.post('/api/quantity/split', async (req, res) => {
  return res.status(410).json({
    success: false,
    error: 'POST /api/quantity/split is disabled. Use authenticated POST /api/break.',
    reasonCode: 'LEGACY_QUANTITY_SPLIT_DISABLED'
  });
});

// --- SET LOGIC ENDPOINTS ---

/**
 * Combine multiple standalone assets into a Set.
 * Can either use an existing asset as parent or create a brand new container asset.
 */
app.post('/api/assets/make-set', authenticateJWT, requirePermission('set.create'), async (req, res) => {
  return sendLifecycleContained(
    res,
    409,
    'LEGACY_SET_OPERATION_DISABLED',
    'Sets are assembled through Set Requirements and Allocation.'
  );
  let finalParentId = null; // Declare and initialize at the very top of the function
  try {
    let { parentAssetId, childAssetIds, setPriceMode, createNewParent, newParentName, headAssetId, parentQtyToSplit, childSplits } = req.body;
    const user = req.headers['x-user'] || 'web';

    finalParentId = parentAssetId; // Initial value

    console.log(`[LOGIC-ENGINE] Make Set. Parent: ${parentAssetId}, Children: ${childAssetIds?.length}`);

    await db.transaction(async (trx) => {
      // 1. DATA INHERITANCE
      const mainId = headAssetId || parentAssetId || (childAssetIds && childAssetIds[0]);
      if (!mainId) throw new Error('Could not determine head asset for inheritance.');

      let mainItemRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [mainId.toLowerCase()]).first();
      let mainItem = normalizeResult(mainItemRow);
      
      let category = mainItem?.Category || 'IT';
      let location = mainItem?.CurrentLocation || 'Mumbai';
      let status = mainItem?.Status || 'In Store';
      let projectId = null;

      const projLink = await trx('project_assets').whereRaw('LOWER(assetid) = LOWER(?)', [mainId.toLowerCase()]).first();
      if (projLink) projectId = projLink.projectid;

      // 2. PARENT LOGIC: Handle Batch Parent
      if (!createNewParent && parentAssetId) {
          const parentRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [parentAssetId.toLowerCase()]).first();
          const parent = normalizeResult(parentRow);
          
          if (parent && (parent.IsBatch || parent.IsQuantityTracked || (parent.QuantityTotal > 1))) {
              const qtyToSplit = parseFloat(parentQtyToSplit || 1);
              if (qtyToSplit > (parent.QuantityTotal || 0)) throw new Error(`Insufficient quantity in parent batch ${parent.ID}`);

              const segmentId = `${parent.ID}-${Date.now().toString().slice(-4)}`;
              await trx('assets').insert({
                  id: segmentId,
                  itemname: `${parent.ItemName} (Set Head)`,
                  category: parent.Category,
                  type: parent.Type,
                  status: projectId ? 'Project' : parent.Status,
                  currentlocation: parent.CurrentLocation,
                  quantity_total: qtyToSplit,
                  quantity_available: projectId ? 0 : qtyToSplit,
                  quantity_parent_id: parent.ID,
                  is_set: 1,
                  set_price_mode: 'SUM_OF_CHILDREN',
                  assignedto: projectId ? `Project: ${projectId}` : null,
                  lastupdated: new Date().toISOString()
              });

              // Update original
              const newTotal = (parent.QuantityTotal || 0) - qtyToSplit;
              await trx('assets').where('id', parent.ID).update({
                  quantity_total: newTotal,
                  quantity_available: Math.max(0, (parent.QuantityAvailable || parent.QuantityTotal || 0) - qtyToSplit),
                  status: newTotal <= 0 ? 'All Assigned' : parent.Status,
                  lastupdated: new Date().toISOString()
              });

              finalParentId = segmentId; // Update the scoped variable
              await logAssetHistory(parent.ID, 'BATCH_SEGMENTED', parent.QuantityTotal, newTotal, user, `Split ${qtyToSplit} to Set Head ${segmentId}`, trx);
          }
      }

      // 3. NEW CONTAINER LOGIC
      if (createNewParent) {
        const newId = generateModernAssetId(location, 'Set');
        finalParentId = newId; // Update the scoped variable

        await trx('assets').insert({
          id: newId,
          itemname: newParentName || 'New Set Bundle',
          status: projectId ? 'Project' : status,
          category: category,
          currentlocation: location,
          is_set: 1,
          noqr: 0, // Logic: Sets/Supersets are tracked assets
          set_price_mode: setPriceMode || 'SUM_OF_CHILDREN',
          assignedto: projectId ? `Project: ${projectId}` : null,
          lastupdated: new Date().toISOString()
        });
        
        await logAssetHistory(newId, 'MAKE_SET', null, 'CONTAINER_CREATED', user, `Created brand new set container.`, trx);
      } else if (finalParentId === parentAssetId) {
        // Standard promotion to SET if not a batch
        await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [parentAssetId.toLowerCase()]).update({
          is_set: 1,
          noqr: 0, // Logic: Promoted to set means it's a tracked asset
          status: projectId ? 'Project' : status,
          assignedto: projectId ? `Project: ${projectId}` : null,
          lastupdated: new Date().toISOString()
        });
        await logAssetHistory(parentAssetId, 'MAKE_SET', 'SINGLE', 'SET_PARENT', user, `Converted existing asset to a set parent.`, trx);
      }

      // --- LOGIC ENGINE: Ensure Parent is assigned to Project ---
      if (projectId && finalParentId) {
          await trx('project_assets').insert({
              projectid: projectId,
              assetid: finalParentId,
              assigneddate: new Date().toISOString(),
              type: 'Permanent'
          }).onConflict(['projectid', 'assetid']).merge();
      }

      // 4. CHILD LOGIC: Handle Child Splitting
      for (const childId of childAssetIds) {
        if (!finalParentId || childId.toLowerCase() === finalParentId.toLowerCase()) continue;

        let targetChildId = childId;
        const splitQty = childSplits ? parseFloat(childSplits[childId]) : null;

        if (splitQty) {
            const childItemRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [childId.toLowerCase()]).first();
            const childItem = normalizeResult(childItemRow);
            if (childItem && splitQty < (childItem.QuantityTotal || 0)) {
                const childSegmentId = `${childItem.ID}-S${Date.now().toString().slice(-3)}`;
                await trx('assets').insert({
                    id: childSegmentId,
                    itemname: childItem.ItemName,
                    category: childItem.Category,
                    type: childItem.Type,
                    status: projectId ? 'Project' : childItem.Status,
                    currentlocation: location,
                    quantity_total: splitQty,
                    quantity_available: projectId ? 0 : splitQty,
                    quantity_parent_id: childItem.ID,
                    parentid: finalParentId,
                    assignedto: projectId ? `Project: ${projectId}` : null,
                    lastupdated: new Date().toISOString()
                });
                const newChildTotal = (childItem.QuantityTotal || 0) - splitQty;
                await trx('assets').where('id', childItem.ID).update({
                    quantity_total: newChildTotal,
                    quantity_available: Math.max(0, (childItem.QuantityAvailable || childItem.QuantityTotal || 0) - splitQty),
                    status: newChildTotal <= 0 ? 'All Assigned' : childItem.Status,
                    lastupdated: new Date().toISOString()
                });
                targetChildId = childSegmentId;
            }
        }

        // --- PROMOTION LOGIC: Check both tables ---
        let assetRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [targetChildId.toLowerCase()]).first();
        let asset = normalizeResult(assetRow);

        if (!asset) {
            const compRow = await trx('components').whereRaw('LOWER(id) = LOWER(?)', [targetChildId.toLowerCase()]).first();
            if (compRow) {
                const comp = normalizeResult(compRow);
                const promoData = {
                    itemname: comp.ItemName || comp.itemname,
                    make: comp.Make || comp.make || '',
                    model: comp.Model || comp.model || '',
                    srno: comp.SrNo || comp.srno || '',
                    status: projectId ? 'Project' : status,
                    category: comp.Category || comp.category || category,
                    type: comp.Type || comp.type || 'Accessory',
                    is_set: 0,
                    parentid: finalParentId,
                    currentlocation: location,
                    assignedto: projectId ? `Project: ${projectId}` : null
                };
                await promoteToAsset(targetChildId, promoData, trx, user);
            }
        } else {
            // Standard asset update
            await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [targetChildId.toLowerCase()]).update({
                parentid: finalParentId,
                currentlocation: location,
                status: projectId ? 'Project' : status,
                assignedto: projectId ? `Project: ${projectId}` : null,
                lastupdated: new Date().toISOString()
            });
        }

        if (projectId) {
            await trx('project_assets').insert({ projectid: projectId, assetid: targetChildId, assigneddate: new Date().toISOString(), type: 'Permanent' }).onConflict(['projectid', 'assetid']).merge();
        }
        
        await logAssetHistory(targetChildId, 'JOIN_SET', null, finalParentId, user, `Linked to set ${finalParentId}. Project: ${projectId || 'None'}`, trx);
      }
    });

    await invalidateAssetsCache();
    res.json({ success: true, message: 'Logic Engine: Set balanced.', parentId: finalParentId });
  } catch (err) {
    console.error('[LOGIC-ENGINE] Make set error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});


/**
 * Break an item out of a Set.
 * If the item is a No-QR component, it is PROMOTED to a full Asset.
 */
app.post('/api/assets/break-set', authenticateJWT, requirePermission('set.archive'), async (req, res) => {
  try {
    const { childAssetId, newPrice, componentData } = req.body;
    const user = req.user?.username || req.headers['x-user'] || 'web';

    console.log(`[SET] Break set request. child: ${childAssetId}, newPrice: ${newPrice}`);

    let resultId = childAssetId;

    await db.transaction(async (trx) => {
      let category = 'IT'; 
      let parentData = null;

      // 1. CATEGORY & DATA INHERITANCE
      const parentId = (componentData && componentData.parentid) || null;
      if (parentId) {
        const parent = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [parentId.toLowerCase()]).first();
        if (parent) {
          parentData = parent;
          if (parent.category) category = parent.category;
        }
      }

      // 2. PROMOTION LOGIC: If we are breaking out a "No-QR" component
      if (componentData && (!childAssetId || childAssetId.startsWith('COMP-') || (componentData.noqr === 1) || (componentData.NoQR === 1))) {
        const loc = componentData.currentlocation || (parentData ? parentData.currentlocation : 'Mumbai');
        const type = componentData.type || 'Accessory';
        
        let newId = childAssetId;
        if (!childAssetId || childAssetId.startsWith('COMP-')) {
            newId = generateModernAssetId(loc, type);
        }
        
        resultId = newId;

        const promoData = {
          itemname: componentData.itemname || componentData.ItemName,
          make: componentData.make || componentData.Make || '',
          model: componentData.model || componentData.Model || '',
          srno: componentData.srno || componentData.SrNo || '',
          status: 'Under Inspection', 
          category: category, 
          type: type,
          asset_value: newPrice || 0,
          is_set: 0,
          parentid: parentId, 
          currentlocation: loc
        };

        await promoteToAsset(newId, promoData, trx, user);
      } else {
        // 3. STANDARD DETACH
        console.log(`[SET] Detaching asset ${childAssetId} from parent`);
        const updateData = { 
          parentid: null,
          lastupdated: new Date().toISOString()
        };
        if (newPrice !== undefined && newPrice !== null) {
          updateData.asset_value = newPrice;
        }
        await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [childAssetId.toLowerCase()]).update(updateData);
        await logAssetHistory(childAssetId, 'BREAK_SET', 'SET_MEMBER', 'STANDALONE', user, `Broken out from set. New Price: ${newPrice || 'Original'}`, trx);
      }
    });

    console.log(`[SET] Break set successful. resultId: ${resultId}`);
    await invalidateAssetsCache();
    res.json({ 
      success: true, 
      message: 'Item broken out and promoted successfully.',
      newAssetId: resultId
    });
  } catch (err) {
    console.error('[SET] Break set error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});






app.post('/api/quantity/issue', authenticateJWT, requirePermission('asset.break'), async (req, res) => {
  try {
    const actor = getRequestActor(req)
    const assetId = String(req.body?.assetId || req.body?.AssetId || '').trim()
    const amount = parseQtyNumber(req.body?.amount ?? req.body?.Amount)
    const note = req.body?.note || null
    const target = req.body?.target || null

    if (!assetId) return res.status(400).json({ success: false, error: 'assetId is required' })
    if (amount === null || amount <= 0) return res.status(400).json({ success: false, error: 'amount must be > 0' })

    const parent = await getQuantityAsset(assetId)
    if (!parent || !parent.quantity_root_id) return res.status(400).json({ success: false, error: 'Asset is not a quantity asset' })

    const rootId = parent.quantity_root_id
    const unit = normalizeQtyUnit(parent.quantity_unit)
    if (!unit) return res.status(400).json({ success: false, error: 'Asset is missing quantity unit' })
    const precision = parent.quantity_precision ?? null

    // Parse target to extract details if it's a project or employee
    let assignedTo = target || null
    let projectId = parent.ProjectID || null
    let targetId = null
    let targetType = 'string'
    let displayTarget = assignedTo

    if (assignedTo && assignedTo.startsWith('Project:')) {
      const match = assignedTo.match(/\(([^)]+)\)$/)
      if (match) {
        projectId = match[1]
        targetId = projectId
        targetType = 'project'
        assignedTo = assignedTo.replace(/Project:\s*/, '').replace(/\s*\([^)]+\)$/, '').trim()
        displayTarget = assignedTo
      }
    } else if (assignedTo && assignedTo.startsWith('Employee:')) {
      const match = assignedTo.match(/\(([^)]+)\)$/)
      if (match) {
        targetId = match[1]
        targetType = 'employee'
        assignedTo = assignedTo.replace(/Employee:\s*/, '').replace(/\s*\([^)]+\)$/, '').trim()
        displayTarget = assignedTo
      }
    }

    const newId = generateSplitAssetId(assetId)
    const existing = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [newId]).first();
    if (existing) return res.status(500).json({ success: false, error: 'Failed to generate unique child ID' })

    const ip = getLocalIP()
    const port = process.env.PORT || 9090
    const urlText = `http://${ip}:${port}/asset/${encodeURIComponent(newId)}`
    const qrCode = await qrcode.toDataURL(urlText, { width: 512 })

    const childId = await db.transaction(async (trx) => {
      const now = new Date().toISOString();
      
      const record = normalizeDBData({
        ID: newId,
        ItemName: `${parent.ItemName || 'Item'} (Issued)`,
        Status: 'Issued',
        Make: parent.Make || '',
        Model: parent.Model || '',
        SrNo: '', // SrNo
        Type: parent.Type || '',
        Category: parent.Category || '',
        Icon: parent.Icon || '',
        isPlaceholder: 0,
        ParentId: assetId,
        CurrentLocation: parent.CurrentLocation || '',
        DispatchReceiveDt: now, // DispatchReceiveDt
        PurchaseDetails: parent.PurchaseDetails || '',
        Remarks: note || '',
        LastUpdated: now,
        QRCode: qrCode,
        AssignedTo: assignedTo,
        NoQR: 0, // NoQR
        warranty_months: parent.warranty_months || 0,
        amc_months: parent.amc_months || 0,
        asset_value: 0, // asset_value
        Currency: parent.Currency || 'INR',
        PurchaseDate: parent.PurchaseDate || null,
        quantity_parent_id: assetId,
        quantity_root_id: rootId,
        quantity_unit: unit,
        quantity_total: amount, // child total
        quantity_available: amount, // child available
        quantity_precision: precision,
        quantity_updated_at: now
      });

      await trx('assets').insert(record);

      if (projectId) {
        await trx('project_assets').insert({
          projectid: projectId,
          assetid: newId,
          assigneddate: now,
          type: 'Permanent'
        });
      }

      await applyQuantityEvent({
        rootId,
        type: 'ISSUE',
        actor,
        note,
        metadata: { target: displayTarget, targetId, targetType, parentId: assetId, childId: newId },
        lines: [
          { assetId: assetId, unit, deltaAvailable: -amount, deltaTotal: -amount, precision },
          { assetId: newId, unit, deltaAvailable: amount, deltaTotal: amount, precision }
        ]
      }, trx);

      appendAudit({
        Action: 'QTY_ISSUE',
        User: actor,
        AssetId: assetId,
        Severity: 'INFO',
        Details: `Issued ${amount} ${unit} to ${newId}${displayTarget ? ` (${displayTarget})` : ''}`
      });

      return newId;
    });

    res.json({ success: true, childId })
  } catch (err) {
    console.error('Quantity issue failed:', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

app.post('/api/quantity/consume', authenticateJWT, requirePermission('asset.break'), async (req, res) => {
  try {
    const actor = getRequestActor(req)
    const assetId = String(req.body?.assetId || req.body?.AssetId || '').trim()
    const amount = parseQtyNumber(req.body?.amount ?? req.body?.Amount)
    const note = req.body?.note || null

    if (!assetId) return res.status(400).json({ success: false, error: 'assetId is required' })
    if (amount === null || amount <= 0) return res.status(400).json({ success: false, error: 'amount must be > 0' })

    const parent = await getQuantityAsset(assetId)
    if (!parent || !parent.quantity_root_id) return res.status(400).json({ success: false, error: 'Asset is not a quantity asset' })

    const rootId = parent.quantity_root_id
    const unit = normalizeQtyUnit(parent.quantity_unit)
    if (!unit) return res.status(400).json({ success: false, error: 'Asset is missing quantity unit' })
    const precision = parent.quantity_precision ?? null

    const newId = generateSplitAssetId(assetId)
    const existing = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [newId]).first();
    if (existing) return res.status(500).json({ success: false, error: 'Failed to generate unique child ID' })

    const ip = getLocalIP()
    const port = process.env.PORT || 9090
    const urlText = `http://${ip}:${port}/asset/${encodeURIComponent(newId)}`
    const qrCode = await qrcode.toDataURL(urlText, { width: 512 })

    const childId = await db.transaction(async (trx) => {
      const now = new Date().toISOString();
      
      const record = normalizeDBData({
        ID: newId,
        ItemName: `${parent.ItemName || 'Item'} (Consumed)`,
        Status: lifecycleModel.OPERATIONAL_STATUS.CONSUMED,
        Make: parent.Make || '',
        Model: parent.Model || '',
        SrNo: '', // SrNo
        Type: parent.Type || '',
        Category: parent.Category || '',
        Icon: parent.Icon || '',
        isPlaceholder: 0,
        ParentId: assetId,
        CurrentLocation: parent.CurrentLocation || '',
        DispatchReceiveDt: now, // DispatchReceiveDt
        PurchaseDetails: parent.PurchaseDetails || '',
        Remarks: note || '',
        LastUpdated: now,
        QRCode: qrCode,
        AssignedTo: null, // AssignedTo
        NoQR: 0, // NoQR
        warranty_months: parent.warranty_months || 0,
        amc_months: parent.amc_months || 0,
        asset_value: 0, // asset_value
        Currency: parent.Currency || 'INR',
        PurchaseDate: parent.PurchaseDate || null,
        quantity_parent_id: assetId,
        quantity_root_id: rootId,
        quantity_unit: unit,
        quantity_total: amount, // child total
        quantity_available: 0, // child available (consumed is gone)
        quantity_precision: precision,
        quantity_updated_at: now
      });

      await trx('assets').insert(record);

      if (parent.ProjectID) {
        await trx('project_assets').insert({
          projectid: parent.ProjectID,
          assetid: newId,
          assigneddate: now,
          type: 'Permanent'
        });
      }

      await applyQuantityEvent({
        rootId,
        type: 'CONSUME',
        actor,
        note,
        metadata: { parentId: assetId, childId: newId },
        lines: [
          { assetId: assetId, unit, deltaAvailable: -amount, deltaTotal: -amount, precision },
          { assetId: newId, unit, deltaAvailable: 0, deltaTotal: amount, precision } // Child gets the total, but 0 available
        ]
      }, trx);

      appendAudit({
        Action: 'QTY_CONSUME',
        User: actor,
        AssetId: assetId,
        Severity: 'INFO',
        Details: `Consumed ${amount} ${unit} to ${newId}`
      });

      return newId;
    });

    res.json({ success: true, childId })
  } catch (err) {
    console.error('Quantity consume failed:', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

app.post('/api/quantity/adjust', authenticateJWT, requirePermission('inventory.adjust'), async (req, res) => {
  try {
    const deltaAvailable = parseQtyNumber(req.body?.deltaAvailable ?? req.body?.delta_available)
    const deltaTotal = parseQtyNumber(req.body?.deltaTotal ?? req.body?.delta_total) ?? 0
    const overrideReason = manualOverride.requireOverride(req, {
      summary: 'Typed quantity adjusts are superuser-only. Everyone else uses Receipt Note, Physical Intake, DC, Break, or Consume.',
      changes: [`Available ${deltaAvailable >= 0 ? '+' : ''}${deltaAvailable}; total ${deltaTotal >= 0 ? '+' : ''}${deltaTotal}`]
    });

    const actor = getRequestActor(req)
    const assetId = String(req.body?.assetId || req.body?.AssetId || '').trim()
    const note = req.body?.note || `Manual override: ${overrideReason}`

    if (!assetId) return res.status(400).json({ success: false, error: 'assetId is required' })
    if (deltaAvailable === null || deltaAvailable === 0) return res.status(400).json({ success: false, error: 'deltaAvailable must be non-zero' })

    const asset = await getQuantityAsset(assetId)
    if (!asset || !asset.quantity_root_id) return res.status(400).json({ success: false, error: 'Asset is not a quantity asset' })

    const unit = normalizeQtyUnit(asset.quantity_unit)
    if (!unit) return res.status(400).json({ success: false, error: 'Asset is missing quantity unit' })

    await applyQuantityEvent({
      rootId: asset.quantity_root_id,
      type: 'ADJUST',
      actor,
      note,
      metadata: { superuser: actor, override_reason: overrideReason },
      lines: [{ assetId, unit, deltaAvailable, deltaTotal, precision: asset.quantity_precision ?? null }]
    })

    appendAudit({
      Action: 'QTY_ADJUST',
      User: actor,
      AssetId: assetId,
      Severity: 'WARN',
      Details: `Adjusted ${deltaAvailable} ${unit}${deltaTotal ? ` (total ${deltaTotal})` : ''} — ${overrideReason}`
    })

    res.json({ success: true })
  } catch (err) {
    if (manualOverride.isOverrideError(err)) return manualOverride.sendOverrideError(res, err);
    console.error('Quantity adjust failed:', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

app.get('/api/quantity/events/:rootId', async (req, res) => {
  try {
    const rootId = String(req.params.rootId || '').trim()
    if (!rootId) return res.status(400).json({ success: false, error: 'rootId is required' })

    let events = await db('quantity_events')
      .whereRaw('LOWER(root_id) = LOWER(?)', [rootId])
      .orderBy('id', 'asc')
      .limit(2000);
      
    let lines = await db('quantity_event_lines')
      .whereIn('event_id', db('quantity_events').select('id').whereRaw('LOWER(root_id) = LOWER(?)', [rootId]))
      .orderBy('event_id', 'asc');
      
    events = normalizeResult(events);
    lines = normalizeResult(lines);

    const linesByEvent = new Map()
    for (const l of lines) {
      const eventId = l.event_id || l.EventId;
      const arr = linesByEvent.get(eventId) || []
      arr.push(l)
      linesByEvent.set(eventId, arr)
    }

    res.json({
      success: true,
      rootId,
      events: events.map((e) => ({
        ...e,
        metadata: e.metadata_json ? (typeof e.metadata_json === 'string' ? JSON.parse(e.metadata_json) : e.metadata_json) : (e.metadata || null),
        lines: linesByEvent.get(e.id || e.ID) || []
      }))
    })
  } catch (err) {
    console.error('Quantity events fetch failed:', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

app.get('/api/quantity/replay/:rootId', async (req, res) => {
  try {
    const rootId = String(req.params.rootId || '').trim()
    if (!rootId) return res.status(400).json({ success: false, error: 'rootId is required' })

    const rows = await db('quantity_event_lines')
      .select('asset_id', 'unit')
      .sum('delta_available as delta_available_sum')
      .sum('delta_total as delta_total_sum')
      .whereIn('event_id', db('quantity_events').select('id').whereRaw('LOWER(root_id) = LOWER(?)', [rootId]))
      .groupBy('asset_id', 'unit');

    const balances = rows.map((r) => ({
      assetId: r.asset_id || r.assetid,
      unit: r.unit,
      availableFromEvents: Number(r.delta_available_sum || 0),
      totalFromEvents: Number(r.delta_total_sum || 0)
    }))

    res.json({ success: true, rootId, balances })
  } catch (err) {
    console.error('Quantity replay failed:', err)
    res.status(500).json({ success: false, error: err.message })
  }
})

app.post('/api/assets/bulk', authenticateJWT, requirePermission('asset.create'), async (req, res) => {
  return sendLifecycleContained(
    res,
    409,
    'PHYSICAL_CREATION_VIA_RECEIPT_REQUIRED',
    'New Assets must be created through a Receipt Note (procurement) or Physical Intake (non-procurement).'
  );
  try {
    const assets = req.body;
    if (!Array.isArray(assets)) {
      console.error('Bulk upload: Expected an array, got:', typeof assets);
      return res.status(400).send('Expected an array of assets');
    }

    // Basic Validation
    const errors = [];
    assets.forEach((asset, idx) => {
      const rowNum = idx + 2; // Assuming header is row 1
      
      if (!asset.ItemName || asset.ItemName.trim() === '') {
        errors.push(`Row ${rowNum}: Item Name is required`);
      }
      if (!asset.Category && !asset.Module) {
        errors.push(`Row ${rowNum}: Category/Module is required`);
      }

      // Numeric validations
      // Allow "Yes"/"No" for AMC/Warranty columns which might be mapped to months or boolean flags
      if (asset.warranty_months && isNaN(parseInt(asset.warranty_months)) && !['yes', 'no'].includes(asset.warranty_months.toString().toLowerCase())) {
        errors.push(`Row ${rowNum}: Warranty Months must be a number or Yes/No`);
      }
      if (asset.amc_months && isNaN(parseInt(asset.amc_months)) && !['yes', 'no'].includes(asset.amc_months.toString().toLowerCase())) {
        errors.push(`Row ${rowNum}: AMC Months must be a number or Yes/No`);
      }
      if (asset.asset_value && isNaN(parseFloat(asset.asset_value))) {
        errors.push(`Row ${rowNum}: Asset Value must be a number`);
      }

      // ID sanity check
      const id = asset.ID || asset.Id;
      if (id && /[^a-zA-Z0-9-]/.test(id)) {
        errors.push(`Row ${rowNum}: Asset ID contains invalid characters (only alphanumeric and hyphens allowed)`);
      }
    });

    if (errors.length > 0) {
      return res.status(400).json({ success: false, errors: errors.slice(0, 10), totalErrors: errors.length });
    }

    console.log(`Bulk adding ${assets.length} assets...`);
    if (assets.length > 0) {
      console.log('Sample asset:', JSON.stringify(assets[0], null, 2));
    }
    const username = req.headers['x-user'] || 'web';
    const timestamp = new Date().toISOString();
    const results = [];
    const ip = getLocalIP();
    const port = process.env.PORT || 8080;

    // Helper to parse AMC/Warranty boolean-ish values
    const parseMonths = (val) => {
        if (!val) return 0;
        const s = val.toString().trim().toLowerCase();
        if (s === 'yes') return 12; // Default to 1 year if just "Yes"
        if (s === 'no') return 0;
        return parseInt(val) || 0;
    };

    const parseBool = (val) => {
        if (!val) return 0;
        const s = val.toString().trim().toLowerCase();
        return (s === 'yes' || s === 'true' || s === '1') ? 1 : 0;
    };

    // Fetch current kinds and folders for dynamic mapping
    const [allKinds, allFolders] = await Promise.all([
        db('asset_kinds').select('name', 'module', 'icon', 'parentname'),
        db('asset_folders').select('id', 'name', 'module', 'parentid')
    ]);

    const kindModuleMap = {};
    const kindIconMap = {};
    const folderModuleMap = {};

    allKinds.forEach(k => {
        kindModuleMap[k.name.toLowerCase()] = k.module;
        kindIconMap[k.name.toLowerCase()] = k.icon;
    });
    allFolders.forEach(f => {
        folderModuleMap[f.name.toLowerCase()] = f.module;
    });

    // Pre-generate IDs and QR codes to keep the transaction fast and handle async qrcode
    const processedAssets = await Promise.all(assets.map(async (asset) => {
      // --- Dynamic Translation Layer ---
      let finalType = asset.Type || asset.Category || ''; // Use Category as fallback for Type
      let providedCategory = asset.Category || asset.Module || ''; 

      // 1. Smart Type Guessing if missing or generic
      if (finalType.toUpperCase() === 'AST' || !finalType) {
          const name = (asset.ItemName || '').toLowerCase();
          if (name.includes('monitor') || name.includes('lcd') || name.includes('display')) finalType = 'Monitor';
          else if (name.includes('laptop')) finalType = 'Laptop';
          else if (name.includes('desktop') || name.includes('workstation')) finalType = 'Desktop';
          else if (name.includes('server')) finalType = 'Server';
          else if (name.includes('router')) finalType = 'Router';
          else if (name.includes('switch')) finalType = 'Switch';
          else if (name.includes('cable')) finalType = 'Video Cables';
          else if (name.includes('camera')) finalType = 'Camera';
          else if (name.includes('lens')) finalType = 'Cinema Lens';
          else if (name.includes('access point') || name.includes('wireless ap')) finalType = 'Access Points';
          else if (name.includes('firewall') || name.includes('sophos') || name.includes('fortinet')) finalType = 'Firewall';
          else if (name.includes('keyboard')) finalType = 'Keyboard';
          else if (name.includes('mouse')) finalType = 'Mouse';
          else finalType = 'General Asset';
      }

      // 2. Dynamic Category/Module Resolution
      // If the providedCategory is a known Module (IT, Service, etc.), use it.
      // Otherwise, look up which module the finalType belongs to.
      let finalModule = 'IT'; // Default
      const normalizedProvided = providedCategory.toUpperCase();
      if (['IT', 'IN-HOUSE', 'SERVICE', 'LOGISTICS', 'OPERATIONS'].includes(normalizedProvided)) {
          finalModule = normalizedProvided === 'SERVICE' ? 'IN-HOUSE' : normalizedProvided;
      } else {
          finalModule = kindModuleMap[finalType.toLowerCase()] || folderModuleMap[finalType.toLowerCase()] || 'IT';
      }

      // 3. Automated Sub-category creation (Kind/Brand) - STRICT HIERARCHY
      let kindToCreate = null;
      let recordType = finalType;

      // Find if the parent category (finalType) exists in DB (case-insensitive)
      const existingParent = allKinds.find(k => k.name.toLowerCase() === finalType.toLowerCase()) ||
                             allFolders.find(f => f.name.toLowerCase() === finalType.toLowerCase());

      if (!existingParent) {
          // STRICT POLICY: No category, no upload. 
          throw new Error(`[BULK] Category "${finalType}" not found in system. Row skipped to protect data integrity.`);
      }

      // --- HIERARCHY SANCTITY CHECK (SYSTEM ALWAYS WINS) ---
      // We treat the Excel Folder as a "Suggestion" but the Database as the "Law".
      const providedFolder = (asset.itemFolder || asset.Folder || '').trim();
      const actualParentName = (existingParent.parentname || existingParent.ParentName || '').trim();

      let definitiveFolder = actualParentName || baseParent || '';
      
      if (providedFolder && actualParentName && providedFolder.toLowerCase() !== actualParentName.toLowerCase()) {
          // Mismatch detected! 
          // Instead of blocking, we auto-correct to the system's parent to ensure data integrity.
          console.log(`[BULK] Auto-Correcting hierarchy: Category "${finalType}" belongs to "${actualParentName}", ignoring Excel suggestion "${providedFolder}".`);
      }
      // -----------------------------------------------------

      if (asset.Make && existingParent) {
          // Rule: Only create sub-category (Brand) if the parent exists.
          const parentName = existingParent.name || existingParent.id;
          kindToCreate = {
              name: asset.Make,
              parentname: parentName,
              module: finalModule,
              icon: existingParent.icon || '📦'
          };
          recordType = asset.Make;
      }

      // 4. Ensure Parent Hierarchy is consistent
      // The definitiveFolder was already calculated during the Sanctity Check above.

      let baseKindToEnsure = null;
      if (baseParent) {
          baseKindToEnsure = {
              name: finalType,
              parentname: baseParent,
              module: finalModule,
              icon: kindIconMap[finalType.toLowerCase()] || '📦'
          };
      }
      // ---------------------------

      let newId = asset.ID || asset.Id;
      if (!newId) {
        // Use the base Kind (finalType) for ID prefix generation (e.g. MON, SRV)
        newId = generateModernAssetId(asset.CurrentLocation || asset.Location || '', finalType);
      }

      let qrCode = asset.QRCode;
      if (!qrCode && !asset.NoQR) {
        try {
          const urlText = `http://${ip}:${port}/asset/${encodeURIComponent(newId)}`;
          qrCode = await qrcode.toDataURL(urlText, { width: 512 });
        } catch (qrErr) {
          console.error('QR Generation failed for', newId, qrErr);
          qrCode = '';
        }
      }

      return { 
          ...asset, 
          ID: newId, 
          QRCode: qrCode || null, 
          finalType: recordType, 
          finalModule, 
          kindToCreate, 
          baseKindToEnsure,
          resolvedFolder: definitiveFolder
      };
    }));

    // --- NEW: Group Name Resolution Logic ---
    // Create a map of GroupName -> Resolved Asset ID (from this batch)
    const groupResolutionMap = {};
    processedAssets.forEach(a => {
        // If this asset defines a Group Name, it is potentially the parent of that group
        if (a.ParentGroup && !a.ParentId) {
            const gName = a.ParentGroup.toLowerCase();
            // The first asset in the batch with this group name becomes the parent
            if (!groupResolutionMap[gName]) {
                groupResolutionMap[gName] = a.ID;
            }
        }
    });

    // Resolve Parent IDs for children
    for (const a of processedAssets) {
        // If this asset points to a Group Name, and we haven't already set a hard ParentId
        if (a.ParentGroup && !a.ParentId) {
            const gName = a.ParentGroup.toLowerCase();
            const resolvedId = groupResolutionMap[gName];
            
            if (resolvedId && resolvedId !== a.ID) {
                // Link to the parent found in the same Excel file
                a.ParentId = resolvedId;
            } else if (!resolvedId) {
                // If not found in batch, check if the Group Name is actually a real Asset ID already in DB
                const existingParent = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [gName]).first();
                if (existingParent) {
                    a.ParentId = existingParent.id || existingParent.ID;
                }
            }
        }
    }
    // ----------------------------------------

    // Check for duplicate IDs in the batch
    const idSet = new Set();
    const batchDuplicates = new Set();
    processedAssets.forEach(a => {
      if (idSet.has(a.ID)) {
        batchDuplicates.add(a.ID);
      }
      idSet.add(a.ID);
    });

    if (batchDuplicates.size > 0) {
      return res.status(400).json({ 
        success: false, 
        error: `Duplicate IDs found in batch: ${Array.from(batchDuplicates).join(', ')}` 
      });
    }

    // Check if any IDs already exist in database
    const batchIds = processedAssets.map(a => a.ID);
    const existingIds = await db('assets').whereIn('id', batchIds).select('id');
    
    if (existingIds.length > 0) {
        const found = existingIds.map(e => e.id || e.ID);
        return res.status(400).json({ 
          success: false, 
          error: `Some Asset IDs already exist in database: ${found.slice(0, 5).join(', ')}${found.length > 5 ? '...' : ''}` 
        });
    }

    // DB Operations
    await db.transaction(async (trx) => {
        for (const asset of processedAssets) {
            // Ensure Parent Folder (Hardware/Networking/etc.) exists if it's one of our standard roots
            if (asset.baseKindToEnsure && asset.baseKindToEnsure.parentname) {
                const parentName = asset.baseKindToEnsure.parentname;
                // Only auto-create if it's one of our standard top-level IT categories
                if (['Hardware', 'Networking', 'Media & Others'].includes(parentName)) {
                    const folderExists = await trx('asset_folders').where('id', parentName).first();
                    if (!folderExists) {
                        const itRoot = await trx('asset_folders').where('name', 'IT Assets').first();
                        const parentId = itRoot ? itRoot.id : 'IT_ROOT';
                        const iconMap = { 'Hardware': '💻', 'Networking': '🌐', 'Media & Others': '📁' };
                        await trx('asset_folders').insert({
                            id: parentName,
                            name: parentName,
                            parentid: parentId,
                            module: asset.baseKindToEnsure.module || 'IT',
                            icon: iconMap[parentName] || '📁',
                            timestamp: new Date().toISOString()
                        });
                    }
                }
            }

            // Ensure Base Kind exists and is correctly parented
            if (asset.baseKindToEnsure) {
                const exists = await trx('asset_kinds').where('name', asset.baseKindToEnsure.name).first();
                if (!exists) {
                    await trx('asset_kinds').insert({
                        name: asset.baseKindToEnsure.name,
                        module: asset.baseKindToEnsure.module,
                        parentname: asset.baseKindToEnsure.parentname,
                        icon: asset.baseKindToEnsure.icon,
                        lastupdated: new Date().toISOString()
                    });
                } else if (exists.parentname === 'IT Assets' || !exists.parentname) {
                    // Fix old generic parenting to follow the Hardware/Networking/Media structure
                    await trx('asset_kinds').where('name', asset.baseKindToEnsure.name).update({
                        parentname: asset.baseKindToEnsure.parentname,
                        lastupdated: new Date().toISOString()
                    });
                }
            }

            // Ensure Dynamic Kind (Brand) exists
            if (asset.kindToCreate) {
                console.log(`[BULK] Ensuring Dynamic Kind: ${asset.kindToCreate.name} under parent ${asset.kindToCreate.parentname}`);
                // Fix: Check for existence by BOTH name AND parentname to avoid cross-category bundling
                const exists = await trx('asset_kinds')
                    .where('name', asset.kindToCreate.name)
                    .andWhere('parentname', asset.kindToCreate.parentname)
                    .first();
                    
                if (!exists) {
                    console.log(`[BULK] Creating NEW category: ${asset.kindToCreate.name} under ${asset.kindToCreate.parentname}`);
                    const parentRow = await trx('asset_folders').whereRaw('LOWER(name) = LOWER(?)', [asset.kindToCreate.parentname]).first()
                        || await trx('asset_kinds').whereRaw('LOWER(name) = LOWER(?)', [asset.kindToCreate.parentname]).where(whereKindNotDeleted).first();
                    await trx('asset_kinds').insert({
                        id: newAssetKindId(),
                        name: asset.kindToCreate.name,
                        module: asset.kindToCreate.module,
                        parentname: asset.kindToCreate.parentname,
                        parent_id: parentRow ? parentRow.id : null,
                        icon: asset.kindToCreate.icon,
                        lastupdated: new Date().toISOString()
                    });
                } else {
                    console.log(`[BULK] Category ${asset.kindToCreate.name} already exists under ${asset.kindToCreate.parentname}.`);
                    await trx('asset_kinds')
                        .where('name', asset.kindToCreate.name)
                        .andWhere('parentname', asset.kindToCreate.parentname)
                        .update({
                            lastupdated: new Date().toISOString(),
                            is_deleted: 0 
                        });
                }
            }

            // Invalidate Cache after changes
            await invalidateAssetKindsCache();

            // 2. Resolve Category (Brand or Base Kind)
            // If brandCategory is provided and not empty, it becomes the asset's "Type"
            const finalAssetType = asset.itemBrandCategory || asset.itemKind;

            // Prepare Record
            const record = {
                id: asset.ID,
                itemname: asset.ItemName || '',
                itemdescription: asset.ItemDescription || '',
                status: asset.Status || 'In Store',
                make: asset.Make || '',
                model: asset.Model || '',
                srno: encryptionService.encryptDeterministic(asset.SrNo || asset.SerialNo || ''),
                serialno: encryptionService.encryptDeterministic(asset.SerialNo || asset.SrNo || ''),
                type: finalAssetType,
                category: asset.finalModule,
                icon: asset.Icon || '📦',
                isplaceholder: parseBool(asset.IsPlaceholder),
                parentid: asset.ParentId || null,
                currentlocation: asset.CurrentLocation || asset.Location || '',
                previouslocation: asset.PreviousLocation || '',
                purchasedetails: asset.PurchaseDetails || '',
                remarks: asset.Remarks || '',
                purpose: asset.Purpose || '',
                purchasedate: normalizeDate(asset.PurchaseDate),
                lastupdated: timestamp,
                qrcode: asset.QRCode,
                assignedto: asset.AssignedTo || '',
                currency: asset.Currency || 'INR',
                asset_value: parseFloat(asset.asset_value) || 0,
                weight: asset.Weight || '',
                hsn_code: asset.itemHsnCode || '',
                warranty_months: parseMonths(asset.warranty_months),
                amc_months: parseMonths(asset.amc_months),
                department: asset.Department || '',
                parent_folder: asset.resolvedFolder || ''
            };

            const bulkPath = String(asset.folder_path || asset.folderPath || '').trim();
            if (bulkPath) {
              record.folder_path = bulkPath;
              folderPathClassify.applyClassificationToRecord(
                record,
                folderPathClassify.classifyFolderPath(bulkPath, allFolders, allKinds)
              );
            } else if (folderPathClassify.isLoginModuleName(record.category)) {
              record.category = '';
            }

            // Insert Main
            await trx('assets').insert(record);

            // Insert IT Details if applicable
            if (asset.MACAddress || asset.IPAddress || asset.NetworkType || asset.PhysicalPort || asset.VLAN || asset.SocketID || asset.UserID) {
                await trx('asset_it_details').insert({
                    assetid: asset.ID,
                    macaddress: encryptionService.encrypt(asset.MACAddress || ''),
                    ipaddress: encryptionService.encryptDeterministic(asset.IPAddress || ''),
                    networktype: asset.NetworkType || '',
                    physicalport: asset.PhysicalPort || '',
                    vlan: asset.VLAN || '',
                    socketid: encryptionService.encrypt(asset.SocketID || ''),
                    userid: asset.UserID || ''
                }).onConflict('assetid').merge();
            }
            results.push(asset.ID);
        }
    });

    appendAudit({ 
      Action: 'BULK_CREATE', 
      User: username, 
      AssetId: 'MULTIPLE', 
      Severity: 'INFO', 
      Details: `Bulk created ${assets.length} assets` 
    });

    await invalidateAssetsCache();
    res.json({ success: true, count: assets.length, ids: results });
  } catch (err) {
    console.error('Failed to bulk create assets:', err);
    res.status(500).send('Error in bulk creation: ' + err.message);
  }
});

// --- External Integration API (for Zoho, Odoo, etc.) ---

/**
 * @api {get} /api/external/projects List Projects
 * @apiHeader {String} x-api-key API Key
 */
app.get('/api/external/projects', checkApiKey, async (req, res) => {
    try {
        const projects = await db('projects')
            .select('id as ID', 'projectname as Name', 'clientname as ClientName', 'location as Location', 'currency as Currency', 'description as Description', 'status as Status', 'startdate as StartDate', 'enddate as EndDate', 'owneremail as OwnerEmail', 'coordinatoremail as CoordinatorEmail', 'timestamp as Timestamp')
            .where(function() {
                this.where('is_deleted', 0).orWhereNull('is_deleted');
            })
            .orderBy('timestamp', 'desc');
        res.json({ success: true, count: projects.length, data: projects });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * @api {post} /api/external/projects Create Project
 * @apiHeader {String} x-api-key API Key
 */
app.post('/api/external/projects', checkApiKey, async (req, res) => {
    try {
        const { name, client, location, currency, description, status, startDate, endDate, ownerEmail, coordinatorEmail } = req.body;
        
        if (!name || !client) {
            return res.status(400).json({ success: false, error: 'Project name and client name are required' });
        }

        const id = generateProjectId(location || 'MUMBAI');
        
        const ip = getLocalIP();
        const port = process.env.PORT || 9090;
        
        const baseUrl = `http://${ip}:${port}`;
        const projectUrl = `${baseUrl}/#projects-view?id=${id}`;
        
        const qrPayload = generateProjectQRPayload({
            ID: id,
            Name: name,
            Client: client,
            Status: status,
            Location: location,
            Description: description,
            StartDate: startDate,
            EndDate: endDate,
            OwnerEmail: ownerEmail,
            CoordinatorEmail: coordinatorEmail,
            URL: projectUrl
        }, ip, port);
        
        const qrCode = await qrcode.toDataURL(JSON.stringify(qrPayload), { width: 512 });

        await db('projects').insert(normalizeDBData({
            ID: id, 
            ProjectName: name, 
            ClientName: client, 
            Location: location || 'MUMBAI', 
            Currency: currency || 'INR', 
            Description: description || '', 
            Status: status || 'Planning', 
            StartDate: startDate || '', 
            EndDate: endDate || '', 
            CreatedBy: 'External API', 
            OwnerEmail: ownerEmail || '',
            CoordinatorEmail: coordinatorEmail || '',
            Timestamp: new Date().toISOString(),
            QRCode: qrCode
        }));

        appendAudit({ 
            Action: 'EXTERNAL_CREATE_PROJECT', 
            User: 'External API', 
            AssetId: id, 
            Severity: 'INFO', 
            Details: `Project created via external API: ${name}` 
        });

        res.json({ success: true, id, qrCode });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * @api {get} /api/external/assets List Assets
 * @apiHeader {String} x-api-key API Key
 */
app.get('/api/external/assets', checkApiKey, async (req, res) => {
    try {
        const assets = await db('assets')
            .select('id as ID', 'itemname as ItemName', 'status as Status', 'make as Make', 'model as Model', 'type as Type', 'category as Category', 'currentlocation as CurrentLocation', 'assignedto as AssignedTo', 'lastupdated as LastUpdated')
            .where(function() {
                this.where('is_deleted', 0).orWhereNull('is_deleted');
            })
            .orderBy('lastupdated', 'desc');
        res.json({ success: true, count: assets.length, data: assets });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * @api {get} /api/external/stats Summary Stats
 * @apiHeader {String} x-api-key API Key
 */
app.get('/api/external/stats', checkApiKey, async (req, res) => {
    try {
        const stats = {
            totalAssets: (await db('assets').where(function() { this.where('is_deleted', 0).orWhereNull('is_deleted'); }).count('* as count'))[0].count,
            totalProjects: (await db('projects').where(function() { this.where('is_deleted', 0).orWhereNull('is_deleted'); }).count('* as count'))[0].count,
            activeProjects: (await db('projects').whereRaw('LOWER(status) = LOWER(?)', ['active']).andWhere(function() { this.where('is_deleted', 0).orWhereNull('is_deleted'); }).count('* as count'))[0].count,
            assetsInUse: (await db('assets').whereRaw('LOWER(status) = LOWER(?)', ['in use']).andWhere(function() { this.where('is_deleted', 0).orWhereNull('is_deleted'); }).count('* as count'))[0].count
        };
        res.json({ success: true, data: stats });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// --- Project Management Endpoints ---

app.get('/api/projects', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { projectId } = req.query;
        let query = db('projects')
            .select('id as ID', 'projectname as Name', 'clientname as ClientName', 'location as Location', 'currency as Currency', 'description as Description', 'status as Status', 'startdate as StartDate', 'enddate as EndDate', 
                   'owneremail as OwnerEmail', 'coordinatoremail as CoordinatorEmail', 'timestamp as Timestamp', 'qrcode as QRCode',
                   'consigneename as ConsigneeName', 'consigneeaddress as ConsigneeAddress', 'consigneegstin as ConsigneeGSTIN', 'consigneestate as ConsigneeState', 'consigneestatecode as ConsigneeStateCode',
                   'buyername as BuyerName', 'buyeraddress as BuyerAddress', 'buyergstin as BuyerGSTIN', 'buyerstate as BuyerState', 'buyerstatecode as BuyerStateCode');

        if (projectId) {
            query.where('id', projectId);
        }
        
        query.where(function() {
            this.where('is_deleted', 0).orWhereNull('is_deleted');
        });

        const projects = await query.orderBy('timestamp', 'desc');
        res.json(projects);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/projects/:id', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { id } = req.params;
        
        const project = await db('projects')
            .select('id as ID', 'projectname as Name', 'clientname as ClientName', 'location as Location', 'currency as Currency', 'description as Description', 'status as Status', 'startdate as StartDate', 'endDate as EndDate', 
                   'owneremail as OwnerEmail', 'coordinatoremail as CoordinatorEmail', 'timestamp as Timestamp', 'qrcode as QRCode',
                   'consigneename as ConsigneeName', 'consigneeaddress as ConsigneeAddress', 'consigneegstin as ConsigneeGSTIN', 'consigneestate as ConsigneeState', 'consigneestatecode as ConsigneeStateCode',
                   'buyername as BuyerName', 'buyeraddress as BuyerAddress', 'buyergstin as BuyerGSTIN', 'buyerstate as BuyerState', 'buyerstatecode as BuyerStateCode')
            .where('id', id)
            .first();
            
        if (!project) return res.status(404).send('Project not found');
        res.json(project);
    } catch (err) {
        console.error('Failed to fetch project details:', err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/projects/:id/history', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { id } = req.params;
        const rows = await db('project_history').where('projectid', id).orderBy('timestamp', 'asc');
        res.json(normalizeResult(rows));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/projects/:id/orders', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { id } = req.params;
        console.log(`[PO] Fetching orders for project: ${id}`);
        
        const rows = await db('project_orders').where('projectid', id).orderBy('timestamp', 'desc');
        const normalizedOrders = normalizeResult(rows);
        
        // Fetch items for each order and calculate fulfillment
        const ordersWithItems = await Promise.all(normalizedOrders.map(async (order) => {
            const orderId = order.ID || order.id;
            
            const items = await db('project_order_items').where('orderid', orderId).orderBy('srno', 'asc');
            const normalizedItems = normalizeResult(items);
            
            // For each item, find how many assets are linked to it (Permanent + Temporary)
            const itemsWithFulfillment = await Promise.all(normalizedItems.map(async (item) => {
                const itemId = item.ID || item.id;
                
                const permResult = await db('assets').where('linked_po_item_id', itemId).count('* as count').first();
                const permanentFulfilled = permResult ? permResult.count : 0;
                
                const tempResult = await db('temporary_assets').where('linked_po_item_id', itemId).count('* as count').first();
                const temporaryFulfilled = tempResult ? tempResult.count : 0;
                
                const total = (Number(permanentFulfilled) + Number(temporaryFulfilled));
                console.log(`[PO FULFILLMENT] Item ${itemId} (${item.ItemDescription}): Perm=${permanentFulfilled}, Temp=${temporaryFulfilled}, Total=${total}`);
                
                return { 
                    ...item, 
                    fulfilledQty: total
                };
            }));

            return { ...order, items: itemsWithFulfillment };
        }));
        
        res.json({ success: true, orders: ordersWithItems, data: ordersWithItems });
    } catch (err) {
        console.error('[PO] Fetch Error:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/orders', authenticateJWT, async (req, res) => {
  try {
    const { search } = req.query;
    const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';
    const userDept = req.user.department;
    const userProjectId = req.user.projectId;
    const hasViewPrice = hasPermission(req.user.role, 'asset.view_price');

    console.log(`[PO SEARCH] Query: "${search}"`);
    
    let query = db('project_orders as po')
      .leftJoin('projects as p', 'po.projectid', 'p.id')
      .where(function() {
        this.where('po.is_deleted', 0).orWhereNull('po.is_deleted');
      });
    
    // 1. Apply RBAC Segregation
    if (!isAdmin) {
        if (userProjectId) {
            query.where('po.projectid', userProjectId);
        } else if (userDept) {
            query.where(function() {
                this.where('p.location', userDept).orWhereNull('p.location').orWhere('p.location', '');
            });
        }
    }

    // 2. Apply Search
    if (search && search.trim().length > 0) {
      const term = `%${search.trim()}%`;
      query.where(function() {
          this.where('po.ponumber', 'ilike', term)
            .orWhere('po.vendorname', 'ilike', term)
            .orWhere('po.id', 'ilike', term)
            .orWhere('po.orderno', 'ilike', term)
            .orWhere('po.consigneename', 'ilike', term)
            .orWhere('po.buyername', 'ilike', term);
      });
    }
    
    const rows = await query.select('po.*').orderBy('po.timestamp', 'desc').limit(100);
    const normalizedRows = normalizeResult(rows);
    
    // 3. Apply Price Redaction
    const processedRows = normalizedRows.map(order => {
        if (!hasViewPrice) {
            delete order.TotalAmount;
        }
        return order;
    });

    console.log(`[PO SEARCH] Found ${processedRows.length} results for "${search}"`);
    res.json({ success: true, orders: processedRows });
  } catch (err) {
    console.error('[PO SEARCH] Error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- NEW: Dynamic CSV Template Generation ---
app.get('/api/templates/set-import', authenticateJWT, async (req, res) => {
    try {
        const type = req.query.type || 'general';
        let headers = [];
        let filename = '';

        if (type === 'employee') {
            headers = ['EmployeeID', 'Name', 'Department', 'Designation', 'Email', 'Phone', 'Status'];
            filename = 'Employee_Import_Template.csv';
        } else {
            headers = [
                'ItemName', 'ItemDescription', 'Make', 'Model', 'SrNo', 
                'Status', 'Category', 'Parent Folder', 'asset_value', 'Currency', 
                'CurrentLocation', 'Weight', 'HSN Code', 'PurchaseDate', 'PurchaseDetails', 'Remarks',
                'ParentId', 'Temporary Group Name'
            ];

            if (type === 'it') {
                // Append IT-specific fields
                headers = headers.concat(['MACAddress', 'IPAddress', 'Type', 'PhysicalPort', 'VLAN', 'SocketID', 'UserID']);
            }
            filename = `Asset_Import_Template_${type.toUpperCase()}.csv`;
        }

        // Generate CSV content
        const csvContent = headers.map(h => `"${h}"`).join(',') + '\n';
        
        console.log(`[TEMPLATE] Generated ${type} template with headers: ${headers.join(', ')}`);
        
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
        res.status(200).send(csvContent);
    } catch (err) {
        console.error('[TEMPLATE] Generation Error:', err);
        res.status(500).send('Error generating template');
    }
});

app.get('/api/orders/:orderId', authenticateJWT, async (req, res) => {
    try {
        const { orderId } = req.params;
        const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';
        const userDept = req.user.department;
        const userProjectId = req.user.projectId;
        const hasViewPrice = hasPermission(req.user.role, 'asset.view_price');

        console.log(`[PO GET] Fetching order: ${orderId}`);
        
        const orderQuery = db('project_orders as po')
          .leftJoin('projects as p', 'po.projectid', 'p.id')
          .select('po.*', 'p.location as projectlocation')
          .where(function() {
            this.where('po.id', orderId).orWhere('po.ponumber', orderId);
          });

        let order = await orderQuery.first();
        if (!order) return res.status(404).json({ error: 'Order not found' });
        
        order = normalizeResult(order);

        // RBAC: Segregation Check
        if (!isAdmin) {
            if (userProjectId && order.ProjectID !== userProjectId) {
                return res.status(403).json({ error: 'Forbidden: You do not have access to this project order.' });
            }
            if (userDept && order.ProjectLocation && order.ProjectLocation !== userDept) {
                return res.status(403).json({ error: 'Forbidden: You do not have access to orders from this department/location.' });
            }
        }

        const items = await db('project_order_items').where('orderid', order.ID).orderBy('srno', 'asc');
        const normalizedItems = normalizeResult(items);

        // Calculate fulfillment and Apply Price Redaction
        const processedItems = await Promise.all(normalizedItems.map(async (item) => {
            const itemId = item.ID || item.id;
            
            const permResult = await db('assets').where('linked_po_item_id', itemId).count('* as count').first();
            const permanentFulfilledCount = permResult ? permResult.count : 0;
            
            const tempResult = await db('temporary_assets').where('linked_po_item_id', itemId).count('* as count').first();
            const temporaryFulfilledCount = tempResult ? tempResult.count : 0;
            
            const processed = { ...item, fulfilledQty: (Number(permanentFulfilledCount) + Number(temporaryFulfilledCount)) };
            if (!hasViewPrice) {
                delete processed.UnitPrice;
                delete processed.Total;
            }
            return processed;
        }));
        
        if (!hasViewPrice) {
            delete order.TotalAmount;
        }
        
        const finalOrder = { ...order, items: processedItems };
        res.json({ success: true, orders: [finalOrder], data: [finalOrder], ...finalOrder });
    } catch (err) {
        console.error(`[PO GET] Error:`, err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/projects/:id/orders', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    return res.status(409).json({
        success: false,
        error: 'Purchase Orders are created and managed in Zoho. Import an existing Zoho PO in AssetEngine.',
        reasonCode: 'LOCAL_PO_CREATE_CONTAINED'
    });
});

app.put('/api/orders/:orderId', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    return res.status(409).json({
        success: false,
        error: 'AssetEngine cannot edit commercial PO fields. Revise the Purchase Order in Zoho and refresh.',
        reasonCode: 'LOCAL_PO_EDIT_CONTAINED'
    });
    try {
        const { orderId } = req.params;
        const { 
            PONumber, PODate, VendorName, TotalAmount, Status, items,
            ConsigneeName, ConsigneeAddress, ConsigneeGSTIN, ConsigneeState, ConsigneeStateCode,
            BuyerName, BuyerAddress, BuyerGSTIN, BuyerState, BuyerStateCode
        } = req.body;
        
        console.log(`[DEBUG PO] Updating order: ${orderId}`);
        const ts = new Date().toISOString();

        const runTransaction = async (trx) => {
            // 1. Update Header
            const orderUpdate = normalizeDBData({
                PONumber: PONumber || null, 
                PODate: PODate || null, 
                VendorName: VendorName || null, 
                TotalAmount: TotalAmount || 0, 
                Status: Status || 'Active',
                ConsigneeName: ConsigneeName || null, 
                ConsigneeAddress: ConsigneeAddress || null, 
                ConsigneeGSTIN: ConsigneeGSTIN || null, 
                ConsigneeState: ConsigneeState || null, 
                ConsigneeStateCode: ConsigneeStateCode || null,
                BuyerName: BuyerName || null, 
                BuyerAddress: BuyerAddress || null, 
                Buyergstin: BuyerGSTIN || null, 
                BuyerState: BuyerState || null, 
                BuyerStateCode: BuyerStateCode || null
            });

            await trx('project_orders')
                .where('id', orderId)
                .update(orderUpdate);

            if (items && Array.isArray(items)) {
                // 2. Fetch existing item IDs
                const existingItems = await trx('project_order_items')
                    .where('orderid', orderId)
                    .select('id');
                const existingIds = existingItems.map(i => i.id || i.ID);
                const incomingIds = items.map(i => i.id || i.ID).filter(id => id);

                // 3. Delete items that are no longer in the list
                const toDelete = existingIds.filter(id => !incomingIds.includes(id));
                if (toDelete.length > 0) {
                    await trx('project_order_items').whereIn('id', toDelete).delete();
                    await trx('assets').whereIn('linked_po_item_id', toDelete).update({ linked_po_item_id: null });
                    await trx('temporary_assets').whereIn('linked_po_item_id', toDelete).update({ linked_po_item_id: null });
                }

                // 4. Update or Insert items
                for (const [index, item] of items.entries()) {
                    let receivedStatus = item.Status || item.status || 'Pending';
                    if (receivedStatus.toLowerCase().includes('ship')) receivedStatus = 'Shipped';
                    else receivedStatus = 'Pending';

                    const itemId = item.ID || item.id;
                    const itemData = {
                        srno: item.SrNo || (index + 1), 
                        itemdescription: item.ItemDescription || '', 
                        duedate: item.DueDate || null, 
                        qtyordered: parseFloat(item.QtyOrdered || item.qtyordered) || 0, 
                        uom: item.UOM || item.uom || 'Nos', 
                        unitprice: parseFloat(item.UnitPrice || item.unitprice) || 0, 
                        total: parseFloat(item.Total || item.total) || 0, 
                        assetid: item.AssetID || item.assetid || null, 
                        status: receivedStatus
                    };

                    if (itemId && existingIds.includes(itemId)) {
                        // Update existing
                        await trx('project_order_items')
                            .where('id', itemId)
                            .update(itemData);
                    } else {
                        // Insert new
                        const insertData = {
                            orderid: orderId,
                            ...itemData,
                            timestamp: ts
                        };
                        await trx('project_order_items').insert(insertData);
                    }
                }
            }
        };

        await db.transaction(runTransaction);
        res.json({ success: true });
    } catch (err) {
        console.error(`[DEBUG PO] Update failed:`, err);
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/projects/:projectId/orders/:orderId', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    return res.status(409).json({
        success: false,
        error: 'AssetEngine cannot delete Purchase Orders. Cancel the document in Zoho.',
        reasonCode: 'LOCAL_PO_EDIT_CONTAINED'
    });
    try {
        const { projectId, orderId } = req.params;
        
        await db.transaction(async (trx) => {
            await trx('project_order_items').where('orderid', orderId).delete();
            await trx('project_orders').where('id', orderId).andWhere('projectid', projectId).delete();
        });

        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.patch('/api/projects/:id', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;
        
        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        // Allow dynamic updates for projects
        const allowedFields = [
            'ProjectName', 'ClientName', 'Status', 'Description', 'StartDate', 'EndDate', 'Location', 'Currency', 
            'OwnerEmail', 'CoordinatorEmail',
            'ConsigneeName', 'ConsigneeAddress', 'ConsigneeGSTIN', 'ConsigneeState', 'ConsigneeStateCode',
            'BuyerName', 'BuyerAddress', 'BuyerGSTIN', 'BuyerState', 'BuyerStateCode', 'Initials'
        ];
        
        const updateObj = normalizeDBData(updates);
        // Filter out non-allowed fields
        Object.keys(updateObj).forEach(key => {
            if (!allowedFields.map(f => f.toLowerCase()).includes(key)) {
                delete updateObj[key];
            }
        });
        
        if (Object.keys(updateObj).length === 0) {
            return res.status(400).json({ error: 'No valid fields to update' });
        }

        const existing = await db('projects').where('id', id).select('status').first();
        if (!existing) {
            return res.status(404).json({ error: 'Project not found' });
        }

        await db('projects').where('id', id).update(updateObj);

        // Record status change in history if applicable
        const currentStatus = updateObj.status;
        const oldStatus = existing.status;

        if (currentStatus && currentStatus !== oldStatus) {
            const hasHistoryTable = await db.schema.hasTable('project_history');
            if (hasHistoryTable) {
                await db('project_history').insert({
                    projectid: id, 
                    status: currentStatus, 
                    note: `Status changed from ${oldStatus || 'Unknown'} to ${currentStatus}`, 
                    timestamp: new Date().toISOString()
                });
            }
        }

        // Regenerate QR code if name, client, location, status, or contact info changed
        const relevantFields = ['ProjectName', 'ClientName', 'Location', 'Status', 'Description', 'StartDate', 'EndDate', 'OwnerEmail', 'CoordinatorEmail'];
        if (Object.keys(updates).some(f => relevantFields.includes(f))) {
            try {
                const project = await db('projects').where('id', id).first();
                if (project) {
                    const ip = getLocalIP();
                    const port = process.env.PORT || 9090;
                    const qrPayload = generateProjectQRPayload(normalizeResult(project), ip, port);
                    const qrCode = await qrcode.toDataURL(JSON.stringify(qrPayload), { width: 512 });
                    await db('projects').where('id', id).update({ qrcode: qrCode });
                }
            } catch (qrErr) {
                console.error('Failed to regenerate project QR code:', qrErr);
            }
        }

        await appendAudit({ 
            Action: 'UPDATE_PROJECT', 
            User: req.headers['x-user'] || 'web', 
            AssetId: id, 
            Severity: 'INFO', 
            Details: `Project updated: ${Object.keys(updateObj).join(', ')}` 
        });

        res.json({ success: true });
    } catch (err) {
        console.error('Failed to update project:', err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/companies', async (req, res) => {
    try {
        const tableExists = await db.schema.hasTable('company_templates');
        if (!tableExists) return res.json([]);
        
        const companies = await db('company_templates')
            .select('company_name as name', 'address', 'gst as gstin', 'state_name as state', 'state_code as stateCode')
            .orderBy('company_name', 'asc');
            
        res.json(companies);
    } catch (err) {
        console.error('Error fetching companies:', err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/projects/:id/assets', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { id } = req.params;
        console.log(`Fetching assets for project: ${id}`);
        
        const permanent = await db('assets as a')
            .join('project_assets as pa', 'a.id', 'pa.assetid')
            .where('pa.projectid', id)
            .select(
              'a.id', 'a.itemname', 'a.status', 'a.make', 'a.model', 'a.type', 'a.category', 'a.icon', 'a.currency', 'a.is_set', 'a.parentid',
              'pa.type as assignmenttype', 'pa.assigneddate as assigneddate'
            )
            .select(db.raw('0 as estimatedprice'))
            .select(db.raw('EXISTS (SELECT 1 FROM components c WHERE c.id = a.id) as iscomponent'));

        const temporary = await db('temporary_assets as ta')
            .where('ta.projectid', id)
            .andWhere('ta.ispermanent', 0)
            .select(
              'ta.id', 'ta.itemname', 'ta.status', 'ta.make', 'ta.model', 'ta.type', 'ta.category', 'ta.currency',
              'ta.timestamp as assigneddate', 'ta.estimatedprice'
            )
            .select(db.raw("\'🧩\' as icon"))
            .select(db.raw("\'Temporary\' as assignmenttype"))
            .select(db.raw('0 as iscomponent'));

        let assets = [...permanent, ...temporary];
        assets = normalizeResult(assets);
        
        // --- HIERARCHY LOGIC: Hide nested children from main list ---
        const assetMap = {};
        assets.forEach(a => {
            const id = a.id || a.ID;
            assetMap[id.toLowerCase()] = { ...a, children: [] };
        });

        const roots = [];
        assets.forEach(a => {
            const id = (a.id || a.ID).toLowerCase();
            const parentId = (a.parentid || a.ParentId || '').toLowerCase();
            
            if (parentId && assetMap[parentId]) {
                assetMap[parentId].children.push(assetMap[id]);
            } else {
                roots.push(assetMap[id]);
            }
        });

        console.log(`Found ${assets.length} assets for project ${id}. Returning ${roots.length} top-level items.`);
        res.json(roots);
    } catch (err) {
        console.error('Error fetching project assets:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/projects/:id/assign-asset', authenticateJWT, requirePermission('project.assign'), async (req, res) => {
    try {
        const { id } = req.params;
        const { AssetID, Type } = req.body;

        // Validation logic for project assignment
        const status = await getAssetAssignmentStatus(AssetID);
        if (status) {
            if (status.type === 'user') {
                return res.status(400).json({ 
                    error: `Asset is already assigned to user "${status.assignedTo}". Unassign it first.` 
                });
            }
            if (status.type === 'project' && status.projectId !== id) {
                return res.status(400).json({ 
                    error: `Asset is already part of project "${status.projectName}" (${status.status}).` 
                });
            }
        }

        await db.transaction(async (trx) => {
            const project = await trx('projects').where('id', id).select('projectname', 'initials').first();
            const projectName = project ? (project.projectname || project.ProjectName) : id;
            const projectInitials = project ? (project.initials || project.Initials || 'NA') : 'NA';

            const processAssignment = async (assetId, isChild = false) => {
                const assetParts = assetId.split('-');
                const assetKind = assetParts[0] || 'AST';
                const sixDigitCode = assetParts[3] || '000000';
                const clientLabel = `${assetKind}-${projectInitials}-${sixDigitCode}`;

                // --- PROMOTION LOGIC: Check both tables ---
                let assetRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [assetId.toLowerCase()]).first();
                let asset = normalizeResult(assetRow);

                if (!asset) {
                    const compRow = await trx('components').whereRaw('LOWER(id) = LOWER(?)', [assetId.toLowerCase()]).first();
                    if (compRow) {
                        const comp = normalizeResult(compRow);
                        const loc = 'On Site';
                        const type = comp.Type || comp.type || 'Accessory';
                        
                        let newId = assetId;
                        if (!assetId || assetId.startsWith('COMP-')) {
                            newId = generateModernAssetId(loc, type);
                        }

                        const promoData = {
                            itemname: comp.ItemName || comp.itemname,
                            make: comp.Make || comp.make || '',
                            model: comp.Model || comp.model || '',
                            srno: comp.SrNo || comp.srno || '',
                            status: 'Project',
                            category: folderPathClassify.isLoginModuleName(comp.Category || comp.category)
                                ? ''
                                : (comp.Category || comp.category || ''),
                            type: type,
                            is_set: 0,
                            parentid: comp.ParentId || comp.parentid,
                            currentlocation: loc,
                            assignedto: `Project: ${projectName}`
                        };
                        
                        await promoteToAsset(newId, promoData, trx, req.user?.username || 'web');
                        
                        // Continue with the newly created asset
                        asset = { id: newId, ID: newId, status: 'Project', is_set: 0 };
                        assetId = newId;
                    }
                }

                if (!asset) {
                    console.warn(`[ASSIGN] Asset ${assetId} not found for assignment.`);
                    return;
                }

                // --- FIXED: Double-Assignment Prevention ---
                if (asset.status === 'Project' || asset.Status === 'Project') {
                    console.warn(`[ASSIGN] Asset ${assetId} is already assigned to a project. Skipping.`);
                    // Still recurse into children though, just in case some weren't locked
                } else {
                    // Lock the asset
                    const currentQty = parseFloat(asset.quantity_available || asset.QuantityAvailable || 0);
                    const isBatch = !!(asset.IsBatch || asset.is_batch || (asset.quantity_total > 1 && asset.is_quantity_tracked));
                    
                    let newQty = 0;
                    if (isBatch && currentQty > 1) {
                        newQty = currentQty - 1;
                    }

                    console.log(`[ASSIGN] Locking asset ${assetId}. Qty: ${currentQty} -> ${newQty}. Status -> Project`);

                    // Use the Reliable Status Helper (now with recursive project linking)
                    await updateAssetStatus(
                        assetId, 
                        'Project', 
                        { 
                            assignedto: `Project: ${projectName}`, 
                            currentlocation: 'On Site',
                            client_label: clientLabel,
                            quantity_available: newQty
                        }, 
                        trx, 
                        req.user?.username || 'web', 
                        isChild ? `Assigned to project as part of set` : `Assigned to project manually`,
                        true, // Recursive for sets
                        id    // Pass projectId for linking
                    );
                }
            };

            await processAssignment(AssetID);
        });

        await invalidateAssetsCache();
        res.json({ success: true });
    } catch (err) {
        console.error('Assign asset error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/projects/:id/unassign-asset/:assetId', authenticateJWT, requirePermission('project.assign'), async (req, res) => {
    try {
        const { id, assetId } = req.params;

        let isSplitChild = false;
        await db.transaction(async (trx) => {
            // 1. Check if it's a permanent asset
            const projectAsset = await trx('project_assets')
                .where('projectid', id)
                .andWhere('assetid', assetId)
                .first();
            
            if (projectAsset) {
                // Remove from project_assets
                await trx('project_assets')
                    .where('projectid', id)
                    .andWhere('assetid', assetId)
                    .delete();
                
                const assetRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [assetId.toLowerCase()]).first();
                const asset = normalizeResult(assetRow);

                if (asset && (asset.ParentId || asset.parentid)) {
                    const pId = asset.ParentId || asset.parentid;
                    const parentRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [pId.toLowerCase()]).first();
                    const parent = normalizeResult(parentRow);
                    if (parent && (parent.IsBatch || parent.IsQuantityTracked || (parent.is_batch || parent.is_quantity_tracked))) {
                        console.log(`[UNASSIGN] Child ${assetId} of quantity parent ${pId}: unassign-only. No hard-delete, no parent qty merge.`);
                    } else {
                        console.log(`[UNASSIGN] Asset ${assetId} is a component of SET ${pId}. Preserving identity.`);
                    }
                }

                const assetParts = assetId.split('-');
                const assetKind = assetParts[0] || 'AST';
                const locCode = assetParts[1] || 'LOC';
                const sixDigitCode = assetParts[3] || '000000';
                const revertedLabel = `${assetKind}-${locCode}-${sixDigitCode}`;

                const aRow = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [assetId.toLowerCase()]).first();
                const aObj = normalizeResult(aRow);

                if (aObj) {
                    // Use the Reliable Status Helper (now with recursive project unlinking)
                    await updateAssetStatus(
                        assetId,
                        'Under Inspection',
                        {
                            assignedto: null,
                            currentlocation: 'Warehouse',
                            purpose: 'Owned',
                            linked_po_item_id: null,
                            client_label: revertedLabel,
                            // Restore quantity_available for single assets
                            quantity_available: (aObj.IsBatch || aObj.is_batch || aObj.quantity_total > 1) ? aObj.quantity_available : (aObj.quantity_total || 1),
                            is_deleted: 0,
                            deleted_at: null
                        },
                        trx,
                        req.user?.username || 'web',
                        `Unassigned from project manually`,
                        true, // Recursive for sets
                        id    // Pass projectId for unlinking
                    );
                }

                // --- NEW LOGIC: Trigger Inward Inspection Modal ---
                // We'll pass a flag to the frontend to trigger the modal automatically
                trx.isInspectionTriggered = true;
            } else {
                // 2. Check if it's a temporary asset
                const tempAsset = await trx('temporary_assets')
                    .where('id', assetId)
                    .andWhere('projectid', id)
                    .first();
                
                if (tempAsset) {
                    // Check if it's converted to permanent
                    if (tempAsset.ispermanent || tempAsset.is_permanent) {
                        // Return to general inventory as 'Under Inspection'
                        await trx('assets')
                            .where('id', assetId)
                            .update({
                                assignedto: null,
                                status: 'Under Inspection',
                                currentlocation: 'Warehouse',
                                purpose: 'Owned',
                                linked_po_item_id: null,
                                is_deleted: 0,
                                deleted_at: null
                            });
                        
                        await logAssetHistory(assetId, 'UNASSIGNED', 'In Use', 'Under Inspection', req.user.user_id, `Converted permanent asset unassigned from project ${id}. Awaiting inward inspection.`, trx);
                    }
                    
                    // Soft-delete temporary asset record for this project
                    await trx('temporary_assets')
                        .where('id', assetId)
                        .andWhere('projectid', id)
                        .update({
                            is_deleted: 1,
                            deleted_at: new Date().toISOString()
                        });
                }
            }
        });
        await invalidateAssetsCache();
        res.json({ success: true, isSplitChild });
    } catch (err) {
        console.error('Unassign asset error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/projects/:id/create-user', authenticateJWT, requirePermission('user.manage'), async (req, res) => {
    try {
        const { id } = req.params;
        const { username, password, fullname } = req.body;
        
        const project = await db('projects').where('id', id).first();
        if (!project) return res.status(404).send('Project not found');

        const companyId = project.company_id || project.CompanyID || DEFAULT_COMPANY_ID;
        
        await db('users').insert(normalizeDBData({
            username, 
            password, 
            fullname: fullname || project.clientname || project.ClientName, 
            role: 'client', 
            project_id: id, 
            client_id: project.id || project.ID,
            company_id: companyId
        }));

        res.json({ success: true });
    } catch (err) {
        console.error('Create project user error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/projects/:id/temporary-assets', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { id } = req.params;
        const assets = await db('temporary_assets').where('projectid', id).andWhere('ispermanent', 0);
        res.json(normalizeResult(assets));
    } catch (err) {
        console.error('Fetch temporary assets error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/projects/:id/temporary-assets', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    try {
        const { id } = req.params;
        const { itemName, make, model, estimatedPrice, type, category, quantity, currency } = req.body;
        
        // Fetch project location for ID generation
        const project = await db('projects').where('id', id).select('location').first();
        const location = project ? (project.location || project.Location) : 'MUMBAI';
        
        const assetId = generateTempAssetId(location);
        const record = normalizeDBData({
            id: assetId, 
            itemname: itemName, 
            type: type || '', 
            category: category || '', 
            make: make || '', 
            model: model || '', 
            estimatedprice: estimatedPrice || 0, 
            projectid: id, 
            timestamp: new Date().toISOString(), 
            currency: currency || 'INR'
        });

        await db('temporary_assets').insert(record);
        res.json({ success: true, id: assetId });
    } catch (err) {
        console.error('Create temporary asset error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/temporary-assets', authenticateJWT, async (req, res) => {
    try {
        const assets = await db('temporary_assets').where('ispermanent', 0).orderBy('timestamp', 'desc');
        res.json(normalizeResult(assets));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/temporary-assets', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    try {
        const { ItemName, Type, Category, Make, Model, EstimatedPrice, Quantity, ProjectId, Currency } = req.body;
        
        let location = 'MUMBAI';
        if (ProjectId) {
            const project = await db('projects').where('id', ProjectId).select('location').first();
            location = project ? (project.location || project.Location) : 'MUMBAI';
        }
        
        const id = generateTempAssetId(location);
        const timestamp = new Date().toISOString();
        
        const record = normalizeDBData({
            id,
            itemname: ItemName,
            type: Type || '',
            category: Category || '',
            make: Make || '',
            model: Model || '',
            estimatedprice: EstimatedPrice || 0,
            quantity: Quantity || 1,
            projectid: ProjectId || null,
            timestamp: timestamp,
            currency: Currency || 'INR'
        });

        await db('temporary_assets').insert(record);
        res.json({ success: true, id });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/temporary-assets/:id/make-permanent', authenticateJWT, requirePermission('asset.create'), async (req, res) => {
    return sendLifecycleContained(
        res,
        409,
        'LEGACY_PHYSICAL_CREATE_CONTAINED',
        'Temporary assets cannot be promoted to physical stock. New stock is created through Receipt Notes.'
    );
    try {
        const { id } = req.params;
        
        let tempAsset = await db('temporary_assets').where('id', id).first();
        tempAsset = normalizeResult(tempAsset);

        if (!tempAsset) return res.status(404).send('Temporary asset not found');

        // Get project location for ID generation
        const project = await db('projects').where('id', tempAsset.ProjectID).select('location').first();
        const location = project ? (project.location || project.Location) : 'MUMBAI';

        // Create permanent asset using modern ID generation
        const newAssetId = generateModernAssetId(location);
        
        const ip = getLocalIP();
        const port = process.env.PORT || 9090;
        const urlText = `http://${ip}:${port}/asset/${encodeURIComponent(newAssetId)}`;
        const qrCode = await qrcode.toDataURL(urlText, { width: 512 });

        await db.transaction(async (trx) => {
            // 1. Insert into assets
            await trx('assets').insert({
                id: newAssetId, 
                no: newAssetId, 
                itemname: tempAsset.ItemName || 'Unnamed Asset', 
                status: 'In Store', 
                purpose: 'Owned',
                make: tempAsset.Make || '', 
                model: tempAsset.Model || '', 
                type: tempAsset.Type || 'AST', 
                category: tempAsset.Category || 'General', 
                icon: '🧩', 
                isplaceholder: 0, 
                lastupdated: new Date().toISOString(), 
                qrcode: qrCode, 
                noqr: 0, 
                currentlocation: location, 
                asset_value: tempAsset.EstimatedPrice || 0, 
                currency: tempAsset.Currency || 'INR'
            });

            // 2. Link to project
            if (tempAsset.ProjectID) {
                await trx('project_assets').insert({
                    projectid: tempAsset.ProjectID, 
                    assetid: newAssetId, 
                    assigneddate: new Date().toISOString(), 
                    type: 'Permanent'
                });
            }

            // 3. Mark temporary as permanent
            await trx('temporary_assets')
                .where('id', id)
                .update({ ispermanent: 1 });

            // 4. Audit Log
            await appendAudit({ 
                Action: 'CONVERT_TEMP', 
                User: req.headers['x-user'] || 'web', 
                AssetId: newAssetId, 
                Severity: 'INFO', 
                Details: `Converted temporary asset "${tempAsset.ItemName}" to permanent asset. Linked to Project ID: ${tempAsset.ProjectID}` 
            }, trx);

            // 5. Asset History
            await logAssetHistory(newAssetId, 'CREATE', 'Temporary', 'Permanent', req.headers['x-user'] || 'web', `Created from temporary asset. Assigned to project ${tempAsset.ProjectID}`, trx);
        });

        res.json({ success: true, permanentId: newAssetId });
    } catch (err) {
        console.error('Error making asset permanent:', err);
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/temporary-assets/:id', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    try {
        const { id } = req.params;
        const now = new Date().toISOString();
        
        await db('temporary_assets').where('id', id).update({ is_deleted: 1, deleted_at: now });
        res.json({ success: true, message: 'Temporary asset marked for deletion' });
    } catch (err) {
        console.error('Error deleting temporary asset:', err);
        res.status(500).json({ error: err.message });
    }
});





app.put('/api/assets/:id', authenticateJWT, requirePermission('asset.edit'), async (req, res) => {
  try {
    const id = req.params.id;
    const asset = req.body;
    const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';
    const hasEditPrice = hasPermission(req.user.role, 'asset.edit_price');
    const userDept = req.user.department;

    console.log(`Updating asset ${id}:`, JSON.stringify(asset));
    
    // Check if asset exists in assets table
    let existing = await db('assets as a')
      .leftJoin('asset_it_details as it', 'a.id', 'it.assetid')
      .leftJoin('project_assets as pa', 'a.id', 'pa.assetid')
      .leftJoin('projects as p', 'pa.projectid', 'p.id')
      .select('a.*', 
             'it.macaddress as MACAddress', 'it.ipaddress as IPAddress', 'it.networktype as NetworkType', 
             'it.physicalport as PhysicalPort', 'it.vlan as VLAN', 'it.socketid as SocketID', 'it.userid as UserID',
             'p.projectname as AssignedProjectName', 'p.id as AssignedProjectID')
      .whereRaw('LOWER(a.id) = LOWER(?)', [id])
      .first();

    // CRITICAL: Normalize existing.ID if it exists to match the requested id
    if (existing) {
        existing.ID = String(existing.id).trim();
    }

    let isComp = false;
    if (!existing) {
      // Check components table
      existing = await db('components').whereRaw('LOWER(id) = LOWER(?)', [id]).first();
      if (existing) {
        isComp = true;
        existing.ID = String(existing.id).trim();
      }
    }

    if (!existing) {
      return res.status(404).send('Asset not found');
    }

    const incomingFolderPath = String(asset.folder_path || asset.folderPath || '').trim();
    const existingFolderPath = String(existing.folder_path || '').trim();
    if (incomingFolderPath && !isComp) {
      const unchanged = incomingFolderPath.toLowerCase() === existingFolderPath.toLowerCase();
      if (!unchanged) {
        try {
          asset.folder_path = await resolveLiveAssetFolderPath(
            incomingFolderPath,
            req.user?.category
          );
        } catch (pathErr) {
          const status = pathErr.statusCode || 400;
          return res.status(status).json({ error: pathErr.message });
        }
      } else {
        asset.folder_path = existingFolderPath;
      }
    }

    // RBAC: Department check for non-admins
    if (!isAdmin && userDept && existing.department && existing.department !== userDept) {
        return res.status(403).send('Forbidden: You can only edit assets in your department.');
    }

    // RBAC: Price check
    if (!hasEditPrice) {
        // Force fields back to existing values if they are present in body
        if (asset.asset_value !== undefined) asset.asset_value = existing.asset_value;
        if (asset.UnitPrice !== undefined) asset.UnitPrice = existing.UnitPrice;
        if (asset.Currency !== undefined) asset.Currency = existing.Currency;
    }

    // Mandatory Field Validation: Category and Type (Kind)
    if (asset.Category !== undefined && (!asset.Category || String(asset.Category).trim() === '')) {
        return res.status(400).send('Category is mandatory for all assets.');
    }
    if (asset.Type !== undefined && (!asset.Type || String(asset.Type).trim() === '')) {
        return res.status(400).send('Type (Kind) is mandatory for all assets.');
    }
    if (!isComp) {
      const nextAssetDescription = String(
        asset.ItemDescription !== undefined ? asset.ItemDescription : (existing.itemdescription || '')
      ).trim();
      if (!nextAssetDescription) {
        return res.status(400).json({
          error: 'Asset description is required. It is separate from Product description unless you port it.'
        });
      }
      asset.ItemDescription = nextAssetDescription;
    }

    if (isComp) {
      // Update component in components table
      await db('components')
        .where('id', id)
        .update(normalizeDBData({
          ItemName: asset.ItemName || existing.itemname || '',
          Make: asset.Make || existing.make || '',
          Model: asset.Model || existing.model || '',
          SrNo: asset.SrNo || existing.srno || '',
          Status: asset.Status || existing.status || 'In Store',
          Type: asset.Type || existing.type || 'Component',
          Category: asset.Category || existing.category || '',
          LastUpdated: new Date().toISOString()
        }));

      appendAudit({ 
        Action: 'UPDATE_COMPONENT', 
        User: req.headers['x-user'] || 'web', 
        AssetId: id, 
        Severity: 'INFO', 
        Details: `Component updated: ${asset.ItemName || existing.itemname}` 
      });

      return res.json({ success: true });
    }

    const overrideChanges = manualOverride.detectAssetOverrideChanges(existing, asset);
    let overrideReason = null;
    if (overrideChanges.length > 0) {
      try {
        overrideReason = manualOverride.requireOverride(req, {
          summary: 'Sold / Scraped / Retired and Demo / Rental / In-Repair come from a Delivery Challan or Retire, and quantity from stock documents.',
          changes: overrideChanges
        });
      } catch (overrideErr) {
        return manualOverride.sendOverrideError(res, overrideErr);
      }
    }

    const hasQuantityMutation =
      asset &&
      (Object.keys(asset).some((k) => String(k).startsWith('quantity_')) ||
        asset.is_quantity_tracked !== undefined ||
        asset.quantityUnit !== undefined ||
        asset.quantityTotal !== undefined ||
        asset.quantityAvailable !== undefined ||
        asset.qtyUnit !== undefined ||
        asset.qtyTotal !== undefined ||
        asset.qtyAvailable !== undefined)
    
    // Allow quantity initialization if it doesn't exist yet
    const isInitializingQuantity = hasQuantityMutation && (!existing.quantity_root_id || String(existing.quantity_root_id).trim() === '');

    if (hasQuantityMutation && !isInitializingQuantity) {
      // Allow updating quantity fields if it's the root asset
      const rootId = String(existing.quantity_root_id || '').trim().toLowerCase();
      const currentId = String(id).trim().toLowerCase();
      const isRootAsset = rootId !== '' && rootId === currentId;
      
      const isRedundantUpdate = 
        (asset.quantity_unit === undefined || String(asset.quantity_unit || '').trim().toLowerCase() === String(existing.quantity_unit || '').trim().toLowerCase()) &&
        (asset.quantity_precision === undefined || Number(asset.quantity_precision || 0) === Number(existing.quantity_precision || 0)) &&
        (asset.quantity_total === undefined || Number(asset.quantity_total || 0) === Number(existing.quantity_total || 0));
      
      // NOTE(quantity UX override): Previously we BLOCKED any qty edits on non-root split 
      // children (returned 400). This prevented legitimate user from doing exactly what 
      // they requested: "Increase qty from 1 -> 2 for COM-MUM-0726-QTFYUH-3" where 
      // COM-MUM is a split child (non-root). Users expect to be able to edit 
      // qty fields directly on any asset child OR root, not just root. If 
      // server/parent/child invariants break, the user fixes them manually via qty 
      // events UI. So instead of blocking, just warn and proceed.
      if (!isRootAsset && !isRedundantUpdate) {
        console.warn(`[QTY OVERRIDE] Non-root asset ${id} qty change requested. Root ID: ${existing.quantity_root_id}. Permitting direct edit (user override).`);
        // FALLTHROUGH_INTENDDO NOT return 400;
      }
    }

    const normalizedRequestedQtyTracking = asset.is_quantity_tracked !== undefined ? (asset.is_quantity_tracked ? 1 : 0) : (existing.is_quantity_tracked || 0);
    const normalizedRequestedQtyUnit = normalizedRequestedQtyTracking
      ? normalizeQtyUnit(asset.quantity_unit !== undefined ? asset.quantity_unit : (asset.quantityUnit !== undefined ? asset.quantityUnit : (existing.quantity_unit || 'Nos')))
      : null;

    // qty_total floor: ONLY if user passed qty_total explicitly, use it as-is (even 0.25 precision items).
    // Do NOT Math.max(1,...) and silently round up! Users complained earlier: "qty always becomes 1 even if I enter 10".
    // Only if user DID NOT pass qty_total AND existing has no good value, default to 1.
    const incomingQtyTotal = manualOverride.incomingAssetQtyTotal(asset);
    const rawQtyTotal = incomingQtyTotal !== undefined
      ? incomingQtyTotal
      : ((existing.quantity_total !== null && existing.quantity_total !== undefined && Number(existing.quantity_total) > 0)
          ? existing.quantity_total
          : 1);
    const normalizedRequestedQtyTotal = normalizedRequestedQtyTracking
      ? Number(rawQtyTotal || 0)
      : 0;
    const normalizedRequestedQtyPrecision = normalizedRequestedQtyTracking
      ? Math.max(0, Number(asset.quantity_precision !== undefined ? asset.quantity_precision : (asset.quantityPrecision !== undefined ? asset.quantityPrecision : (existing.quantity_precision || 0))))
      : 0;

    // Authoritative qty gate: typed totals are superuser-only. Admin/superuser may
    // restate the same stock through the unit conversion tool (factor + new unit).
    const trackingChanged = Number(normalizedRequestedQtyTracking ? 1 : 0) !== Number(existing.is_quantity_tracked || 0);
    const qtyChanged = manualOverride.quantitiesDiffer(normalizedRequestedQtyTotal, existing.quantity_total);
    let unitConversion = null;
    if (qtyChanged && !trackingChanged) {
      unitConversion = manualOverride.matchUnitConversion({
        existingTotal: existing.quantity_total,
        existingUnit: existing.quantity_unit,
        nextTotal: normalizedRequestedQtyTotal,
        nextUnit: normalizedRequestedQtyUnit,
        body: asset
      });
    }
    if ((qtyChanged || trackingChanged) && !(unitConversion && manualOverride.canConvertUnits(req))) {
      const qtyChangeLine = `Quantity total: ${Number(existing.quantity_total || 0)} → ${Number(normalizedRequestedQtyTotal || 0)}`;
      if (!overrideChanges.includes(qtyChangeLine)) overrideChanges.push(qtyChangeLine);
      if (!overrideReason) {
        try {
          overrideReason = manualOverride.requireOverride(req, {
            summary: 'Quantity is set by Receipt Note, Physical Intake, DC, Break, or Consume — not by typing a new total.',
            changes: overrideChanges
          });
        } catch (overrideErr) {
          return manualOverride.sendOverrideError(res, overrideErr);
        }
      }
      unitConversion = null;
    }

    // Calculate delta for quantity_available if quantity_total changes on ANY asset (root OR child)
    let qtyAvailableDelta = 0;
    if ((asset.quantity_total !== undefined || (isInitializingQuantity && normalizedRequestedQtyTracking)) && existing.quantity_total !== null && existing.quantity_total !== undefined) {
      const newTotal = normalizedRequestedQtyTracking ? normalizedRequestedQtyTotal : Number(asset.quantity_total || 0);
      const oldTotal = Number(existing.quantity_total || 0);
      qtyAvailableDelta = newTotal - oldTotal;
      console.log(`Qty update for root ${id}: total ${oldTotal} -> ${newTotal}, delta ${qtyAvailableDelta}`);
    }

    let updateObj = {
        ItemName: asset.ItemName || existing.itemname || '',
        ItemDescription: asset.ItemDescription !== undefined ? asset.ItemDescription : (existing.itemdescription || ''),
        Status: asset.Status || existing.status || 'In Store',
        Purpose: existing.purpose || existing.Purpose || 'Owned',
        Make: asset.Make || existing.make || '',
        Model: asset.Model || existing.model || '',
        SrNo: encryptionService.encryptDeterministic(asset.SrNo !== undefined ? asset.SrNo : (existing.srno || '')),
        Type: asset.Type || existing.type || '',
        Category: asset.Category || existing.category || '',
        sub_category: asset.sub_category || asset.SubCategory || existing.sub_category || '',
        parent_folder: asset.itemFolder || existing.parent_folder || '',
        folder_path: asset.folder_path || asset.folderPath || existing.folder_path || '',
        Icon: asset.Icon || existing.icon || '',
        ParentId: (() => {
            const incoming = asset.ParentId !== undefined ? asset.ParentId : asset.parentid;
            if (incoming !== undefined) {
                const v = String(incoming || '').trim();
                return v === '' ? null : v;
            }
            const existingVal = String(existing.parentid || '').trim();
            return existingVal === '' ? null : existingVal;
        })(),
        CurrentLocation: asset.CurrentLocation || existing.currentlocation || '',
        DispatchReceiveDt: asset.DispatchReceiveDt || existing.dispatchreceivedt || '',
        PurchaseDetails: asset.PurchaseDetails || existing.purchasedetails || '',
        Remarks: asset.Remarks || existing.remarks || '',
        LastUpdated: new Date().toISOString(),
        AssignedTo: asset.AssignedTo !== undefined ? asset.AssignedTo : (existing.assignedto || ''),
        NoQR: asset.NoQR !== undefined ? (asset.NoQR ? 1 : 0) : (existing.noqr || 0),
        warranty_months: asset.warranty_months !== undefined ? asset.warranty_months : (existing.warranty_months || 0),
        amc_months: asset.amc_months !== undefined ? asset.amc_months : (existing.amc_months || 0),
        warranty_tracking: asset.warranty_tracking !== undefined ? (asset.warranty_tracking ? 1 : 0) : (existing.warranty_tracking || 0),
        asset_value: asset.asset_value !== undefined ? asset.asset_value : (existing.asset_value || 0),
        Currency: asset.Currency !== undefined ? asset.Currency : (existing.currency || 'INR'),
        PurchaseDate: asset.PurchaseDate !== undefined ? normalizeDate(asset.PurchaseDate) : (existing.purchasedate || null),
        conversion_unit: asset.conversion_unit !== undefined ? asset.conversion_unit : (existing.conversion_unit || null),
        conversion_factor: asset.conversion_factor !== undefined ? asset.conversion_factor : (existing.conversion_factor || null),
        conversion_mode: asset.conversion_mode !== undefined ? asset.conversion_mode : (existing.conversion_mode || 'multiply'),
        quantity_unit: normalizedRequestedQtyUnit,
        quantity_total: normalizedRequestedQtyTotal,
        quantity_precision: normalizedRequestedQtyPrecision,
        is_quantity_tracked: normalizedRequestedQtyTracking,
        is_batch: asset.is_batch !== undefined ? (asset.is_batch ? 1 : 0) : (existing.is_batch || 0),
        is_set: asset.is_set !== undefined ? (asset.is_set ? 1 : 0) : (existing.is_set || 0),
        set_price_mode: asset.set_price_mode !== undefined ? asset.set_price_mode : (existing.set_price_mode || 'SUM_OF_CHILDREN'),
        weight: asset.Weight !== undefined ? asset.Weight : (existing.weight || ''),
        hsn_code: asset.itemHsnCode !== undefined ? asset.itemHsnCode : (existing.hsn_code || ''),
        is_retired: (asset.Status === 'Sold' || asset.Status === 'Scraped') ? 1 : (asset.is_retired !== undefined ? asset.is_retired : (existing.is_retired || 0))
    };

    if (updateObj.ParentId) {
        const candidate = String(updateObj.ParentId || '').trim();
        const canonicalParent = await db('assets')
            .select('id')
            .whereRaw('LOWER(id) = LOWER(?)', [candidate])
            .first();

        if (!canonicalParent) {
            updateObj.ParentId = null;
        } else {
            const canonicalId = String(canonicalParent.id || '').trim();
            updateObj.ParentId = canonicalId || null;
            if (String(canonicalId).toLowerCase() === String(id).trim().toLowerCase()) {
                updateObj.ParentId = null;
            }
        }
    }

    // Only update quantity_available if it's a quantity tracked asset OR if there was an actual total change
    if ((asset.is_quantity_tracked || existing.is_quantity_tracked) || qtyAvailableDelta !== 0) {
        updateObj.quantity_available = db.raw('COALESCE(quantity_available, 0) + ?', [qtyAvailableDelta]);
    }

    // Sync is_retired based on Status
    const newStatus = (asset.Status || existing.status || '').toLowerCase();
    if (newStatus === 'sold' || newStatus === 'scraped' || newStatus === 'retired') {
        updateObj.is_retired = 1;
    } else if (newStatus === 'in store' || newStatus === 'project' || newStatus === 'under inspection') {
        updateObj.is_retired = 0;
    }

    if (updateObj.folder_path) {
      const { folders, kinds } = await loadHierarchyCatalog();
      const index = folderPathClassify.buildClassifyIndex(folders, kinds);
      folderPathClassify.applyClassificationToRecord(
        updateObj,
        folderPathClassify.classifyFolderPath(updateObj.folder_path, folders, kinds, index)
      );
    }
    delete updateObj.ParentFolder;
    delete updateObj.PathModule;
    delete updateObj.path_module;
    delete updateObj.SubCategory;
    if (!(await db.schema.hasColumn('assets', 'sub_category'))) {
      delete updateObj.sub_category;
    }

    await db('assets')
        .whereRaw('LOWER(id) = LOWER(?)', [id])
        .update(normalizeDBData(updateObj));

    const nextHsn = String(updateObj.hsn_code == null ? '' : updateObj.hsn_code).trim();
    const prevHsn = String(existing.hsn_code == null ? '' : existing.hsn_code).trim();
    if (nextHsn !== prevHsn) {
        const hsnActor = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';
        await hsnHistoryService.recordChange({
            resourceType: 'ASSET',
            resourceId: existing.id || existing.ID || id,
            previous: prevHsn,
            next: nextHsn,
            actor: hsnActor
        });
        logAssetHistory(id, 'HSN_CHANGE', prevHsn || 'None', nextHsn || 'None', hsnActor, 'HSN / SAC updated');
    }

    // Break conservation requires root.quantity_original == active tree total, so a direct total
    // edit must move the root's original by the same delta.
    const qtyRootId = String(existing.quantity_root_id || '').trim();
    if (qtyAvailableDelta !== 0 && qtyRootId && !isInitializingQuantity) {
      await db('assets')
        .whereRaw('LOWER(id) = LOWER(?)', [qtyRootId])
        .whereNotNull('quantity_original')
        .update({ quantity_original: db.raw('quantity_original + ?', [qtyAvailableDelta]) });
    }

    if (unitConversion) {
      const convActor = req.user?.username || req.user?.user_id || 'web';
      const convDetails = manualOverride.unitConversionHistoryDetails(unitConversion);
      await logAssetHistory(
        existing.ID,
        'UNIT_CONVERSION',
        `${Number(existing.quantity_total || 0)} ${existing.quantity_unit || ''}`.trim(),
        `${Number(normalizedRequestedQtyTotal || 0)} ${normalizedRequestedQtyUnit || ''}`.trim(),
        convActor,
        convDetails
      );
      appendAudit({
        Action: 'UNIT_CONVERSION',
        User: convActor,
        AssetId: existing.ID,
        Severity: 'INFO',
        Details: convDetails
      });
    }

    if (overrideReason) {
      const overrideActor = req.user?.username || req.user?.user_id || 'web';
      await logAssetHistory(
        existing.ID,
        'MANUAL_OVERRIDE',
        existing.status || '',
        updateObj.Status || '',
        overrideActor,
        `Reason: ${overrideReason}. ${overrideChanges.join('; ')}`
      );
      appendAudit({
        Action: 'MANUAL_OVERRIDE',
        User: overrideActor,
        AssetId: existing.ID,
        Severity: 'WARN',
        Details: `${overrideChanges.join('; ')} — ${overrideReason}`
      });
    }

    if (asset.SrNo !== undefined || asset.srno !== undefined) {
      await syncSerialIdentityFromPlaintext(
        'ASSET',
        id,
        asset.SrNo !== undefined ? asset.SrNo : (asset.srno || ''),
        req.headers['x-user'] || req.user?.username || 'web',
        'MANUAL'
      );
    }

    appendAudit({
      Action: 'UPDATE',
      User: req.headers['x-user'] || 'web',
      AssetId: id,
      Severity: 'INFO',
      Details: `Asset updated: ${asset.ItemName || existing.itemname}`
    });

    // --- TRACK ALL CHANGES FOR HISTORY ---
    const currentUser = req.headers['x-user'] || 'web';
    const trackedFields = [
        { field: 'AssignedTo', dbField: 'assignedto', action: 'ASSIGNMENT_CHANGE', label: 'Personnel' },
        { field: 'Status', dbField: 'status', action: 'STATUS_CHANGE', label: 'Status' },
        { field: 'CurrentLocation', dbField: 'currentlocation', action: 'LOCATION_CHANGE', label: 'Location' },
        { field: 'AssignedProjectID', dbField: 'AssignedProjectID', action: 'PROJECT_CHANGE', label: 'Project' }
    ];

    trackedFields.forEach(({ field, dbField, action, label }) => {
        let newVal;
        if (field === 'AssignedProjectID') {
            newVal = asset.ProjectId || asset.ProjectID || asset.AssignedProjectID;
        } else {
            newVal = asset[field];
        }

        const oldVal = existing[dbField];
        
        // Only log if the field was actually sent in the request AND it's different from current
        if (newVal !== undefined && String(newVal || '').trim() !== String(oldVal || '').trim()) {
            console.log(`[HISTORY] ${label} change detected for ${id}: "${oldVal}" -> "${newVal}"`);
            logAssetHistory(id, action, oldVal || 'None', newVal || 'None', currentUser, `${label} updated`);
        }
    });

    // Propagate quantity_unit change to all descendants if this is the root asset
    const newQtyUnit = asset.quantity_unit !== undefined ? asset.quantity_unit : existing.quantity_unit;
    const rootIdForProp = String(existing.quantity_root_id || '').trim().toLowerCase();
    const currentIdForProp = String(id).trim().toLowerCase();
    const isRootAssetForProp = rootIdForProp !== '' && rootIdForProp === currentIdForProp;
    
    if (isRootAssetForProp && newQtyUnit && newQtyUnit !== existing.quantity_unit) {
      console.log(`Propagating quantity_unit change from "${existing.quantity_unit}" to "${newQtyUnit}" for root ${id}`);
      await db('assets')
        .whereRaw('LOWER(quantity_root_id) = LOWER(?)', [existing.quantity_root_id])
        .update({
          quantity_unit: newQtyUnit,
          quantity_updated_at: new Date().toISOString()
        });
      
      // Also update quantity_event_lines to keep history consistent if desired
      await db('quantity_event_lines')
        .whereIn('event_id', function() {
          this.select('id').from('quantity_events').whereRaw('LOWER(root_id) = LOWER(?)', [existing.quantity_root_id]);
        })
        .update({ unit: newQtyUnit });
    }

    // -----------------------------------------------------------------------
    // QTY INITIALIZATION BLOCK REMOVED FROM PUT HANDLER (v=6.90 FIX)
    // -----------------------------------------------------------------------
    // The `if (isInitializingQuantity) { ... UPDATE SET quantity_total=0 +
    // applyQuantityEvent(INIT) }` block was ONLY meant to run ONCE when a
    // BRAND-NEW asset was created (POST /api/assets). It was NEVER safe to
    // run on PUT /api/assets/:id (edit) because:
    //
    //   Bug 1: v6.86 stored quantity_root_id='' (empty string) not NULL on
    //          some rows. Guard `!existing.quantity_root_id || trim===''`
    //          triggered the block on EVERY edit save → total set to 0 →
    //          INIT event floors to 1 → user enters ANY qty and gets 1.
    //
    //   Bug 2: If user intentionally saved qty=0 (consumable out of stock),
    //          my previous `existingAlreadyHasQty` guard treated 0 as
    //          UNINITIALIZED → ran INIT block again → 0→2 became 1.
    //
    //   Bug 3: Even an unrelated edit (change Status / AssignedTo) hit the
    //          same INIT block because hasQuantityMutation checked form qty
    //          fields (present in DOM even if unchanged).
    //
    // CORRECT BEHAVIOR on PUT (edit): just update quantity_total /
    // quantity_available directly by delta (lines 8157-8162 + L8260-8263).
    // For NEW asset creation (POST /api/assets), the POST handler runs its
    // OWN initialization (we verify next in this commit chain).
    // -----------------------------------------------------------------------

    // Update IT details if provided
    if (asset.MACAddress !== undefined || asset.IPAddress !== undefined || asset.NetworkType !== undefined || asset.PhysicalPort !== undefined || asset.VLAN !== undefined || asset.SocketID !== undefined || asset.UserID !== undefined) {
      // Check for changes to log in audit
      const itChanges = [];
      if (asset.MACAddress !== undefined && asset.MACAddress !== (existing.MACAddress || '')) itChanges.push(`MAC: ${asset.MACAddress}`);
      if (asset.IPAddress !== undefined && asset.IPAddress !== (existing.IPAddress || '')) itChanges.push(`IP: ${asset.IPAddress}`);
      if (asset.NetworkType !== undefined && asset.NetworkType !== (existing.NetworkType || '')) itChanges.push(`Network: ${asset.NetworkType}`);
      
      if (itChanges.length > 0) {
        appendAudit({ 
          Action: 'UPDATE_IT_DETAILS', 
          User: req.headers['x-user'] || 'web', 
          AssetId: id, 
          Severity: 'INFO', 
          Details: `IT details updated: ${itChanges.join(', ')}` 
        });
      }

      const itRecord = {
          assetid: id,
          macaddress: encryptionService.encrypt(asset.MACAddress !== undefined ? asset.MACAddress : (existing.MACAddress || '')),
          ipaddress: encryptionService.encryptDeterministic(asset.IPAddress !== undefined ? asset.IPAddress : (existing.IPAddress || '')),
          networktype: asset.NetworkType !== undefined ? asset.NetworkType : (existing.NetworkType || ''),
          physicalport: asset.PhysicalPort !== undefined ? asset.PhysicalPort : (existing.PhysicalPort || ''),
          vlan: asset.VLAN !== undefined ? asset.VLAN : (existing.VLAN || ''),
          socketid: encryptionService.encrypt(asset.SocketID !== undefined ? asset.SocketID : (existing.SocketID || '')),
          userid: asset.UserID !== undefined ? asset.UserID : (existing.UserID || '')
      };

      await db('asset_it_details')
        .insert(itRecord)
        .onConflict('assetid')
        .merge();
    }

    // Handle nested components (child assets)
    if (Array.isArray(asset.components)) {
      // Get current NoQR components in components table
      const rows = await db('components').where('parentid', id).andWhere('noqr', 1).select('id');
      const currentComponents = rows.map(c => c.id);
      const updatedCompIds = [];

      for (const comp of asset.components) {
        const compId = comp.id || comp.ID;
        if (compId && currentComponents.includes(compId)) {
          // Update existing component
          await db('components')
            .where('id', compId)
            .andWhere('parentid', id)
            .update({
              itemname: comp.ItemName || '',
              make: comp.Make || '',
              model: comp.Model || '',
              srno: comp.SrNo || '',
              status: comp.Status || asset.Status || existing.status || 'In Store',
              type: comp.Type || 'Component',
              category: comp.Category || asset.Category || existing.category || '',
              lastupdated: new Date().toISOString(),
              noqr: 1
            });
          updatedCompIds.push(compId);
        } else {
          // Insert new component
          const newCompId = generateModernAssetId(asset.CurrentLocation || existing.currentlocation || '');
          await db('components').insert({
              id: newCompId,
              parentid: id,
              itemname: comp.ItemName || '',
              make: comp.Make || '',
              model: comp.Model || '',
              srno: comp.SrNo || '',
              status: comp.Status || asset.Status || existing.status || 'In Store',
              type: comp.Type || 'Component',
              category: comp.Category || asset.Category || existing.category || '',
              lastupdated: new Date().toISOString(),
              noqr: 1
          });
          updatedCompIds.push(newCompId);
        }
      }

      // Delete orphaned NoQR components
      const orphanedIds = currentComponents.filter(childId => !updatedCompIds.includes(childId));
      if (orphanedIds.length > 0) {
        await db('components').whereIn('id', orphanedIds).andWhere('parentid', id).delete();
      }
    }

    // Handle linked existing assets
    if (Array.isArray(asset.linkedIds)) {
      // 1. Identify currently linked assets from the assets table.
      const rows = await db('assets')
        .where('parentid', id)
        .select('id');
      const currentLinked = rows.map(c => c.id);
      
      // 2. Unlink those that are no longer in linkedIds
      const toUnlink = currentLinked.filter(linkId => !asset.linkedIds.includes(linkId));
      for (const unlinkId of toUnlink) {
        await db('assets').where('id', unlinkId).update({ parentid: null });
        
        appendAudit({ 
          Action: 'UNLINK_COMPONENT', 
          User: req.headers['x-user'] || 'web', 
          AssetId: unlinkId, 
          Severity: 'INFO', 
          Details: `Component unlinked from parent ${id}` 
        });
      }

      for (const linkId of asset.linkedIds) {
        // Validation: Check if asset is already assigned to a parent
        const existingAsset = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [linkId]).first();
        if (!existingAsset) continue;

        const existingParentInAssets = existingAsset.parentid;
        
        const existingComp = await db('components').whereRaw('LOWER(id) = LOWER(?)', [linkId]).first();
        const existingParentInComps = existingComp ? existingComp.parentid : null;

        // Only block if it's assigned to a DIFFERENT parent
        if ((existingParentInAssets && existingParentInAssets !== id) || 
            (existingParentInComps && existingParentInComps !== id)) {
          const actualParent = existingParentInAssets || existingParentInComps;
          return res.status(400).send(`Asset ${linkId} is already assigned to parent ${actualParent}. Remove it from its current parent first.`);
        }
        
        await db('assets').where('id', linkId).update({ parentid: id });
      }
    }

    await invalidateAssetsCache();
    res.json({ success: true });
  } catch (err) {
    console.error('Failed to update asset:', err);
    res.status(500).send('Error updating asset: ' + err.message);
  }
});

app.put('/api/orders/:orderId/status', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
  return res.status(409).json({
    success: false,
    error: 'AssetEngine cannot change commercial PO status. Status is owned by Zoho.',
    reasonCode: 'LOCAL_PO_EDIT_CONTAINED'
  });
  try {
    const { orderId } = req.params;
    const { Status } = req.body;
    await db('project_orders')
      .where('id', orderId)
      .update({ status: Status });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/assets/bulk', authenticateJWT, requirePermission('asset.delete'), async (req, res) => {
  try {
    const { ids } = req.body;
    const username = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).send('No asset IDs provided');
    }

    const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';
    if (!isAdmin) {
      await appendAudit({ Action: 'BULK_DELETE_DENIED', User: username, AssetId: ids.join(','), Severity: 'WARN', Details: 'Unauthorized bulk delete attempt' });
      return res.status(403).send('Forbidden');
    }

    const now = new Date().toISOString();
    let deletedCount = 0;

    await db.transaction(async (trx) => {
      for (const id of ids) {
        const asset = await trx('assets').where('id', id).first();
        if (!asset) continue;

        // 1. Quantity Logic for Bulk
        if (asset.quantity_root_id) {
          const isRoot = String(asset.quantity_root_id).toLowerCase() === String(id).toLowerCase();
          if (isRoot) {
            // Root: Only delete if no active children
            const activeChildren = await trx('assets')
              .where('quantity_parent_id', id)
              .andWhere(function() {
                this.where('is_deleted', 0).orWhereNull('is_deleted');
              })
              .first();
            if (activeChildren) continue; // Skip root with children
          } else {
            // Child: Return quantity to parent
            const qtyToReturn = asset.quantity_total || 0;
            const parentId = asset.quantity_parent_id;
            if (qtyToReturn > 0 && parentId) {
              await applyQuantityEvent({
                rootId: asset.quantity_root_id,
                type: INV_EVENT_TYPES.RETURN,
                actor: username,
                note: `Returned quantity from bulk soft-deleted split: ${id}`,
                lines: [
                  { assetId: parentId, deltaAvailable: qtyToReturn, deltaTotal: 0 },
                  { assetId: id, deltaAvailable: -qtyToReturn, deltaTotal: -qtyToReturn }
                ]
              });
            }
          }
        } else {
          // 2. Component Logic for Bulk
          const qtyChildren = await trx('assets').where('quantity_parent_id', id).first();
          if (qtyChildren) continue;
        }

        // Soft delete only — preserve component/parent relationships
        const prevSnap = snapshotAsset(asset);
        const changes = await trx('assets')
          .where('id', id)
          .update({ is_deleted: 1, deleted_at: now, deleted_by: username, lastupdated: now });
        if (changes > 0) {
          deletedCount++;
          await commercialProvenanceService.closeAwaitingOnRemoval({
            resourceType: 'ASSET',
            resourceId: id,
            actor: username
          }, trx);
          await recordDomainEvent({
            entityType: INV_ENTITY_TYPES.ASSET,
            entityId: id,
            type: INV_EVENT_TYPES.DELETE,
            actor: username,
            note: defaultInventoryEventNote(INV_EVENT_TYPES.DELETE),
            previousValue: prevSnap,
            newValue: { ...prevSnap, is_deleted: 1, deleted_at: now, deleted_by: username },
            extra: (asset.quantity_parent_id && Number(asset.quantity_total || 0) > 0)
              ? {
                  qty_returned_to_parent: Number(asset.quantity_total || 0),
                  parent_id: asset.quantity_parent_id,
                  quantity_root_id: asset.quantity_root_id
                }
              : null
          });
        }
      }
    });

    await appendAudit({ 
      Action: 'BULK_DELETE', 
      User: username, 
      AssetId: ids.join(','), 
      Severity: 'INFO', 
      Details: `Moved ${deletedCount} assets to Recovery Center (soft delete)` 
    });

    res.json({ success: true, count: deletedCount, message: `Moved ${deletedCount} assets to Recovery Center` });
  } catch (err) {
    console.error('Failed bulk delete:', err);
    res.status(500).send('Error in bulk deletion: ' + err.message);
  }
});

app.delete('/api/assets/:id', authenticateJWT, requirePermission('asset.delete'), async (req, res) => {
  try {
    const id = req.params.id;
    const username = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';

    // 1. Fetch asset details for assignment and mandatory field checks
    const asset = await db('assets').where('id', id).first();
    if (!asset) return res.status(404).send('Asset not found');

    // 2. Assignment Guard: Check if assigned to project or employee
    // Check project assignment
    const projectLink = await db('project_assets').whereRaw('LOWER(assetid) = LOWER(?)', [id]).first();
    if (projectLink) {
        return res.status(400).send(`Cannot delete asset: It is currently assigned to project ${projectLink.projectid}. Unassign it first.`);
    }

    // Check employee assignment
    const isAssignedToEmployee = asset.assignedto && !asset.assignedto.startsWith('Project:') && asset.assignedto !== 'General Stock';
    if (isAssignedToEmployee) {
        return res.status(400).send(`Cannot delete asset: It is currently assigned to ${asset.assignedto}. Unassign it first.`);
    }

    // 3. Quantity Tracked Asset Logic
    if (asset.quantity_root_id) {
      const isRoot = String(asset.quantity_root_id).toLowerCase() === String(id).toLowerCase();
      
      if (isRoot) {
        // --- Root Asset Deletion ---
        // Check for active children (allocations/splits)
        const activeChildren = await db('assets')
          .where('quantity_parent_id', id)
          .andWhere(function() {
            this.where('is_deleted', 0).orWhereNull('is_deleted');
          })
          .first();
        if (activeChildren) {
          return res.status(400).send('Cannot delete Root Quantity asset while active splits exist. Return or delete all splits first.');
        }
        // If no active children, we can proceed to soft-delete the root
      } else {
        // --- Child Asset (Split) Deletion ---
        // We must return the quantity back to the parent before deleting the child
        const qtyToReturn = asset.quantity_total || 0;
        const parentId = asset.quantity_parent_id;
        
        if (qtyToReturn > 0 && parentId) {
          try {
            console.log(`[QTY RETURN] Returning ${qtyToReturn} from child ${id} to parent ${parentId}`);
            await applyQuantityEvent({
              rootId: asset.quantity_root_id,
              type: INV_EVENT_TYPES.RETURN,
              actor: username,
              note: `Returned quantity from soft-deleted split: ${id}`,
              lines: [
                { assetId: parentId, deltaAvailable: qtyToReturn, deltaTotal: 0 },
                { assetId: id, deltaAvailable: -qtyToReturn, deltaTotal: -qtyToReturn }
              ]
            });
          } catch (qtyErr) {
            console.error('[QTY RETURN ERROR]', qtyErr);
            return res.status(500).send('Failed to return quantity to parent: ' + qtyErr.message);
          }
        }
      }
    // 3. Component Hierarchy Check (Non-quantity assets)
    const activeChildren = await db('assets')
      .whereRaw('LOWER(parentid) = LOWER(?)', [id.toLowerCase()])
      .andWhere(function() {
        this.where('is_deleted', 0).orWhereNull('is_deleted');
      })
      .first();
    
    if (activeChildren) {
        return res.status(400).send(`Cannot delete asset: It is a Parent Set with active members (e.g. ${activeChildren.id}). Unsplit or delete children first.`);
    }

    const qtyChildren = await db('assets').where('quantity_parent_id', id).first();
      if (qtyChildren) {
        return res.status(400).send('Cannot delete asset with quantity children');
      }
    }

    const isAdmin = req.user.role === 'admin' || req.user.role === 'superuser';
    if (!isAdmin) {
      await appendAudit({ Action: 'DELETE_DENIED', User: username, AssetId: id, Severity: 'WARN', Details: 'Unauthorized delete attempt' });
      return res.status(403).send('Forbidden');
    }

    // Soft Delete & Recovery: preserve relationships (components, parent links, project history).
    // Do NOT hard-delete component rows or clear parentid — deletion is a lifecycle flag only.
    const now = new Date().toISOString();
    const prevSnap = snapshotAsset(asset);
    const qtyReturnedMeta = {};
    if (asset.quantity_root_id && String(asset.quantity_root_id).toLowerCase() !== String(id).toLowerCase()) {
      const qtyToReturn = Number(asset.quantity_total || 0);
      if (qtyToReturn > 0 && asset.quantity_parent_id) {
        qtyReturnedMeta.qty_returned_to_parent = qtyToReturn;
        qtyReturnedMeta.parent_id = asset.quantity_parent_id;
        qtyReturnedMeta.quantity_root_id = asset.quantity_root_id;
      }
    }

    const result = await db('assets')
      .where('id', id)
      .update({
        is_deleted: 1,
        deleted_at: now,
        deleted_by: username,
        lastupdated: now
      });

    if (result > 0) {
      await recordDomainEvent({
        entityType: INV_ENTITY_TYPES.ASSET,
        entityId: id,
        type: INV_EVENT_TYPES.DELETE,
        actor: username,
        note: defaultInventoryEventNote(INV_EVENT_TYPES.DELETE),
        previousValue: prevSnap,
        newValue: { ...prevSnap, is_deleted: 1, deleted_at: now, deleted_by: username },
        extra: Object.keys(qtyReturnedMeta).length ? qtyReturnedMeta : null
      });
      await appendAudit({ Action: 'DELETE', User: username, AssetId: id, Severity: 'INFO', Details: 'Asset soft-deleted (Recovery Center); relationships preserved' });
      try {
        await commercialProvenanceService.closeAwaitingOnRemoval({
          resourceType: 'ASSET',
          resourceId: id,
          actor: username
        });
      } catch (provErr) {
        console.error('[DELETE] closeAwaitingOnRemoval', id, provErr.message);
      }
      await invalidateAssetsCache();
      res.json({ success: true, message: 'Asset moved to Recovery Center' });
    } else {
      res.status(404).send('Asset not found');
    }
  } catch (err) {
    console.error('Failed to delete asset:', err);
    res.status(500).send('Error deleting asset: ' + err.message);
  }
});

// Auth: entity-level via Recovery Center service (same interim roles as asset strategy).
app.post('/api/assets/:id/restore', authenticateJWT, requirePermission('asset.restore'), async (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const username = req.user?.username || req.user?.user_id || req.headers['x-user'] || 'web';
    if (!id) return res.status(400).json({ error: 'Asset ID is required.' });

    const result = await recoveryCenter.restoreEntity(db, INV_ENTITY_TYPES.ASSET, id, {
      actor: username,
      user: req.user,
      recordDomainEvent,
      appendAudit,
      invalidateAssetsCache,
      applyQuantityEvent
    });
    res.json({ success: true, id, message: 'Asset restored from Recovery Center', ...result });
  } catch (err) {
    console.error('Failed to restore asset:', err);
    res.status(err.status || 500).json({ error: err.message });
  }
});

app.post('/api/assets/:id/link-po-item', authenticateJWT, requirePermission('asset.edit'), async (req, res) => {
  try {
    const { id } = req.params;
    const { poItemId } = req.body;
    
    // Check if it's a permanent or temporary asset
    const isTemp = id.startsWith('MUMT-');
    
    await db.transaction(async (trx) => {
        if (isTemp) {
            await trx('temporary_assets').where('id', id).update({ linked_po_item_id: poItemId || null });
        } else {
            await trx('assets').where('id', id).update({ linked_po_item_id: poItemId || null });
        }
        
        if (poItemId) {
            const item = await trx('project_order_items').where('id', poItemId).first();
            if (item) {
                const permanentResult = await trx('assets').where('linked_po_item_id', poItemId).count('id as count').first();
                const temporaryResult = await trx('temporary_assets').where('linked_po_item_id', poItemId).count('id as count').first();
                
                const fulfilledCount = parseInt(permanentResult.count || 0) + parseInt(temporaryResult.count || 0);
                const qtyOrdered = parseFloat(item.qtyordered || item.QtyOrdered || 0);
                const newStatus = fulfilledCount >= qtyOrdered ? 'Shipped' : 'Partially Fulfilled';
                await trx('project_order_items').where('id', poItemId).update({ status: newStatus });
            }
        }
    });

    res.json({ success: true });
  } catch (err) {
    console.error('Link PO item error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/audit', authenticateJWT, async (req, res) => {
  try {
    const log = await db('audit_log').orderBy('timestamp', 'desc').limit(1000);
    res.json(normalizeResult(log));
  } catch (err) {
    console.error('Failed to fetch audit log:', err);
    res.status(500).send('Database error');
  }
});

app.get('/api/reports/asset-history', async (req, res) => {
  console.log(`[Report] Generating history report. Query:`, req.query);
  try {
    const { section, assetId, startDate, endDate } = req.query;
    
    let query = db('assets as a')
      .leftJoin('project_assets as pa', 'a.id', 'pa.assetid')
      .leftJoin('audit_log as al', 'a.id', 'al.assetid')
      .select(
        'a.*',
        'pa.projectid as ProjectID',
        'al.action as Action',
        'al.user as User',
        'al.timestamp as HistoryTimestamp',
        'al.details as Details',
        'al.severity as Severity'
      );

    if (assetId) {
      query = query.where('a.id', assetId);
    } else if (section) {
      query = query.where(function() {
        this.where('a.category', section)
          .orWhere('a.type', section)
          .orWhere('a.currentlocation', section);
      });
    }

    if (startDate) {
      query = query.where('al.timestamp', '>=', startDate);
    }
    if (endDate) {
      query = query.where('al.timestamp', '<=', endDate);
    }

    query = query.orderBy('a.id').orderBy('al.timestamp', 'desc');
    const rows = await query;

    // Group by asset for a cleaner report structure
    const report = [];
    let currentAsset = null;

    rows.forEach(row => {
      if (!currentAsset || currentAsset.ID !== row.id) {
        currentAsset = {
          ID: row.id,
          ItemName: row.itemname,
          Status: row.status,
          Type: row.type,
          Category: row.category,
          CurrentLocation: row.currentlocation,
          AssignedTo: row.assignedto,
          ProjectID: row.ProjectID,
          QuantityTotal: row.quantity_total,
          QuantityAvailable: row.quantity_available,
          QuantityUnit: row.quantity_unit,
          History: []
        };
        report.push(currentAsset);
      }

      if (row.Action) {
        currentAsset.History.push({
          Action: row.Action,
          User: row.User,
          Timestamp: row.HistoryTimestamp,
          Details: row.Details,
          Severity: row.Severity
        });
      }
    });

    res.json(report);
  } catch (err) {
    console.error('Failed to generate history report:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});



app.get('/api/qr/:id', async (req, res) => {
  const id = req.params.id;
  
  try {
    const ip = getLocalIP();
    const port = process.env.PORT || 9090;

    const project = await db('projects').where('id', id).first();
    if (project) {
      const urlText = `http://${ip}:${port}/project/${encodeURIComponent(id)}`;
      const [png, qrCode] = await Promise.all([
        qrcode.toBuffer(urlText, { width: 512 }),
        qrcode.toDataURL(urlText, { width: 512 })
      ]);
      await db('projects').where('id', id).update({ qrcode: qrCode });
      res.setHeader('Content-Type', 'image/png');
      return res.send(png);
    }

    const asset = await db('assets').where('id', id).select('qrcode').first();
    if (asset && asset.qrcode && asset.qrcode.startsWith('data:image/')) {
      const base64Data = asset.qrcode.split(',')[1];
      const img = Buffer.from(base64Data, 'base64');
      res.setHeader('Content-Type', 'image/png');
      return res.send(img);
    }

    const assetExists = await db('assets').where('id', id).first();
    if (assetExists) {
      const urlText = `http://${ip}:${port}/asset/${encodeURIComponent(id)}`;
      const [png, qrCode] = await Promise.all([
        qrcode.toBuffer(urlText, { width: 512 }),
        qrcode.toDataURL(urlText, { width: 512 })
      ]);
      await db('assets').where('id', id).update({ qrcode: qrCode });
      res.setHeader('Content-Type', 'image/png');
      return res.send(png);
    }

    const inventoryItem = await db('inventory_items').whereRaw('LOWER(id) = LOWER(?)', [id]).first();
    if (inventoryItem) {
      if (inventoryItem.qrcode && String(inventoryItem.qrcode).startsWith('data:image/')) {
        const base64Data = inventoryItem.qrcode.split(',')[1];
        const img = Buffer.from(base64Data, 'base64');
        res.setHeader('Content-Type', 'image/png');
        return res.send(img);
      }
      const host = req.get('host') || STATIC_IP || `${ip}:${port}`;
      const invPng = await qrcode.toBuffer(`http://${host}/inventory/${encodeURIComponent(id)}`, { width: 512 });
      res.setHeader('Content-Type', 'image/png');
      return res.send(invPng);
    }

    const png = await qrcode.toBuffer(id, { width: 512 });
    res.setHeader('Content-Type', 'image/png');
    res.send(png);
  } catch (e) { 
    console.error('QR API error:', e);
    res.status(500).send('QR error');
  }
})

app.post('/api/dynamic', (req, res) => {
  const { target, code } = req.body || {}
  if (!target) return res.status(400).send('target required')
  const dyn = readDynamic()
  const c = code && !dyn[code] ? code : genCode()
  dyn[c] = { target, created: new Date().toISOString(), scans: 0, events: [] }
  writeDynamic(dyn)
  appendAudit({ Action: 'DYNAMIC_CREATE', User: req.headers['x-user'] || 'web', AssetId: c, Severity: 'INFO', Details: `Dynamic created -> ${target}` })
  res.json({ code: c, url: `/d/${c}` })
})
app.put('/api/dynamic/:code', (req, res) => {
  const dyn = readDynamic()
  const c = req.params.code
  if (!dyn[c]) return res.status(404).send('Not found')
  dyn[c].target = req.body.target || dyn[c].target
  dyn[c].updated = new Date().toISOString()
  writeDynamic(dyn)
  appendAudit({ Action: 'DYNAMIC_UPDATE', User: req.headers['x-user'] || 'web', AssetId: c, Severity: 'INFO', Details: `Dynamic updated -> ${dyn[c].target}` })
  res.json({ code: c, target: dyn[c].target })
})
app.get('/api/dynamic/:code', (req, res) => {
  const dyn = readDynamic()
  const c = req.params.code
  if (!dyn[c]) return res.status(404).send('Not found')
  dyn[c].scans++
  dyn[c].events.push({ type: 'scan', timestamp: new Date().toISOString(), ip: req.ip })
  writeDynamic(dyn)
  appendAudit({ Action: 'DYNAMIC_SCAN', User: req.headers['x-user'] || 'web', AssetId: c, Severity: 'INFO', Details: `Dynamic scanned -> ${dyn[c].target}` })
  res.redirect(dyn[c].target)
})

app.get('/api/dynamic', (req, res) => {
  res.json(readDynamic())
})

app.delete('/api/dynamic/:code', authenticateJWT, requirePermission('settings.edit'), async (req, res) => {
  try {
    const c = req.params.code;
    const dyn = readDynamic();
    if (!dyn[c]) return res.status(404).send('Not found');
    
    delete dyn[c];
    writeDynamic(dyn);
    
    appendAudit({ 
        Action: 'DYNAMIC_DELETE', 
        User: req.user.username || 'web', 
        AssetId: c, 
        Severity: 'INFO', 
        Details: 'Dynamic deleted' 
    });
    
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/test-asset/:id', (req, res) => {
  res.sendFile(path.join(__dirname, '../asset-manager-frontend/test_asset_view.html'))
})

app.get('/asset/:id', (req, res) => {
  res.sendFile(path.join(__dirname, '../asset-manager-frontend/asset-view.html'))
})

app.get('/public/asset/:label', (req, res) => {
  res.sendFile(path.join(__dirname, '../asset-manager-frontend/public-view.html'))
})

app.get('/project/:id', (req, res) => {
  res.sendFile(path.join(__dirname, '../asset-manager-frontend/project-view.html'))
})

app.get('/api/assets/search', authenticateJWT, requireAnyPermission('view.assets', 'view.projects', 'view.dc'), async (req, res) => {
  const queryText = req.query.q;
  const page = parseInt(req.query.page) || 1;
  const size = parseInt(req.query.size) || 20;

  if (!queryText) return res.json({ last_page: 1, data: [] });
  
  try {
    const tokens = queryText.split(/\s+/).filter(t => t.length > 0);
    if (tokens.length === 0) return res.json({ last_page: 1, data: [] });

    let query = db('assets as a')
        .leftJoin('asset_it_details as it', 'a.id', 'it.assetid')
        .where(function() {
            this.where('a.is_deleted', 0).orWhereNull('a.is_deleted');
        });

    tokens.forEach(token => {
        const term = `%${token}%`;
        query.andWhere(function() {
            this.where('a.itemname', 'ilike', term)
                .orWhere('a.id', 'ilike', term)
                .orWhere('a.model', 'ilike', term)
                .orWhere('a.srno', 'ilike', term)
                .orWhere('a.currentlocation', 'ilike', term)
                .orWhere('a.type', 'ilike', term)
                .orWhere('a.category', 'ilike', term)
                .orWhere('a.status', 'ilike', term)
                .orWhere('a.assignedto', 'ilike', term)
                .orWhere('a.remarks', 'ilike', term)
                .orWhere('it.macaddress', 'ilike', term)
                .orWhere('it.ipaddress', 'ilike', term)
                .orWhere('it.userid', 'ilike', term)
                .orWhere('it.networktype', 'ilike', term)
                .orWhere('it.vlan', 'ilike', term)
                .orWhere('it.socketid', 'ilike', term);
        });
    });

    const totalCount = await query.clone().count('* as count').first();
    const results = await query
        .select('a.*', 'it.macaddress', 'it.ipaddress', 'it.userid', 'it.networktype', 'it.vlan', 'it.socketid')
        .orderBy('a.lastupdated', 'desc')
        .offset((page - 1) * size)
        .limit(size);

    res.json({
        last_page: Math.ceil(Number(totalCount.count) / size),
        data: normalizeResult(results)
    });
  } catch (err) {
    console.error('Asset search error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Network Scanner APIs
app.get('/api/network-info', (req, res) => {
  try {
    const nets = os.networkInterfaces();
    const result = [];
    
    // Get client IP as seen by server
    let clientIp = req.ip || req.connection.remoteAddress;
    if (clientIp.includes('::ffff:')) clientIp = clientIp.split('::ffff:')[1];
    if (clientIp === '::1') clientIp = '127.0.0.1';

    console.log(`[NetworkInfo] Detecting interfaces for client: ${clientIp}`);

    for (const name of Object.keys(nets)) {
      for (const iface of nets[name]) {
        // Node.js 18+ uses numeric family (4 or 6), older versions use 'IPv4' or 'IPv6'
        const isIPv4 = iface.family === 'IPv4' || iface.family === 4;
        
        if (isIPv4 && !iface.internal) {
          const parts = iface.address.split('.');
          const subnet = `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
          
          const isClientSubnet = clientIp.startsWith(`${parts[0]}.${parts[1]}.${parts[2]}`);
          
          result.push({
            name,
            address: iface.address,
            netmask: iface.netmask,
            subnet,
            isClientSubnet
          });
        }
      }
    }
    
    console.log(`[NetworkInfo] Found ${result.length} interfaces`);
    res.json({ interfaces: result, clientIp });
  } catch (err) {
    console.error('[NetworkInfo] Error:', err);
    res.status(500).json({ error: 'Failed to detect network info', details: err.message });
  }
});

// --- Network Scanning Helpers ---

/**
 * Robust hostname resolution for Windows environments.
 * Tries: DNS Reverse Lookup -> nbtstat (NetBIOS) -> ping -a
 */
async function resolveHostname(ip) {
  const { exec } = require('child_process');
  const util = require('util');
  const execAsync = util.promisify(exec);

  // 1. Try DNS Reverse Lookup
  try {
    const hostnames = await dns.reverse(ip);
    if (hostnames && hostnames.length > 0) {
      console.log(`[Resolve] DNS found ${ip} -> ${hostnames[0]}`);
      return hostnames[0];
    }
  } catch (e) {}

  // 2. Try nbtstat -A (NetBIOS - excellent for local Windows/Samba networks)
  try {
    const { stdout } = await execAsync(`nbtstat -A ${ip}`, { timeout: 2000 });
    // nbtstat output contains the name in a table format:
    // "    NAME           <00>  UNIQUE      Registered"
    const match = stdout.match(/\s+([A-Z0-9-]+)\s+<00>\s+UNIQUE/i);
    if (match && match[1]) {
      const name = match[1].trim();
      console.log(`[Resolve] NetBIOS found ${ip} -> ${name}`);
      return name;
    }
  } catch (e) {}

  // 3. Try ping -a (System resolver)
  try {
    const { stdout } = await execAsync(`ping -a -n 1 -w 500 ${ip}`, { timeout: 2000 });
    // ping -a output: "Pinging HOST [IP] with 32 bytes of data:"
    const match = stdout.match(/Pinging\s+([^\s\[]+)\s+\[/i);
    if (match && match[1] && match[1] !== ip) {
      console.log(`[Resolve] Ping -a found ${ip} -> ${match[1]}`);
      return match[1];
    }
  } catch (e) {}

  return 'Unknown';
}

/**
 * MAC Address to Manufacturer lookup using a public API.
 * Includes a simple cache and rate limiting (max 1 request per 600ms).
 */
const macCache = new Map();
let lastMacLookupTime = 0;
let macLookupQueue = Promise.resolve();

/**
 * Normalizes MAC address to lowercase with colons.
 */
function normalizeMac(mac) {
  if (!mac || mac === 'Unknown' || mac === 'unknown' || mac === '?') return 'Unknown';
  return mac.replace(/[:-]/g, ':').toLowerCase();
}

async function getManufacturer(mac) {
  if (!mac || mac === 'Unknown' || mac === 'unknown' || mac === '?') return 'Unknown';
  
  // Use only OUI (first 6 chars) for lookup to be faster and more private
  const cleanMac = mac.replace(/[:-]/g, '').toUpperCase().substring(0, 6);
  if (macCache.has(cleanMac)) {
    console.log(`[MAC] Cache hit for ${mac}: ${macCache.get(cleanMac)}`);
    return macCache.get(cleanMac);
  }

  // Use a queue to ensure strict rate limiting even with parallel calls
  return macLookupQueue = macLookupQueue.catch(() => {}).then(async () => {
    // Check cache again inside the queue
    if (macCache.has(cleanMac)) return macCache.get(cleanMac);

    const now = Date.now();
    const waitTime = Math.max(0, 1500 - (now - lastMacLookupTime)); 
    if (waitTime > 0) {
      await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    lastMacLookupTime = Date.now();

    const https = require('https');
    console.log(`[MAC] Looking up manufacturer for OUI ${cleanMac} (${mac})...`);
    
    return new Promise((resolve) => {
      const options = {
        hostname: 'api.macvendors.com',
        path: `/${encodeURIComponent(cleanMac)}`,
        method: 'GET',
        headers: {
          'User-Agent': 'AssetManager/1.0',
          'Accept': 'text/plain'
        },
        timeout: 5000
      };

      const req = https.get(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (res.statusCode === 200) {
            const mfg = data.trim() || 'Unknown';
            console.log(`[MAC] Result for ${mac}: ${mfg}`);
            macCache.set(cleanMac, mfg);
            resolve(mfg);
          } else if (res.statusCode === 429) {
            console.warn(`[MAC] Rate limited (429) for ${mac}`);
            resolve('Unknown (Rate Limited)');
          } else if (res.statusCode === 404) {
            console.log(`[MAC] Not found (404) for ${mac}`);
            macCache.set(cleanMac, 'Unknown');
            resolve('Unknown');
          } else {
            console.log(`[MAC] No result (Status ${res.statusCode}) for ${mac}`);
            resolve('Unknown');
          }
        });
      });

      req.on('error', (err) => {
        console.error(`[MAC] Lookup error for ${mac}:`, err.message);
        resolve('Unknown');
      });

      req.on('timeout', () => {
        req.destroy();
        console.warn(`[MAC] Lookup timeout for ${mac}`);
        resolve('Unknown (Timeout)');
      });
    });
  });
}

/* 
app.get('/api/scan', async (req, res) => {
  const target = req.query.target;
  const ports = req.query.ports;
  
  if (!target) return res.status(400).send('Target IP range required');

  try {
    console.log(`Starting discovery scan on target: ${target}`);
    
    let devices = [];
    try {
      devices = await find();
      console.log(`ARP Discovery found ${devices.length} devices in total cache`);
    } catch (arpErr) {
      console.error('ARP Discovery error (non-fatal):', arpErr);
    }

    const scanPorts = ports || '21,22,23,25,53,80,110,135,139,443,445,1433,3306,3389,5357,8080,8443';
    const options = {
      target: target,
      port: scanPorts,
      status: 'O', 
      banner: true,
      timeout: 1000, 
      concurrency: 200
    };

    const scanner = new Evilscan(options);
    const finalResults = {};
    const targetPrefix = target.includes('/') ? target.split('/')[0].split('.').slice(0, 3).join('.') : target.split('.').slice(0, 3).join('.');
    const localNets = os.networkInterfaces();
    
    for (const name of Object.keys(localNets)) {
      for (const iface of localNets[name]) {
        if (!iface.internal && (iface.family === 'IPv4' || iface.family === 4)) {
          const localEntry = {
            ip: iface.address,
            name: os.hostname() + ' (Local)',
            mac: iface.mac || 'Unknown',
            manufacturer: 'Local Interface',
            ports: [],
            status: 'online'
          };
          
          const isExactMatch = iface.address === target;
          const isSubnetMatch = iface.address.startsWith(targetPrefix);
          
          if (isExactMatch || isSubnetMatch) {
            finalResults[iface.address] = localEntry;
          }
        }
      }
    }

    devices.forEach(d => {
      if (d.ip.startsWith(targetPrefix)) {
        finalResults[d.ip] = {
          ip: d.ip,
          name: d.name && d.name !== '?' ? d.name : 'Unknown',
          mac: normalizeMac(d.mac),
          manufacturer: 'Unknown',
          ports: [],
          status: 'online'
        };
      }
    });

    scanner.on('result', (data) => {
      if (!finalResults[data.ip]) {
        finalResults[data.ip] = {
          ip: data.ip,
          name: 'Unknown',
          mac: 'Unknown',
          manufacturer: 'Unknown',
          ports: [],
          status: 'online'
        };
      }
      if (data.status === 'open' && !finalResults[data.ip].ports.includes(data.port)) {
        finalResults[data.ip].ports.push(data.port);
      }
    });

    scanner.on('error', (err) => { console.error('Scanner error:', err); });

    scanner.on('done', async () => {
      await new Promise(resolve => setTimeout(resolve, 1200));
      
      try {
        // Phase A: Resolve Hostnames (this pings the devices and populates ARP table)
        console.log(`[Scan] Starting robust hostname resolution for ${Object.keys(finalResults).length} devices...`);
        const hostnamePromises = Object.keys(finalResults).map(async (ip) => {
          const device = finalResults[ip];
          if (!device.name || device.name === 'Unknown') {
            const resolvedName = await resolveHostname(ip);
            if (resolvedName !== 'Unknown') {
              device.name = resolvedName;
            }
          }
        });
        await Promise.all(hostnamePromises);

        // Phase B: Final ARP refresh to catch MACs revealed by pings
        console.log('[Scan] Refreshing MAC addresses from ARP table...');
        try {
          const freshDevices = await find();
          freshDevices.forEach(d => {
            if (finalResults[d.ip] && (finalResults[d.ip].mac === 'Unknown')) {
               finalResults[d.ip].mac = normalizeMac(d.mac);
            }
          });
          
          const { execSync } = require('child_process');
          try {
            const stdout = execSync('arp -a').toString();
            const lines = stdout.split('\n');
            for (const line of lines) {
              const match = line.match(/(\d+\.\d+\.\d+\.\d+)\s+([0-9a-fA-F:-]{17})/);
              if (match) {
                const ip = match[1];
                const mac = normalizeMac(match[2]);
                if (finalResults[ip] && (finalResults[ip].mac === 'Unknown')) {
                  finalResults[ip].mac = mac;
                }
              }
            }
          } catch (e) {}
        } catch (e) {}

        // Phase C: Resolve Manufacturers for all found MACs
        const macToDevices = {};
        Object.values(finalResults).forEach(d => {
          if (d.mac && d.mac !== 'Unknown') {
            const norm = normalizeMac(d.mac);
            if (!macToDevices[norm]) macToDevices[norm] = [];
            macToDevices[norm].push(d);
          }
        });

        const uniqueNormMacs = Object.keys(macToDevices).filter(mac => {
          // Only lookup if any device for this MAC still has Unknown manufacturer
          return macToDevices[mac].some(d => d.manufacturer === 'Unknown');
        });

        console.log(`[Scan] Looking up manufacturers for ${uniqueNormMacs.size || uniqueNormMacs.length} unique normalized MAC addresses...`);
        
        const manufacturerPromises = uniqueNormMacs.map(async (normMac) => {
          try {
            const mfg = await getManufacturer(normMac);
            if (mfg && mfg !== 'Unknown') {
              macToDevices[normMac].forEach(d => {
                d.manufacturer = mfg;
              });
            }
          } catch (mfgErr) {
            console.error(`[Scan] Manufacturer lookup failed for ${normMac}:`, mfgErr.message);
          }
        });
        
        // Wait for manufacturers with a generous timeout (120s)
        await Promise.race([
          Promise.all(manufacturerPromises),
          new Promise(resolve => setTimeout(resolve, 120000))
        ]);

      } catch (err) {
        console.error('Post-scan processing error:', err);
      }
      
      const resultsArray = Object.values(finalResults);
      const devicesWithMfg = resultsArray.filter(d => d.manufacturer && d.manufacturer !== 'Unknown').length;
      console.log(`[Scan] Completed. Sending ${resultsArray.length} results. Devices with manufacturer: ${devicesWithMfg}`);
      
      // DEBUG: Log all results with manufacturers
      const mfgList = resultsArray.filter(d => d.manufacturer && d.manufacturer !== 'Unknown').map(d => `${d.ip} (${d.mac}): ${d.manufacturer}`);
      if (mfgList.length > 0) {
        console.log('[Scan] Final Manufacturers assigned:', mfgList.join(' | '));
      } else {
        console.warn('[Scan] NO manufacturers were assigned to the final results array!');
        console.log('[Scan] Sample result:', resultsArray[0]);
      }
      
      res.json(resultsArray);
    });

    scanner.run();
  } catch (err) {
    console.error('Scan process error:', err);
    res.status(500).send('Scan failed: ' + err.message);
  }
});
*/

// Background Network Monitor (DHCP Tracker)
let isBgScanning = false;
/*
async function runNetworkMonitor() {
  if (isBgScanning) return;
  isBgScanning = true;
  
  console.log(`[${new Date().toLocaleTimeString()}] [NetworkMonitor] Starting background IP/MAC sync...`);
  
  try {
    // 1. Get all active devices on the network using ARP discovery
    const devices = await find();
    
    let updateCount = 0;
    const now = new Date().toISOString();

    for (const device of devices) {
      if (!device.mac || device.mac === 'unknown') continue;

      // Normalize MAC for comparison
      const mac = device.mac.toLowerCase();

      // NEW: Try to resolve hostname and manufacturer for background devices if they don't have one
      let hostname = device.name && device.name !== '?' ? device.name : 'Unknown';
      if (hostname === 'Unknown' && device.ip) {
        hostname = await resolveHostname(device.ip);
      }

      let manufacturer = 'Unknown';
      if (device.mac && device.mac !== 'unknown') {
        manufacturer = await getManufacturer(device.mac);
      }

      // Check if this MAC address is linked to any asset in our database
      const existing = await db('asset_it_details')
        .whereRaw('LOWER(macaddress) = ?', [mac])
        .select('assetid', 'ipaddress', 'macaddress')
        .first();

      if (existing) {
        // If the IP has changed, update it
        if (existing.ipaddress !== device.ip) {
          console.log(`[NetworkMonitor] Detected IP change for Asset ${existing.assetid}: ${existing.ipaddress} -> ${device.ip} (MAC: ${mac}, Host: ${hostname}, Mfg: ${manufacturer})`);
          
          await db('asset_it_details')
            .where('assetid', existing.assetid)
            .update({ ipaddress: encryptionService.encryptDeterministic(device.ip) });
          
          await db('assets')
            .where('id', existing.assetid)
            .update({ lastupdated: now });

          appendAudit({
            Action: 'IP_AUTO_SYNC',
            User: 'SYSTEM',
            AssetId: existing.assetid,
            Severity: 'INFO',
            Details: `Automatically updated IP from ${existing.ipaddress} to ${device.ip} (Hostname: ${hostname}, Manufacturer: ${manufacturer}) based on background network scan.`
          });
          
          updateCount++;
        }
      }
    }

    if (updateCount > 0) {
      console.log(`[NetworkMonitor] Finished. Updated ${updateCount} assets with new IP addresses.`);
    } else {
      console.log(`[NetworkMonitor] Finished. No IP changes detected for known MAC addresses.`);
    }

  } catch (err) {
    console.error('[NetworkMonitor] Background sync error:', err);
  } finally {
    isBgScanning = false;
  }
}

// Run every 5 minutes
/*
const MONITOR_INTERVAL = 5 * 60 * 1000;
setInterval(runNetworkMonitor, MONITOR_INTERVAL);

// Initial run after server starts
setTimeout(runNetworkMonitor, 15000);
*/

app.get('/api/arri/customers', async (req, res) => {
    console.log('[ARRI] Fetching customers from arri_clients...');
    try {
        const { search } = req.query;
        let query = dbService('arri_clients');
        
        if (search) {
            query = query.where(function() {
                this.where('name', 'ilike', `%${search}%`)
                    .orWhere('contactperson', 'ilike', `%${search}%`)
                    .orWhere('contactno', 'ilike', `%${search}%`)
                    .orWhere('email', 'ilike', `%${search}%`);
            });
        }
        
        const customers = await query.orderBy('name', 'asc');
        res.json(normalizeResult(customers));
    } catch (err) {
        console.error('Failed to fetch ARRI customers:', err);
        res.status(500).send('Database error');
    }
});

// ARRI Job Card Endpoints
app.get('/api/arri/job-cards', async (req, res) => {
    console.log('[ARRI] Fetching job cards...');
    try {
        const { search } = req.query;
        let query = dbService('arri_job_cards');
        
        if (search) {
            query = query.where(function() {
                this.where('jobcardno', 'ilike', `%${search}%`)
                    .orWhere('customername', 'ilike', `%${search}%`)
                    .orWhere('serialno', 'ilike', `%${search}%`);
            });
        }
        
        const jobCards = await query.orderBy('created_at', 'desc');
        res.json(normalizeResult(jobCards));
    } catch (err) {
        console.error('Failed to fetch Job Cards:', err);
        res.status(500).send('Database error');
    }
});

app.get('/api/arri/job-cards/:no', async (req, res) => {
    try {
        const jc = await dbService('arri_job_cards').where('jobcardno', req.params.no).first();
        if (!jc) return res.status(404).send('Job Card not found');
        res.json(normalizeResult(jc));
    } catch (err) {
        res.status(500).send('Database error');
    }
});

// Google Sheets Sync Endpoint
app.post('/api/arri/sync-sheets', async (req, res) => {
    console.log('[ARRI] Syncing to Google Sheets...');
    try {
        const jobCards = await dbService('arri_job_cards').orderBy('created_at', 'desc');
        const result = await googleSheetsService.syncJobCards(normalizeResult(jobCards));
        res.json(result);
    } catch (err) {
        console.error('[ARRI] Sheets Sync Error:', err.message);
        res.status(500).send('Google Sheets Sync Failed: ' + err.message);
    }
});

app.get('/api/arri/next-jc-id', async (req, res) => {
    try {
        // Find the latest job card by looking at the highest sequence number for the current year
        const currentYear = new Date().getFullYear().toString().slice(-2);
        const jobCards = await dbService('arri_job_cards')
            .where('jobcardno', 'like', `JC_%_${currentYear}`)
            .select('jobcardno');
        
        let maxId = 0;

        jobCards.forEach(jc => {
            if (jc.jobcardno) {
                const parts = jc.jobcardno.split('_');
                if (parts.length >= 3) {
                    const seq = parseInt(parts[1]);
                    const yearPart = parts[2];
                    if (!isNaN(seq) && yearPart === currentYear && seq > maxId) {
                        maxId = seq;
                    }
                }
            }
        });

        const nextId = maxId + 1;
        res.json({ id: nextId.toString().padStart(4, '0') });
    } catch (err) {
        console.error('[ARRI] ID Error:', err);
        res.status(500).send('Database error');
    }
});

app.post('/api/arri/job-cards', async (req, res) => {
    try {
        const rawData = req.body;
        
        // Sanitize numeric values to prevent 500 errors
        let estValue = parseFloat(rawData.estimatedValue);
        if (isNaN(estValue)) estValue = 0;

        const dbData = {
            jobcardno: rawData.jobCardNo,
            date: rawData.jobDate,
            customername: rawData.customerName,
            customeraddress: rawData.customerAddress,
            contactperson: rawData.contactPerson,
            contactno: rawData.contactNo,
            brandmake: rawData.brandMake,
            modelname: rawData.modelName,
            serialno: rawData.serialNo,
            receivingengineer: rawData.receivingEngineer,
            acc1: rawData.acc1,
            acc2: rawData.acc2,
            acc3: rawData.acc3,
            acc4: rawData.acc4,
            typeamc: rawData.typeAMC === true || rawData.typeAMC === 'true',
            typewarranty: rawData.typeWarranty === true || rawData.typeWarranty === 'true',
            typenowarranty: rawData.typeNoWarranty === true || rawData.typeNoWarranty === 'true',
            typeother: rawData.typeOther === true || rawData.typeOther === 'true',
            reportedproblem: rawData.reportedProblem,
            actiontaken: rawData.actionTaken,
            faultfound: rawData.faultFound,
            faultsn: rawData.faultSN,
            partsreplaced: rawData.partsReplaced,
            partssn: rawData.partsSN,
            conclusion: rawData.conclusion,
            invoiceto: rawData.invoiceTo,
            invoiceno: rawData.invoiceNo,
            invoicedate: rawData.invoiceDate,
            estimatedvalue: estValue,
            status: rawData.status || 'Pending'
        };

        // 2. Handle Client Upsert
        if (dbData.customername) {
            const existingClient = await dbService('arri_clients')
                .whereRaw('LOWER(name) = LOWER(?)', [dbData.customername.trim()])
                .first();
            
            const clientData = {
                name: dbData.customername.trim(),
                address: dbData.customeraddress,
                contactperson: dbData.contactperson,
                contactno: dbData.contactno
            };
            
            if (existingClient) {
                await dbService('arri_clients').where('id', existingClient.id).update(clientData);
            } else {
                await dbService('arri_clients').insert(clientData);
            }
        }

        // 3. Handle Job Card Upsert
        const existingJC = await dbService('arri_job_cards')
            .where('jobcardno', dbData.jobcardno)
            .first();

        if (existingJC) {
            await dbService('arri_job_cards').where('jobcardno', dbData.jobcardno).update(dbData);
            res.json({ success: true, action: 'updated' });
        } else {
            await dbService('arri_job_cards').insert(dbData);
            res.json({ success: true, action: 'created' });
        }
    } catch (err) {
        console.error('[ARRI] Save failed:', err);
        res.status(500).send('Database error: ' + err.message);
    }
});

const PORT = process.env.PORT || 9090
// 5. Update Project (e.g., for Kanban status moves or details editing)
app.patch('/api/external/projects/:id', checkApiKey, async (req, res) => {
    try {
        const { id } = req.params;
        const updates = req.body;
        
        // Build dynamic update query
        const allowedFields = ['ProjectName', 'ClientName', 'Status', 'Description', 'StartDate', 'EndDate', 'Location', 'Currency', 'OwnerEmail', 'CoordinatorEmail'];
        const fields = Object.keys(updates).filter(key => allowedFields.includes(key));
        
        if (fields.length === 0) return res.status(400).json({ error: 'No valid fields to update' });

        const updateData = {};
        fields.forEach(f => updateData[f.toLowerCase()] = updates[f]);
        updateData.updated_at = new Date().toISOString();

        const result = await db('projects').where('id', id).update(updateData);

        if (result > 0) {
            // Regenerate QR code if relevant fields changed
            const relevantFields = ['ProjectName', 'ClientName', 'Location', 'Status', 'Description', 'StartDate', 'EndDate', 'OwnerEmail', 'CoordinatorEmail'];
            if (fields.some(f => relevantFields.includes(f))) {
                try {
                    const project = await db('projects').where('id', id).first();
                    if (project) {
                        const ip = getLocalIP();
                        const port = process.env.PORT || 9090;
                        
                        // Use the new standardized Project QR payload generator
                        const qrPayload = generateProjectQRPayload(normalizeResult(project), ip, port);
                        
                        const qrCode = await qrcode.toDataURL(JSON.stringify(qrPayload), { width: 512 });
                        await db('projects').where('id', id).update({ qrcode: qrCode });
                    }
                } catch (qrErr) {
                    console.error('Failed to regenerate project QR code (external):', qrErr);
                }
            }

            // Log the change
            appendAudit({ 
                Action: 'EXTERNAL_UPDATE_PROJECT', 
                User: 'External API', 
                AssetId: id, 
                Severity: 'INFO', 
                Details: `Updated ${fields.join(', ')} for project ${id}` 
            });
            res.json({ success: true });
        } else {
            res.status(404).json({ error: 'Project not found' });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 6. Get Single Project Details
app.get('/api/external/projects/:id', checkApiKey, async (req, res) => {
    try {
        const { id } = req.params;
        const project = await db('projects').whereRaw('LOWER(id) = LOWER(?)', [id]).first();
        
        if (project) {
            const assets = await db('assets as a')
                .join('project_assets as pa', 'a.id', 'pa.assetid')
                .whereRaw('LOWER(pa.projectid) = LOWER(?)', [id])
                .select('a.*');
            
            res.json({ ...normalizeResult(project), assets: normalizeResult(assets) });
        } else {
            res.status(404).json({ error: 'Project not found' });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// OCR and Document Export Helpers
function detectTable(text) {
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) return false;
    
    let tableIndicators = 0;
    for (const line of lines) {
        // Detect columns via 2+ spaces, tabs, or piped characters
        const hasColumns = line.match(/\t/) || line.match(/ {2,}/) || (line.match(/\|/) && line.split('|').length > 2);
        const hasNumbers = line.match(/\d+\.\d{2}/) || line.match(/\$\s*\d+/);
        
        if (hasColumns || hasNumbers) {
            tableIndicators++;
        }
    }
    // If more than 30% of lines look like table rows, consider it a table
    return tableIndicators > lines.length * 0.3;
}

// OCR and Document Export Endpoints
// --- Document AI Configuration ---
const DOC_AI_CONFIG = {
    // URL for the Document AI Service
    apiUrl: 'http://192.168.6.123:8000/api/v1/process/hybrid',
    timeout: 300000 // 300 second timeout
};

// --- Legacy Pro OCR Configuration (Kept for reference but disabled per user request) ---
const OCR_CONFIG = {
    tesseract: 'C:\\Program Files\\Tesseract-OCR',
    ghostscript: 'C:\\Program Files\\gs\\gs10.06.0\\bin',
    ocrmypdf: 'C:\\Users\\Admin\\AppData\\Roaming\\Python\\Python314\\Scripts\\ocrmypdf.exe'
};

// Function to process with external Document AI
async function processWithDocumentAI(buffer, originalName, mimetype) {
    try {
        const base64Content = buffer.toString('base64');
        const payload = { 
            source: { 
                content: base64Content,
                name: originalName,
                mime_type: mimetype
            }, 
            tasks: ["all"], 
            options: { ocr_model: "tesseract-ocr" } 
        };

        console.log(`\n********************************************************************************`);
        console.log(`OCR: Sending ${originalName} (${mimetype}) to Document AI at ${DOC_AI_CONFIG.apiUrl}...`);
        console.log(`********************************************************************************\n`);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), DOC_AI_CONFIG.timeout);

        const response = await fetch(DOC_AI_CONFIG.apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`AI Processing failed: ${response.status} ${errorText}`);
        }

        const result = await response.json();
        const data = result.data || result;

        // Map AI results to standard blocks format
        let blocks = [];
        const fullText = data.text || 
                        (data.ocr_results && data.ocr_results.map(r => r.text).join('\n')) ||
                        (data.analyzeResult && data.analyzeResult.content);
        
        if (data.ocr_results) {
             // ... existing mapping logic ...
             // For brevity, we'll return the raw result + text for now as the frontend handles it
             blocks = []; // The frontend integration_client.js seems to handle the raw response
        }

        return { 
            text: fullText || '', 
            blocks: blocks, // simplified for proxy
            raw: result,
            status: 'success' 
        };
    } catch (err) {
        console.error('Document AI Error:', err);
        throw err;
    }
}

async function processToExcelAI(buffer, originalName, mimetype) {
    const url = DOC_AI_CONFIG.apiUrl.replace('/process/hybrid', '/process/excel');
    console.log(`OCR: Sending ${originalName} (${mimetype}) to Document AI Excel endpoint at ${url}...`);
    const base64Content = buffer.toString('base64');
    const payload = { 
        source: { content: base64Content, name: originalName, mime_type: mimetype }, 
        tasks: ["all"], options: { ocr_model: "tesseract-ocr", layout_model: "yolo_layout_v1" } 
    };
    
    const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    
    if (!response.ok) throw new Error(`Excel AI failed: ${response.status} ${await response.text()}`);
    return await response.blob();
}

async function processToExcelAIV2(buffer, originalName) {
    const url = DOC_AI_CONFIG.apiUrl.replace('/process/hybrid', '/process/v2/excel');
    console.log(`OCR: Sending ${originalName} to Document AI V2 Excel endpoint at ${url}...`);
    const base64Content = buffer.toString('base64');
    
    // V2 Payload Structure
    const payload = {
        file_content: base64Content,
        filename: originalName,
        options: {}
    };
    
    const response = await fetch(url, {
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify(payload)
    });
    
    if (!response.ok) throw new Error(`Excel V2 AI failed: ${response.status} ${await response.text()}`);
    return await response.blob();
}

async function extractColumnAI(buffer, originalName, mimetype, keywords) {
    const url = DOC_AI_CONFIG.apiUrl.replace('/process/hybrid', '/process/extract-column');
    console.log(`OCR: Sending ${originalName} (${mimetype}) to Document AI Extraction endpoint at ${url}...`);
    const base64Content = buffer.toString('base64');
    const payload = { 
        source: { content: base64Content, name: originalName, mime_type: mimetype }, 
        tasks: ["all"], options: { ocr_model: "tesseract-ocr", keywords: keywords } 
    };
    
    const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    
    if (!response.ok) throw new Error(`Extraction AI failed: ${response.status} ${await response.text()}`);
    return await response.json();
}


async function processFileWithProMode(inputBuffer, originalName, mimetype) {
    // This function is now redirected to Document AI per user request
    return processWithDocumentAI(inputBuffer, originalName, mimetype);
}

app.get('/api/ocr/history', (req, res) => {
    try {
        if (!fs.existsSync(uploadsDir)) return res.json([]);
        
        const files = fs.readdirSync(uploadsDir)
            .filter(f => f.startsWith('ocr_pro_') && f.endsWith('.pdf'))
            .map(f => {
                const stats = fs.statSync(path.join(uploadsDir, f));
                const jsonPath = path.join(uploadsDir, f.replace('.pdf', '.json'));
                const hasBlocks = fs.existsSync(jsonPath);
                
                return {
                    name: f,
                    url: `/uploads/${f}`,
                    date: stats.mtime,
                    size: stats.size,
                    hasBlocks: hasBlocks
                };
            })
            .sort((a, b) => b.date - a.date);
            
        res.json(files);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/ocr/history/:filename/blocks', (req, res) => {
    try {
        const filename = req.params.filename;
        const jsonPath = path.join(uploadsDir, filename.replace('.pdf', '.json'));
        
        if (!fs.existsSync(jsonPath)) {
            return res.status(404).json({ error: 'Blocks not found' });
        }
        
        const blocks = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        res.json(blocks);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- Company Template API (Moved to prevent catch-all interception) ---

app.get('/api/company-templates', authenticateJWT, async (req, res) => {
    try {
        const templates = await db('company_templates').orderBy('name');
        res.json({ success: true, templates: normalizeResult(templates) });
    } catch (err) {
        console.error('Error fetching company templates:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/company-templates', authenticateJWT, requirePermission('settings.edit'), async (req, res) => {
    try {
        const { name, company_name, address, gst, cin, pan, state_name, state_code, is_default } = req.body;
        
        if (!name || !company_name) {
            return res.status(400).json({ success: false, error: 'Template name and Company Name are required' });
        }

        await db.transaction(async (trx) => {
            if (is_default) {
                await trx('company_templates').update({ is_default: 0 });
            }

            const [id] = await trx('company_templates').insert(normalizeDBData({
                name, 
                company_name, 
                address, 
                gst, 
                cin,
                pan: pan || null,
                state_name, 
                state_code, 
                is_default: is_default ? 1 : 0
            })).returning('id');
            
            res.json({ success: true, id: id.id || id });
        });
    } catch (err) {
        console.error('Error creating company template:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/company-templates/:id', authenticateJWT, requirePermission('settings.edit'), async (req, res) => {
    try {
        const { id } = req.params;
        const { name, company_name, address, gst, cin, pan, state_name, state_code, is_default } = req.body;

        await db.transaction(async (trx) => {
            if (is_default) {
                await trx('company_templates').update({ is_default: 0 });
            }

            await trx('company_templates')
                .where('id', id)
                .update(normalizeDBData({
                    name, 
                    company_name, 
                    address, 
                    gst, 
                    cin,
                    pan: pan || null,
                    state_name, 
                    state_code, 
                    is_default: is_default ? 1 : 0, 
                    updated_at: new Date().toISOString()
                }));
            
            res.json({ success: true });
        });
    } catch (err) {
        console.error('Error updating company template:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/company-templates/:id', authenticateJWT, requirePermission('settings.edit'), async (req, res) => {
    try {
        const { id } = req.params;
        await db('company_templates').where('id', id).delete();
        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting company template:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/ocr/history/:filename/blocks', express.json({ limit: '100mb' }), (req, res) => {
    try {
        const filename = req.params.filename;
        const blocks = req.body.blocks;
        
        console.log(`OCR: Saving blocks for ${filename}...`);
        
        if (!filename.startsWith('ocr_pro_') || !filename.endsWith('.pdf')) {
            console.error(`OCR Save Error: Invalid filename ${filename}`);
            return res.status(400).json({ error: 'Invalid filename' });
        }
        
        if (!Array.isArray(blocks)) {
            console.error('OCR Save Error: Blocks is not an array', typeof blocks);
            return res.status(400).json({ error: 'Blocks must be an array' });
        }
        
        const jsonPath = path.join(uploadsDir, filename.replace('.pdf', '.json'));
        fs.writeFileSync(jsonPath, JSON.stringify(blocks, null, 2));
        
        console.log(`OCR: Blocks saved successfully to ${jsonPath}`);
        res.json({ success: true });
    } catch (err) {
        console.error('OCR Save Exception:', err);
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/ocr/history/:filename', (req, res) => {
    try {
        const filename = req.params.filename;
        if (!filename.startsWith('ocr_pro_') || !filename.endsWith('.pdf')) {
            return res.status(400).json({ error: 'Invalid filename' });
        }
        
        const filePath = path.join(uploadsDir, filename);
        const jsonPath = path.join(uploadsDir, filename.replace('.pdf', '.json'));
        
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
            if (fs.existsSync(jsonPath)) {
                fs.unlinkSync(jsonPath);
            }
            res.json({ success: true });
        } else {
            res.status(404).json({ error: 'File not found' });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/* 
app.post('/api/ocr/process', ocrUpload.single('document'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No document uploaded' });
        }

        const buffer = req.file.buffer;
        const mimetype = req.file.mimetype;
        const originalName = req.file.originalname;

        console.log(`OCR: Processing ${originalName} (${mimetype}) using Document AI...`);
        const result = await processWithDocumentAI(buffer, originalName, mimetype);
        
        // Save initial blocks to JSON for persistence if we have a way to track it
        // For now, we return the result directly as requested
        res.json({ 
            text: result.text, 
            blocks: result.blocks, 
            isPro: true,
            status: result.status,
            data: result.data || result // Include full data for potential download links
        });
        
        console.log(`OCR: Document AI processing completed for ${originalName}.`);
    } catch (err) {
        console.error('OCR Processing error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/ocr/excel', ocrUpload.single('document'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No document uploaded' });
        
        console.log(`OCR: Generating Excel for ${req.file.originalname}...`);
        const blob = await processToExcelAI(req.file.buffer, req.file.originalname, req.file.mimetype);
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="processed_${req.file.originalname}.xlsx"`);
        
        const arrayBuffer = await blob.arrayBuffer();
        res.send(Buffer.from(arrayBuffer));
    } catch (err) {
        console.error('Excel Processing error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/ocr/v2/excel', ocrUpload.single('document'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No document uploaded' });
        
        console.log(`OCR: Generating V2 Excel for ${req.file.originalname}...`);
        const blob = await processToExcelAIV2(req.file.buffer, req.file.originalname);
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="structured_${req.file.originalname}.xlsx"`);
        
        const arrayBuffer = await blob.arrayBuffer();
        res.send(Buffer.from(arrayBuffer));
    } catch (err) {
        console.error('Excel V2 Processing error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/ocr/extract-column', ocrUpload.single('document'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: 'No document uploaded' });
        
        console.log(`OCR: Extracting column for ${req.file.originalname}...`);
        let keywords = ["description", "product", "particulars", "item"];
        if (req.body.keywords) {
            try {
                keywords = JSON.parse(req.body.keywords);
            } catch (e) {
                // If sent as simple comma-separated string or just plain text
                keywords = req.body.keywords.split(',').map(k => k.trim());
            }
        }
        
        const result = await extractColumnAI(req.file.buffer, req.file.originalname, req.file.mimetype, keywords);
        res.json(result);
    } catch (err) {
        console.error('Extraction Processing error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/ocr/export/pdf', express.json({ limit: '100mb' }), async (req, res) => {
    try {
        const { blocks, filename } = req.body;
        if (!blocks || !Array.isArray(blocks)) return res.status(400).send('No blocks to export');

        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
        
        let page = pdfDoc.addPage();
        const { width, height } = page.getSize();
        
        const margin = 50;
        const maxWidth = width - (margin * 2);
        let yOffset = height - margin;

        // Add Header
        page.drawText('OCR EXTRACTED DOCUMENT', {
            x: margin,
            y: yOffset,
            size: 16,
            font: fontBold,
            color: rgb(0.1, 0.4, 0.7),
        });
        yOffset -= 20;

        page.drawText(`Source: ${filename || 'Unknown'}`, {
            x: margin,
            y: yOffset,
            size: 9,
            font: font,
            color: rgb(0.5, 0.5, 0.5),
        });
        yOffset -= 30;

        // Draw a separator line
        page.drawLine({
            start: { x: margin, y: yOffset + 10 },
            end: { x: width - margin, y: yOffset + 10 },
            thickness: 1,
            color: rgb(0.8, 0.8, 0.8),
        });

        for (const block of blocks) {
            const isTable = block.type === 'table';
            const isHeader = block.type === 'header';
            
            let currentFont = font;
            let fontSize = 10;
            let color = rgb(0, 0, 0);

            if (isHeader) {
                currentFont = fontBold;
                fontSize = 14;
                color = rgb(0.2, 0.2, 0.2);
            } else if (isTable) {
                currentFont = fontMono;
                fontSize = 8;
            }

            const textLines = block.text.split('\n');
            const wrappedLines = [];
            
            // Simple line wrapping
            const charsPerLine = isTable ? 100 : 85;
            for (const line of textLines) {
                if (line.length > charsPerLine) {
                    let remaining = line;
                    while (remaining.length > 0) {
                        wrappedLines.push(remaining.substring(0, charsPerLine));
                        remaining = remaining.substring(charsPerLine);
                    }
                } else {
                    wrappedLines.push(line);
                }
            }

            const lineHeight = fontSize + 4;
            const blockHeight = (wrappedLines.length * lineHeight) + (isTable ? 15 : 10);

            // Page break check
            if (yOffset - blockHeight < margin) {
                page = pdfDoc.addPage();
                yOffset = height - margin;
                
                // Add tiny header on new page
                page.drawText(`${filename} (continued...)`, {
                    x: margin,
                    y: height - 25,
                    size: 8,
                    font: font,
                    color: rgb(0.7, 0.7, 0.7),
                });
                yOffset -= 30;
            }

            // Table Background
            if (isTable) {
                page.drawRectangle({
                    x: margin - 5,
                    y: yOffset - blockHeight + 5,
                    width: maxWidth + 10,
                    height: blockHeight,
                    color: rgb(0.98, 0.98, 1),
                    borderColor: rgb(0.85, 0.85, 0.9),
                    borderWidth: 0.5
                });
                yOffset -= 5;
            }

            for (const line of wrappedLines) {
                page.drawText(line.trim(), {
                    x: margin + (isTable ? 5 : 0),
                    y: yOffset,
                    size: fontSize,
                    font: currentFont,
                    color: color,
                });
                yOffset -= lineHeight;
            }
            
            yOffset -= (isHeader ? 15 : 10); // Space after block
        }

        // Add Footer with Page Numbers
        const pages = pdfDoc.getPages();
        for (let i = 0; i < pages.length; i++) {
            const p = pages[i];
            p.drawText(`Page ${i + 1} of ${pages.length}`, {
                x: width / 2 - 30,
                y: 20,
                size: 8,
                font: font,
                color: rgb(0.6, 0.6, 0.6),
            });
        }

        const pdfBytes = await pdfDoc.save();
        
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${filename || 'exported'}.pdf`);
        res.send(Buffer.from(pdfBytes));
    } catch (err) {
        console.error('PDF Export error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/ocr/export/excel', express.json({ limit: '100mb' }), (req, res) => {
    try {
        const { blocks, text, filename } = req.body;
        console.log(`OCR: Exporting to Excel. Blocks: ${blocks ? blocks.length : 0}, Filename: ${filename}`);
        if (!blocks && !text) return res.status(400).send('No data to export');

        let rows = [];
        if (blocks && Array.isArray(blocks)) {
            blocks.forEach(block => {
                if (block.type === 'table') {
                    const tableLines = block.text.split('\n');
                    tableLines.forEach(line => {
                        if (line.trim()) {
                            // Split by multiple spaces or tabs
                            rows.push(line.split(/ {2,}|\t+/).map(c => c.trim()));
                        }
                    });
                    rows.push([]); // Add empty row after table
                } else {
                    rows.push([block.text]);
                    rows.push([]); // Add empty row after block
                }
            });
        } else {
            // Fallback to text splitting
            rows = text.split('\n').map(line => line.split(/\t| {2,}/));
        }

        const ws = XLSX.utils.aoa_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Extracted Data");

        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=${filename || 'exported'}.xlsx`);
        res.send(buf);
    } catch (err) {
        console.error('Excel Export error:', err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/ocr/export/word', express.json({ limit: '100mb' }), async (req, res) => {
    try {
        const { blocks, text, filename } = req.body;
        console.log(`OCR: Exporting to Word. Blocks: ${blocks ? blocks.length : 0}, Filename: ${filename}`);
        if (!blocks && !text) return res.status(400).send('No data to export');

        const children = [];

        if (blocks && Array.isArray(blocks)) {
            blocks.forEach(block => {
                const isHeader = block.type === 'header';
                const isTable = block.type === 'table';

                if (isHeader) {
                    children.push(new Paragraph({
                        children: [new TextRun({ text: block.text, bold: true, size: 28 })],
                        spacing: { before: 400, after: 200 }
                    }));
                } else if (isTable) {
                    const tableLines = block.text.split('\n');
                    tableLines.forEach(line => {
                        if (line.trim()) {
                            children.push(new Paragraph({
                                children: [new TextRun({ text: line, font: 'Courier New', size: 18 })],
                                spacing: { after: 100 }
                            }));
                        }
                    });
                    children.push(new Paragraph({ children: [] })); // spacer
                } else {
                    block.text.split('\n').forEach(line => {
                        children.push(new Paragraph({
                            children: [new TextRun({ text: line, size: 22 })],
                            spacing: { after: 150 }
                        }));
                    });
                    children.push(new Paragraph({ children: [] })); // spacer
                }
            });
        } else {
            text.split('\n').forEach(line => {
                children.push(new Paragraph({
                    children: [new TextRun(line)],
                }));
            });
        }

        const doc = new Document({
            sections: [{
                properties: {},
                children: children,
            }],
        });

        const buf = await Packer.toBuffer(doc);
        
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename=${filename || 'exported'}.docx`);
        res.send(buf);
    } catch (err) {
        console.error('Word Export error:', err);
        res.status(500).json({ error: err.message });
    }
});
*/

app.post('/api/assets/split', authenticateJWT, requirePermission('asset.break'), async (req, res) => {
  try {
    const { parentId, serials, quantity, autoAssign, projectId } = req.body;
    console.log(`[SPLIT] Request for Parent: ${parentId}, Serials: ${serials ? serials.join(', ') : 'None'}, Qty: ${quantity || 'None'}`);
    
    if (!parentId || (!serials && !quantity)) {
      return res.status(400).json({ error: 'Parent ID and either serial numbers or quantity required' });
    }

    let parent = await db('assets').whereRaw('LOWER(id) = LOWER(?)', [parentId]).first();
    parent = normalizeResult(parent);
    
    if (!parent) return res.status(404).json({ error: 'Parent asset not found' });

    const ts = new Date().toISOString();
    const actor = getRequestActor(req);
    const quantityMode = Boolean(quantity && (!serials || serials.length === 0));

    if (quantityMode) {
      const qtyToSplit = parseFloat(quantity);
      try {
        const broken = await breakService.breakQuantity({
          holdingType: 'ASSET',
          parentId,
          mode: 'BREAK',
          amount: qtyToSplit,
          actor,
          host: resolveRequestHost(req)
        });
        const assets = broken.children || [];
        return res.json({
          success: true,
          count: qtyToSplit,
          assets,
          shimmedToBreak: true,
          delegatedToBreak: true
        });
      } catch (err) {
        return sendBreakError(res, err);
      }
    }

    return sendLifecycleContained(
      res,
      410,
      'LEGACY_SPLIT_CONTAINED',
      'Legacy serial Split is disabled. Use Break to individualize quantity.'
    );

    let projectName = projectId || 'N/A';
    let projectInitials = 'NA';
    try {
        const project = await db('projects').where('id', projectId).select('projectname', 'initials').first();
        if (project) {
            projectName = project.projectname;
            projectInitials = project.initials || 'NA';
        }
    } catch (err) {
        console.warn(`[SPLIT] Could not fetch project name for ${projectId}:`, err.message);
    }

    await db.transaction(async (trx) => {
        await legacyBreakContainment.assertQuantityMutationAllowed({
          resourceType: 'ASSET',
          resourceId: parentId,
          operation: 'SERIAL_SPLIT',
          trx
        });

        const createdChildren = [];
        let splitCount = 0;

            // --- SERIAL-BASED SPLIT (Existing Logic for Serialized Items) ---
            let parentSrNo = parent.SrNo || parent.srno;
            if (parentSrNo) {
                parentSrNo = encryptionService.universalDecrypt(parentSrNo);
            }

            const currentSerials = (parentSrNo || '').split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);
            const newSerials = currentSerials.filter(sn => !serials.includes(sn));
            splitCount = currentSerials.length - newSerials.length;

            if (splitCount === 0) {
                throw new Error('None of the selected serial numbers were found in this batch');
            }

            // 1. Force Sync Parent Quantity
            await trx('assets')
                .whereRaw('LOWER(id) = LOWER(?)', [parentId])
                .update({
                    quantity_total: newSerials.length,
                    quantity_available: newSerials.length,
                    srno: encryptionService.encryptDeterministic(newSerials.join(', ')),
                    lastupdated: ts
                });

            // 2. Create Children
            for (const sn of serials) {
                const childId = generateModernAssetId(parent.CurrentLocation, parent.Type);
                const qrDataUrl = await breakService.buildQrDataUrl(resolveRequestHost(req), 'asset', childId);
                
                let status = parent.Status;
                let assignedTo = parent.AssignedTo;
                let clientLabel = null;
                
                if (autoAssign) {
                    status = 'Assigned';
                    assignedTo = autoAssign;
                } else if (projectId) {
                    status = 'Project';
                    assignedTo = `Project: ${projectName}`;
                    const assetParts = childId.split('-');
                    const assetKind = assetParts[0] || 'AST';
                    const sixDigitCode = assetParts[3] || '000000';
                    clientLabel = `${assetKind}-${projectInitials}-${sixDigitCode}`;
                }

                const childRecord = normalizeDBData({
                    id: childId,
                    itemname: parent.ItemName,
                    itemdescription: parent.ItemDescription,
                    status: status,
                    make: parent.Make,
                    model: parent.Model,
                    srno: encryptionService.encryptDeterministic(sn),
                    type: parent.Type,
                    category: parent.Category,
                    icon: parent.Icon,
                    isplaceholder: 0,
                    parentid: parentId,
                    currentlocation: parent.CurrentLocation,
                    dispatchreceivedt: parent.DispatchReceiveDt,
                    purchasedetails: parent.PurchaseDetails,
                    remarks: parent.Remarks,
                    purpose: parent.Purpose,
                    lastupdated: ts,
                    qrcode: qrDataUrl,
                    assignedto: assignedTo,
                    client_label: clientLabel,
                    noqr: parent.NoQR,
                    warranty_months: parent.WarrantyMonths || 0,
                    amc_months: parent.AMCMonths || 0,
                    asset_value: (parent.AssetValue || 0) / (currentSerials.length || 1),
                    currency: parent.Currency || 'INR',
                    purchasedate: parent.PurchaseDate,
                    product_id: parent.ProductId || parent.product_id || null,
                    is_quantity_tracked: 0,
                    is_batch: 0
                });

                await trx('assets').insert(childRecord);
                createdChildren.push(childRecord);

                if (projectId) {
                    await trx('project_assets').insert({
                        projectid: projectId,
                        assetid: childId,
                        assigneddate: ts,
                        type: 'Permanent'
                    }).onConflict(['projectid', 'assetid']).merge();
                }
                
                await logAssetHistory(childId, 'SPLIT_CHILD_CREATED', null, sn, actor, `Created from parent ${parentId}`, trx);
            }
            await logAssetHistory(parentId, 'SPLIT_PARENT_UPDATED', currentSerials.join(', '), newSerials.join(', '), actor, `Split ${splitCount} units`, trx);

        res.locals.createdAssets = createdChildren.map(c => normalizeResult(c));
        res.locals.splitCount = splitCount;
    });

    res.json({ success: true, count: res.locals.splitCount, assets: res.locals.createdAssets });
  } catch (err) {
    console.error('[SPLIT] Fatal Error:', err);
    if (err.statusCode) return sendLegacyBreakError(res, err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * Unsplit/Move back a child asset to its parent batch or set.
 */
app.post('/api/assets/unsplit', authenticateJWT, requirePermission('asset.break'), async (req, res) => {
  try {
    const { childIds, assetId, parentId: providedParentId } = req.body;
    const actor = getRequestActor(req);
    const ts = new Date().toISOString();

    const idsToProcess = childIds || (assetId ? [assetId] : []);

    if (!idsToProcess || !Array.isArray(idsToProcess) || idsToProcess.length === 0) {
      return res.status(400).json({ error: 'List of Asset IDs required' });
    }

    console.log(`[UNSPLIT] Request to unsplit assets: ${idsToProcess.join(', ')}`);

    const processed = await db.transaction(async (trx) => {
        const results = [];
        for (const id of idsToProcess) {
            console.log(`[UNSPLIT] Processing asset: ${id}`);
            let child = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [id.toLowerCase()]).first();
            let isFullAsset = !!child;
            
            if (!child) {
                child = await trx('components').whereRaw('LOWER(id) = LOWER(?)', [id.toLowerCase()]).first();
            }

            if (!child) {
                console.warn(`[UNSPLIT] Child ${id} not found in either assets or components table.`);
                continue;
            }

            if (!isFullAsset) {
                const parentId = providedParentId || child.parentid || child.ParentId;
                if (!parentId) {
                    console.warn(`[UNSPLIT] No parentId found for component ${id}.`);
                    continue;
                }
                await trx('project_assets').whereRaw('LOWER(assetid) = LOWER(?)', [id.toLowerCase()]).delete();
                await trx('components').whereRaw('LOWER(id) = LOWER(?)', [id.toLowerCase()]).update({
                    parentid: null,
                    lastupdated: ts
                });
                await logAssetHistory(id, 'BREAK_SET', parentId, 'STANDALONE', actor, `Broken out from set via unsplit. Returned to general store.`, trx);
                results.push({ id, action: 'SET_CLEAR' });
                continue;
            }

            const hasAnyParent = providedParentId || child.parentid || child.quantity_parent_id;
            if (!hasAnyParent) {
                console.warn(`[UNSPLIT] No parentid or quantity_parent_id found for child ${id}.`);
                continue;
            }

            const plan = await legacyBreakContainment.planUnsplitAction(trx, child, { providedParentId });

            if (plan.action === 'INACTIVATE') {
                const inactivated = await breakService.inactivateChild({
                    holdingType: 'ASSET',
                    childId: id,
                    actor,
                    trx
                });
                results.push({ id, action: 'INACTIVATE', inactivated });
                continue;
            }

            if (plan.action === 'SET_CLEAR') {
                const parentId = plan.classified.parentId || providedParentId || child.parentid;
                console.log(`[UNSPLIT] Breaking item ${id} out of SET ${parentId}`);
                await trx('project_assets').whereRaw('LOWER(assetid) = LOWER(?)', [id.toLowerCase()]).delete();
                await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [id.toLowerCase()]).update({
                    parentid: null,
                    status: 'In Store',
                    currentlocation: 'Mumbai',
                    assignedto: null,
                    lastupdated: ts
                });
                await logAssetHistory(id, 'BREAK_SET', parentId, 'STANDALONE', actor, `Broken out from set via unsplit. Returned to general store.`, trx);
                results.push({ id, action: 'SET_CLEAR' });
                continue;
            }

            if (plan.action === 'LEGACY_DELETE') {
                if (!legacyBreakContainment.flags().LEGACY_UNSPLIT_HARD_DELETE) {
                    throw legacyBreakContainment.httpError(
                        'Emergency unsplit delete is disabled. Canonical Break children are inactivated, not deleted.',
                        409,
                        'AMBIGUOUS_LINEAGE'
                    );
                }
                await legacyBreakContainment.assertNoActiveReservation('ASSET', id, trx);
                await legacyBreakContainment.assertConversionLineageProtected('ASSET', id, trx);
                const parentId = plan.classified.parentId;
                let parent = await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [parentId.toLowerCase()]).first();
                parent = normalizeResult(parent);
                const qtyToRestore = parseFloat(child.quantity_total || child.QuantityTotal || child.quantity_available || 1);
                await trx('assets')
                  .whereRaw('LOWER(id) = LOWER(?)', [parentId.toLowerCase()])
                  .update({
                    quantity_available: (parent.QuantityAvailable || parent.quantity_available || 0) + qtyToRestore,
                    quantity_total: (parent.QuantityTotal || parent.quantity_total || 0) + qtyToRestore,
                    lastupdated: ts
                  });
                await trx('project_assets').whereRaw('LOWER(assetid) = LOWER(?)', [id.toLowerCase()]).delete();
                await trx('assets').whereRaw('LOWER(id) = LOWER(?)', [id.toLowerCase()]).delete();
                await trx('components').whereRaw('LOWER(id) = LOWER(?)', [id.toLowerCase()]).delete();
                await logAssetHistory(parentId, 'SPLIT_CHILD_RESTORED', null, null, actor, `Emergency merge ${qtyToRestore} units back from child ${id}`, trx);
                results.push({ id, action: 'LEGACY_DELETE' });
                continue;
            }

            throw legacyBreakContainment.httpError(
                `Unsplit action ${plan.action} is not implemented`,
                409,
                'AMBIGUOUS_LINEAGE'
            );
        }
        return results;
    });

    await invalidateAssetsCache();
    res.json({ success: true, message: `Successfully processed assets`, results: processed });
  } catch (err) {
    console.error('[UNSPLIT] Error:', err);
    if (err.statusCode) return sendLegacyBreakError(res, err);
    res.status(500).json({ error: err.message });
  }
});





// --- Google Sheets Sync Endpoint ---
app.post('/api/external/sheets-sync', authenticateJWT, requirePermission('project.edit'), async (req, res) => {
    const { 
        ItemDescription, 
        Make, 
        Model, 
        SrNo, 
        CurrentLocation, 
        Category, // The mandatory Category column we discussed
        DispatchReceiveDt,
        PurchaseDetails,
        QuantityTotal
    } = req.body;

    console.log(`[SHEETS-SYNC] Received sync request for: ${Make} ${Model} (${SrNo})`);

    if (!Make || !SrNo || !Category) {
        return res.status(400).json({ error: 'Make, SrNo, and Category are mandatory for sync.' });
    }

    try {
        await db.transaction(async (trx) => {
            // 1. Ensure the Parent Category exists (e.g., 'Monitor')
            let parentKind = await trx('asset_kinds')
                .whereRaw('LOWER(name) = LOWER(?)', [Category])
                .first();
            
            if (!parentKind) {
                console.log(`[SHEETS-SYNC] Creating missing base category: ${Category}`);
                const createdParentId = newAssetKindId();
                await trx('asset_kinds').insert({
                    id: createdParentId,
                    name: Category,
                    module: 'IT',
                    icon: '📦',
                    lastupdated: new Date().toISOString()
                });
                parentKind = { id: createdParentId, name: Category };
            }

            // 2. Ensure the Brand Sub-Category exists (e.g., 'Konvision' inside 'Monitor')
            const brandSubCatName = Make;
            let brandSubCat = await trx('asset_kinds')
                .whereRaw('LOWER(name) = LOWER(?) AND LOWER(parentname) = LOWER(?)', [brandSubCatName, Category])
                .first();

            if (!brandSubCat) {
                console.log(`[SHEETS-SYNC] Creating brand sub-category: ${brandSubCatName} under ${Category}`);
                await trx('asset_kinds').insert({
                    id: newAssetKindId(),
                    name: brandSubCatName,
                    parentname: Category,
                    parent_id: parentKind ? (parentKind.id || parentKind.name) : null,
                    module: 'IT',
                    icon: '🏷️',
                    lastupdated: new Date().toISOString()
                });
            }

            // 3. Create or Update the Asset
            const itemName = ItemDescription || `${Make} ${Model}`;
            const assetId = generateModernAssetId(CurrentLocation || 'In Store', brandSubCatName);
            
            // Check for existing Serial Number to prevent duplicates
            const encryptedSrNo = encryptionService.encryptDeterministic(SrNo);
            const existingAsset = await trx('assets').where('srno', encryptedSrNo).first();

            if (existingAsset) {
                console.log(`[SHEETS-SYNC] Asset with S/N ${SrNo} already exists. Updating existing record.`);
                await trx('assets').where('id', existingAsset.id).update({
                    itemname: itemName,
                    model: Model,
                    currentlocation: CurrentLocation || 'In Store',
                    purchasedetails: PurchaseDetails || '',
                    dispatchreceivedt: DispatchReceiveDt || '',
                    lastupdated: new Date().toISOString()
                });
            } else {
                const err = new Error('New Assets must be created through a Receipt Note (procurement) or Physical Intake (non-procurement).');
                err.statusCode = 409;
                err.reasonCode = 'PHYSICAL_CREATION_VIA_RECEIPT_REQUIRED';
                throw err;
                await trx('assets').insert(normalizeDBData({
                    ID: assetId,
                    ItemName: itemName,
                    Status: 'In Store',
                    Make: Make,
                    Model: Model,
                    SrNo: encryptedSrNo,
                    Type: brandSubCatName, // The Kind is the Brand Sub-Category
                    Category: 'IT', 
                    CurrentLocation: CurrentLocation || 'In Store',
                    DispatchReceiveDt: DispatchReceiveDt || '',
                    PurchaseDetails: PurchaseDetails || '',
                    LastUpdated: new Date().toISOString(),
                    quantity_total: QuantityTotal || 1,
                    quantity_available: QuantityTotal || 1
                }));
                console.log(`[SHEETS-SYNC] Created new asset: ${assetId}`);
            }
        });

        await invalidateAssetsCache();
        await invalidateAssetKindsCache();
        res.json({ success: true, message: 'Data synced successfully' });

    } catch (err) {
        console.error('[SHEETS-SYNC] Failed:', err);
        if (err.reasonCode === 'PHYSICAL_CREATION_VIA_RECEIPT_REQUIRED') {
            return sendLifecycleContained(res, 409, err.reasonCode, err.message);
        }
        res.status(500).json({ error: 'Sync failed: ' + err.message });
    }
});

app.get('/api/projects/:id/available-inventory', authenticateJWT, requirePermission('project.view'), async (req, res) => {
    try {
        const { id } = req.params;
        console.log(`[INVENTORY] Fetching available inventory for project: ${id}`);
        
        const assets = await db('assets as a')
            .leftJoin('project_assets as pa', 'a.id', 'pa.assetid')
            .where(function() {
                this.where('a.status', 'In Store')
                    .orWhere('a.status', 'Warehouse')
                    .orWhere('pa.projectid', id);
            })
            .andWhere(function() {
                this.where('a.is_deleted', 0).orWhereNull('a.is_deleted');
            })
            .select('a.id', 'a.itemname', 'a.status', 'a.make', 'a.model', 'a.type', 'a.category', 'a.icon', 'a.currency', 'a.unitprice')
            .select(db.raw('CASE WHEN pa.projectid = ? THEN 1 ELSE 0 END as is_already_assigned', [id]))
            .orderBy('a.itemname', 'asc');
        
        res.json({ success: true, assets: normalizeResult(assets) });
    } catch (err) {
        console.error('[INVENTORY] Error:', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${port}`);
  console.log(`Access locally at http://localhost:${port}`);
  console.log('Server started successfully.');
  dcReasonCatalog.refresh().catch((e) => console.warn('DC reason catalog load failed:', e.message));
});

// Set timeout to 10 minutes for long OCR jobs
server.timeout = 600000;
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
