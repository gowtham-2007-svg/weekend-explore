const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');
const zlib = require('zlib');
const { createClient } = require('@supabase/supabase-js');
const { MongoClient } = require('mongodb');
const axios = require('axios');
global.WebSocket = require('ws');

// Optional nodemailer requirement with graceful fallback
let nodemailer = null;
try {
    nodemailer = require('nodemailer');
} catch (e) {
    console.log('[WELCOME EMAIL] nodemailer module not loaded.');
}

async function sendWelcomeEmail(recipientEmail, userName) {
    const name = userName || 'Explorer';
    const mailSubject = `Welcome to Weekend Explore! 🌟`;
    const mailText = `Welcome to Weekend Explore!\n\nDiscover amazing destinations, hidden gems, delicious food, and unforgettable experiences—all tailored to your budget, location, travel style, and preferences.\n\n🤖 Powered by an AI Travel Agent that helps you find the perfect place in seconds.\n\n✨ Proudly created by GenZS.`;

    const mailHtml = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Welcome to Weekend Explore!</title>
        </head>
        <body style="margin: 0; padding: 24px 12px; background-color: #0b0f19; font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;">
            <div style="max-width: 580px; margin: 0 auto; background: #131b2e; border-radius: 20px; border: 1px solid rgba(255, 255, 255, 0.1); overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.5);">
                <!-- Header Banner -->
                <div style="background: linear-gradient(135deg, #8338EC 0%, #3A86EF 100%); padding: 36px 28px; text-align: center;">
                    <h1 style="color: #ffffff; font-size: 26px; font-weight: 800; margin: 0; letter-spacing: -0.5px; text-transform: uppercase;">Weekend Explore</h1>
                    <p style="color: rgba(255, 255, 255, 0.9); font-size: 15px; margin: 6px 0 0 0; font-weight: 500;">Welcome, ${name}! 👋</p>
                </div>

                <!-- Main Body -->
                <div style="padding: 32px 28px; color: #e2e8f0;">
                    <h2 style="color: #ffffff; font-size: 22px; font-weight: 700; margin-top: 0; margin-bottom: 16px;">Welcome to Weekend Explore!</h2>

                    <p style="font-size: 16px; line-height: 1.7; color: #cbd5e1; margin-bottom: 24px;">
                        Discover amazing destinations, hidden gems, delicious food, and unforgettable experiences—all tailored to your budget, location, travel style, and preferences.
                    </p>

                    <div style="background: rgba(131, 56, 236, 0.15); border: 1px solid rgba(131, 56, 236, 0.35); border-radius: 14px; padding: 20px; margin-bottom: 24px;">
                        <p style="font-size: 15px; line-height: 1.6; color: #f8fafc; margin: 0; font-weight: 500;">
                            🤖 <strong>Powered by an AI Travel Agent</strong> that helps you find the perfect place in seconds.
                        </p>
                    </div>

                    <div style="background: rgba(255, 255, 255, 0.04); border-radius: 12px; padding: 16px; text-align: center; border: 1px dashed rgba(255, 255, 255, 0.15);">
                        <p style="font-size: 15px; font-weight: 600; color: #c084fc; margin: 0;">
                            ✨ Proudly created by GenZS.
                        </p>
                    </div>
                </div>

                <!-- Footer -->
                <div style="background-color: #0b0f19; padding: 20px 28px; text-align: center; border-top: 1px solid rgba(255, 255, 255, 0.08); font-size: 13px; color: #64748b;">
                    <p style="margin: 0;">&copy; ${new Date().getFullYear()} Weekend Explore by GenZS. All rights reserved.</p>
                </div>
            </div>
        </body>
        </html>
    `;

    // 1. Send via Resend API Priority
    const resendApiKey = process.env.RESEND_API_KEY;
    const resendFrom = process.env.RESEND_FROM || 'onboarding@resend.dev';
    let resendErrorDetails = null;

    if (resendApiKey) {
        try {
            console.log(`[WELCOME EMAIL - RESEND] Dispatching welcome email to ${recipientEmail} via Resend...`);
            const resendRes = await axios.post(
                'https://api.resend.com/emails',
                {
                    from: resendFrom,
                    to: [recipientEmail],
                    subject: mailSubject,
                    html: mailHtml,
                    text: mailText
                },
                {
                    headers: {
                        'Authorization': `Bearer ${resendApiKey}`,
                        'Content-Type': 'application/json'
                    }
                }
            );
            console.log(`[WELCOME EMAIL - RESEND SUCCESS] Email delivered successfully to ${recipientEmail}. Resend ID: ${resendRes.data.id}`);
            return { success: true, mode: 'resend', resendId: resendRes.data.id };
        } catch (resendErr) {
            resendErrorDetails = resendErr.response ? resendErr.response.data : resendErr.message;
            console.error(`[WELCOME EMAIL - RESEND ERROR]`, resendErrorDetails);
        }
    }

    const host = process.env.SMTP_HOST || process.env.GMAIL_HOST || 'smtp.gmail.com';
    const port = process.env.SMTP_PORT || 587;
    const user = process.env.SMTP_USER || process.env.GMAIL_USER;
    const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASS;

    // 2. Send via real SMTP / Gmail credentials if configured
    if (nodemailer && user && pass) {
        try {
            const transporter = nodemailer.createTransport({
                host: host,
                port: Number(port),
                secure: Number(port) === 465,
                auth: { user, pass }
            });
            await transporter.sendMail({
                from: process.env.SMTP_FROM || `"Weekend Explore" <${user}>`,
                to: recipientEmail,
                subject: mailSubject,
                html: mailHtml,
                text: mailText
            });
            console.log(`[WELCOME EMAIL] Sent real Gmail/SMTP email successfully to ${recipientEmail}`);
            return { success: true, mode: 'smtp', resendError: resendErrorDetails };
        } catch (err) {
            console.error('[WELCOME EMAIL] Real SMTP error:', err.message);
        }
    }

    // 3. Ethereal Test Account fallback

    if (nodemailer) {
        try {
            const testAccount = await nodemailer.createTestAccount();
            const transporter = nodemailer.createTransport({
                host: 'smtp.ethereal.email',
                port: 587,
                secure: false,
                auth: { user: testAccount.user, pass: testAccount.pass }
            });
            const info = await transporter.sendMail({
                from: '"Weekend Explore" <no-reply@weekendexplorer.com>',
                to: recipientEmail,
                subject: mailSubject,
                html: mailHtml,
                text: mailText
            });
            const previewUrl = nodemailer.getTestMessageUrl(info);
            console.log(`\n==================================================`);
            console.log(`[AUTOMATED WELCOME EMAIL SENT (TEST MODE)]`);
            console.log(`Recipient: ${recipientEmail}`);
            console.log(`View Sent Email Live at: ${previewUrl}`);
            console.log(`==================================================\n`);
            return { success: true, mode: 'ethereal', previewUrl, resendError: resendErrorDetails };
        } catch (e) {
            console.error('[WELCOME EMAIL] Ethereal fallback error:', e.message);
        }
    }

    console.log(`[WELCOME EMAIL] Generated welcome email for ${recipientEmail}.`);
    return { success: true, mode: 'console', resendError: resendErrorDetails };
}

// Manual parser for .env configuration
function loadEnv() {
    const envPath = path.join(__dirname, '.env');
    if (fs.existsSync(envPath)) {
        try {
            const content = fs.readFileSync(envPath, 'utf8');
            content.split(/\r?\n/).forEach(line => {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) return;
                const eqIndex = trimmed.indexOf('=');
                if (eqIndex === -1) return;
                const key = trimmed.slice(0, eqIndex).trim();
                let val = trimmed.slice(eqIndex + 1).trim();
                if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                    val = val.slice(1, -1);
                }
                process.env[key] = val;
            });
        } catch (err) {
            console.error('Failed to parse .env file:', err);
        }
    }
}

// Load environment configurations
loadEnv();

// Prevent server crashes on unhandled errors (e.g., EPIPE, ECONNRESET when client aborts request)
process.on('uncaughtException', (err) => {
    console.error('[UNCAUGHT EXCEPTION]', err);
});
process.on('unhandledRejection', (reason, promise) => {
    console.error('[UNHANDLED REJECTION] at:', promise, 'reason:', reason);
});

// Supabase Configuration Validation
function isSupabaseConfigured() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    return url && url.trim() !== '' && !url.includes('YOUR_SUPABASE') &&
        key && key.trim() !== '' && !key.includes('YOUR_SUPABASE');
}

let supabase = null;
if (isSupabaseConfigured()) {
    console.log('[SUPABASE] Initializing Supabase client...');
    supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    );
} else {
    console.log('[SUPABASE] Supabase credentials not fully configured. Caching is disabled.');
}
// =============================================================================
// MongoDB Atlas Database Connection
// =============================================================================
const mongoUri = process.env.MONGODB_URI || 'mongodb+srv://cluster0.mongodb.net/weekend_explore';
const mongoClient = new MongoClient(mongoUri, {
    serverSelectionTimeoutMS: 3500,
    connectTimeoutMS: 3500,
    maxPoolSize: 10
});
let mongoDb = null;

async function connectMongoDB() {
    if (!process.env.MONGODB_URI || process.env.MONGODB_URI.includes('YOUR_PASSWORD') || process.env.MONGODB_URI.includes('YourRealPasswordHere')) {
        console.log('[MONGODB] MONGODB_URI not configured yet in .env');
        return null;
    }
    try {
        await mongoClient.connect();
        mongoDb = mongoClient.db('weekend_explore');
        console.log('[MONGODB] Connected successfully to database: weekend_explore');
        // Ensure indexes exist for O(log N) lookups without blocking startup
        Promise.all([
            mongoDb.collection('user_profiles').createIndex({ userId: 1 }, { unique: true, background: true }),
            mongoDb.collection('user_profiles').createIndex({ email: 1 }, { background: true }),
            mongoDb.collection('analytics_sessions').createIndex({ session_id: 1 }, { unique: true, background: true }),
            mongoDb.collection('analytics_sessions').createIndex({ user_id: 1 }, { background: true }),
            mongoDb.collection('analytics_page_views').createIndex({ session_id: 1, viewed_at: -1 }, { background: true }),
            mongoDb.collection('ai_agent_history').createIndex({ user_id: 1, generated_at: -1 }, { background: true }),
            mongoDb.collection('pwa_installations').createIndex({ installId: 1 }, { unique: true, background: true })
        ]).catch(() => {});
        return mongoDb;
    } catch (err) {
        console.warn('[MONGODB] Connection error:', err.message);
        return null;
    }
}
connectMongoDB();


const PORT = process.env.PORT || 3000;

// High-speed In-Memory LRU Cache for Google Places & API responses (<0.1ms access)
const apiMemoryCache = new Map();
const API_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_CACHE_ENTRIES = 500;

function getFromMemoryCache(key) {
    const entry = apiMemoryCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > API_CACHE_TTL_MS) {
        apiMemoryCache.delete(key);
        return null;
    }
    return entry.data;
}

function setToMemoryCache(key, data) {
    if (apiMemoryCache.size >= MAX_CACHE_ENTRIES) {
        const firstKey = apiMemoryCache.keys().next().value;
        if (firstKey) apiMemoryCache.delete(firstKey);
    }
    apiMemoryCache.set(key, { timestamp: Date.now(), data });
}

// API Key Validation Helper
function isApiKeyConfigured() {
    const key = process.env.GOOGLE_PLACES_API_KEY;
    return key && key.trim() !== '' && !key.includes('YOUR_SECURE');
}

// CORS headers setter helper
function setCorsHeaders(res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Clerk-Session-Id, X-Clerk-User-Id');
}

// Request body helper parser
function getRequestBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => { body += chunk.toString(); });
        req.on('end', () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch (err) {
                reject(err);
            }
        });
        req.on('error', err => { reject(err); });
    });
}

// ============================================
// SECURITY: In-Memory Rate Limiter
// ============================================
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute window
const MAX_BODY_BYTES = 64 * 1024; // 64 KB max body size

function checkRateLimit(ip, endpoint, maxRequests) {
    const key = ip + ':' + endpoint;
    const now = Date.now();
    const entry = rateLimitStore.get(key) || { count: 0, start: now };
    if (now - entry.start > RATE_LIMIT_WINDOW_MS) {
        entry.count = 1;
        entry.start = now;
    } else {
        entry.count++;
    }
    rateLimitStore.set(key, entry);
    // Cleanup old entries every 500 requests
    if (rateLimitStore.size > 500) {
        for (const [k, v] of rateLimitStore.entries()) {
            if (now - v.start > RATE_LIMIT_WINDOW_MS) rateLimitStore.delete(k);
        }
    }
    return entry.count <= maxRequests;
}

function getClientIp(req) {
    return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
           req.headers['x-real-ip'] || req.socket.remoteAddress || 'unknown';
}

function getRequestBodySafe(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        let size = 0;
        req.on('data', chunk => {
            size += chunk.length;
            if (size > MAX_BODY_BYTES) {
                req.destroy();
                reject(new Error('Request body too large'));
                return;
            }
            body += chunk.toString();
        });
        req.on('end', () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch (err) {
                reject(err);
            }
        });
        req.on('error', err => { reject(err); });
    });
}

// Module-scoped in-memory database state (loaded ONCE, shared across all requests)
const DB_PATH = path.join(__dirname, 'analytics_db.json');
const TMP_ANALYTICS_PATH = path.join('/tmp', 'analytics_db.json');
const REVIEWS_DB_PATH = path.join(__dirname, 'reviews_db.json');
const USER_PROFILES_DB_PATH = path.join(__dirname, 'user_profiles_db.json');
const TMP_USER_PROFILES_PATH = path.join('/tmp', 'user_profiles_db.json');
const PWA_INSTALLS_DB_PATH = path.join(__dirname, 'pwa_installs_db.json');
const TMP_PWA_INSTALLS_PATH = path.join('/tmp', 'pwa_installs_db.json');
const MAX_ANALYTICS_PAGE_VIEWS = 10000;
const SUPABASE_REVIEWS_SYNC_TTL_MS = 5 * 60 * 1000;

let defaultReviewsData = [];
try {
    defaultReviewsData = require('./reviews_db.json');
} catch (e) {
    defaultReviewsData = [];
}

let databasesLoaded = false;
let analyticsSessions = [];
let analyticsPageViews = [];
const analyticsSessionsById = new Map();
let websiteReviews = Array.isArray(defaultReviewsData) && defaultReviewsData.length > 0
    ? [...defaultReviewsData]
    : [];
let userProfiles = [];
const userProfilesById = new Map();
let pwaInstalls = [];
const pwaInstallsById = new Map();
let localDbSaveTimer = null;
let reviewsDbSaveTimer = null;
let userProfilesSaveTimer = null;
let pwaInstallsSaveTimer = null;
let reviewsSummaryCache = null;
let lastSupabaseReviewsSyncAt = 0;

// Create clean, robust HTTP server
const requestListener = async (req, res) => {
    // 1. Set CORS header for all OPTIONS requests (preflight)
    if (req.method === 'OPTIONS') {
        setCorsHeaders(res);
        res.writeHead(204);
        res.end();
        return;
    }

    const rawUrl = req.headers['x-matched-path'] || req.headers['x-forwarded-uri'] || req.url;
    const parsedUrl = url.parse(rawUrl, true);
    const pathname = parsedUrl.pathname;

    // Redirect /admin to /admin/ for correct relative asset loading
    if (pathname === '/admin') {
        res.writeHead(301, { 'Location': '/admin/' });
        res.end();
        return;
    }

    // (request logging disabled in production for performance)

    // --- LIVE WEATHER PROXY ENDPOINT (Free Open-Meteo Integration) ---
    if (pathname === '/api/weather') {
        setCorsHeaders(res);
        const queryCity = (parsedUrl.query.city || 'Mangaluru').trim();
        const cityKey = queryCity.toLowerCase();
        
        const CITY_COORDS_MAP = {
            'mangaluru': { name: 'Mangaluru', lat: 12.9141, lon: 74.8560 },
            'mangalore': { name: 'Mangaluru', lat: 12.9141, lon: 74.8560 },
            'bangalore': { name: 'Bangalore', lat: 12.9716, lon: 77.5946 },
            'bengaluru': { name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
            'mysuru': { name: 'Mysuru', lat: 12.2958, lon: 76.6394 },
            'mysore': { name: 'Mysuru', lat: 12.2958, lon: 76.6394 },
            'manipal': { name: 'Manipal', lat: 13.3409, lon: 74.7421 },
            'udupi': { name: 'Udupi', lat: 13.3409, lon: 74.7421 },
            'chikmagalur': { name: 'Chikmagalur', lat: 13.3161, lon: 75.7720 },
            'chikkamagaluru': { name: 'Chikmagalur', lat: 13.3161, lon: 75.7720 },
            'coorg': { name: 'Coorg', lat: 12.4244, lon: 75.7382 },
            'madikeri': { name: 'Madikeri', lat: 12.4244, lon: 75.7382 },
            'ooty': { name: 'Ooty', lat: 11.4102, lon: 76.6950 },
            'goa': { name: 'Goa', lat: 15.2993, lon: 74.1240 },
            'vijayanagara': { name: 'Vijayanagara (Hampi)', lat: 15.3350, lon: 76.4600 },
            'hampi': { name: 'Hampi', lat: 15.3350, lon: 76.4600 }
        };

        const coords = CITY_COORDS_MAP[cityKey] || { name: queryCity, lat: 12.9141, lon: 74.8560 };

        function mapWmoWeather(code, temp) {
            if (code === 0) return { key: 'clear', label: 'Clear / Sunny', icon: '☀️', desc: Math.round(temp) + '°C, Clear Sky' };
            if ([1, 2, 3, 45, 48].includes(code)) return { key: 'cloudy', label: 'Cloudy / Breeze', icon: '⛅', desc: Math.round(temp) + '°C, Partly Cloudy' };
            if ([51, 53, 55, 61, 80].includes(code)) return { key: 'light_rain', label: 'Light Rain', icon: '🌦️', desc: Math.round(temp) + '°C, Light Showers' };
            return { key: 'heavy_rain', label: 'Heavy Rain', icon: '🌧️', desc: Math.round(temp) + '°C, Heavy Rain' };
        }

        const openMeteoUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' + coords.lat + '&longitude=' + coords.lon + '&current=temperature_2m,weather_code,wind_speed_10m&timezone=auto';

        https.get(openMeteoUrl, (apiRes) => {
            let data = '';
            apiRes.on('data', chunk => data += chunk);
            apiRes.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    const current = parsed.current || {};
                    const temp = current.temperature_2m ?? 27;
                    const code = current.weather_code ?? 0;
                    const mapped = mapWmoWeather(code, temp);

                    res.writeHead(200, {
                        'Content-Type': 'application/json',
                        'Access-Control-Allow-Origin': '*',
                        'Cache-Control': 'public, max-age=600'
                    });
                    res.end(JSON.stringify({
                        success: true,
                        city: coords.name,
                        temperature: temp,
                        weatherCode: code,
                        weatherKey: mapped.key,
                        weatherLabel: mapped.label,
                        icon: mapped.icon,
                        description: mapped.desc
                    }));
                } catch (parseErr) {
                    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
                    res.end(JSON.stringify({
                        success: true,
                        city: coords.name,
                        temperature: 27,
                        weatherKey: 'clear',
                        weatherLabel: 'Clear / Sunny',
                        icon: '☀️',
                        description: '27°C, Clear'
                    }));
                }
            });
        }).on('error', (err) => {
            res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
            res.end(JSON.stringify({
                success: true,
                city: coords.name,
                temperature: 27,
                weatherKey: 'clear',
                weatherLabel: 'Clear / Sunny',
                icon: '☀️',
                description: '27°C, Clear'
            }));
        });
        return;
    }

    // 2. Endpoint: Fetch Google Place Details (with Supabase caching)
    if (pathname.startsWith('/api/place-details/')) {
        setCorsHeaders(res);
        const placeId = pathname.substring('/api/place-details/'.length);

        if (!placeId) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Place ID parameter is required' }));
            return;
        }

        // 1. Try to load from Fast In-Memory Cache first (<0.1ms)
        const memoryCached = getFromMemoryCache(placeId);
        if (memoryCached) {
            console.log(`[FAST IN-MEMORY CACHE HIT] Served place details for ${placeId}`);
            res.writeHead(200, {
                'Content-Type': 'application/json',
                'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400'
            });
            res.end(JSON.stringify(memoryCached));
            return;
        }

        // 2. Try to load from Supabase Cache
        if (supabase) {
            try {
                const { data: cachedPlace, error: placeError } = await supabase
                    .from('google_places_cache')
                    .select('*')
                    .eq('place_id', placeId)
                    .single();

                if (cachedPlace) {
                    const cacheAgeMs = Date.now() - new Date(cachedPlace.last_cached).getTime();
                    const cacheLimitMs = 24 * 60 * 60 * 1000; // 24 hours
                    if (cacheAgeMs < cacheLimitMs) {
                        const { data: cachedReviews, error: reviewsError } = await supabase
                            .from('google_reviews_cache')
                            .select('*')
                            .eq('place_id', placeId);

                        if (!reviewsError) {
                            console.log(`[CACHE HIT] Loaded place details and reviews for ${placeId} from Supabase cache`);
                            const reviews = cachedReviews || [];
                            const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
                            reviews.forEach(r => {
                                const rating = Math.round(r.rating);
                                if (distribution[rating] !== undefined) {
                                    distribution[rating]++;
                                }
                            });

                            const placeDetails = {
                                connected: true,
                                placeId: placeId,
                                name: cachedPlace.name,
                                rating: parseFloat(cachedPlace.rating) || 0.0,
                                user_ratings_total: cachedPlace.user_ratings_total || 0,
                                formatted_address: cachedPlace.formatted_address || '',
                                formatted_phone_number: cachedPlace.formatted_phone_number || '',
                                website: cachedPlace.website || '',
                                opening_hours: cachedPlace.weekday_text ? {
                                    open_now: null,
                                    weekday_text: JSON.parse(cachedPlace.weekday_text)
                                } : null,
                                photos: cachedPlace.photos_references ? JSON.parse(cachedPlace.photos_references) : [],
                                reviews: reviews.map(r => ({
                                    author_name: r.author_name,
                                    profile_photo_url: r.profile_photo_url || '',
                                    rating: r.rating,
                                    relative_time_description: r.relative_time_description || '',
                                    text: r.review_text || '',
                                    time: parseInt(r.review_time)
                                })),
                                rating_distribution: distribution
                            };

                            setToMemoryCache(placeId, placeDetails);
                            res.writeHead(200, {
                                'Content-Type': 'application/json',
                                'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400'
                            });
                            res.end(JSON.stringify(placeDetails));
                            return;
                        }
                    } else {
                        console.log(`[CACHE EXPIRED] Cache for ${placeId} is older than 24 hours, refetching...`);
                    }
                } else {
                    console.log(`[CACHE MISS] No cached data for ${placeId}`);
                }
            } catch (dbErr) {
                console.error('[SUPABASE ERROR] Failed to query cache:', dbErr.message);
            }
        }

        // If API Key is not configured, send graceful setup instructions payload
        if (!isApiKeyConfigured()) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                connected: false,
                error: 'Google Places API Required',
                setupInstructions: {
                    apiKeyConfigured: false,
                    placeIdGiven: placeId,
                    steps: [
                        'Go to Google Cloud Console (https://console.cloud.google.com/)',
                        'Enable the "Places API" for your credentials project.',
                        'Create an API Key under the "Credentials" tab.',
                        'Create a ".env" file in the "backend" directory.',
                        'Add your key: GOOGLE_PLACES_API_KEY=your_actual_key_here',
                        'Restart the Node proxy backend server.'
                    ]
                }
            }));
            return;
        }

        const apiKey = process.env.GOOGLE_PLACES_API_KEY;
        const googleUrl = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=name,rating,user_ratings_total,reviews,photos,opening_hours,formatted_address,website,formatted_phone_number&key=${apiKey}`;

        https.get(googleUrl, (apiRes) => {
            let rawData = '';
            apiRes.on('data', (chunk) => { rawData += chunk; });
            apiRes.on('end', () => {
                try {
                    const data = JSON.parse(rawData);

                    if (data.status !== 'OK') {
                        res.writeHead(200, { 'Content-Type': 'application/json' });
                        res.end(JSON.stringify({
                            connected: true,
                            status: data.status,
                            error: data.error_message || 'Failed to fetch details from Google Places API.'
                        }));
                        return;
                    }

                    const result = data.result || {};

                    // Parse rating distribution from Google reviews to simulate rating distribution visualizer
                    const reviews = result.reviews || [];
                    const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
                    reviews.forEach(r => {
                        const rating = Math.round(r.rating);
                        if (distribution[rating] !== undefined) {
                            distribution[rating]++;
                        }
                    });

                    // Construct standard clean payload for frontend
                    const placeDetails = {
                        connected: true,
                        placeId: placeId,
                        name: result.name,
                        rating: result.rating || 0.0,
                        user_ratings_total: result.user_ratings_total || 0,
                        formatted_address: result.formatted_address || '',
                        formatted_phone_number: result.formatted_phone_number || '',
                        website: result.website || '',
                        opening_hours: result.opening_hours ? {
                            open_now: result.opening_hours.open_now,
                            weekday_text: result.opening_hours.weekday_text || []
                        } : null,
                        photos: (result.photos || []).map(p => ({
                            photo_reference: p.photo_reference,
                            height: p.height,
                            width: p.width
                        })),
                        reviews: reviews.map(r => ({
                            author_name: r.author_name,
                            profile_photo_url: r.profile_photo_url || '',
                            rating: r.rating,
                            relative_time_description: r.relative_time_description || '',
                            text: r.text || '',
                            time: r.time
                        })),
                        rating_distribution: distribution
                    };

                    setToMemoryCache(placeId, placeDetails);
                    res.writeHead(200, {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400'
                    });
                    res.end(JSON.stringify(placeDetails));

                    // Store response in cache asynchronously
                    if (supabase) {
                        (async () => {
                            try {
                                const placeData = {
                                    place_id: placeId,
                                    name: placeDetails.name,
                                    formatted_address: placeDetails.formatted_address,
                                    formatted_phone_number: placeDetails.formatted_phone_number,
                                    website: placeDetails.website,
                                    rating: placeDetails.rating,
                                    user_ratings_total: placeDetails.user_ratings_total,
                                    weekday_text: placeDetails.opening_hours ? JSON.stringify(placeDetails.opening_hours.weekday_text) : null,
                                    photos_references: JSON.stringify(placeDetails.photos),
                                    last_cached: new Date().toISOString()
                                };

                                const { error: upsertPlaceError } = await supabase
                                    .from('google_places_cache')
                                    .upsert(placeData);

                                if (upsertPlaceError) {
                                    console.error('[SUPABASE ERROR] Failed to upsert place to cache:', upsertPlaceError.message);
                                } else {
                                    // Remove old cached reviews
                                    await supabase
                                        .from('google_reviews_cache')
                                        .delete()
                                        .eq('place_id', placeId);

                                    // Insert new reviews
                                    const reviewsToInsert = (result.reviews || []).map((r, idx) => ({
                                        review_id: `${placeId}_rev_${idx}_${Date.now()}`,
                                        place_id: placeId,
                                        author_name: r.author_name,
                                        profile_photo_url: r.profile_photo_url || '',
                                        rating: r.rating,
                                        relative_time_description: r.relative_time_description || '',
                                        review_text: r.text || '',
                                        review_time: r.time || Date.now(),
                                        last_cached: new Date().toISOString()
                                    }));

                                    if (reviewsToInsert.length > 0) {
                                        const { error: insertReviewsError } = await supabase
                                            .from('google_reviews_cache')
                                            .insert(reviewsToInsert);
                                        if (insertReviewsError) {
                                            console.error('[SUPABASE ERROR] Failed to insert reviews to cache:', insertReviewsError.message);
                                        }
                                    }
                                    console.log(`[CACHE STORED] Saved details and reviews for ${placeId} to Supabase cache`);
                                }
                            } catch (saveErr) {
                                console.error('[SUPABASE ERROR] Error storing cache:', saveErr.message);
                            }
                        })();
                    }

                } catch (err) {
                    console.error('Error parsing response from Google:', err.message);
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({
                        error: 'Error parsing response from Google Places API',
                        details: err.message
                    }));
                }
            });
        }).on('error', (err) => {
            console.error('Error contacting Google Places API:', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                error: 'Internal Server Error while communicating with Google Places API',
                details: err.message
            }));
        });
        return;
    }

    // 3. Endpoint: Stream Google Place Photo (Securing the API Key from image tags)
    if (pathname.startsWith('/api/place-photo/')) {
        setCorsHeaders(res);
        const photoReference = pathname.substring('/api/place-photo/'.length);

        if (!photoReference) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Photo reference is required' }));
            return;
        }

        if (!isApiKeyConfigured()) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Google Places API Key is not configured on backend.' }));
            return;
        }

        const apiKey = process.env.GOOGLE_PLACES_API_KEY;
        const googleUrl = `https://maps.googleapis.com/maps/api/place/photo?maxwidth=800&photo_reference=${photoReference}&key=${apiKey}`;

        const fetchPhoto = (targetUrl) => {
            https.get(targetUrl, (apiRes) => {
                // Handle Google HTTP Redirects (302 Found)
                if (apiRes.statusCode >= 300 && apiRes.statusCode < 400 && apiRes.headers.location) {
                    fetchPhoto(apiRes.headers.location);
                    return;
                }

                res.writeHead(apiRes.statusCode, {
                    'Content-Type': apiRes.headers['content-type'] || 'image/jpeg',
                    'Cache-Control': 'public, max-age=604800, stale-while-revalidate=2592000',
                    'Access-Control-Allow-Origin': '*'
                });
                apiRes.pipe(res);
            }).on('error', (err) => {
                console.error('Error fetching photo from Google:', err.message);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Error fetching photo reference from Google' }));
            });
        };

        fetchPhoto(googleUrl);
        return;
    }

    // --- ANALYTICS & ADMIN ENDPOINTS ---

    // Auth validation helper
    async function verifyAdmin(req) {
        const sessionId = req.headers['x-clerk-session-id'] || (req.headers['authorization'] ? req.headers['authorization'].split(' ')[1] : null);
        const userId = req.headers['x-clerk-user-id'];

        if (!sessionId || !userId) {
            console.warn('[Admin Auth] Missing sessionId or userId in headers');
            return false;
        }

        if (!process.env.CLERK_SECRET_KEY) {
            console.error('[Admin Auth] CRITICAL: Missing CLERK_SECRET_KEY');
            throw new Error("Missing CLERK_SECRET_KEY in Vercel Environment Variables.");
        }

        try {
            // Verify session active
            const sessionRes = await axios.get(`https://api.clerk.com/v1/sessions/${sessionId}`, {
                headers: { 'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}` }
            });
            if (sessionRes.data.status !== 'active' || sessionRes.data.user_id !== userId) {
                console.warn('[Admin Auth] Clerk session is not active or user mismatch');
                return false;
            }

            // Verify user is admin
            const userRes = await axios.get(`https://api.clerk.com/v1/users/${userId}`, {
                headers: { 'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}` }
            });

            const email = userRes.data.email_addresses && userRes.data.email_addresses[0] ? userRes.data.email_addresses[0].email_address : '';
            const role = userRes.data.public_metadata ? userRes.data.public_metadata.role : '';

            // SECURITY NOTE: Move this to ADMIN_EMAILS env var for production.
            // Hardcoded admin email is a security risk if the repo is public.
            const adminEmails = (process.env.ADMIN_EMAILS_HARDCODED || 'yadhur689@gmail.com').split(',').map(e => e.trim().toLowerCase());
            if (process.env.ADMIN_EMAILS) {
                adminEmails.push(...process.env.ADMIN_EMAILS.split(',').map(e => e.trim().toLowerCase()));
            }

            if (adminEmails.includes(email.toLowerCase()) || role === 'admin') {
                return true;
            }
            console.warn(`[Admin Auth] User ${email} does not have admin permissions`);
            return false;
        } catch (err) {
            console.error('[Admin Auth Error]', err.message);
            return false;
        }
    }

    function indexAnalyticsSessions() {
        analyticsSessionsById.clear();
        for (const s of analyticsSessions) {
            if (s && s.session_id) analyticsSessionsById.set(s.session_id, s);
        }
    }

    function writeJsonAsync(primaryPath, fallbackPath, payload, label) {
        fs.promises.writeFile(primaryPath, payload, 'utf8').catch(() => {
            return fs.promises.writeFile(fallbackPath, payload, 'utf8').catch((tmpErr) => {
                console.error(`[${label}] Error saving database file:`, tmpErr.message);
            });
        });
    }

    function loadLocalDB() {
        let loaded = false;
        if (fs.existsSync(DB_PATH)) {
            try {
                const raw = fs.readFileSync(DB_PATH, 'utf8');
                const data = JSON.parse(raw);
                analyticsSessions = data.sessions || [];
                analyticsPageViews = (data.pageViews || []).slice(-MAX_ANALYTICS_PAGE_VIEWS);
                indexAnalyticsSessions();
                console.log(`[LOCAL DB] Loaded ${analyticsSessions.length} sessions and ${analyticsPageViews.length} page views`);
                loaded = true;
            } catch (err) {
                console.error('[LOCAL DB] Error loading database file, starting fresh:', err.message);
            }
        }
        if (!loaded && fs.existsSync(TMP_ANALYTICS_PATH)) {
            try {
                const raw = fs.readFileSync(TMP_ANALYTICS_PATH, 'utf8');
                const data = JSON.parse(raw);
                analyticsSessions = data.sessions || [];
                analyticsPageViews = (data.pageViews || []).slice(-MAX_ANALYTICS_PAGE_VIEWS);
                indexAnalyticsSessions();
                console.log(`[LOCAL DB /tmp] Loaded ${analyticsSessions.length} sessions and ${analyticsPageViews.length} page views`);
            } catch (err) {}
        }
    }

    function saveLocalDB(immediate = false) {
        if (analyticsPageViews.length > MAX_ANALYTICS_PAGE_VIEWS) {
            analyticsPageViews = analyticsPageViews.slice(-MAX_ANALYTICS_PAGE_VIEWS);
        }
        if (immediate) {
            if (localDbSaveTimer) {
                clearTimeout(localDbSaveTimer);
                localDbSaveTimer = null;
            }
            const payload = JSON.stringify({
                sessions: analyticsSessions,
                pageViews: analyticsPageViews
            });
            try {
                fs.writeFileSync(DB_PATH, payload, 'utf8');
            } catch (err) {
                try { fs.writeFileSync(TMP_ANALYTICS_PATH, payload, 'utf8'); } catch (tmpErr) {}
            }
            return;
        }
        if (localDbSaveTimer) return;
        localDbSaveTimer = setTimeout(() => {
            localDbSaveTimer = null;
            const payload = JSON.stringify({
                sessions: analyticsSessions,
                pageViews: analyticsPageViews
            });
            writeJsonAsync(DB_PATH, TMP_ANALYTICS_PATH, payload, 'LOCAL DB');
        }, 3000);
        if (localDbSaveTimer.unref) localDbSaveTimer.unref();
    }

    function loadReviewsDB() {
        if (fs.existsSync(REVIEWS_DB_PATH)) {
            try {
                const raw = fs.readFileSync(REVIEWS_DB_PATH, 'utf8');
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    websiteReviews = parsed;
                    reviewsSummaryCache = null;
                }
                console.log(`[REVIEWS DB] Loaded ${websiteReviews.length} website reviews`);
            } catch (err) {
                console.error('[REVIEWS DB] Error loading reviews database file:', err.message);
            }
        }
    }

    function saveReviewsDB(immediate = false) {
        reviewsSummaryCache = null;
        if (immediate) {
            if (reviewsDbSaveTimer) {
                clearTimeout(reviewsDbSaveTimer);
                reviewsDbSaveTimer = null;
            }
            const payload = JSON.stringify(websiteReviews, null, 2);
            try {
                fs.writeFileSync(REVIEWS_DB_PATH, payload, 'utf8');
            } catch (err) {
                try { fs.writeFileSync(path.join('/tmp', 'reviews_db.json'), payload, 'utf8'); } catch (tmpErr) {}
            }
            return;
        }
        if (reviewsDbSaveTimer) return;
        reviewsDbSaveTimer = setTimeout(() => {
            reviewsDbSaveTimer = null;
            const payload = JSON.stringify(websiteReviews, null, 2);
            writeJsonAsync(REVIEWS_DB_PATH, path.join('/tmp', 'reviews_db.json'), payload, 'REVIEWS DB');
        }, 400);
        if (reviewsDbSaveTimer.unref) reviewsDbSaveTimer.unref();
    }

    function indexUserProfiles() {
        userProfilesById.clear();
        for (const p of userProfiles) {
            if (p && p.userId) userProfilesById.set(p.userId, p);
        }
    }

    function loadUserProfilesDB() {
        let loaded = false;
        if (fs.existsSync(USER_PROFILES_DB_PATH)) {
            try {
                const raw = fs.readFileSync(USER_PROFILES_DB_PATH, 'utf8');
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    userProfiles = parsed;
                    indexUserProfiles();
                    console.log(`[USER PROFILES DB] Loaded ${userProfiles.length} user profiles`);
                    loaded = true;
                }
            } catch (err) {
                console.error('[USER PROFILES DB] Error loading profiles file:', err.message);
            }
        }
        if (!loaded && fs.existsSync(TMP_USER_PROFILES_PATH)) {
            try {
                const raw = fs.readFileSync(TMP_USER_PROFILES_PATH, 'utf8');
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) {
                    userProfiles = parsed;
                    indexUserProfiles();
                    console.log(`[USER PROFILES DB /tmp] Loaded ${userProfiles.length} user profiles`);
                }
            } catch (err) {}
        }
    }

    function saveUserProfilesDB(immediate = false) {
        indexUserProfiles();
        if (immediate) {
            if (userProfilesSaveTimer) {
                clearTimeout(userProfilesSaveTimer);
                userProfilesSaveTimer = null;
            }
            const payload = JSON.stringify(userProfiles, null, 2);
            try {
                fs.writeFileSync(USER_PROFILES_DB_PATH, payload, 'utf8');
            } catch (err) {
                try { fs.writeFileSync(TMP_USER_PROFILES_PATH, payload, 'utf8'); } catch (tmpErr) {}
            }
            return;
        }
        if (userProfilesSaveTimer) return;
        userProfilesSaveTimer = setTimeout(() => {
            userProfilesSaveTimer = null;
            const payload = JSON.stringify(userProfiles, null, 2);
            writeJsonAsync(USER_PROFILES_DB_PATH, TMP_USER_PROFILES_PATH, payload, 'USER PROFILES DB');
        }, 400);
        if (userProfilesSaveTimer.unref) userProfilesSaveTimer.unref();
    }

    function indexPwaInstalls() {
        pwaInstallsById.clear();
        for (const rec of pwaInstalls) {
            if (rec && rec.installId) pwaInstallsById.set(rec.installId, rec);
        }
    }

    function loadPwaInstallsDB() {
        let loaded = false;
        if (fs.existsSync(PWA_INSTALLS_DB_PATH)) {
            try {
                const parsed = JSON.parse(fs.readFileSync(PWA_INSTALLS_DB_PATH, 'utf8'));
                if (Array.isArray(parsed)) {
                    pwaInstalls = parsed;
                    indexPwaInstalls();
                    console.log(`[PWA INSTALLS DB] Loaded ${pwaInstalls.length} installations`);
                    loaded = true;
                }
            } catch (err) {
                console.error('[PWA INSTALLS DB] Error loading file:', err.message);
            }
        }
        if (!loaded && fs.existsSync(TMP_PWA_INSTALLS_PATH)) {
            try {
                const parsed = JSON.parse(fs.readFileSync(TMP_PWA_INSTALLS_PATH, 'utf8'));
                if (Array.isArray(parsed)) {
                    pwaInstalls = parsed;
                    indexPwaInstalls();
                }
            } catch (err) {}
        }
    }

    function savePwaInstallsDB(immediate = false) {
        if (immediate) {
            if (pwaInstallsSaveTimer) {
                clearTimeout(pwaInstallsSaveTimer);
                pwaInstallsSaveTimer = null;
            }
            const payload = JSON.stringify(pwaInstalls, null, 2);
            try {
                fs.writeFileSync(PWA_INSTALLS_DB_PATH, payload, 'utf8');
            } catch (err) {
                try { fs.writeFileSync(TMP_PWA_INSTALLS_PATH, payload, 'utf8'); } catch (tmpErr) {}
            }
            return;
        }
        if (pwaInstallsSaveTimer) return;
        pwaInstallsSaveTimer = setTimeout(() => {
            pwaInstallsSaveTimer = null;
            const payload = JSON.stringify(pwaInstalls, null, 2);
            writeJsonAsync(PWA_INSTALLS_DB_PATH, TMP_PWA_INSTALLS_PATH, payload, 'PWA INSTALLS DB');
        }, 400);
        if (pwaInstallsSaveTimer.unref) pwaInstallsSaveTimer.unref();
    }

    async function getTotalPwaInstalls() {
        if (mongoDb) {
            try {
                const count = await mongoDb.collection('pwa_installations').countDocuments();
                return Math.max(count, pwaInstalls.length);
            } catch (err) {}
        }
        return pwaInstalls.length;
    }

    function flushAllPendingSavesSync() {
        if (localDbSaveTimer) saveLocalDB(true);
        if (reviewsDbSaveTimer) saveReviewsDB(true);
        if (userProfilesSaveTimer) saveUserProfilesDB(true);
        if (pwaInstallsSaveTimer) savePwaInstallsDB(true);
    }
    if (!process._weFlushRegistered) {
        process._weFlushRegistered = true;
        process.once('SIGINT', () => { flushAllPendingSavesSync(); process.exit(0); });
        process.once('SIGTERM', () => { flushAllPendingSavesSync(); process.exit(0); });
    }

    function getReviewsSummary() {
        if (reviewsSummaryCache) return reviewsSummaryCache;
        const total = websiteReviews.length;
        if (total === 0) {
            reviewsSummaryCache = {
                reviews: [],
                totalReviews: 0,
                overallRating: 0.0,
                ratingDistribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 }
            };
            return reviewsSummaryCache;
        }

        let sumRating = 0;
        const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

        websiteReviews.forEach(r => {
            const rNum = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 5)));
            distribution[rNum] = (distribution[rNum] || 0) + 1;
            sumRating += Number(r.rating) || 5;
        });

        const avg = Math.round((sumRating / total) * 10) / 10;

        // Sort latest first
        const sortedReviews = [...websiteReviews].sort((a, b) => {
            return new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime();
        });

        reviewsSummaryCache = {
            reviews: sortedReviews,
            totalReviews: total,
            overallRating: avg,
            ratingDistribution: distribution
        };
        return reviewsSummaryCache;
    }

    async function syncReviewsFromSupabase() {
        if (!supabase) return false;
        try {
            const { data, error } = await supabase
                .from('website_reviews')
                .select('*')
                .order('created_at', { ascending: false });

            if (!error && Array.isArray(data)) {
                websiteReviews = data.map(r => ({
                    id: r.id,
                    name: r.name,
                    location: r.location || 'Karnataka, India',
                    rating: Number(r.rating) || 5,
                    tag: r.tag || 'Explorer',
                    text: r.text,
                    date: r.date || (r.created_at ? r.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
                    createdAt: r.created_at || r.createdAt || new Date().toISOString()
                }));
                saveReviewsDB();
                console.log(`[SUPABASE REVIEWS] Synced ${websiteReviews.length} reviews from Supabase database.`);
                return true;
            }
        } catch (err) {
            console.warn('[SUPABASE REVIEWS] Could not sync reviews from Supabase:', err.message);
        }
        return false;
    }

    // Load DB once on first request/boot instead of every HTTP request
    if (!databasesLoaded) {
        databasesLoaded = true;
        loadLocalDB();
        loadReviewsDB();
        loadUserProfilesDB();
        loadPwaInstallsDB();
    }

    function getLocalAnalyticsSummary(range) {
        const now = Date.now();
        let startDate = 0;
        const filterRange = range || '7days';

        if (filterRange === 'today') {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            startDate = d.getTime();
        } else if (filterRange === '7days') {
            startDate = now - 7 * 24 * 60 * 60 * 1000;
        } else if (filterRange === '30days') {
            startDate = now - 30 * 24 * 60 * 60 * 1000;
        }

        const filteredSessions = analyticsSessions.filter(s => new Date(s.started_at).getTime() >= startDate);
        const filteredPageViews = analyticsPageViews.filter(pv => new Date(pv.viewed_at).getTime() >= startDate);

        // 1. Total Unique Users
        const uniqueUsers = new Set();
        filteredSessions.forEach(s => {
            uniqueUsers.add(s.user_id || s.session_id);
        });
        const totalUsers = uniqueUsers.size;

        // 2. Total Visits (Page Views)
        const totalVisits = filteredPageViews.length;

        // 3. Daily Visitors (Avg unique users per day)
        let dailyVisitors = 0;
        if (filterRange === 'today') {
            dailyVisitors = totalUsers;
        } else {
            const dailyCounts = {};
            filteredSessions.forEach(s => {
                const dayKey = s.started_at.split('T')[0];
                if (!dailyCounts[dayKey]) dailyCounts[dayKey] = new Set();
                dailyCounts[dayKey].add(s.user_id || s.session_id);
            });
            const days = Object.keys(dailyCounts);
            const sum = days.reduce((acc, d) => acc + dailyCounts[d].size, 0);
            dailyVisitors = days.length > 0 ? Math.round(sum / days.length) : 0;
        }

        // 4. Active Users (Active in the last 3 minutes)
        const threeMinsAgo = now - 3 * 60 * 1000;
        const activeUsers = new Set(
            analyticsSessions
                .filter(s => {
                    const t = new Date(s.last_active_at).getTime();
                    return !isNaN(t) && t >= threeMinsAgo;
                })
                .map(s => s.user_id || s.session_id)
        ).size;

        // 5. Avg Session Duration
        const durationSessions = filteredSessions.filter(s => s.duration_seconds > 0);
        const avgDuration = durationSessions.length > 0
            ? Math.round((durationSessions.reduce((acc, s) => acc + s.duration_seconds, 0) / durationSessions.length) * 10) / 10
            : 0;

        // 6. Most Visited Pages
        const pageCounts = {};
        filteredPageViews.forEach(pv => {
            if (!pageCounts[pv.path]) pageCounts[pv.path] = { views: 0, visitors: new Set() };
            pageCounts[pv.path].views++;
            pageCounts[pv.path].visitors.add(pv.session_id);
        });
        const mostVisitedPages = Object.keys(pageCounts).map(path => ({
            path,
            views: pageCounts[path].views,
            unique_visitors: pageCounts[path].visitors.size
        })).sort((a, b) => b.views - a.views).slice(0, 10);

        // 7. Device Types Breakdown
        const deviceCounts = {};
        filteredSessions.forEach(s => {
            const device = s.device_type || 'Desktop';
            deviceCounts[device] = (deviceCounts[device] || 0) + 1;
        });
        const deviceTypes = Object.keys(deviceCounts).map(device => ({
            device,
            count: deviceCounts[device]
        })).sort((a, b) => b.count - a.count);

        // 8. Trends
        const trends = { labels: [], visits: [], visitors: [] };
        if (filterRange === 'today') {
            const hourlyData = {};
            const midnight = new Date();
            midnight.setHours(0, 0, 0, 0);
            const startHr = midnight.getTime();

            for (let i = startHr; i <= now; i += 60 * 60 * 1000) {
                const hrStr = new Date(i).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit' }) + ':00';
                hourlyData[hrStr] = { views: 0, visitors: new Set() };
            }

            filteredPageViews.forEach(pv => {
                const pvTime = new Date(pv.viewed_at);
                if (pvTime.getTime() >= startHr) {
                    const hrStr = pvTime.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit' }) + ':00';
                    if (hourlyData[hrStr]) {
                        hourlyData[hrStr].views++;
                        hourlyData[hrStr].visitors.add(pv.session_id);
                    }
                }
            });

            Object.keys(hourlyData).forEach(hr => {
                trends.labels.push(hr);
                trends.visits.push(hourlyData[hr].views);
                trends.visitors.push(hourlyData[hr].visitors.size);
            });
        } else {
            const dailyData = {};
            const daysToGenerate = filterRange === '7days' ? 7 : (filterRange === '30days' ? 30 : 0);

            if (daysToGenerate > 0) {
                for (let i = daysToGenerate; i >= 0; i--) {
                    const d = new Date(now - i * 24 * 60 * 60 * 1000);
                    const dayStr = d.toISOString().split('T')[0];
                    dailyData[dayStr] = { views: 0, visitors: new Set() };
                }
            } else {
                analyticsSessions.forEach(s => {
                    const dayStr = s.started_at.split('T')[0];
                    dailyData[dayStr] = { views: 0, visitors: new Set() };
                });
                const todayStr = new Date().toISOString().split('T')[0];
                dailyData[todayStr] = { views: 0, visitors: new Set() };
            }

            filteredPageViews.forEach(pv => {
                const dayStr = pv.viewed_at.split('T')[0];
                if (dailyData[dayStr]) {
                    dailyData[dayStr].views++;
                    dailyData[dayStr].visitors.add(pv.session_id);
                }
            });

            Object.keys(dailyData).sort().forEach(day => {
                trends.labels.push(day);
                trends.visits.push(dailyData[day].views);
                trends.visitors.push(dailyData[day].visitors.size);
            });
        }

        return {
            total_users: totalUsers,
            total_visits: totalVisits,
            daily_visitors: dailyVisitors,
            active_users: activeUsers,
            average_time_spent: avgDuration,
            most_visited_pages: mostVisitedPages,
            device_types: deviceTypes,
            trends: trends
        };
    }

    // Route: Page View Tracking
    if (pathname === '/api/analytics/track' && req.method === 'POST') {
        // SECURITY FIX: Rate limit analytics tracking (60 per minute per IP)
        const clientIpAnalytics = getClientIp(req);
        if (!checkRateLimit(clientIpAnalytics, 'analytics_track', 60)) {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Rate limit exceeded' }));
            return;
        }
        try {
            const body = await getRequestBodySafe(req);
            const { sessionId, path: viewPath, title, referrer, deviceType, browser, os, userId, userEmail, userName } = body;

            if (!sessionId || !viewPath) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Missing sessionId or path' }));
                return;
            }

            let session = analyticsSessionsById.get(sessionId);
            if (!session) {
                session = {
                    session_id: sessionId,
                    user_id: userId || null,
                    user_email: userEmail || null,
                    user_name: userName || null,
                    device_type: deviceType || 'Desktop',
                    browser: browser || 'Unknown',
                    os: os || 'Unknown',
                    started_at: new Date().toISOString(),
                    last_active_at: new Date().toISOString(),
                    duration_seconds: 0
                };
                analyticsSessions.push(session);
                analyticsSessionsById.set(sessionId, session);
            } else {
                session.last_active_at = new Date().toISOString();
                if (userId) {
                    session.user_id = userId;
                    session.user_email = userEmail || session.user_email;
                    session.user_name = userName || session.user_name;
                }
                if (deviceType && session.device_type === 'Desktop') session.device_type = deviceType;
                if (browser && session.browser === 'Unknown') session.browser = browser;
                if (os && session.os === 'Unknown') session.os = os;
            }

            analyticsPageViews.push({
                session_id: sessionId,
                path: viewPath,
                title: title || '',
                referrer: referrer || '',
                viewed_at: new Date().toISOString()
            });

            saveLocalDB();

            // Dual-write analytics to MongoDB if available
            if (mongoDb) {
                try {
                    mongoDb.collection('analytics_sessions').updateOne(
                        { session_id: session.session_id },
                        { $set: session },
                        { upsert: true }
                    ).catch(e => console.warn('[MONGODB SESSIONS ERROR]', e.message));
                    mongoDb.collection('analytics_page_views').insertOne({
                        session_id: sessionId,
                        path: viewPath,
                        title: title || '',
                        referrer: referrer || '',
                        viewed_at: new Date().toISOString()
                    }).catch(e => console.warn('[MONGODB PAGEVIEW ERROR]', e.message));
                } catch (mErr) {}
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } catch (err) {
            console.error('[Analytics Track Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal server error. Please try again.' }));
        }
        return;
    }

    // Route: Heartbeat Duration Update
    if (pathname === '/api/analytics/heartbeat' && req.method === 'POST') {
        try {
            const body = await getRequestBody(req);
            const { sessionId } = body;

            if (!sessionId) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Missing sessionId' }));
                return;
            }

            let session = analyticsSessionsById.get(sessionId);
            if (!session) {
                // Auto-create session on heartbeat to handle server restarts smoothly
                session = {
                    session_id: sessionId,
                    user_id: null,
                    user_email: null,
                    user_name: null,
                    device_type: 'Desktop',
                    browser: 'Unknown',
                    os: 'Unknown',
                    started_at: new Date(Date.now() - 15000).toISOString(),
                    last_active_at: new Date().toISOString(),
                    duration_seconds: 15
                };
                analyticsSessions.push(session);
                analyticsSessionsById.set(sessionId, session);

                // Add an initial placeholder pageview for context
                analyticsPageViews.push({
                    session_id: sessionId,
                    path: '/',
                    title: 'Home (Recovered Session)',
                    referrer: '',
                    viewed_at: new Date(Date.now() - 15000).toISOString()
                });
            } else {
                session.last_active_at = new Date().toISOString();
                const startedAt = new Date(session.started_at);
                session.duration_seconds = Math.max(0, Math.round((Date.now() - startedAt.getTime()) / 1000));
            }
            saveLocalDB();

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } catch (err) {
            console.error('[Analytics Heartbeat Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal server error. Please try again.' }));
        }
        return;
    }

    // Route: Identify Anonymous Session
    if (pathname === '/api/analytics/identify' && req.method === 'POST') {
        try {
            const body = await getRequestBody(req);
            const { sessionId, userId, userEmail, userName } = body;

            if (!sessionId || !userId) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Missing sessionId or userId' }));
                return;
            }

            const session = analyticsSessionsById.get(sessionId);
            if (session) {
                session.user_id = userId;
                session.user_email = userEmail || null;
                session.user_name = userName || null;
                saveLocalDB();
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } catch (err) {
            console.error('[Analytics Identify Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal server error. Please try again.' }));
        }
        return;
    }

    // Route: Record Successful PWA Installation (deduplicated by installId)
    if (pathname === '/api/pwa/install' && req.method === 'POST') {
        setCorsHeaders(res);
        const clientIpPwa = getClientIp(req);
        if (!checkRateLimit(clientIpPwa, 'pwa_install', 15)) {
            res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
            res.end(JSON.stringify({ success: false, error: 'Too many requests' }));
            return;
        }
        try {
            const body = await getRequestBodySafe(req);
            const rawId = typeof body.installId === 'string' ? body.installId.trim() : '';
            if (!rawId || rawId.length < 6 || rawId.length > 120) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Valid installId is required' }));
                return;
            }

            if (pwaInstallsById.has(rawId)) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, duplicate: true }));
                return;
            }

            const allowedPlatforms = ['android', 'ios', 'other'];
            const platform = allowedPlatforms.includes(body.platform) ? body.platform : 'other';
            const record = {
                installId: rawId,
                platform,
                source: typeof body.source === 'string' ? body.source.slice(0, 40) : 'appinstalled',
                installedAt: new Date().toISOString()
            };

            pwaInstalls.push(record);
            pwaInstallsById.set(rawId, record);
            savePwaInstallsDB();

            if (mongoDb) {
                try {
                    await mongoDb.collection('pwa_installations').updateOne(
                        { installId: rawId },
                        { $setOnInsert: record },
                        { upsert: true }
                    );
                } catch (mErr) {
                    console.warn('[MONGODB PWA INSTALL ERROR]', mErr.message);
                }
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, duplicate: false }));
        } catch (err) {
            console.error('[PWA Install Track Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Internal server error' }));
        }
        return;
    }

    // Route: Admin Fetch Analytics
    if (pathname === '/api/admin/analytics' && req.method === 'GET') {
        try {
            const isAdmin = await verifyAdmin(req);
            if (!isAdmin) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Access Denied: Admin authorization failed' }));
                return;
            }

            // Record requesting admin as actively present
            const adminUserId = req.headers['x-clerk-user-id'];
            if (adminUserId) {
                let adminSession = analyticsSessions.find(s => s.user_id === adminUserId);
                if (adminSession) {
                    adminSession.last_active_at = new Date().toISOString();
                } else {
                    analyticsSessions.push({
                        session_id: 'admin-' + adminUserId,
                        user_id: adminUserId,
                        user_email: null,
                        user_name: 'Administrator',
                        device_type: 'Desktop',
                        browser: 'Admin Console',
                        os: 'Windows',
                        started_at: new Date().toISOString(),
                        last_active_at: new Date().toISOString(),
                        duration_seconds: 30
                    });
                }
                saveLocalDB();
            }

            const range = parsedUrl.query.range || '7days';
            const data = getLocalAnalyticsSummary(range);
            if (adminUserId) {
                data.active_users = Math.max(1, data.active_users || 0);
            }

            // Fetch actual Clerk registered users count for the stats card
            try {
                const usersRes = await axios.get('https://api.clerk.com/v1/users?limit=100', {
                    headers: { 'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}` }
                });
                data.clerk_total_users = usersRes.data.length;
            } catch (clerkErr) {
                console.error('[Admin Analytics Clerk Count Error]', clerkErr.message);
                data.clerk_total_users = data.total_users; // fallback
            }

            data.total_pwa_installs = await getTotalPwaInstalls();

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(data));
        } catch (err) {
            console.error('[Admin Analytics Endpoint Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Internal server error. Please try again.' }));
        }
        return;
    }

    // Route: Fast Real-Time Live Active Users Counter
    if (pathname === '/api/admin/live-active-users' && req.method === 'GET') {
        try {
            const isAdmin = await verifyAdmin(req);
            if (!isAdmin) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Access Denied: Admin authorization failed' }));
                return;
            }

            const now = Date.now();
            const threeMinsAgo = now - 3 * 60 * 1000;
            const activeSet = new Set();

            analyticsSessions.forEach(s => {
                const t = new Date(s.last_active_at).getTime();
                if (!isNaN(t) && t >= threeMinsAgo) {
                    activeSet.add(s.user_id || s.session_id);
                }
            });

            // The requesting admin is active right now
            const adminUserId = req.headers['x-clerk-user-id'];
            if (adminUserId) {
                let adminSession = analyticsSessions.find(s => s.user_id === adminUserId);
                if (adminSession) {
                    adminSession.last_active_at = new Date().toISOString();
                }
                activeSet.add(adminUserId);
            }

            const totalPwaInstalls = await getTotalPwaInstalls();

            res.writeHead(200, {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-cache, no-store, must-revalidate'
            });
            res.end(JSON.stringify({
                active_users: Math.max(1, activeSet.size),
                total_pwa_installs: totalPwaInstalls,
                timestamp: now
            }));
        } catch (err) {
            console.error('[Admin Live Active Users Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
        }
        return;
    }

    // Route: Admin Fetch Registered Users
    if (pathname === '/api/admin/users' && req.method === 'GET') {
        try {
            const isAdmin = await verifyAdmin(req);
            if (!isAdmin) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Access Denied: Admin authorization failed' }));
                return;
            }

            const usersRes = await axios.get('https://api.clerk.com/v1/users?limit=100', {
                headers: { 'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}` }
            });

            const users = usersRes.data.map(u => ({
                id: u.id,
                email: u.email_addresses && u.email_addresses[0] ? u.email_addresses[0].email_address : 'N/A',
                name: (u.first_name || u.last_name) ? `${u.first_name || ''} ${u.last_name || ''}`.trim() : 'N/A',
                createdAt: u.created_at,
                lastSignInAt: u.last_sign_in_at
            }));

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(users));
        } catch (err) {
            console.error('[Admin Users Endpoint Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Failed to fetch users' }));
        }
        return;
    }

    // --- AI Agent History & Saved Itineraries Endpoints ---
    if (pathname === '/api/ai/history' && req.method === 'POST') {
        setCorsHeaders(res);
        try {
            const body = await getRequestBody(req);
            const historyEntry = {
                session_id: body.session_id || null,
                user_id: body.user_id || null,
                user_email: body.user_email || null,
                user_name: body.user_name || null,
                destination: body.destination || 'Mangaluru',
                budget: Number(body.budget) || 0,
                people: Number(body.people) || 1,
                vibe: body.vibe || body.moodKey || 'chill',
                food_preference: body.food_preference || body.foodKey || 'all',
                transport: body.transport || body.transportKey || 'bus',
                weather: body.weatherKey || 'clear',
                selected_movie: body.selectedMovie || null,
                generated_at: new Date().toISOString()
            };

            // 1. Save to MongoDB in collection 'ai_agent_history'
            if (mongoDb) {
                try {
                    await mongoDb.collection('ai_agent_history').insertOne(historyEntry);
                    console.log(`[MONGODB AI HISTORY] Saved AI itinerary request for ${historyEntry.destination} (${historyEntry.user_email || 'Anonymous'})`);
                } catch (mErr) {
                    console.warn('[MONGODB AI HISTORY ERROR]', mErr.message);
                }
            }

            res.writeHead(201, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, historyEntry }));
        } catch (err) {
            console.error('[AI History Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
        }
        return;
    }

    // Helper to verify optional Clerk session matches claimed userId (cached 5m to stay fast)
    async function verifyClerkOwnership(req, claimedUserId) {
        const sessionId = req.headers['x-clerk-session-id'];
        const headerUserId = req.headers['x-clerk-user-id'];
        if (headerUserId && claimedUserId && headerUserId !== claimedUserId) {
            return false;
        }
        if (!sessionId || !process.env.CLERK_SECRET_KEY) {
            return true;
        }
        const cacheKey = `clerk_own_${sessionId}_${claimedUserId}`;
        const cached = getFromMemoryCache(cacheKey);
        if (cached !== null) return cached;
        try {
            const sessionRes = await axios.get(`https://api.clerk.com/v1/sessions/${sessionId}`, {
                headers: { 'Authorization': `Bearer ${process.env.CLERK_SECRET_KEY}` }
            });
            const ok = !!(sessionRes.data && sessionRes.data.user_id === claimedUserId);
            setToMemoryCache(cacheKey, ok);
            return ok;
        } catch (err) {
            return true;
        }
    }

    if (pathname === '/api/ai/history' && req.method === 'GET') {
        setCorsHeaders(res);
        try {
            const filterUserId = parsedUrl.query.userId;
            if (filterUserId && !(await verifyClerkOwnership(req, filterUserId))) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Unauthorized user data access' }));
                return;
            }
            let history = [];
            if (mongoDb) {
                const query = filterUserId ? { user_id: filterUserId } : {};
                history = await mongoDb.collection('ai_agent_history').find(query).sort({ generated_at: -1 }).limit(100).toArray();
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, history }));
        } catch (err) {
            console.error('[AI History Fetch Error]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: err.message }));
        }
        return;
    }

    // 3.45. User Profile Sync & Retrieval Endpoints (Google Auth / Clerk integration)
    if (pathname === '/api/user/sync-profile' && req.method === 'POST') {
        setCorsHeaders(res);
        try {
            const body = await getRequestBodySafe(req);
            const { userId, name, email, imageUrl, handle, role, region, provider, isCustomName } = body;

            if (!userId) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'userId is required' }));
                return;
            }
            if (!(await verifyClerkOwnership(req, userId))) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Forbidden: userId mismatch' }));
                return;
            }

            const nowIso = new Date().toISOString();
            const existingIdx = userProfiles.findIndex(p => p.userId === userId);
            const existingLocal = existingIdx >= 0 ? userProfiles[existingIdx] : null;

            const resolvedName = (name || (existingLocal && existingLocal.name) || '').trim();
            const resolvedEmail = (email || (existingLocal && existingLocal.email) || '').trim().toLowerCase();
            const resolvedImage = (imageUrl !== undefined && imageUrl !== null && String(imageUrl).trim() !== '')
                ? String(imageUrl).trim()
                : ((existingLocal && existingLocal.imageUrl) || '');

            const profileRecord = {
                userId,
                name: resolvedName,
                email: resolvedEmail,
                imageUrl: resolvedImage,
                handle: handle || (resolvedName ? resolvedName.toLowerCase().replace(/[^a-z0-9_]/g, '_') : ''),
                role: role || (existingLocal && existingLocal.role) || 'Verified Traveler & Reviewer',
                region: region || (existingLocal && existingLocal.region) || 'Karnataka, India',
                provider: provider || 'google',
                isCustomName: typeof isCustomName === 'boolean' ? isCustomName : !!(existingLocal && existingLocal.isCustomName),
                updatedAt: nowIso
            };

            // 1. Upsert strictly by unique Clerk userId into local persistent JSON DB (preserving user arrays)
            if (existingIdx >= 0) {
                userProfiles[existingIdx] = {
                    ...userProfiles[existingIdx],
                    ...profileRecord,
                    favouriteFoods: Array.isArray(userProfiles[existingIdx].favouriteFoods) ? userProfiles[existingIdx].favouriteFoods : [],
                    savedPlaces: Array.isArray(userProfiles[existingIdx].savedPlaces) ? userProfiles[existingIdx].savedPlaces : [],
                    savedPlans: Array.isArray(userProfiles[existingIdx].savedPlans) ? userProfiles[existingIdx].savedPlans : []
                };
            } else {
                userProfiles.push({
                    ...profileRecord,
                    createdAt: nowIso,
                    favouriteFoods: [],
                    savedPlaces: [],
                    savedPlans: []
                });
            }
            saveUserProfilesDB();

            // 2. Dual-write to existing MongoDB 'user_profiles' collection keyed by unique Clerk userId (single round-trip)
            let fullProfile = userProfilesById.get(userId) || profileRecord;
            if (mongoDb) {
                try {
                    const mongoDoc = await mongoDb.collection('user_profiles').findOneAndUpdate(
                        { userId: userId },
                        {
                            $set: profileRecord,
                            $setOnInsert: {
                                createdAt: nowIso,
                                favouriteFoods: [],
                                savedPlaces: [],
                                savedPlans: []
                            }
                        },
                        { upsert: true, returnDocument: 'after' }
                    );
                    if (mongoDoc) {
                        fullProfile = mongoDoc;
                        const idx = userProfiles.findIndex(p => p.userId === userId);
                        if (idx >= 0) {
                            userProfiles[idx] = { ...userProfiles[idx], ...mongoDoc };
                            saveUserProfilesDB();
                        }
                    }
                    console.log(`[MONGODB] User profile synced for ${profileRecord.name} (${userId})`);
                } catch (mErr) {
                    console.warn('[MONGODB PROFILE SYNC ERROR]', mErr.message);
                }
            }

            // 3. Upsert into Supabase if configured
            if (supabase) {
                try {
                    await supabase.from('user_profiles').upsert([{
                        user_id: userId,
                        name: profileRecord.name,
                        email: profileRecord.email,
                        image_url: profileRecord.imageUrl,
                        handle: profileRecord.handle,
                        role: profileRecord.role,
                        updated_at: nowIso
                    }], { onConflict: 'user_id' });
                } catch (sErr) {
                    // Ignored if table does not exist in Supabase schema
                }
            }

            // 4. Update analytics session user_name if matching
            const activeSession = analyticsSessions.find(s => s.user_id === userId);
            if (activeSession) {
                activeSession.user_name = profileRecord.name;
                saveLocalDB();
            }

            console.log(`[PROFILE SYNC] Profile successfully synced for: ${profileRecord.name} (${profileRecord.email}) [${userId}]`);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, profile: fullProfile }));
        } catch (err) {
            console.error('[PROFILE SYNC ERROR]', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: err.message }));
        }
        return;
    }

    if (pathname === '/api/user/profile' && req.method === 'GET') {
        setCorsHeaders(res);
        try {
            const queryUserId = parsedUrl.query.userId;
            const queryEmail = parsedUrl.query.email ? parsedUrl.query.email.toLowerCase() : '';

            if (queryUserId && !(await verifyClerkOwnership(req, queryUserId))) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Forbidden: userId mismatch' }));
                return;
            }

            let found = null;
            if (queryUserId) {
                found = userProfilesById.get(queryUserId) || null;
            }
            if (!found && mongoDb && queryUserId) {
                found = await mongoDb.collection('user_profiles').findOne({ userId: queryUserId });
            }
            if (!found && queryEmail) {
                found = userProfiles.find(p => p.email === queryEmail) || null;
            }
            if (!found && mongoDb && !queryUserId && queryEmail) {
                found = await mongoDb.collection('user_profiles').findOne({ email: queryEmail });
            }

            if (found) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, profile: found }));
            } else {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Profile not found' }));
            }
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: err.message }));
        }
        return;
    }

    // Per-User Isolated Data (Favourites, Saved Places, Plans) stored on existing user_profiles collection
    if (pathname === '/api/user/data' && req.method === 'GET') {
        setCorsHeaders(res);
        try {
            const userId = parsedUrl.query.userId;
            if (!userId) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'userId is required' }));
                return;
            }
            if (!(await verifyClerkOwnership(req, userId))) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Forbidden: userId mismatch' }));
                return;
            }

            let profileDoc = userProfilesById.get(userId) || null;
            if (!profileDoc && mongoDb) {
                profileDoc = await mongoDb.collection('user_profiles').findOne(
                    { userId: userId },
                    { projection: { favouriteFoods: 1, savedPlaces: 1, savedPlans: 1, _id: 0 } }
                );
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                success: true,
                userId,
                favouriteFoods: profileDoc && Array.isArray(profileDoc.favouriteFoods) ? profileDoc.favouriteFoods : [],
                savedPlaces: profileDoc && Array.isArray(profileDoc.savedPlaces) ? profileDoc.savedPlaces : [],
                savedPlans: profileDoc && Array.isArray(profileDoc.savedPlans) ? profileDoc.savedPlans : []
            }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: err.message }));
        }
        return;
    }

    if (pathname === '/api/user/data' && (req.method === 'POST' || req.method === 'PUT')) {
        setCorsHeaders(res);
        try {
            const body = await getRequestBodySafe(req);
            const userId = body.userId;
            if (!userId) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'userId is required' }));
                return;
            }
            if (!(await verifyClerkOwnership(req, userId))) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Forbidden: userId mismatch' }));
                return;
            }

            const nowIso = new Date().toISOString();
            const updates = { updatedAt: nowIso };
            if (Array.isArray(body.favouriteFoods)) updates.favouriteFoods = body.favouriteFoods;
            if (Array.isArray(body.savedPlaces)) updates.savedPlaces = body.savedPlaces;
            if (Array.isArray(body.savedPlans)) updates.savedPlans = body.savedPlans;

            const existingIdx = userProfiles.findIndex(p => p.userId === userId);
            if (existingIdx >= 0) {
                userProfiles[existingIdx] = { ...userProfiles[existingIdx], ...updates };
            } else {
                userProfiles.push({
                    userId,
                    name: '',
                    email: '',
                    imageUrl: '',
                    createdAt: nowIso,
                    favouriteFoods: [],
                    savedPlaces: [],
                    savedPlans: [],
                    ...updates
                });
            }
            saveUserProfilesDB();

            if (mongoDb) {
                try {
                    await mongoDb.collection('user_profiles').updateOne(
                        { userId: userId },
                        {
                            $set: updates,
                            $setOnInsert: { userId, createdAt: nowIso }
                        },
                        { upsert: true }
                    );
                } catch (mErr) {
                    console.warn('[MONGODB USER DATA SYNC ERROR]', mErr.message);
                }
            }

            const current = userProfiles.find(p => p.userId === userId) || {};
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                success: true,
                userId,
                favouriteFoods: current.favouriteFoods || [],
                savedPlaces: current.savedPlaces || [],
                savedPlans: current.savedPlans || []
            }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: err.message }));
        }
        return;
    }

    // 3.5. Automated Welcome Email Endpoint
    if (pathname === '/api/auth/send-welcome-email' && req.method === 'POST') {
        setCorsHeaders(res);
        // SECURITY FIX: Rate limit email endpoint (3 per minute per IP)
        const clientIpEmail = getClientIp(req);
        if (!checkRateLimit(clientIpEmail, 'welcome_email', 3)) {
            res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
            res.end(JSON.stringify({ success: false, error: 'Too many email requests. Please wait before trying again.' }));
            return;
        }
        try {
            const body = await getRequestBodySafe(req);
            const email = body.email ? body.email.trim().toLowerCase() : '';
            const name = body.name ? body.name.trim() : 'Explorer';

            if (!email || !email.includes('@')) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'A valid email is required.' }));
                return;
            }

            const result = await sendWelcomeEmail(email, name);

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                success: true,
                message: result.mode === 'resend'
                    ? `Welcome email sent successfully via Resend to ${email}!`
                    : (result.mode === 'smtp' ? `Welcome email delivered directly to ${email}!` : `Welcome email logged.`),
                resendId: result.resendId,
                resendError: result.resendError,
                previewUrl: result.previewUrl,
                mode: result.mode
            }));
        } catch (err) {
            console.error('[SEND WELCOME EMAIL ERROR]', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Failed to send welcome email.' }));
        }
        return;
    }

    // 3.8. Website Reviews Endpoints
    if (pathname === '/api/reviews') {
        setCorsHeaders(res);
        if (req.method === 'GET') {
            // Trigger Supabase refresh lazily in the background so GET /api/reviews never stalls on network I/O
            if (supabase && Date.now() - lastSupabaseReviewsSyncAt > SUPABASE_REVIEWS_SYNC_TTL_MS) {
                lastSupabaseReviewsSyncAt = Date.now();
                Promise.race([
                    syncReviewsFromSupabase(),
                    new Promise((resolve) => setTimeout(resolve, 3500))
                ]).catch(() => {});
            }
            const summary = getReviewsSummary();
            const body = JSON.stringify({ success: true, ...summary });
            const acceptEncoding = req.headers['accept-encoding'] || '';
            const headers = {
                'Content-Type': 'application/json',
                'Cache-Control': 'public, max-age=15, stale-while-revalidate=30'
            };
            if (acceptEncoding.includes('br')) {
                headers['Content-Encoding'] = 'br';
                res.writeHead(200, headers);
                zlib.brotliCompress(body, (err, compressed) => {
                    if (err) { res.end(body); } else { res.end(compressed); }
                });
            } else if (acceptEncoding.includes('gzip')) {
                headers['Content-Encoding'] = 'gzip';
                res.writeHead(200, headers);
                zlib.gzip(body, (err, compressed) => {
                    if (err) { res.end(body); } else { res.end(compressed); }
                });
            } else {
                res.writeHead(200, headers);
                res.end(body);
            }
            return;
        }

        if (req.method === 'DELETE') {
            // SECURITY FIX: Require admin authentication for DELETE
            const isAdminDelete = await verifyAdmin(req);
            if (!isAdminDelete) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Access Denied: Admin authorization required to delete reviews.' }));
                return;
            }
            if (supabase) {
                try {
                    await supabase.from('website_reviews').delete().neq('id', '');
                } catch (e) {}
            }
            websiteReviews = [];
            saveReviewsDB();
            const summary = getReviewsSummary();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: 'All reviews have been removed.', ...summary }));
            return;
        }

        if (req.method === 'POST') {
            // SECURITY FIX: Rate limit review submissions (10 per minute per IP)
            const clientIpReview = getClientIp(req);
            if (!checkRateLimit(clientIpReview, 'reviews_post', 10)) {
                res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
                res.end(JSON.stringify({ success: false, error: 'Too many requests. Please wait a moment before submitting again.' }));
                return;
            }
            try {
                const body = await getRequestBodySafe(req);
                const name = (body.name || '').trim();
                const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating) || 5)));
                const text = (body.text || '').trim();
                const location = (body.location || 'Karnataka, India').trim();
                const tag = (body.tag || 'Explorer').trim();

                if (!name || !text) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, error: 'Name and review text are required.' }));
                    return;
                }

                const wordCount = text.split(/\s+/).filter(Boolean).length;
                if (wordCount < 10) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, error: `Review must contain at least 10 words (currently ${wordCount} words).` }));
                    return;
                }

                const nowIso = new Date().toISOString();
                const newReview = {
                    id: `rev_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
                    name,
                    location,
                    rating,
                    tag,
                    text,
                    date: nowIso.split('T')[0],
                    createdAt: nowIso
                };

                // 1. Insert into Supabase cloud database if available
                if (supabase) {
                    try {
                        const { error: insertErr } = await supabase
                            .from('website_reviews')
                            .insert([{
                                id: newReview.id,
                                name: newReview.name,
                                location: newReview.location,
                                rating: newReview.rating,
                                tag: newReview.tag,
                                text: newReview.text,
                                date: newReview.date,
                                created_at: newReview.createdAt
                            }]);

                        if (insertErr) {
                            console.error('[SUPABASE REVIEWS INSERT ERROR]', insertErr.message);
                        } else {
                            console.log(`[SUPABASE REVIEWS] Review successfully stored in database by ${name}`);
                        }
                    } catch (dbErr) {
                        console.error('[SUPABASE REVIEWS EXCEPTION]', dbErr.message);
                    }
                }

                // 2. Prepend locally & save to local reviews_db.json
                websiteReviews.unshift(newReview);
                saveReviewsDB();

                const summary = getReviewsSummary();
                console.log(`[WEBSITE REVIEW] New review submitted by ${name} (${rating} stars)`);

                res.writeHead(201, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    success: true,
                    message: 'Thank you! Your review has been published.',
                    newReview,
                    ...summary
                }));
            } catch (err) {
                console.error('[SUBMIT REVIEW ERROR]', err);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Failed to submit review.' }));
            }
            return;
        }
    }

    // 3.86 Live Events Endpoint (Real Upcoming & Ongoing Events in Mangaluru, Daily Auto-Refresh)
    if (pathname === '/api/events') {
        setCorsHeaders(res);
        try {
            const eventsModule = require('../api/events.js');
            const forceRefresh = parsedUrl.query.refresh === '1';
            const data = await eventsModule.fetchLiveMangaloreEvents({ forceRefresh });
            res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'public, max-age=3600, stale-while-revalidate=43200'
            });
            res.end(JSON.stringify(data));
        } catch (err) {
            console.error('[EVENTS API ERROR]', err.message);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Failed to fetch live events.', events: [] }));
        }
        return;
    }

    // 3.85 Live Movies Recommendation Endpoint (BookMyShow)
    if (pathname === '/api/movies') {
        setCorsHeaders(res);
        try {
            const city = parsedUrl.query.city || 'Mangaluru';
            const language = parsedUrl.query.language || '';
            const genre = parsedUrl.query.genre || '';
            const budget = parsedUrl.query.budget || '1000';
            const people = parsedUrl.query.people || '1';
            const cacheKey = `movies:${city}:${language}:${genre}:${budget}:${people}`;
            let payload = getFromMemoryCache(cacheKey);
            if (!payload) {
                const moviesModule = require('../api/movies.js');
                const data = moviesModule.getMovieRecommendations({ city, language, genre, budget, people });
                payload = JSON.stringify(data);
                setToMemoryCache(cacheKey, payload);
            }
            res.writeHead(200, {
                'Content-Type': 'application/json',
                'Cache-Control': 'public, max-age=60, stale-while-revalidate=120'
            });
            res.end(payload);
        } catch (err) {
            console.error('[MOVIES API ERROR]', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: 'Failed to fetch movies.' }));
        }
        return;
    }

    // 3.9 Quick Reset route for first-visit onboarding test
    if (pathname === '/reset') {
        res.writeHead(302, { 'Location': '/?reset=true' });
        res.end();
        return;
    }

    // 4. Default handler: Serve static files from the parent directory (workspace root)
    const mimeTypes = {
        '.html': 'text/html',
        '.css': 'text/css',
        '.js': 'application/javascript',
        '.json': 'application/json',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon',
        '.webp': 'image/webp'
    };

    let filePath = path.join(__dirname, '..', pathname);
    const safePath = path.normalize(filePath);
    const rootPath = path.normalize(path.join(__dirname, '..'));

    // Prevent path traversal attacks
    if (!safePath.startsWith(rootPath)) {
        res.writeHead(403, { 'Content-Type': 'text/plain' });
        res.end('403 Forbidden');
        return;
    }

    fs.stat(safePath, (err, stats) => {
        let targetPath = safePath;
        if (!err && stats.isDirectory()) {
            targetPath = path.join(safePath, 'index.html');
        }

        fs.stat(targetPath, (error, fileStats) => {
            if (error) {
                if (error.code === 'ENOENT') {
                    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
                    res.end('<h1>404 Not Found</h1>');
                } else {
                    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                    res.end(`Internal Server Error: ${error.code}`);
                }
                return;
            }

            const ext = path.extname(targetPath).toLowerCase();
            const contentType = mimeTypes[ext] || 'application/octet-stream';
            const etag = `W/"${fileStats.size.toString(16)}-${fileStats.mtimeMs.toString(16)}"`;

            if (req.headers['if-none-match'] === etag) {
                res.writeHead(304);
                res.end();
                return;
            }

            const headers = {
                'Content-Type': contentType,
                'ETag': etag,
                'Vary': 'Accept-Encoding',
                'X-Content-Type-Options': 'nosniff',
                'X-Frame-Options': 'SAMEORIGIN',
                // SECURITY FIX: Add defence-in-depth security headers
                'Referrer-Policy': 'strict-origin-when-cross-origin',
                'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
                'X-XSS-Protection': '1; mode=block',
                'Content-Security-Policy': "default-src 'self' https: data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://clerk.js https://*.clerk.accounts.dev https://cdn.jsdelivr.net https://unpkg.com https://js.stripe.com https://www.googletagmanager.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; connect-src 'self' https: wss:; font-src 'self' data: https:; frame-src 'self' https:;"
            };

            if (ext === '.html' || ext === '.js' || ext === '.css') {
                // Allow browser HTTP cache to store & revalidate immediately via ETag -> 304 Not Modified
                headers['Cache-Control'] = 'no-cache, must-revalidate';
            } else {
                headers['Cache-Control'] = 'public, max-age=604800';
            }


            const acceptEncoding = req.headers['accept-encoding'] || '';
            const isCompressible = /javascript|json|html|css|xml|svg|text/.test(contentType);

            if (isCompressible && acceptEncoding.includes('br')) {
                // Brotli: 20-30% smaller than gzip, supported by all modern browsers
                headers['Content-Encoding'] = 'br';
                res.writeHead(200, headers);
                const rawStream = fs.createReadStream(targetPath);
                const brStream = zlib.createBrotliCompress({
                    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } // quality 4 = fast+good
                });
                rawStream.pipe(brStream).pipe(res);
            } else if (isCompressible && acceptEncoding.includes('gzip')) {
                headers['Content-Encoding'] = 'gzip';
                res.writeHead(200, headers);
                const rawStream = fs.createReadStream(targetPath);
                const gzipStream = zlib.createGzip({ level: 6 });
                rawStream.pipe(gzipStream).pipe(res);
            } else {
                headers['Content-Length'] = fileStats.size;
                res.writeHead(200, headers);
                fs.createReadStream(targetPath).pipe(res);
            }
        });
    });
};

if (require.main === module) {
    const server = http.createServer(requestListener);
    server.listen(PORT, () => {
        console.log(`Google Places Proxy Service Layer is listening on http://localhost:${PORT}`);
    });
} else {
    // Export the listener for Vercel serverless environment
    module.exports = requestListener;
}
