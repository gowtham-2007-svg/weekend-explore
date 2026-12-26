// api/events.js - Real Live & Upcoming Events Provider for Mangalore (Daily Auto-Refresh)
// Works both as a Vercel Serverless Function (/api/events) and as a Node module in backend/server.js.
const fs = require('fs');
const path = require('path');

const CACHE_FILE_PRIMARY = path.join(__dirname, '..', 'backend', 'live_events_cache.json');
const CACHE_FILE_TMP = path.join('/tmp', 'live_events_cache.json');
const SOURCE_URLS = [
  'https://allevents.in/mangalore/all',
  'https://allevents.in/mangalore/this-weekend'
];

const USER_AGENT = 'Mozilla/5.0 (compatible; WeekendExploreBot/1.0; +https://www.weekendexplore.fun)';
const MAX_EVENTS = 16;

let memoryCache = null;

function getTodayIST() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  const d = parts.find((p) => p.type === 'day').value;
  return `${y}-${m}-${d}`;
}

function decodeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtml(str) {
  if (!str) return '';
  return decodeHtml(String(str).replace(/<[^>]+>/g, ' '));
}

function isValidEventTitle(name) {
  const clean = decodeHtml(name);
  if (clean.length < 3) return false;
  // Require at least 2 alphanumeric or Kannada characters (filters junk like "#")
  return /[A-Za-z0-9\u0C80-\u0CFF]{2,}/.test(clean);
}

function extractDateOnly(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return '';
  const m = isoStr.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function formatDateLabel(startIso, endIso) {
  const sDate = extractDateOnly(startIso);
  const eDate = extractDateOnly(endIso);
  if (!sDate) return 'Date TBA';

  const fmt = (dateStr) => {
    const dt = new Date(dateStr + 'T12:00:00+05:30');
    if (isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  if (eDate && eDate !== sDate) {
    return `${fmt(sDate)} – ${fmt(eDate)}`;
  }
  return fmt(sDate);
}

function formatTimeLabel(startIso, endIso) {
  const hasTime = (s) => typeof s === 'string' && /T\d{2}:\d{2}/.test(s);
  if (!hasTime(startIso)) return 'See booking link for timings';

  const fmtTime = (iso) => {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return '';
    return dt.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  };

  const st = fmtTime(startIso);
  const et = hasTime(endIso) ? fmtTime(endIso) : '';
  if (st && et) return `${st} – ${et}`;
  return st || 'See booking link for timings';
}

function formatTicketPrice(offers) {
  if (!offers) return 'Check ticket price';
  const list = Array.isArray(offers) ? offers : [offers];
  let low = null;
  let high = null;
  let currency = 'INR';

  for (const o of list) {
    if (!o || typeof o !== 'object') continue;
    if (o.priceCurrency) currency = String(o.priceCurrency).toUpperCase();
    const vals = [o.lowPrice, o.price, o.highPrice]
      .filter((v) => v !== undefined && v !== null && v !== '')
      .map((v) => Number(v))
      .filter((n) => !isNaN(n) && n >= 0);
    for (const n of vals) {
      if (low === null || n < low) low = n;
      if (high === null || n > high) high = n;
    }
  }

  if (low === null) return 'Check ticket price';
  if (low === 0 && (high === null || high === 0)) return 'Free Entry';

  const sym = currency === 'INR' ? '₹' : `${currency} `;
  const fmt = (n) => Math.round(n).toLocaleString('en-IN');
  if (high !== null && high > low) {
    return `${sym}${fmt(low)} – ${sym}${fmt(high)}`;
  }
  return `From ${sym}${fmt(low)}`;
}

function buildMapsLinks(lat, lng, venue, address) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!isNaN(numLat) && !isNaN(numLng) && Math.abs(numLat) > 0 && Math.abs(numLng) > 0) {
    const q = `${numLat.toFixed(6)},${numLng.toFixed(6)}`;
    return {
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
      directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`
    };
  }
  const textQuery = [venue, address, 'Mangaluru, Karnataka, India'].filter(Boolean).join(', ');
  return {
    mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(textQuery)}`,
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(textQuery)}`
  };
}

function extractJsonLdEvents(html) {
  const found = [];
  const regex = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = regex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1]);
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item && item['@type'] === 'Event') {
          found.push(item);
        }
      }
    } catch {}
  }
  return found;
}

function cleanImageUrl(rawImg) {
  if (!rawImg) return '';
  if (Array.isArray(rawImg)) return cleanImageUrl(rawImg[0]);
  if (typeof rawImg === 'object' && rawImg.url) return String(rawImg.url).trim();
  const s = String(rawImg).trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function extractAddress(loc) {
  if (!loc || typeof loc !== 'object') return 'Mangaluru, Karnataka, India';
  const addr = loc.address;
  if (typeof addr === 'string') return decodeHtml(addr);
  if (addr && typeof addr === 'object') {
    const parts = [addr.streetAddress, addr.addressLocality, addr.addressRegion, addr.postalCode]
      .filter(Boolean)
      .map(decodeHtml);
    if (parts.length > 0) return parts.join(', ');
  }
  return 'Mangaluru, Karnataka, India';
}

function normalizeEvent(raw, todayStr) {
  const name = decodeHtml(raw.name || '');
  if (!isValidEventTitle(name)) return null;

  const startDate = String(raw.startDate || '').trim();
  const endDate = String(raw.endDate || '').trim();
  const sDay = extractDateOnly(startDate);
  const eDay = extractDateOnly(endDate) || sDay;
  if (!sDay) return null;

  // Exclude events that already ended before today (IST)
  if (eDay < todayStr) return null;

  const bookingUrl = typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url) ? raw.url.trim() : '';
  if (!bookingUrl) return null;

  const loc = raw.location || {};
  const venue = decodeHtml(loc.name || 'Mangaluru Venue');
  const address = extractAddress(loc);
  const lat = loc.geo && loc.geo.latitude ? loc.geo.latitude : null;
  const lng = loc.geo && loc.geo.longitude ? loc.geo.longitude : null;
  const { mapsUrl, directionsUrl } = buildMapsLinks(lat, lng, venue, address);

  const image = cleanImageUrl(raw.image);
  const rawDesc = stripHtml(raw.description || '');
  const description = rawDesc
    ? (rawDesc.length > 180 ? rawDesc.slice(0, 177).trimEnd() + '…' : rawDesc)
    : `Scheduled at ${venue} on ${formatDateLabel(startDate, endDate)}.`;

  const organizerObj = Array.isArray(raw.organizer) ? raw.organizer[0] : raw.organizer;
  const organizer = organizerObj && organizerObj.name ? decodeHtml(organizerObj.name) : '';
  const status = (sDay <= todayStr && eDay >= todayStr) ? 'Ongoing' : 'Upcoming';
  const id = 'ev_' + bookingUrl.replace(/[^a-zA-Z0-9]/g, '').slice(-24);

  return {
    id,
    name,
    description,
    startDate,
    endDate: endDate || '',
    dateLabel: formatDateLabel(startDate, endDate),
    timeLabel: formatTimeLabel(startDate, endDate),
    venue,
    address,
    ticketPrice: formatTicketPrice(raw.offers),
    bookingUrl,
    image,
    lat: lat ? Number(lat) : null,
    lng: lng ? Number(lng) : null,
    mapsUrl,
    directionsUrl,
    organizer,
    status,
    source: 'AllEvents'
  };
}

async function fetchHtml(url, timeoutMs = 7000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function enrichFromDetailPage(listEvent) {
  try {
    const html = await fetchHtml(listEvent.url, 4500);
    const detailEvents = extractJsonLdEvents(html);
    if (detailEvents.length === 0) return listEvent;
    const d = detailEvents[0];
    return {
      ...listEvent,
      name: d.name || listEvent.name,
      description: d.description || listEvent.description,
      startDate: (d.startDate && String(d.startDate).includes('T')) ? d.startDate : (listEvent.startDate || d.startDate),
      endDate: d.endDate || listEvent.endDate,
      image: d.image || listEvent.image,
      offers: (Array.isArray(d.offers) && d.offers.length > 0) ? d.offers : listEvent.offers,
      location: {
        ...(listEvent.location || {}),
        ...(d.location || {}),
        geo: (d.location && d.location.geo && d.location.geo.latitude) ? d.location.geo : (listEvent.location && listEvent.location.geo)
      }
    };
  } catch {
    return listEvent;
  }
}

function readDiskCache() {
  for (const file of [CACHE_FILE_PRIMARY, CACHE_FILE_TMP]) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (parsed && parsed.cacheDate && Array.isArray(parsed.events)) {
          return parsed;
        }
      }
    } catch {}
  }
  return null;
}

function writeDiskCache(data) {
  const payload = JSON.stringify(data, null, 2);
  try {
    fs.writeFileSync(CACHE_FILE_PRIMARY, payload, 'utf8');
  } catch {
    try {
      fs.writeFileSync(CACHE_FILE_TMP, payload, 'utf8');
    } catch {}
  }
}

async function fetchLiveMangaloreEvents({ forceRefresh = false } = {}) {
  const todayIST = getTodayIST();

  // Check daily in-memory cache first
  if (!forceRefresh && memoryCache && memoryCache.cacheDate === todayIST && memoryCache.events.length > 0) {
    return { ...memoryCache, cached: true };
  }

  // Check daily disk cache
  if (!forceRefresh) {
    const disk = readDiskCache();
    if (disk && disk.cacheDate === todayIST && disk.events.length > 0) {
      memoryCache = disk;
      return { ...disk, cached: true };
    }
  }

  // Fetch real listings from trusted public source pages
  const rawList = [];
  const listResults = await Promise.allSettled(SOURCE_URLS.map((u) => fetchHtml(u, 8000)));
  for (const res of listResults) {
    if (res.status === 'fulfilled') {
      rawList.push(...extractJsonLdEvents(res.value));
    }
  }

  // Deduplicate by booking URL or normalized title + start date
  const seen = new Set();
  const uniqueRaw = [];
  for (const item of rawList) {
    const cleanName = decodeHtml(item.name || '');
    if (!isValidEventTitle(cleanName)) continue;
    const sDay = extractDateOnly(item.startDate || '');
    const eDay = extractDateOnly(item.endDate || '') || sDay;
    if (!sDay || eDay < todayIST) continue;
    const key = (item.url && String(item.url).trim()) || `${cleanName.toLowerCase()}|${sDay}`;
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueRaw.push(item);
    if (uniqueRaw.length >= MAX_EVENTS) break;
  }

  // If upstream temporarily failed, serve last saved real cache rather than inventing fake events
  if (uniqueRaw.length === 0) {
    const stale = memoryCache || readDiskCache();
    if (stale && stale.events.length > 0) {
      return { ...stale, cached: true, stale: true };
    }
    return {
      success: true,
      city: 'Mangaluru',
      cacheDate: todayIST,
      updatedAt: new Date().toISOString(),
      count: 0,
      events: [],
      source: 'AllEvents',
      message: 'No live events returned by event sources right now.'
    };
  }

  // Enrich each real event with exact time, description, ticket price & full-res poster from its listing page
  const enrichedResults = await Promise.allSettled(uniqueRaw.map((item) => enrichFromDetailPage(item)));
  const normalized = [];
  for (let i = 0; i < enrichedResults.length; i++) {
    const raw = enrichedResults[i].status === 'fulfilled' ? enrichedResults[i].value : uniqueRaw[i];
    const norm = normalizeEvent(raw, todayIST);
    if (norm) normalized.push(norm);
  }

  // Sort: ongoing first, then soonest upcoming start date
  normalized.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'Ongoing' ? -1 : 1;
    return extractDateOnly(a.startDate).localeCompare(extractDateOnly(b.startDate));
  });

  const payload = {
    success: true,
    city: 'Mangaluru',
    cacheDate: todayIST,
    updatedAt: new Date().toISOString(),
    count: normalized.length,
    events: normalized,
    source: 'AllEvents'
  };

  memoryCache = payload;
  writeDiskCache(payload);
  return payload;
}

// Vercel Serverless Function handler
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const reqUrl = new URL(req.url || '/api/events', 'http://localhost');
    const forceRefresh = reqUrl.searchParams.get('refresh') === '1';
    const data = await fetchLiveMangaloreEvents({ forceRefresh });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=43200');
    res.statusCode = 200;
    res.end(JSON.stringify(data));
  } catch (err) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 500;
    res.end(JSON.stringify({ success: false, error: 'Failed to load live events.', events: [] }));
  }
};

module.exports.fetchLiveMangaloreEvents = fetchLiveMangaloreEvents;
