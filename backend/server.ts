// ============================================
// ULTRA PREMIUM VIP ADMIN — Node.js Backend
// Express + JWT + RBAC + SQLite
// ============================================

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { createServer } from 'http';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { generateSitemap, getSitemapXML } from './utils/sitemap';
import { generateGoogleMerchantFeed } from './utils/googleMerchantFeed';
import { injectSeoToHtml } from './utils/seoInjector';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Import config
import db from './config/db'; // Initializes DB connection

// Import routes
import authRoutes from './routes/auth';
import productRoutes from './routes/products';
import { getFacebookFeed, getFacebookCsvFeed } from './controllers/productsController';
import orderRoutes from './routes/orders';
import customerRoutes from './routes/customers';
import dashboardRoutes from './routes/dashboard';
import settingsRoutes from './routes/settings';
import chatRoutes from './routes/chats';
import employeeRoutes from './routes/employees';
import marketingRoutes from './routes/marketing';
import analyticsRoutes from './routes/analytics';
import { initChatSocket } from './websocket/chatSocket';
import blogRoutes from './routes/blogs';

import eventRoutes from './routes/events';
import securityRoutes from './routes/security';

dotenv.config();
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { rateLimit } from 'express-rate-limit';

// @ts-ignore
import compression from 'compression';

const app = express();
app.set('trust proxy', 1);

// Enable GZIP compression for all HTTP responses (reduces payload by ~70%)
app.use(compression());

const server = createServer(app);
const PORT = process.env.PORT || 5000;

// --- Rate Limiting Config ---
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 2000, // Increased limit per 15 minutes to accommodate background polling
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting for static settings, health check, and coupon validation attempts
    return (
      req.path.includes('/settings') || 
      req.path.includes('/health') || 
      req.path.includes('/marketing/validate-coupon') ||
      req.path.includes('/chats')
    );
  },
  message: {
    status: 'error',
    message: 'Too many requests from this IP, please try again after 15 minutes'
  }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20, // Limit each IP to 20 login/auth attempts per 15 minutes
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    status: 'error',
    message: 'Too many login attempts from this IP, please try again after 15 minutes'
  }
});


const getBaseDomain = (urlStr: string): string => {
  try {
    const hostname = new URL(urlStr).hostname;
    const parts = hostname.split('.');
    if (parts.length >= 2) {
      return parts.slice(-2).join('.');
    }
    return hostname;
  } catch {
    return 'gazisportsonline.com';
  }
};

const storeBaseDomain = getBaseDomain(process.env.STORE_URL || 'https://gazisportsonline.com');

const connectSrcOrigins = [
  "'self'",
  `https://api.${storeBaseDomain}`,
  `https://${storeBaseDomain}`,
  `https://admin.${storeBaseDomain}`,
  "http://localhost:5000",
  "ws:",
  "wss:"
];

const isOriginAllowed = (origin?: string): boolean => {
  if (!origin) return true;
  if (/^http:\/\/localhost(:\d+)?$/.test(origin) || /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)) {
    return true;
  }
  try {
    const url = new URL(origin);
    const hostname = url.hostname.toLowerCase();
    const base = storeBaseDomain.toLowerCase();
    return hostname === base || hostname.endsWith('.' + base);
  } catch {
    return false;
  }
};

// --- Middleware ---
app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS: ' + origin));
    }
  },
  credentials: true
}));
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: connectSrcOrigins,
      imgSrc: [
        "'self'",
        "data:",
        "blob:",
        "https:"
      ],
      mediaSrc: [
        "'self'",
        "data:",
        "blob:",
        "https:"
      ],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      frameSrc: ["'self'", "https://www.youtube.com", "https://youtube.com", "https://player.vimeo.com"]
    }
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
}));
app.use(morgan('dev'));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Set default no-store cache control for sensitive API routes (skip for public storefront endpoints)
app.use('/api', (req, res, next) => {
  const path = req.path || '';
  if (!path.includes('/products') && !path.includes('/settings/storefront')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

// Apply rate limiters
app.use('/api/', apiLimiter);
app.use('/api/v1/auth', authLimiter);
app.use('/api/v1/customers/login', authLimiter);

// --- Health Check ---
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
});

app.get('/api/health/db-check', (_req, res) => {
  const check = (query: string): Promise<number> => {
    return new Promise((resolve) => {
      db.get(query, [], (err, row: any) => {
        if (err || !row) resolve(-1);
        else resolve(row.count !== undefined ? Number(row.count) : (row.COUNT !== undefined ? Number(row.COUNT) : 0));
      });
    });
  };

  Promise.all([
    check("SELECT COUNT(*) as count FROM products"),
    check("SELECT COUNT(*) as count FROM orders"),
    check("SELECT COUNT(*) as count FROM customers"),
    check("SELECT COUNT(*) as count FROM blog_posts"),
    check("SELECT COUNT(*) as count FROM support_messages")
  ]).then(([products, orders, customers, blogs, messages]) => {
    res.json({
      status: 'ok',
      dbConnected: products !== -1,
      counts: {
        products,
        orders,
        customers,
        blogs,
        messages
      }
    });
  });
});

// ========================================
// API ROUTES (v1)
// ========================================
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/settings', settingsRoutes);
app.use('/api/v1/chats', chatRoutes);
app.use('/api/v1/employees', employeeRoutes);
app.use('/api/v1/marketing', marketingRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/blogs', blogRoutes);
app.use('/api/v1/events', eventRoutes);
app.use('/api/v1/security', securityRoutes);



// Fallback stubs for other routes to prevent breaks
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/vendors', (_req, res) => res.json({ status: 'success', data: [] }));


// Serve static assets from Vite build folder with HTTP maxAge caching for hashed JS/CSS files
const distPath = path.resolve(__dirname, '../dist');
app.use(express.static(distPath, {
  maxAge: '1y',
  immutable: true,
  setHeaders: (res, filepath) => {
    if (filepath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
  }
}));

// Serve static uploaded files (product images, videos, etc.) from uploads folder with 30-day caching
const uploadsPath = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsPath)) {
  fs.mkdirSync(uploadsPath, { recursive: true });
}
app.use('/uploads', express.static(uploadsPath, {
  maxAge: '30d',
  etag: true
}));

// Dynamic Sitemap.xml Endpoint for Google Crawler
app.get(['/sitemap.xml', '/api/v1/sitemap.xml'], async (_req, res) => {
  try {
    const xml = await getSitemapXML();
    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  } catch {
    res.status(500).send('Error generating sitemap');
  }
});

// Dynamic Robots.txt Endpoint for Search Engines
app.get('/robots.txt', (_req, res) => {
  res.header('Content-Type', 'text/plain; charset=utf-8');
  res.send(`User-agent: *\nAllow: /\nDisallow: /firoz-84\nDisallow: /admin\nDisallow: /api/\n\nSitemap: https://gazisportsonline.com/sitemap.xml\n`);
});

// Dynamic Google Merchant Center / Google Shopping XML Feed Endpoint
app.get(['/google-merchant.xml', '/merchant-feed.xml', '/api/v1/google-merchant.xml'], async (_req, res) => {
  try {
    const xml = await generateGoogleMerchantFeed();
    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  } catch {
    res.status(500).send('Error generating Google Merchant feed');
  }
});

// Dynamic Meta / Facebook Product Catalog XML & CSV Feed Endpoints
app.get(['/facebook-feed.xml', '/facebook-feed', '/catalog-feed.xml', '/catalog.xml', '/feed/facebook.xml'], getFacebookFeed);
app.get(['/facebook-feed.csv', '/catalog-feed.csv', '/catalog.csv', '/feed/facebook.csv'], getFacebookCsvFeed);

// For all other requests that are NOT API requests, serve the index.html from dist with Server-Side SEO Injection
const frontendDistDir = fs.existsSync(path.resolve(__dirname, '../../dist/index.html'))
  ? path.resolve(__dirname, '../../dist')
  : fs.existsSync(path.resolve(__dirname, '../dist/index.html'))
    ? path.resolve(__dirname, '../dist')
    : path.resolve(process.cwd(), 'dist');

const indexHtmlPath = path.resolve(frontendDistDir, 'index.html');

// Fast-reject automated vulnerability/secret scanner probes before SPA catch-all
const SCANNER_PROBE_REGEX = /(?:^|\/)(?:\.env(?:\.[^/]+)?|\.git(?:\/|$)|\.svn(?:\/|$)|wp-(?:admin|content|includes|login\.php)|xmlrpc\.php|phpinfo\.php|info\.php|credentials\.json|gcp-service-account\.json|appsettings\.json|package\.json|production\.(?:db|zip|tar\.gz)|api\.zip)$/i;

app.get(/.*/, async (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next(); // pass it to API error handler
  }

  if (SCANNER_PROBE_REGEX.test(req.path)) {
    return res.status(404).end();
  }

  try {
    if (fs.existsSync(indexHtmlPath)) {
      const template = fs.readFileSync(indexHtmlPath, 'utf8');
      const injectedHtml = await injectSeoToHtml(template, req.path);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.send(injectedHtml);
    }
  } catch (err) {
    console.error('Error serving injected index.html:', err);
  }

  if (fs.existsSync(indexHtmlPath)) {
    return res.sendFile(indexHtmlPath);
  }

  next();
});

// ========================================
// Error Handling
// ========================================
app.use((_req, res) => {
  res.status(404).json({ status: 'error', message: 'Route not found' });
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ status: 'error', message: 'Internal server error' });
});

// ========================================
// Start Server / Export Firebase Function
// ========================================
initChatSocket(server);

server.listen(PORT, () => {
  console.log(`🚀 VIP Admin API Server running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
  console.log(`📂 API Base: http://localhost:${PORT}/api/v1`);
  setTimeout(generateSitemap, 3000);
});

// Global Process Error Handlers to prevent Node crashes
process.on('uncaughtException', (err) => {
  console.error('🛡️ Process Uncaught Exception Handler caught:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('🛡️ Process Unhandled Promise Rejection at:', promise, 'reason:', reason);
});

export default app;
