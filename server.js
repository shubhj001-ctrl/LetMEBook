'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const scheduler = require('./lib/scheduler');
const { sendSmtpEmail } = require('./lib/mailer');
const {
  BUSINESS_TEMPLATES,
  createSeedDatabase,
  defaultNotifications,
  defaultFormFields,
  standardWeek
} = require('./lib/seed');

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.ics': 'text/calendar; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2'
};

function migrateDb(parsed) {
  if (!parsed || !Array.isArray(parsed.businesses) || !Array.isArray(parsed.bookings)) {
    return createSeedDatabase();
  }
  if ((parsed.version || 1) < 2) {
    return createSeedDatabase();
  }
  if (!Array.isArray(parsed.forms)) parsed.forms = [];
  if (!Array.isArray(parsed.notificationLogs)) parsed.notificationLogs = [];
  if (!Array.isArray(parsed.activityLog)) parsed.activityLog = [];
  if (!Array.isArray(parsed.users)) parsed.users = [];
  return parsed;
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedDatabase();
    saveDb(seed);
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const migrated = migrateDb(JSON.parse(raw));
    if (migrated.version !== 2) migrated.version = 2;
    saveDb(migrated);
    return migrated;
  } catch (err) {
    console.warn('Re-seeding corrupted database:', err.message);
    const seed = createSeedDatabase();
    saveDb(seed);
    return seed;
  }
}

function saveDb(db) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

let db = ensureDb();

function logActivity(businessId, type, message, meta = {}) {
  db.activityLog.unshift({
    id: `log-${crypto.randomBytes(4).toString('hex')}`,
    businessId,
    type,
    message,
    meta,
    createdAt: new Date().toISOString()
  });
  if (db.activityLog.length > 300) db.activityLog.length = 300;
}

function slugify(str) {
  return String(str || 'business')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'business';
}

function extractDomain(rawUrl) {
  if (!rawUrl) return 'direct';
  try {
    const u = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    return u.hostname || 'direct';
  } catch (e) {
    return String(rawUrl).replace(/^https?:\/\//, '').split('/')[0] || 'direct';
  }
}

function renderTemplate(tpl, booking, business) {
  return String(tpl || '')
    .replace(/\{\{\s*name\s*\}\}/gi, booking.customerName || 'Guest')
    .replace(/\{\{\s*email\s*\}\}/gi, booking.customerEmail || '')
    .replace(/\{\{\s*service\s*\}\}/gi, booking.serviceName || 'Appointment')
    .replace(/\{\{\s*business\s*\}\}/gi, business.name || 'LetMEBook')
    .replace(/\{\{\s*date\s*\}\}/gi, booking.date || '')
    .replace(/\{\{\s*time\s*\}\}/gi, scheduler.formatTime12(booking.startTime) || '')
    .replace(/\{\{\s*code\s*\}\}/gi, booking.code || '')
    .replace(/\{\{\s*staff\s*\}\}/gi, booking.staffName || '');
}

/**
 * Dispatch simulated notifications according to business preferences
 */
function dispatchNotifications(business, booking, eventType = 'onNewBooking', customNote = '') {
  const cfg = business.notifications || defaultNotifications(business.ownerEmail, business.phone);
  const triggers = cfg.triggers || {};
  if (eventType === 'onNewBooking' && triggers.onNewBooking === false) return [];
  if (eventType === 'onAutoFixed' && triggers.onAutoFixed === false) return [];
  if (eventType === 'onCancel' && triggers.onCancel === false) return [];

  const created = [];
  const pushLog = (recipientType, channel, target, subject, message) => {
    const entry = {
      id: `ntf-${crypto.randomBytes(4).toString('hex')}`,
      businessId: business.id,
      bookingId: booking.id || null,
      bookingCode: booking.code || '',
      recipientType,
      channel,
      target,
      subject,
      message,
      eventType,
      status: 'delivered',
      createdAt: new Date().toISOString()
    };
    db.notificationLogs.unshift(entry);
    created.push(entry);
  };

  const oc = cfg.ownerChannels || {};
  const cc = cfg.customerChannels || {};
  const baseSubject = eventType === 'onAutoFixed'
    ? `Auto-Fixed: ${booking.customerName} (${booking.code})`
    : eventType === 'onCancel'
      ? `Cancelled: ${booking.customerName} (${booking.code})`
      : eventType === 'manual_followup'
        ? `Follow-Up from ${business.name} (${booking.code})`
        : `New Registration: ${booking.customerName} (${booking.code})`;

  const renderedMsg = customNote || renderTemplate(cfg.messageTemplate, booking, business);
  const ownerMsg = `${booking.customerName} · ${booking.serviceName} on ${booking.date} at ${scheduler.formatTime12(booking.startTime)} via ${booking.sourceDomain || booking.source || 'direct'}.`;

  if (eventType !== 'manual_followup') {
    if (oc.email?.enabled && oc.email.recipient) {
      pushLog('owner', 'email', oc.email.recipient, baseSubject, ownerMsg);
    }
    if (oc.sms?.enabled && oc.sms.recipient) {
      pushLog('owner', 'sms', oc.sms.recipient, 'SMS Alert', `LetMEBook: ${ownerMsg}`);
    }
    if (oc.whatsapp?.enabled && oc.whatsapp.recipient) {
      pushLog('owner', 'whatsapp', oc.whatsapp.recipient, 'WhatsApp Alert', `LetMEBook: ${ownerMsg}`);
    }
    if (oc.webhook?.enabled && oc.webhook.url) {
      pushLog('owner', 'webhook', oc.webhook.url, 'Webhook POST', `Dispatched JSON payload for ${booking.code} (${eventType}).`);
    }
    if (oc.inApp?.enabled !== false) {
      pushLog('owner', 'in_app', 'Dashboard Feed', baseSubject, ownerMsg);
    }
  }

  // Customer notifications
  if (cc.email?.enabled && booking.customerEmail) {
    pushLog(
      'customer',
      'email',
      booking.customerEmail,
      renderTemplate(cfg.emailSubject || baseSubject, booking, business),
      `${renderedMsg}${cc.email.includeIcs ? ' (Calendar invite .ics attached)' : ''}`
    );
  }
  if (cc.sms?.enabled && booking.customerPhone) {
    pushLog('customer', 'sms', booking.customerPhone, 'SMS Confirmation', renderedMsg);
  }
  if (cc.whatsapp?.enabled && booking.customerPhone) {
    pushLog('customer', 'whatsapp', booking.customerPhone, 'WhatsApp Confirmation', renderedMsg);
  }

  if (db.notificationLogs.length > 400) db.notificationLogs.length = 400;

  if (booking.id) {
    const channels = [...new Set(created.map(c => c.channel))];
    const prev = booking.notificationSummary || { sentCount: 0, channels: [] };
    booking.notificationSummary = {
      sentCount: (prev.sentCount || 0) + created.length,
      channels: [...new Set([...(prev.channels || []), ...channels])]
    };
  }
  return created;
}

function findBusiness(idOrSlug) {
  if (!idOrSlug) return null;
  const decoded = decodeURIComponent(idOrSlug);
  return db.businesses.find(b => b.id === decoded || b.slug === decoded) || null;
}

function setCorsHeaders(res, req) {
  const origin = req && req.headers && req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-LetMEBook-Source');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function buildSessionCookie(req, value, maxAgeSec) {
  const isHttps = String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https'
    || (req.socket && req.socket.encrypted);
  const attrs = isHttps
    ? 'Path=/; HttpOnly; SameSite=None; Secure'
    : 'Path=/; HttpOnly; SameSite=Lax';
  return `lmb_session=${value}; ${attrs}; Max-Age=${maxAgeSec}`;
}

function sendJson(res, status, data) {
  if (!res.getHeader('Access-Control-Allow-Origin')) {
    setCorsHeaders(res);
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function sendError(res, status, message, extra = {}, req) {
  sendJson(res, status, { error: message, ...extra }, req);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body.trim()) return resolve({});
      const contentType = String(req.headers['content-type'] || '');
      try {
        if (contentType.includes('application/x-www-form-urlencoded')) {
          const params = new URLSearchParams(body);
          const obj = {};
          for (const [k, v] of params.entries()) obj[k] = v;
          return resolve(obj);
        }
        resolve(JSON.parse(body));
      } catch (e) {
        reject(new Error('Invalid JSON request body'));
      }
    });
    req.on('error', reject);
  });
}

function serveFile(res, filePath, cacheSeconds = 0) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    setCorsHeaders(res);
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-cache'
    });
    res.end(content);
  });
}

function summarizeBusiness(biz) {
  const conflicts = scheduler.detectConflicts(biz, db.bookings);
  const bizBookings = db.bookings.filter(b => b.businessId === biz.id);
  const bizForms = db.forms.filter(f => f.businessId === biz.id);
  const today = scheduler.formatDateLocal(new Date());
  const upcomingCount = bizBookings.filter(b => b.status !== 'cancelled' && b.status !== 'completed' && b.date >= today).length;
  const autoFixedCount = bizBookings.filter(b => b.status === 'auto_fixed').length;
  const totalViews = bizForms.reduce((sum, f) => sum + Number(f.stats?.views || 0), 0);
  const totalSubs = Math.max(bizBookings.length, bizForms.reduce((sum, f) => sum + Number(f.stats?.submissions || 0), 0));
  return {
    ...biz,
    notifications: biz.notifications || defaultNotifications(biz.ownerEmail, biz.phone),
    stats: {
      totalBookings: bizBookings.length,
      upcomingBookings: upcomingCount,
      conflictCount: conflicts.length,
      criticalConflicts: conflicts.filter(c => c.severity === 'critical').length,
      autoFixedCount,
      formsCount: bizForms.length,
      totalViews,
      conversionRate: totalViews > 0 ? Math.round((totalSubs / totalViews) * 1000) / 10 : 0
    }
  };
}

function normalizeFormPayload(raw, req) {
  const pick = (...keys) => {
    for (const k of keys) {
      if (raw[k] !== undefined && raw[k] !== null && String(raw[k]).trim() !== '') {
        return String(raw[k]).trim();
      }
    }
    return '';
  };

  const standardKeys = new Set([
    'customerName', 'customer_name', 'name', 'full_name', 'fullName', 'clientName',
    'customerEmail', 'customer_email', 'email', 'emailAddress', 'email_address',
    'customerPhone', 'customer_phone', 'phone', 'tel', 'mobile', 'phoneNumber',
    'serviceId', 'service_id', 'service', 'staffId', 'staff_id', 'staff', 'providerId', 'provider',
    'date', 'preferredDate', 'preferred_date', 'appointmentDate', 'appointment_date',
    'startTime', 'start_time', 'time', 'preferredTime', 'preferred_time', 'appointmentTime',
    'notes', 'message', 'comments', 'comment', 'details', 'description',
    'source', 'sourceUrl', 'hostUrl', 'referrer', 'formId', 'form_id',
    'autoFixIfUnavailable', 'customFields'
  ]);

  const customFields = (raw.customFields && typeof raw.customFields === 'object') ? { ...raw.customFields } : {};
  for (const [k, v] of Object.entries(raw)) {
    if (!standardKeys.has(k) && v !== undefined && v !== null && String(v).trim() !== '') {
      customFields[k] = v;
    }
  }

  const sourceUrl = pick('sourceUrl', 'hostUrl', 'referrer') || String(req.headers.referer || req.headers.origin || '');
  const combinedFirstLast = [
    pick('first_name', 'firstName'),
    pick('last_name', 'lastName')
  ].filter(Boolean).join(' ');

  return {
    customerName: pick('customerName', 'customer_name', 'name', 'full_name', 'fullName', 'clientName') || combinedFirstLast,
    customerEmail: pick('customerEmail', 'customer_email', 'email', 'emailAddress', 'email_address'),
    customerPhone: pick('customerPhone', 'customer_phone', 'phone', 'tel', 'mobile', 'phoneNumber'),
    serviceId: pick('serviceId', 'service_id', 'service'),
    staffId: pick('staffId', 'staff_id', 'staff', 'providerId', 'provider'),
    date: pick('date', 'preferredDate', 'preferred_date', 'appointmentDate', 'appointment_date'),
    startTime: pick('startTime', 'start_time', 'time', 'preferredTime', 'preferred_time', 'appointmentTime'),
    notes: pick('notes', 'message', 'comments', 'comment', 'details', 'description'),
    formId: pick('formId', 'form_id'),
    source: pick('source') || 'api',
    sourceUrl,
    sourceDomain: extractDomain(sourceUrl),
    autoFixIfUnavailable: raw.autoFixIfUnavailable !== false && raw.autoFixIfUnavailable !== 'false',
    customFields
  };
}

function resolveService(business, serviceIdOrName) {
  if (!serviceIdOrName) return (business.services || [])[0] || null;
  const byId = (business.services || []).find(s => s.id === serviceIdOrName);
  if (byId) return byId;
  const lower = serviceIdOrName.toLowerCase();
  return (business.services || []).find(s => s.name.toLowerCase() === lower || s.name.toLowerCase().includes(lower))
    || (business.services || [])[0]
    || null;
}

function findNextOpenDate(business, serviceId, fromDate, staffId = null) {
  for (let i = 0; i <= 21; i++) {
    const candidate = scheduler.addDays(fromDate, i);
    const slots = scheduler.getAvailableSlots(business, db.bookings, {
      date: candidate,
      serviceId,
      staffId
    });
    if (slots.length > 0) return candidate;
  }
  return null;
}

function generateBookingCode() {
  return `LMB-${1000 + Math.floor(Math.random() * 9000)}`;
}

function buildCrmSnapshot(business) {
  const bizBookings = db.bookings.filter(b => b.businessId === business.id);
  const bizForms = db.forms.filter(f => f.businessId === business.id);
  const conflicts = scheduler.detectConflicts(business, db.bookings);
  const conflictMap = new Map(conflicts.map(c => [c.bookingId, c]));

  const stages = { new: 0, contacted: 0, confirmed: 0, completed: 0, no_show: 0, cancelled: 0 };
  const siteMap = new Map();
  const formAgg = new Map();

  for (const f of bizForms) {
    formAgg.set(f.id, {
      id: f.id,
      name: f.name,
      targetWebsite: f.targetWebsite || '',
      status: f.status || 'active',
      views: Number(f.stats?.views || 0),
      trackedSubmissions: Number(f.stats?.submissions || 0),
      actualBookings: 0,
      autoFixed: 0
    });
    if (f.targetWebsite) {
      const dom = extractDomain(f.targetWebsite);
      if (!siteMap.has(dom)) {
        siteMap.set(dom, { domain: dom, url: f.targetWebsite, forms: new Set([f.name]), views: 0, registrations: 0, autoFixed: 0, lastAt: null });
      }
      siteMap.get(dom).views += Number(f.stats?.views || 0);
    }
  }

  // Last 7 days trend
  const today = scheduler.formatDateLocal(new Date());
  const trendMap = new Map();
  for (let i = 6; i >= 0; i--) {
    const d = scheduler.addDays(today, -i);
    trendMap.set(d, { date: d, count: 0 });
  }

  for (const b of bizBookings) {
    const stg = b.crmStage || (b.status === 'completed' ? 'completed' : b.status === 'cancelled' ? 'cancelled' : 'confirmed');
    stages[stg] = (stages[stg] || 0) + 1;

    const createdDate = String(b.createdAt || '').slice(0, 10);
    if (trendMap.has(createdDate)) {
      trendMap.get(createdDate).count += 1;
    }

    if (b.formId && formAgg.has(b.formId)) {
      const fa = formAgg.get(b.formId);
      fa.actualBookings += 1;
      if (b.status === 'auto_fixed') fa.autoFixed += 1;
    }

    const dom = b.sourceDomain || extractDomain(b.sourceUrl) || 'direct';
    if (!siteMap.has(dom)) {
      siteMap.set(dom, { domain: dom, url: b.sourceUrl || '', forms: new Set(), views: 0, registrations: 0, autoFixed: 0, lastAt: null });
    }
    const sm = siteMap.get(dom);
    sm.registrations += 1;
    if (b.formName) sm.forms.add(b.formName);
    if (b.status === 'auto_fixed') sm.autoFixed += 1;
    if (!sm.lastAt || String(b.createdAt || '') > sm.lastAt) sm.lastAt = b.createdAt;
  }

  const totalViews = bizForms.reduce((s, f) => s + Number(f.stats?.views || 0), 0);
  const totalRegistrations = bizBookings.length;
  const totalFormSubs = bizForms.reduce((s, f) => s + Number(f.stats?.submissions || 0), 0);
  const effectiveSubs = Math.max(totalRegistrations, totalFormSubs);
  const autoFixedCount = bizBookings.filter(b => b.status === 'auto_fixed').length;

  const formsReport = [...formAgg.values()].map(f => {
    const subs = Math.max(f.trackedSubmissions, f.actualBookings);
    return {
      ...f,
      submissions: subs,
      conversionRate: f.views > 0 ? Math.round((subs / f.views) * 1000) / 10 : 0
    };
  });

  const websitesReport = [...siteMap.values()].map(w => ({
    domain: w.domain,
    url: w.url,
    forms: [...w.forms],
    views: w.views,
    registrations: w.registrations,
    autoFixed: w.autoFixed,
    conversionRate: w.views > 0 ? Math.round((w.registrations / w.views) * 1000) / 10 : null,
    lastAt: w.lastAt
  })).sort((a, b) => (b.registrations - a.registrations) || (b.views - a.views));

  const leads = [...bizBookings]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map(b => ({
      ...b,
      crmStage: b.crmStage || (b.status === 'completed' ? 'completed' : b.status === 'cancelled' ? 'cancelled' : 'confirmed'),
      hasConflict: conflictMap.has(b.id),
      conflictIssues: conflictMap.has(b.id) ? conflictMap.get(b.id).issues.map(i => i.message) : []
    }));

  const notifSent = db.notificationLogs.filter(n => n.businessId === business.id).length;

  return {
    kpis: {
      totalRegistrations,
      totalViews,
      conversionRate: totalViews > 0 ? Math.round((effectiveSubs / totalViews) * 1000) / 10 : 0,
      activeWebsites: websitesReport.filter(w => w.domain !== 'direct').length || websitesReport.length,
      activeForms: bizForms.filter(f => f.status !== 'paused').length,
      autoFixedCount,
      autoFixRate: totalRegistrations > 0 ? Math.round((autoFixedCount / totalRegistrations) * 100) : 0,
      conflictCount: conflicts.length,
      notificationsSent: notifSent
    },
    stages,
    trend: [...trendMap.values()],
    forms: formsReport,
    websites: websitesReport,
    leads,
    recentNotifications: db.notificationLogs.filter(n => n.businessId === business.id).slice(0, 12)
  };
}

function csvCell(val) {
  const s = String(val ?? '');
  return `"${s.replace(/"/g, '""')}"`;
}

function buildInviteHtml(booking, business, msg) {
  return `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e6ebf5;border-radius:14px;background:#ffffff;color:#0f172a;">
      <h2 style="margin:0 0 8px;font-size:20px;color:#0b1130;">${String(business.name || 'LetMEBook')} — Appointment Confirmed</h2>
      <p style="margin:0 0 18px;font-size:14px;color:#475569;line-height:1.5;">${String(msg)}</p>
      <div style="background:#f7f9fe;border:1px solid #e6ebf5;border-radius:10px;padding:14px 16px;font-size:13.5px;line-height:1.7;">
        <div><strong>Reference:</strong> ${booking.code}</div>
        <div><strong>Service:</strong> ${booking.serviceName || 'Appointment'}</div>
        <div><strong>Date:</strong> ${booking.date}</div>
        <div><strong>Time:</strong> ${scheduler.formatTime12(booking.startTime)} – ${scheduler.formatTime12(booking.endTime)}</div>
        ${booking.staffName ? `<div><strong>Assigned:</strong> ${booking.staffName}</div>` : ''}
      </div>
      <p style="margin:16px 0 0;font-size:12px;color:#64748b;">A calendar invite (.ics) is attached to this email — click Accept to add it to your calendar.</p>
    </div>
  `;
}

async function sendRealInviteIfConfigured(business, booking, service, subject, textBody) {
  const smtp = business.notifications?.smtp;
  if (!smtp || !smtp.enabled || !smtp.host || !smtp.fromEmail || !booking.customerEmail) {
    return { attempted: false, sent: false, error: null };
  }
  const icsContent = scheduler.buildIcs(booking, business, service);
  try {
    await sendSmtpEmail(smtp, {
      toEmail: booking.customerEmail,
      subject,
      textBody,
      htmlBody: buildInviteHtml(booking, business, textBody),
      icsContent,
      icsFilename: `invite-${booking.code || booking.id}.ics`
    });
    return { attempted: true, sent: true, error: null };
  } catch (err) {
    return { attempted: true, sent: false, error: err.message };
  }
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  return derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf);
}

function createSessionToken(userId) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function parseCookies(req) {
  const out = {};
  const raw = String(req.headers.cookie || '');
  raw.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}

function getAuthenticatedUser(req) {
  const token = parseCookies(req).lmb_session;
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.uid) return null;
    const user = (db.users || []).find(u => u.id === data.uid);
    return user || null;
  } catch (e) {
    return null;
  }
}

function sendJsonWithCookie(res, status, data, cookieHeader, req) {
  setCorsHeaders(res, req);
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  if (cookieHeader) headers['Set-Cookie'] = cookieHeader;
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone || '',
    dob: u.dob || '',
    businessName: u.businessName || '',
    createdAt: u.createdAt
  };
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method;
  setCorsHeaders(res, req);

  if (method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Determine active demo form helper
  function getActiveDemoForm() {
    if (db.demoFormId) {
      const exact = db.forms.find(f => f.id === db.demoFormId);
      if (exact) return exact;
    }
    return db.forms.find(f => f.status !== 'paused') || db.forms[0] || null;
  }

  try {
    // Public Contact Us form submission
    if (pathname === '/api/contact' && method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim();
      const message = String(body.message || '').trim();
      if (!name || !email || !email.includes('@') || !message) {
        return sendError(res, 400, 'Name, valid email, and message are required.');
      }
      if (!Array.isArray(db.contactMessages)) db.contactMessages = [];
      const entry = {
        id: `msg-${crypto.randomBytes(4).toString('hex')}`,
        name,
        email,
        phone: String(body.phone || '').trim(),
        topic: String(body.topic || 'General Inquiry').trim(),
        message,
        createdAt: new Date().toISOString()
      };
      db.contactMessages.unshift(entry);
      if (db.contactMessages.length > 500) db.contactMessages.length = 500;
      saveDb(db);
      return sendJson(res, 201, { ok: true, id: entry.id });
    }

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'LetMEBook API', version: '2.0.0', timestamp: new Date().toISOString() });
    }

    // ==================== AUTH ENDPOINTS ====================
    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getAuthenticatedUser(req);
      if (!user) return sendError(res, 401, 'Not signed in.');
      return sendJson(res, 200, { user: publicUser(user) });
    }

    if (pathname === '/api/auth/register' && method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      const dob = String(body.dob || '').trim();
      const password = String(body.password || '');
      const confirmPassword = body.confirmPassword !== undefined ? String(body.confirmPassword) : password;
      const businessName = String(body.businessName || '').trim();

      if (!name) return sendError(res, 400, 'Full name is required.');
      if (!email || !email.includes('@')) return sendError(res, 400, 'A valid email address is required.');
      if (!phone) return sendError(res, 400, 'Phone number is required.');
      if (password.length < 8) return sendError(res, 400, 'Password must be at least 8 characters long.');
      if (!/[A-Z]/.test(password)) return sendError(res, 400, 'Password must include at least one uppercase letter.');
      if (!/[a-z]/.test(password)) return sendError(res, 400, 'Password must include at least one lowercase letter.');
      if (!/[0-9]/.test(password)) return sendError(res, 400, 'Password must include at least one number.');
      if (!/[^A-Za-z0-9]/.test(password)) return sendError(res, 400, 'Password must include at least one special symbol.');
      if (password !== confirmPassword) return sendError(res, 400, 'Passwords do not match.');

      if (!Array.isArray(db.users)) db.users = [];
      if (db.users.some(u => u.email === email)) {
        return sendError(res, 409, 'An account with this email already exists. Please log in instead.');
      }

      const user = {
        id: `usr-${crypto.randomBytes(4).toString('hex')}`,
        name,
        email,
        phone,
        dob,
        businessName,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString()
      };
      db.users.push(user);

      // If businessName provided and doesn't exist yet, create a starter business profile automatically!
      let createdBiz = null;
      if (businessName) {
        const baseSlug = slugify(businessName);
        let slug = baseSlug;
        let c = 2;
        while (db.businesses.some(b => b.slug === slug)) slug = `${baseSlug}-${c++}`;
        const tpl = BUSINESS_TEMPLATES[2];
        createdBiz = {
          id: `biz-${crypto.randomBytes(4).toString('hex')}`,
          slug,
          name: businessName,
          category: tpl.id,
          ownerName: name,
          ownerEmail: email,
          phone,
          website: '',
          tagline: `Book an appointment with ${businessName}`,
          brandColor: '#4f46e5',
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          location: 'Online / In-Person',
          slotStepMin: 30,
          minNoticeMin: 30,
          maxAdvanceDays: 45,
          autoAssignStrategy: 'least_loaded',
          autoFixOnSubmit: true,
          weeklyHours: JSON.parse(JSON.stringify(standardWeek())),
          blackoutDates: [],
          services: [{ id: `srv-${crypto.randomBytes(3).toString('hex')}`, name: 'General Appointment', durationMin: 30, bufferBeforeMin: 0, bufferAfterMin: 5, price: 0, color: '#4f46e5', mode: 'in_person', description: '', staffIds: [] }],
          staff: [{ id: `st-${crypto.randomBytes(3).toString('hex')}`, name, role: 'Owner', color: '#4f46e5', active: true }],
          intakeFields: [],
          notifications: defaultNotifications(email, phone),
          createdAt: new Date().toISOString()
        };
        db.businesses.push(createdBiz);
        logActivity(createdBiz.id, 'business_created', `Account registered for "${businessName}" by ${name}.`);
      }

      saveDb(db);
      const token = createSessionToken(user.id);
      const cookie = buildSessionCookie(req, encodeURIComponent(token), 604800);
      return sendJsonWithCookie(res, 201, { user: publicUser(user), business: createdBiz, redirect: '/app' }, cookie, req);
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) return sendError(res, 400, 'Email and password are required.', {}, req);
      const user = (db.users || []).find(u => u.email === email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendError(res, 401, 'Invalid email or password.', {}, req);
      }
      const token = createSessionToken(user.id);
      const cookie = buildSessionCookie(req, encodeURIComponent(token), 604800);
      return sendJsonWithCookie(res, 200, { user: publicUser(user), redirect: '/app' }, cookie, req);
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const cookie = buildSessionCookie(req, '', 0);
      return sendJsonWithCookie(res, 200, { ok: true }, cookie, req);
    }

    // Live Demo Site config (which form is enabled on /demo-site)
    if (pathname === '/api/demo-config' && method === 'GET') {
      const requestedId = urlObj.searchParams.get('form');
      const form = requestedId
        ? db.forms.find(f => f.id === requestedId) || getActiveDemoForm()
        : getActiveDemoForm();
      const business = form ? db.businesses.find(b => b.id === form.businessId) : (db.businesses[0] || null);
      return sendJson(res, 200, {
        demoFormId: db.demoFormId || (form ? form.id : null),
        form: form || null,
        business: business ? {
          id: business.id,
          slug: business.slug,
          name: business.name,
          brandColor: business.brandColor,
          tagline: business.tagline,
          location: business.location,
          services: business.services || []
        } : null
      });
    }

    if (pathname === '/api/demo-config' && (method === 'PUT' || method === 'POST')) {
      const body = await readJsonBody(req);
      if (!body.formId) {
        db.demoFormId = null;
      } else {
        const exists = db.forms.find(f => f.id === body.formId);
        if (!exists) return sendError(res, 404, `Form "${body.formId}" not found.`);
        db.demoFormId = exists.id;
      }
      saveDb(db);
      return sendJson(res, 200, { ok: true, demoFormId: db.demoFormId });
    }

    if (pathname === '/api/templates' && method === 'GET') {
      return sendJson(res, 200, { templates: BUSINESS_TEMPLATES });
    }

    if (pathname === '/api/reset-demo' && method === 'POST') {
      db = createSeedDatabase();
      saveDb(db);
      return sendJson(res, 200, { ok: true, message: 'All portal data cleared.' });
    }

    // List businesses
    if (pathname === '/api/businesses' && method === 'GET') {
      return sendJson(res, 200, { businesses: db.businesses.map(summarizeBusiness) });
    }

    // Create business account (+ starter embeddable form)
    if (pathname === '/api/businesses' && method === 'POST') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      if (!name) return sendError(res, 400, 'Business name is required.');

      const template = BUSINESS_TEMPLATES.find(t => t.id === body.templateId || t.id === body.category) || BUSINESS_TEMPLATES[2];
      const baseSlug = slugify(body.slug || name);
      let slug = baseSlug;
      let counter = 2;
      while (db.businesses.some(b => b.slug === slug)) slug = `${baseSlug}-${counter++}`;

      const ownerEmail = String(body.ownerEmail || 'owner@example.com').trim();
      const phone = String(body.phone || '+1 555-0100').trim();
      const website = String(body.website || '').trim();

      const newBiz = {
        id: `biz-${crypto.randomBytes(4).toString('hex')}`,
        slug,
        name,
        category: body.category || template.id,
        ownerName: String(body.ownerName || 'Business Owner').trim(),
        ownerEmail,
        phone,
        website,
        tagline: String(body.tagline || template.description || '').trim(),
        brandColor: body.brandColor || template.brandColor || '#4f46e5',
        timezone: body.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        location: body.location || template.location || 'Online / In-Person',
        slotStepMin: Number(body.slotStepMin || template.slotStepMin || 30),
        minNoticeMin: Number(body.minNoticeMin !== undefined ? body.minNoticeMin : template.minNoticeMin),
        maxAdvanceDays: Number(body.maxAdvanceDays || template.maxAdvanceDays || 45),
        autoAssignStrategy: body.autoAssignStrategy || template.autoAssignStrategy || 'least_loaded',
        autoFixOnSubmit: body.autoFixOnSubmit !== false,
        weeklyHours: body.weeklyHours || JSON.parse(JSON.stringify(template.weeklyHours || standardWeek())),
        blackoutDates: Array.isArray(body.blackoutDates) ? body.blackoutDates : [],
        services: Array.isArray(body.services) && body.services.length > 0
          ? body.services
          : template.services.map(s => ({ ...s, id: `srv-${crypto.randomBytes(3).toString('hex')}`, staffIds: [] })),
        staff: Array.isArray(body.staff) && body.staff.length > 0
          ? body.staff
          : template.staff.map(st => ({ ...st, id: `st-${crypto.randomBytes(3).toString('hex')}` })),
        intakeFields: Array.isArray(body.intakeFields)
          ? body.intakeFields
          : template.intakeFields.map(f => ({ ...f })),
        notifications: body.notifications || defaultNotifications(ownerEmail, phone),
        createdAt: new Date().toISOString()
      };

      const starterForm = {
        id: `frm-${crypto.randomBytes(3).toString('hex')}`,
        businessId: newBiz.id,
        name: `${newBiz.name} — Main Booking Form`,
        heading: `Book with ${newBiz.name}`,
        subheading: 'Choose your preferred slot — LetMEBook prevents double-bookings automatically.',
        submitLabel: 'Confirm Appointment',
        successMessage: 'Registration complete! Notifications have been sent.',
        targetWebsite: website || '',
        serviceId: '',
        status: 'active',
        autoFixIfUnavailable: true,
        fields: defaultFormFields([]),
        stats: { views: 0, submissions: 0 },
        createdAt: new Date().toISOString()
      };

      db.businesses.push(newBiz);
      db.forms.push(starterForm);
      logActivity(newBiz.id, 'business_created', `Created LetMEBook business account "${newBiz.name}" with starter embeddable form.`);
      saveDb(db);
      return sendJson(res, 201, { business: summarizeBusiness(newBiz), starterForm });
    }

    // Public/Admin Form routes: /api/forms/:formId...
    const formMatch = pathname.match(/^\/api\/forms\/([^/]+)(?:\/(.*))?$/);
    if (formMatch) {
      const formId = decodeURIComponent(formMatch[1]);
      const subPath = formMatch[2] || '';
      const form = db.forms.find(f => f.id === formId);
      if (!form) return sendError(res, 404, `Form "${formId}" not found.`);
      const business = db.businesses.find(b => b.id === form.businessId);

      if (subPath === '' && method === 'GET') {
        return sendJson(res, 200, {
          form,
          business: business ? {
            id: business.id,
            slug: business.slug,
            name: business.name,
            brandColor: business.brandColor,
            tagline: business.tagline,
            location: business.location,
            timezone: business.timezone,
            services: business.services,
            staff: (business.staff || []).filter(s => s.active !== false)
          } : null
        });
      }

      if (subPath === 'view' && method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        if (!form.stats) form.stats = { views: 0, submissions: 0 };
        form.stats.views = Number(form.stats.views || 0) + 1;
        if (body.hostUrl && !form.targetWebsite) {
          form.targetWebsite = String(body.hostUrl).slice(0, 200);
        }
        saveDb(db);
        return sendJson(res, 200, { ok: true, views: form.stats.views });
      }

      if (subPath === '' && (method === 'PUT' || method === 'PATCH')) {
        const body = await readJsonBody(req);
        const allowed = ['name', 'heading', 'subheading', 'submitLabel', 'successMessage', 'targetWebsite', 'serviceId', 'status', 'autoFixIfUnavailable', 'layout', 'steps', 'fields'];
        for (const k of allowed) {
          if (body[k] !== undefined) form[k] = body[k];
        }
        form.updatedAt = new Date().toISOString();
        if (business) logActivity(business.id, 'form_updated', `Updated embeddable form "${form.name}".`);
        saveDb(db);
        return sendJson(res, 200, { form });
      }

      if (subPath === '' && method === 'DELETE') {
        db.forms = db.forms.filter(f => f.id !== formId);
        if (business) logActivity(business.id, 'form_deleted', `Deleted form "${form.name}".`);
        saveDb(db);
        return sendJson(res, 200, { ok: true });
      }
    }

    // Match /api/businesses/:idOrSlug...
    const bizMatch = pathname.match(/^\/api\/businesses\/([^/]+)(?:\/(.*))?$/);
    if (bizMatch) {
      const idOrSlug = bizMatch[1];
      const subPath = bizMatch[2] || '';
      const business = findBusiness(idOrSlug);
      if (!business) return sendError(res, 404, `Business "${idOrSlug}" not found.`);

      if (subPath === '' && method === 'GET') {
        return sendJson(res, 200, { business: summarizeBusiness(business) });
      }

      if (subPath === '' && (method === 'PUT' || method === 'PATCH')) {
        const body = await readJsonBody(req);
        const allowed = [
          'name', 'ownerName', 'ownerEmail', 'phone', 'website', 'tagline', 'category',
          'brandColor', 'timezone', 'location', 'slotStepMin', 'minNoticeMin',
          'maxAdvanceDays', 'autoAssignStrategy', 'autoFixOnSubmit', 'weeklyHours',
          'blackoutDates', 'services', 'staff', 'intakeFields', 'notifications'
        ];
        for (const key of allowed) {
          if (body[key] !== undefined) business[key] = body[key];
        }
        if (body.slug && slugify(body.slug) !== business.slug) {
          const candidate = slugify(body.slug);
          if (!db.businesses.some(b => b.id !== business.id && b.slug === candidate)) {
            business.slug = candidate;
          }
        }
        const conflictsAfter = scheduler.detectConflicts(business, db.bookings);
        logActivity(
          business.id,
          conflictsAfter.length > 0 ? 'conflict_detected' : 'business_updated',
          conflictsAfter.length > 0
            ? `Settings updated — Auto-Fixer detected ${conflictsAfter.length} conflict(s).`
            : `Updated business profile for "${business.name}".`
        );
        saveDb(db);
        return sendJson(res, 200, { business: summarizeBusiness(business), conflictsFound: conflictsAfter.length });
      }

      if (subPath === '' && method === 'DELETE') {
        db.businesses = db.businesses.filter(b => b.id !== business.id);
        db.forms = db.forms.filter(f => f.businessId !== business.id);
        db.bookings = db.bookings.filter(b => b.businessId !== business.id);
        db.notificationLogs = db.notificationLogs.filter(n => n.businessId !== business.id);
        db.activityLog = db.activityLog.filter(l => l.businessId !== business.id);
        saveDb(db);
        return sendJson(res, 200, { ok: true });
      }

      // Forms under business
      if (subPath === 'forms' && method === 'GET') {
        const activeDemo = getActiveDemoForm();
        const items = db.forms.filter(f => f.businessId === business.id).map(f => {
          const actual = db.bookings.filter(b => b.formId === f.id).length;
          const views = Number(f.stats?.views || 0);
          const subs = Math.max(Number(f.stats?.submissions || 0), actual);
          return {
            ...f,
            isDemoForm: Boolean(activeDemo && activeDemo.id === f.id),
            computed: { views, submissions: subs, conversionRate: views > 0 ? Math.round((subs / views) * 1000) / 10 : 0 }
          };
        });
        return sendJson(res, 200, { forms: items, demoFormId: activeDemo ? activeDemo.id : null });
      }

      if (subPath === 'forms' && method === 'POST') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        if (!name) return sendError(res, 400, 'Form name is required.');
        const newForm = {
          id: `frm-${crypto.randomBytes(3).toString('hex')}`,
          businessId: business.id,
          name,
          heading: String(body.heading || name).trim(),
          subheading: String(body.subheading || 'Pick your preferred slot — LetMEBook auto-fixes busy times.').trim(),
          submitLabel: String(body.submitLabel || 'Confirm & Book').trim(),
          successMessage: String(body.successMessage || 'Thank you! Your registration is confirmed and notifications are sent.').trim(),
          targetWebsite: String(body.targetWebsite || '').trim(),
          serviceId: String(body.serviceId || ''),
          status: body.status === 'paused' ? 'paused' : 'active',
          layout: body.layout === 'multi_step' ? 'multi_step' : 'single_page',
          steps: Array.isArray(body.steps) ? body.steps : [],
          autoFixIfUnavailable: body.autoFixIfUnavailable !== false,
          fields: Array.isArray(body.fields) ? body.fields : [],
          stats: { views: 0, submissions: 0 },
          createdAt: new Date().toISOString()
        };
        db.forms.unshift(newForm);
        logActivity(business.id, 'form_created', `Created embeddable form "${newForm.name}"${newForm.targetWebsite ? ` for ${newForm.targetWebsite}` : ''}.`);
        saveDb(db);
        return sendJson(res, 201, { form: newForm });
      }

      // Notifications config & logs
      if (subPath === 'notifications' && method === 'GET') {
        return sendJson(res, 200, {
          notifications: business.notifications || defaultNotifications(business.ownerEmail, business.phone),
          logs: db.notificationLogs.filter(n => n.businessId === business.id).slice(0, 60)
        });
      }

      if (subPath === 'notifications' && (method === 'PUT' || method === 'PATCH')) {
        const body = await readJsonBody(req);
        business.notifications = body.notifications || body;
        logActivity(business.id, 'notifications_updated', `Updated notification channel preferences for ${business.name}.`);
        saveDb(db);
        return sendJson(res, 200, { notifications: business.notifications });
      }

      if (subPath === 'notifications/test' && method === 'POST') {
        const body = await readJsonBody(req).catch(() => ({}));
        const testRecipient = String(body.toEmail || business.ownerEmail || '').trim();
        const fakeBooking = {
          id: 'bk-test',
          code: 'LMB-TEST',
          customerName: 'Test Registrant',
          customerEmail: testRecipient || 'test@example.com',
          customerPhone: business.phone || '+1 555-0100',
          serviceName: business.services?.[0]?.name || 'Appointment',
          date: scheduler.addDays(scheduler.formatDateLocal(new Date()), 1),
          startTime: '10:00',
          endTime: '10:30',
          staffName: business.staff?.[0]?.name || 'Team',
          sourceDomain: 'dashboard-test'
        };
        const sent = dispatchNotifications(business, fakeBooking, 'onNewBooking');
        let smtpResult = { attempted: false, sent: false, error: null };
        if (business.notifications?.smtp?.enabled && testRecipient) {
          smtpResult = await sendRealInviteIfConfigured(
            business,
            fakeBooking,
            business.services?.[0] || null,
            `Test Calendar Invite — ${business.name} (LMB-TEST)`,
            `Hi! This is a real test calendar invite (.ics) sent via SMTP from LetMEBook for ${business.name}.`
          );
          db.notificationLogs.unshift({
            id: `ntf-${crypto.randomBytes(4).toString('hex')}`,
            businessId: business.id,
            bookingId: null,
            bookingCode: 'LMB-TEST',
            recipientType: 'customer',
            channel: 'smtp_ics',
            target: testRecipient,
            subject: `Test Calendar Invite (.ics)`,
            message: smtpResult.sent ? 'Real .ics calendar invite emailed successfully!' : `SMTP failed: ${smtpResult.error}`,
            status: smtpResult.sent ? 'sent' : 'failed',
            createdAt: new Date().toISOString()
          });
        }
        logActivity(business.id, 'notification_test', smtpResult.attempted
          ? (smtpResult.sent ? `Real SMTP calendar invite sent to ${testRecipient}.` : `SMTP test failed: ${smtpResult.error}`)
          : `Sent ${sent.length} simulated test notification(s).`);
        saveDb(db);
        return sendJson(res, 200, { ok: true, sentCount: sent.length, smtp: smtpResult, logs: sent });
      }

      // Live CRM & Analytics
      if (subPath === 'crm' && method === 'GET') {
        return sendJson(res, 200, buildCrmSnapshot(business));
      }

      // Export CRM CSV
      if (subPath === 'export-csv' && method === 'GET') {
        const bizBookings = db.bookings.filter(b => b.businessId === business.id);
        const header = ['Code', 'Name', 'Email', 'Phone', 'Service', 'Staff', 'Date', 'Start', 'End', 'Status', 'CRM Stage', 'Form', 'Source Domain', 'Source URL', 'Tags', 'Owner Notes', 'Created At'];
        const lines = [header.map(csvCell).join(',')];
        for (const b of bizBookings) {
          lines.push([
            b.code, b.customerName, b.customerEmail, b.customerPhone, b.serviceName, b.staffName,
            b.date, b.startTime, b.endTime, b.status, b.crmStage || 'confirmed',
            b.formName || '', b.sourceDomain || '', b.sourceUrl || '',
            (b.tags || []).join('; '), b.ownerNotes || '', b.createdAt || ''
          ].map(csvCell).join(','));
        }
        setCorsHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="letmebook-crm-${business.slug}.csv"`
        });
        res.end(lines.join('\r\n'));
        return;
      }

      // GET availability
      if (subPath === 'availability' && method === 'GET') {
        const today = scheduler.formatDateLocal(new Date());
        const date = urlObj.searchParams.get('date') || today;
        const serviceId = urlObj.searchParams.get('serviceId') || (business.services[0] && business.services[0].id);
        const staffId = urlObj.searchParams.get('staffId') || null;
        const excludeBookingId = urlObj.searchParams.get('excludeBookingId') || null;
        const service = resolveService(business, serviceId);

        if (!scheduler.isValidDateStr(date)) return sendError(res, 400, 'Invalid date format. Use YYYY-MM-DD.');

        const blackout = scheduler.getBlackoutInfo(business, date);
        const allSlots = scheduler.getAvailableSlots(business, db.bookings, {
          date,
          serviceId: service ? service.id : null,
          staffId,
          excludeBookingId,
          includeBooked: true
        });
        const slots = allSlots.filter(s => s.available);

        let nextOpenDate = null;
        if (slots.length === 0) {
          nextOpenDate = findNextOpenDate(business, service ? service.id : null, scheduler.addDays(date, 1), staffId);
        }

        return sendJson(res, 200, {
          businessId: business.id,
          slug: business.slug,
          date,
          service,
          blackout,
          slots,
          allSlots,
          bookedCount: allSlots.length - slots.length,
          nextOpenDate
        });
      }

      // GET bookings
      if (subPath === 'bookings' && method === 'GET') {
        const date = urlObj.searchParams.get('date');
        const status = urlObj.searchParams.get('status');
        const search = (urlObj.searchParams.get('search') || '').toLowerCase().trim();
        const conflicts = scheduler.detectConflicts(business, db.bookings);
        const conflictMap = new Map(conflicts.map(c => [c.bookingId, c]));

        let items = db.bookings.filter(b => b.businessId === business.id);
        if (date) items = items.filter(b => b.date === date);
        if (status && status !== 'all') {
          if (status === 'conflict') items = items.filter(b => conflictMap.has(b.id));
          else items = items.filter(b => b.status === status);
        }
        if (search) {
          items = items.filter(b =>
            (b.customerName || '').toLowerCase().includes(search) ||
            (b.customerEmail || '').toLowerCase().includes(search) ||
            (b.serviceName || '').toLowerCase().includes(search) ||
            (b.code || '').toLowerCase().includes(search) ||
            (b.staffName || '').toLowerCase().includes(search) ||
            (b.sourceDomain || '').toLowerCase().includes(search)
          );
        }

        items.sort((a, b) => {
          if (a.date !== b.date) return a.date.localeCompare(b.date);
          return scheduler.parseTimeToMin(a.startTime) - scheduler.parseTimeToMin(b.startTime);
        });

        const enriched = items.map(b => ({
          ...b,
          conflict: conflictMap.has(b.id)
            ? { severity: conflictMap.get(b.id).severity, issues: conflictMap.get(b.id).issues }
            : null
        }));

        return sendJson(res, 200, { bookings: enriched });
      }

      // POST smart book (universal endpoint for widget, iframe, form builder embeds, form hooks, API)
      if ((subPath === 'book' || subPath === 'bookings') && method === 'POST') {
        const raw = await readJsonBody(req);
        const payload = normalizeFormPayload(raw, req);
        if (!payload.customerName) return sendError(res, 400, 'Customer name is required.');

        const linkedForm = payload.formId ? db.forms.find(f => f.id === payload.formId && f.businessId === business.id) : null;
        const service = resolveService(business, payload.serviceId || (linkedForm && linkedForm.serviceId) || '');
        if (!service) return sendError(res, 400, 'No services configured for this business.');

        const today = scheduler.formatDateLocal(new Date());
        const requestedDate = scheduler.isValidDateStr(payload.date) ? payload.date : today;
        const requestedTime = payload.startTime && !Number.isNaN(scheduler.parseTimeToMin(payload.startTime))
          ? scheduler.formatMinToTime(scheduler.parseTimeToMin(payload.startTime))
          : null;

        // Prevent duplicate active appointment for the same email on the same date
        const normalizedEmail = (payload.customerEmail || '').trim().toLowerCase();
        const findSameDayDuplicate = (targetDate) => {
          if (!normalizedEmail) return null;
          return db.bookings.find(b =>
            b.businessId === business.id &&
            b.date === targetDate &&
            b.status !== 'cancelled' &&
            b.crmStage !== 'cancelled' &&
            String(b.customerEmail || '').trim().toLowerCase() === normalizedEmail
          ) || null;
        };

        const existingSameDay = findSameDayDuplicate(requestedDate);
        if (existingSameDay) {
          return sendError(
            res,
            409,
            `You already have an appointment booked on ${requestedDate} at ${scheduler.formatTime12(existingSameDay.startTime)} (Ref: ${existingSameDay.code}). Please choose another date or cancel the existing appointment first.`,
            { duplicateBooking: { id: existingSameDay.id, code: existingSameDay.code, date: existingSameDay.date, startTime: existingSameDay.startTime } }
          );
        }

        let chosenSlot = null;
        let autoFixed = false;
        let autoFixReason = null;

        if (requestedDate && requestedTime) {
          const daySlots = scheduler.getAvailableSlots(business, db.bookings, {
            date: requestedDate,
            serviceId: service.id,
            staffId: payload.staffId || null,
            ignoreMinNotice: true
          });
          const exact = daySlots.find(s => s.startTime === requestedTime);
          if (exact) {
            chosenSlot = {
              date: exact.date,
              startTime: exact.startTime,
              endTime: exact.endTime,
              durationMin: exact.durationMin,
              staffId: payload.staffId && exact.availableStaff.some(st => st.id === payload.staffId)
                ? payload.staffId
                : exact.recommendedStaffId,
              staffName: payload.staffId && exact.availableStaff.some(st => st.id === payload.staffId)
                ? exact.availableStaff.find(st => st.id === payload.staffId).name
                : exact.recommendedStaffName
            };
          }
        }

        if (!chosenSlot) {
          const formAllowsFix = linkedForm ? linkedForm.autoFixIfUnavailable !== false : true;
          const shouldAutoFix = payload.autoFixIfUnavailable && formAllowsFix && business.autoFixOnSubmit !== false;
          const suggestions = scheduler.findBestReplacements(business, db.bookings, {
            serviceId: service.id,
            preferredDate: requestedDate,
            preferredTime: requestedTime || '09:00',
            staffId: payload.staffId || null,
            limit: 5,
            searchDays: 21
          });

          if (!shouldAutoFix && requestedTime) {
            return sendError(res, 409, 'Requested time slot is unavailable.', {
              requested: { date: requestedDate, startTime: requestedTime },
              suggestions
            });
          }

          if (suggestions.length === 0) {
            return sendError(res, 409, 'No available slots found in the next 21 days.', { suggestions: [] });
          }

          const best = suggestions[0];
          chosenSlot = {
            date: best.date,
            startTime: best.startTime,
            endTime: best.endTime,
            durationMin: best.durationMin,
            staffId: best.staffId,
            staffName: best.staffName
          };
          autoFixed = true;
          autoFixReason = requestedTime
            ? `Requested ${requestedDate} ${scheduler.formatTime12(requestedTime)} was unavailable; automatically fixed to ${best.date} ${scheduler.formatTime12(best.startTime)} (${best.reason}).`
            : `Automatically matched earliest optimal slot: ${best.date} ${scheduler.formatTime12(best.startTime)} (${best.reason}).`;
        }

        // Re-check duplicate if auto-fix selected a different date
        const finalDup = findSameDayDuplicate(chosenSlot.date);
        if (finalDup) {
          return sendError(
            res,
            409,
            `You already have an appointment booked on ${chosenSlot.date} at ${scheduler.formatTime12(finalDup.startTime)} (Ref: ${finalDup.code}). Please choose another date or cancel the existing appointment first.`,
            { duplicateBooking: { id: finalDup.id, code: finalDup.code, date: finalDup.date, startTime: finalDup.startTime } }
          );
        }

        const nowIso = new Date().toISOString();
        const booking = {
          id: `bk-${crypto.randomBytes(4).toString('hex')}`,
          code: generateBookingCode(),
          businessId: business.id,
          formId: linkedForm ? linkedForm.id : (payload.formId || null),
          formName: linkedForm ? linkedForm.name : (payload.source === 'form_hook' ? 'Connected Website Form' : ''),
          serviceId: service.id,
          serviceName: service.name,
          staffId: chosenSlot.staffId,
          staffName: chosenSlot.staffName,
          customerName: payload.customerName,
          customerEmail: payload.customerEmail || '',
          customerPhone: payload.customerPhone || '',
          date: chosenSlot.date,
          startTime: chosenSlot.startTime,
          endTime: chosenSlot.endTime,
          durationMin: chosenSlot.durationMin,
          status: autoFixed ? 'auto_fixed' : 'confirmed',
          crmStage: 'new',
          source: payload.source || 'api',
          sourceUrl: payload.sourceUrl || '',
          sourceDomain: payload.sourceDomain || 'direct',
          tags: autoFixed ? ['Auto-Fixed'] : ['New Registration'],
          ownerNotes: '',
          notes: payload.notes || '',
          customFields: payload.customFields || {},
          autoFixNote: autoFixed ? autoFixReason : null,
          notificationSummary: { sentCount: 0, channels: [] },
          timeline: [
            {
              type: 'form_submitted',
              message: `Registered via ${linkedForm ? linkedForm.name : payload.source}${payload.sourceDomain && payload.sourceDomain !== 'direct' ? ` (${payload.sourceDomain})` : ''}`,
              at: nowIso
            }
          ],
          createdAt: nowIso
        };

        if (autoFixed) {
          booking.timeline.push({ type: 'auto_fixed', message: autoFixReason, at: nowIso });
        }

        if (linkedForm) {
          if (!linkedForm.stats) linkedForm.stats = { views: 0, submissions: 0 };
          linkedForm.stats.submissions = Number(linkedForm.stats.submissions || 0) + 1;
        }

        // Dispatch notifications based on business notification settings
        const sentNotifs = dispatchNotifications(business, booking, autoFixed ? 'onAutoFixed' : 'onNewBooking');
        if (sentNotifs.length > 0) {
          booking.timeline.push({
            type: 'notification',
            message: `Dispatched ${sentNotifs.length} notification(s) via ${[...new Set(sentNotifs.map(n => n.channel))].join(', ')}`,
            at: nowIso
          });
        }

        db.bookings.push(booking);
        logActivity(
          business.id,
          autoFixed ? 'auto_fixed' : 'booking_created',
          autoFixed
            ? `${booking.code} (${booking.customerName}) auto-fixed via ${booking.sourceDomain}: ${booking.date} ${scheduler.formatTime12(booking.startTime)}.`
            : `${booking.code} registered for ${booking.customerName} (${booking.sourceDomain}) — ${booking.date} at ${scheduler.formatTime12(booking.startTime)}.`,
          { bookingId: booking.id }
        );
        saveDb(db);

        // Real automatic SMTP calendar invite (.ics) when configured!
        const cfg = business.notifications || defaultNotifications(business.ownerEmail, business.phone);
        const inviteSubject = renderTemplate(cfg.emailSubject || `Confirmed: {{service}} with {{business}} ({{code}})`, booking, business);
        const inviteBody = renderTemplate(cfg.messageTemplate || `Hi {{name}}, your {{service}} appointment with {{business}} is confirmed for {{date}} at {{time}}. Reference: {{code}}.`, booking, business);
        const smtpResult = await sendRealInviteIfConfigured(business, booking, service, inviteSubject, inviteBody);
        if (smtpResult.attempted) {
          db.notificationLogs.unshift({
            id: `ntf-${crypto.randomBytes(4).toString('hex')}`,
            businessId: business.id,
            bookingId: booking.id,
            bookingCode: booking.code,
            recipientType: 'customer',
            channel: 'smtp_ics',
            target: booking.customerEmail,
            subject: inviteSubject,
            message: smtpResult.sent ? 'Real .ics calendar invite delivered via SMTP.' : `SMTP failed: ${smtpResult.error}`,
            status: smtpResult.sent ? 'sent' : 'failed',
            createdAt: new Date().toISOString()
          });
          booking.timeline.push({
            type: 'notification',
            message: smtpResult.sent
              ? `Real calendar invite (.ics) emailed to ${booking.customerEmail}`
              : `SMTP calendar invite failed: ${smtpResult.error}`,
            at: new Date().toISOString()
          });
          saveDb(db);
        }

        return sendJson(res, 201, {
          booking,
          autoFixed,
          autoFixReason,
          notificationsSent: sentNotifs.length + (smtpResult.sent ? 1 : 0),
          notificationChannels: [...new Set([...sentNotifs.map(n => n.channel), ...(smtpResult.sent ? ['smtp_ics'] : [])])],
          inviteEmail: smtpResult,
          requested: requestedTime ? { date: requestedDate, startTime: requestedTime } : null
        });
      }

      // GET conflicts
      if (subPath === 'conflicts' && method === 'GET') {
        const rawConflicts = scheduler.detectConflicts(business, db.bookings);
        const detailed = rawConflicts.map(c => ({
          ...c,
          suggestions: scheduler.findBestReplacements(business, db.bookings, {
            serviceId: c.booking.serviceId,
            preferredDate: c.booking.date,
            preferredTime: c.booking.startTime,
            staffId: c.booking.staffId,
            excludeBookingId: c.booking.id,
            limit: 4,
            searchDays: 14,
            ignoreMinNotice: true
          })
        }));
        return sendJson(res, 200, { conflictCount: detailed.length, conflicts: detailed });
      }

      // POST autofix all
      if (subPath === 'autofix' && method === 'POST') {
        const body = await readJsonBody(req);
        const dryRun = Boolean(body.dryRun);
        const plan = scheduler.planAutoFixAll(business, db.bookings, { ignoreMinNotice: true });

        if (!dryRun && plan.updatedBookings.length > 0) {
          const updateMap = new Map(plan.updatedBookings.map(b => [b.id, b]));
          db.bookings = db.bookings.map(b => updateMap.get(b.id) || b);
          for (const ub of plan.updatedBookings) {
            dispatchNotifications(business, ub, 'onAutoFixed');
          }
          logActivity(business.id, 'auto_fixed', `Auto-Fixer resolved ${plan.fixedCount} conflict(s) across ${business.name}.`);
          saveDb(db);
        }

        return sendJson(res, 200, {
          dryRun,
          fixedCount: plan.fixedCount,
          unresolvedCount: plan.unresolvedCount,
          actions: plan.actions
        });
      }

      // POST optimize day
      if (subPath === 'optimize-day' && method === 'POST') {
        const body = await readJsonBody(req);
        const date = body.date || scheduler.addDays(scheduler.formatDateLocal(new Date()), 1);
        const dryRun = Boolean(body.dryRun);
        const plan = scheduler.planOptimizeDay(business, db.bookings, date);

        if (!dryRun && plan.updatedBookings.length > 0) {
          const updateMap = new Map(plan.updatedBookings.map(b => [b.id, b]));
          db.bookings = db.bookings.map(b => updateMap.get(b.id) || b);
          logActivity(business.id, 'optimized', `Optimized ${date}: saved ${plan.savedMinutes} min of idle gap.`);
          saveDb(db);
        }

        return sendJson(res, 200, { dryRun, ...plan });
      }

      // POST simulate conflict
      if (subPath === 'simulate-conflict' && method === 'POST') {
        const service = business.services[0];
        const staff = (business.staff || []).find(s => s.active !== false);
        if (!service || !staff) return sendError(res, 400, 'Need at least one service and active staff member.');

        const existing = db.bookings.find(b => b.businessId === business.id && b.status !== 'cancelled' && b.status !== 'completed');
        const targetDate = existing ? existing.date : scheduler.addDays(scheduler.formatDateLocal(new Date()), 1);
        const baseStart = existing ? scheduler.parseTimeToMin(existing.startTime) : 10 * 60;
        const dur = Number(service.durationMin || 30);
        const names = ['Sam Rivera', 'Taylor Brooks', 'Chris Patel', 'Morgan Reed', 'Avery Quinn'];
        const customerName = names[Math.floor(Math.random() * names.length)];

        const simulated = {
          id: `bk-${crypto.randomBytes(4).toString('hex')}`,
          code: generateBookingCode(),
          businessId: business.id,
          formId: db.forms.find(f => f.businessId === business.id)?.id || null,
          formName: 'Imported External Form',
          serviceId: service.id,
          serviceName: service.name,
          staffId: existing ? existing.staffId : staff.id,
          staffName: existing ? existing.staffName : staff.name,
          customerName,
          customerEmail: `${customerName.toLowerCase().replace(/\s+/g, '.')}@example.com`,
          customerPhone: '+1 555-0190',
          date: targetDate,
          startTime: scheduler.formatMinToTime(baseStart + 15),
          endTime: scheduler.formatMinToTime(baseStart + 15 + dur),
          durationMin: dur,
          status: 'confirmed',
          crmStage: 'new',
          source: 'form_hook',
          sourceUrl: business.website || 'https://external-site.example',
          sourceDomain: extractDomain(business.website || 'external-site.example'),
          tags: ['Conflict Test'],
          ownerNotes: '',
          notes: 'Simulated overlap from an external form import.',
          customFields: {},
          notificationSummary: { sentCount: 0, channels: [] },
          timeline: [{ type: 'conflict', message: 'Simulated double-booking injected for Auto-Fix testing', at: new Date().toISOString() }],
          createdAt: new Date().toISOString()
        };

        db.bookings.push(simulated);
        logActivity(business.id, 'conflict_detected', `Conflict simulated: ${simulated.code} (${simulated.customerName}) on ${targetDate}.`);
        saveDb(db);
        return sendJson(res, 201, { booking: simulated });
      }

      if (subPath === 'activity' && method === 'GET') {
        const items = db.activityLog.filter(l => l.businessId === business.id).slice(0, 40);
        return sendJson(res, 200, { activity: items });
      }
    }

    // Match /api/bookings/:id...
    const bkMatch = pathname.match(/^\/api\/bookings\/([^/]+)(?:\/(.*))?$/);
    if (bkMatch) {
      const bookingId = decodeURIComponent(bkMatch[1]);
      const subPath = bkMatch[2] || '';
      const booking = db.bookings.find(b => b.id === bookingId);
      if (!booking) return sendError(res, 404, 'Booking not found.');
      const business = db.businesses.find(b => b.id === booking.businessId);

      if (subPath === '' && method === 'GET') {
        return sendJson(res, 200, { booking });
      }

      if (subPath === 'ics' && method === 'GET') {
        const service = business ? scheduler.getServiceById(business, booking.serviceId) : null;
        const ics = scheduler.buildIcs(booking, business || { name: 'LetMEBook' }, service);
        setCorsHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': `attachment; filename="letmebook-${booking.code || booking.id}.ics"`
        });
        res.end(ics);
        return;
      }

      if (subPath === 'notify' && method === 'POST') {
        if (!business) return sendError(res, 404, 'Business not found.');
        const body = await readJsonBody(req);
        const sent = dispatchNotifications(business, booking, 'manual_followup', body.message || '');
        if (!Array.isArray(booking.timeline)) booking.timeline = [];
        booking.timeline.push({
          type: 'notification',
          message: `Manual follow-up sent via ${[...new Set(sent.map(s => s.channel))].join(', ') || 'none'}`,
          at: new Date().toISOString()
        });
        saveDb(db);
        return sendJson(res, 200, { ok: true, sentCount: sent.length, booking });
      }

      if (subPath === 'autofix' && method === 'POST') {
        if (!business) return sendError(res, 404, 'Parent business not found.');
        const body = await readJsonBody(req);
        let chosen = body.slot || null;

        if (!chosen) {
          const suggestions = scheduler.findBestReplacements(business, db.bookings, {
            serviceId: booking.serviceId,
            preferredDate: booking.date,
            preferredTime: booking.startTime,
            staffId: booking.staffId,
            excludeBookingId: booking.id,
            limit: 1,
            searchDays: 21,
            ignoreMinNotice: true
          });
          if (suggestions.length === 0) return sendError(res, 409, 'No conflict-free slot found within the next 21 days.');
          chosen = suggestions[0];
        }

        const prev = `${booking.date} ${scheduler.formatTime12(booking.startTime)}`;
        booking.date = chosen.date;
        booking.startTime = chosen.startTime;
        booking.endTime = chosen.endTime || scheduler.formatMinToTime(scheduler.parseTimeToMin(chosen.startTime) + (booking.durationMin || 30));
        if (chosen.staffId) booking.staffId = chosen.staffId;
        if (chosen.staffName) booking.staffName = chosen.staffName;
        booking.status = 'auto_fixed';
        booking.autoFixNote = `Moved from ${prev} → ${chosen.date} ${scheduler.formatTime12(chosen.startTime)}${chosen.reason ? ` (${chosen.reason})` : ''}`;
        if (!Array.isArray(booking.timeline)) booking.timeline = [];
        booking.timeline.push({ type: 'auto_fixed', message: booking.autoFixNote, at: new Date().toISOString() });
        booking.updatedAt = new Date().toISOString();

        dispatchNotifications(business, booking, 'onAutoFixed');
        logActivity(business.id, 'auto_fixed', `${booking.code} (${booking.customerName}) fixed: ${prev} → ${booking.date} ${scheduler.formatTime12(booking.startTime)}.`);
        saveDb(db);
        return sendJson(res, 200, { booking });
      }

      if (subPath === '' && (method === 'PATCH' || method === 'PUT')) {
        const body = await readJsonBody(req);
        if (!Array.isArray(booking.timeline)) booking.timeline = [];

        if (body.date && scheduler.isValidDateStr(body.date)) booking.date = body.date;
        if (body.startTime && !Number.isNaN(scheduler.parseTimeToMin(body.startTime))) {
          const dur = Number(body.durationMin || booking.durationMin || 30);
          booking.startTime = scheduler.formatMinToTime(scheduler.parseTimeToMin(body.startTime));
          booking.endTime = scheduler.formatMinToTime(scheduler.parseTimeToMin(booking.startTime) + dur);
          booking.durationMin = dur;
        }
        if (body.staffId && business) {
          const st = (business.staff || []).find(s => s.id === body.staffId);
          if (st) { booking.staffId = st.id; booking.staffName = st.name; }
        }
        if (body.status && ['confirmed', 'auto_fixed', 'completed', 'cancelled'].includes(body.status)) {
          booking.status = body.status;
          if (body.status === 'cancelled' && business) {
            dispatchNotifications(business, booking, 'onCancel');
          }
        }
        if (body.crmStage && ['new', 'contacted', 'confirmed', 'completed', 'no_show', 'cancelled'].includes(body.crmStage)) {
          booking.crmStage = body.crmStage;
          booking.timeline.push({ type: 'stage_change', message: `CRM stage updated to ${body.crmStage}`, at: new Date().toISOString() });
          if (body.crmStage === 'completed') booking.status = 'completed';
          if (body.crmStage === 'cancelled') booking.status = 'cancelled';
        }
        if (Array.isArray(body.tags)) booking.tags = body.tags;
        if (body.ownerNotes !== undefined) booking.ownerNotes = String(body.ownerNotes);
        if (body.notes !== undefined) booking.notes = String(body.notes);
        booking.updatedAt = new Date().toISOString();

        if (business) logActivity(business.id, 'booking_updated', `Updated ${booking.code} (${booking.customerName}).`);
        saveDb(db);
        return sendJson(res, 200, { booking });
      }

      if (subPath === '' && method === 'DELETE') {
        db.bookings = db.bookings.filter(b => b.id !== bookingId);
        if (business) logActivity(business.id, 'booking_deleted', `Deleted booking ${booking.code} (${booking.customerName}).`);
        saveDb(db);
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendError(res, 404, `API endpoint not found: ${method} ${pathname}`);
  } catch (err) {
    console.error('API error:', err);
    return sendError(res, 500, err.message || 'Internal server error');
  }
}

const server = http.createServer((req, res) => {
  const host = req.headers.host || `localhost:${PORT}`;
  const urlObj = new URL(req.url, `http://${host}`);
  const pathname = urlObj.pathname;

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, urlObj);
    return;
  }

  if (pathname === '/' || pathname === '/landing' || pathname === '/home') {
    return serveFile(res, path.join(PUBLIC_DIR, 'landing.html'));
  }
  if (pathname === '/app' || pathname === '/app/' || pathname === '/studio' || pathname === '/dashboard' || pathname === '/index.html' || pathname === '/admin') {
    return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
  }
  if (pathname.startsWith('/book/') || pathname === '/book') {
    return serveFile(res, path.join(PUBLIC_DIR, 'book.html'));
  }
  if (pathname === '/about' || pathname === '/about/') {
    return serveFile(res, path.join(PUBLIC_DIR, 'about.html'));
  }
  if (pathname === '/privacy' || pathname === '/privacy/' || pathname === '/privacy-policy' || pathname === '/privacy-policy/') {
    return serveFile(res, path.join(PUBLIC_DIR, 'privacy.html'));
  }
  if (pathname === '/contact' || pathname === '/contact/' || pathname === '/contact-us' || pathname === '/contact-us/') {
    return serveFile(res, path.join(PUBLIC_DIR, 'contact.html'));
  }
  if (pathname === '/demo-site' || pathname === '/demo-site/') {
    return serveFile(res, path.join(PUBLIC_DIR, 'demo-site.html'));
  }
  if (pathname === '/embed.js') {
    return serveFile(res, path.join(PUBLIC_DIR, 'embed.js'), 0);
  }

  const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const candidate = path.join(PUBLIC_DIR, safePath);
  if (candidate.startsWith(PUBLIC_DIR) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return serveFile(res, candidate);
  }

  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<h1>404 — Page Not Found</h1><p><a href="/">Back to LetMEBook Studio</a></p>');
});

server.listen(PORT, HOST, () => {
  console.log(`\n  LetMEBook — Business Scheduling, Forms & Live CRM`);
  console.log(`  ─────────────────────────────────────────────────`);
  console.log(`  LetMEBook Studio:  http://localhost:${PORT}/`);
  console.log(`  Public Booking:    http://localhost:${PORT}/book/apex-clinic`);
  console.log(`  Live Demo Site:    http://localhost:${PORT}/demo-site`);
  console.log(`  Embed Script SDK:  http://localhost:${PORT}/embed.js`);
  console.log(`  REST API Health:   http://localhost:${PORT}/api/health\n`);
});
