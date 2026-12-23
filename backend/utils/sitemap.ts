import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import db from '../config/db';
import { cacheService } from '../services/cacheService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SITEMAP_CACHE_KEY = 'sitemap:xml';
const SITEMAP_CACHE_TTL = 21600; // 6 hours
let inflightSitemapPromise: Promise<string> | null = null;

export async function generateSitemap(): Promise<string> {
  if (inflightSitemapPromise) return inflightSitemapPromise;

  inflightSitemapPromise = (async () => {
    try {
      const urls: string[] = [
        'https://gazisportsonline.com/',
        'https://gazisportsonline.com/blogs',
        'https://gazisportsonline.com/events',
        'https://gazisportsonline.com/about-us',
        'https://gazisportsonline.com/privacy-policy',
        'https://gazisportsonline.com/terms-of-service',
        'https://gazisportsonline.com/login',
        'https://gazisportsonline.com/checkout'
      ];

      // 1. Fetch active products (prefer Redis cache before hitting DB)
      const cachedProducts = await cacheService.get<any[]>('products:all');
      const products: any[] = cachedProducts
        ? cachedProducts.filter((p) => p.published)
        : await new Promise((resolve) => {
            db.all("SELECT id, slug, published FROM products WHERE published = 1", [], (_err, rows) => {
              resolve(rows || []);
            });
          });

      products.forEach((p) => {
        if (p.slug) {
          urls.push(`https://gazisportsonline.com/product/${p.slug}`);
        } else {
          urls.push(`https://gazisportsonline.com/product/${p.id}`);
        }
      });

      // 2. Fetch categories & custom pages (prefer Redis cache before pulling 389 KB config from DB)
      const cachedSettings = await cacheService.get<any>('settings:storefront');
      const settings: any = cachedSettings ?? await new Promise((resolve) => {
        db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'storefront_config'", [], (_err, row: any) => {
          if (row && row.setting_value) {
            try {
              resolve(JSON.parse(row.setting_value));
            } catch {
              resolve(null);
            }
          } else {
            resolve(null);
          }
        });
      });

      if (settings) {
        if (settings.categories && Array.isArray(settings.categories)) {
          settings.categories.forEach((c: any) => {
            if (c.published && c.name) {
              const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
              urls.push(`https://gazisportsonline.com/collection/${slug}`);
            }
          });
        }
        if (settings.navLinks && Array.isArray(settings.navLinks)) {
          settings.navLinks.forEach((link: any) => {
            if (link.enabled && link.customPageContent) {
              urls.push(`https://gazisportsonline.com/page/${link.id}`);
            }
          });
        }
        if (settings.footerColumns && Array.isArray(settings.footerColumns)) {
          settings.footerColumns.forEach((col: any) => {
            if (col.links && Array.isArray(col.links)) {
              col.links.forEach((link: any) => {
                if (link.enabled && link.customPageContent) {
                  urls.push(`https://gazisportsonline.com/page/${link.id}`);
                }
              });
            }
          });
        }
      }

      // 3. Fetch active blogs (prefer Redis cache before hitting DB)
      const cachedBlogs = await cacheService.get<any[]>('blogs:all');
      const blogs: any[] = cachedBlogs
        ? cachedBlogs.filter((b) => b.published)
        : await new Promise((resolve) => {
            db.all("SELECT slug FROM blog_posts WHERE published = 1", [], (_err, rows) => {
              resolve(rows || []);
            });
          });
      blogs.forEach((b) => {
        if (b.slug) {
          urls.push(`https://gazisportsonline.com/blog/${b.slug}`);
        }
      });

      const xmlUrls = urls.map((url) => {
        const escapedUrl = url
          .replace(/&/g, '&amp;')
          .replace(/'/g, '&apos;')
          .replace(/"/g, '&quot;')
          .replace(/>/g, '&gt;')
          .replace(/</g, '&lt;');
        return `  <url>\n    <loc>${escapedUrl}</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n  </url>`;
      }).join('\n');

      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${xmlUrls}\n</urlset>`;

      await cacheService.set(SITEMAP_CACHE_KEY, xml, SITEMAP_CACHE_TTL).catch(() => {});

      const distSitemapPath = path.resolve(__dirname, '../../dist/sitemap.xml');
      const distDir = path.dirname(distSitemapPath);
      if (fs.existsSync(distDir)) {
        fs.writeFileSync(distSitemapPath, xml, 'utf8');
        console.log(`✔ Dynamic Sitemap successfully generated at: ${distSitemapPath} (${urls.length} URLs)`);
      }

      return xml;
    } catch (err) {
      console.error('Error generating sitemap:', err);
      return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://gazisportsonline.com/</loc></url></urlset>';
    } finally {
      inflightSitemapPromise = null;
    }
  })();

  return inflightSitemapPromise;
}

export async function getSitemapXML(): Promise<string> {
  const cached = await cacheService.get<string>(SITEMAP_CACHE_KEY);
  if (cached) return cached;
  return await generateSitemap();
}
