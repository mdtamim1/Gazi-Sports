import { Request, Response } from 'express';
import db from '../config/db';
import { cacheService } from '../services/cacheService';
import { logSecurityAction } from '../utils/auditLogger';
import { generateSitemap } from '../utils/sitemap';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import http from 'http';
import {
  isR2Configured,
  getR2PublicUrl,
  uploadBufferToR2,
  existsInR2,
  getContentTypeFromPath,
} from '../utils/r2Storage';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Dynamic sharp loader to avoid top-level ESM module initialization crashes
let _sharpInstance: any = null;
let _sharpFailed = false;

const getSharp = async () => {
  if (_sharpFailed) return null;
  if (_sharpInstance) return _sharpInstance;
  try {
    const mod = await import('sharp');
    _sharpInstance = mod.default || mod;
    return _sharpInstance;
  } catch (e) {
    console.warn('Sharp module not available or failed initialization, using raw file fallback:', e);
    _sharpFailed = true;
    return null;
  }
};

// Helper to ensure uploads directory exists and return its path
const getUploadsDir = (): string => {
  const uploadsDir = path.resolve(__dirname, '../../uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  return uploadsDir;
};

// Build a branded filename from slug + suffix + content hash + extension
const buildBrandedFilename = (slug: string, suffix: string, extension: string, buffer?: Buffer): string => {
  const shortHash = buffer ? '-' + crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 6) : '';
  return `gazisports-${slug}${suffix ? '-' + suffix : ''}${shortHash}.${extension}`;
};

// Persist image buffer to Cloudflare R2 when configured, falling back to local disk
const saveUploadedBuffer = async (filename: string, buffer: Buffer, contentType?: string): Promise<string> => {
  if (isR2Configured()) {
    try {
      return await uploadBufferToR2(`uploads/${filename}`, buffer, contentType);
    } catch (err) {
      console.error('Failed to upload product buffer to Cloudflare R2, falling back to disk:', err);
    }
  }
  const uploadsDir = getUploadsDir();
  fs.writeFileSync(path.join(uploadsDir, filename), buffer);
  return `/uploads/${filename}`;
};

// Compress image buffer to WebP (max 1000px, 78% quality) and store in R2 / disk
const compressAndSaveBuffer = async (buffer: Buffer, slug: string, suffix: string = ''): Promise<string> => {
  try {
    const sharp = await getSharp();
    if (!sharp) return '';
    const webpBuffer = await sharp(buffer)
      .resize(1000, 1000, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78, effort: 4 })
      .toBuffer();
    const filename = buildBrandedFilename(slug, suffix, 'webp', webpBuffer);
    return await saveUploadedBuffer(filename, webpBuffer, 'image/webp');
  } catch (err) {
    console.error('Error compressing image with sharp:', err);
    return '';
  }
};

// Save base64 image as branded WebP file
const saveBase64Image = async (base64Str: string, slug: string, suffix: string = ''): Promise<string> => {
  if (!base64Str || !base64Str.startsWith('data:image/')) return base64Str;
  try {
    const matches = base64Str.match(/^data:image\/([A-Za-z0-9\-+]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) return base64Str;
    const buffer = Buffer.from(matches[2], 'base64');
    const compressedUrl = await compressAndSaveBuffer(buffer, slug, suffix);
    if (compressedUrl) return compressedUrl;

    const extension = matches[1] === 'jpeg' ? 'jpg' : matches[1];
    const filename = buildBrandedFilename(slug, suffix, extension, buffer);
    return await saveUploadedBuffer(filename, buffer, `image/${matches[1]}`);
  } catch (err) {
    console.error('Error saving base64 image:', err);
    return base64Str;
  }
};

// Download external URL and save as branded WebP file (async)
const downloadAndSaveUrl = (url: string, slug: string, suffix: string = ''): Promise<string> => {
  return new Promise((resolve) => {
    try {
      const proto = url.startsWith('https') ? https : http;
      proto.get(url, (response) => {
        if (response.statusCode !== 200) {
          console.warn(`Failed to download image (status ${response.statusCode}): ${url}`);
          return resolve(url);
        }
        const chunks: Buffer[] = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', async () => {
          try {
            const buffer = Buffer.concat(chunks);
            const compressedUrl = await compressAndSaveBuffer(buffer, slug, suffix);
            if (compressedUrl) return resolve(compressedUrl);

            const contentType = response.headers['content-type'] || 'image/jpeg';
            const extMap: Record<string, string> = {
              'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png',
              'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif',
            };
            const extension = extMap[contentType.split(';')[0].trim()] || 'jpg';
            const filename = buildBrandedFilename(slug, suffix, extension, buffer);
            resolve(await saveUploadedBuffer(filename, buffer, contentType));
          } catch (err) {
            console.error('Error processing downloaded image buffer:', err);
            resolve(url);
          }
        });
        response.on('error', (err) => {
          console.error('Error reading downloaded image stream:', err);
          resolve(url);
        });
      }).on('error', (err) => {
        console.error('Error downloading image:', err);
        resolve(url);
      });
    } catch (err) {
      console.error('Unexpected error in downloadAndSaveUrl:', err);
      resolve(url);
    }
  });
};

// Main async helper: process any image value (base64, external URL, or already stored)
const processImageUrl = async (imageVal: string, slug: string, suffix: string = ''): Promise<string> => {
  if (!imageVal) return imageVal;
  const r2Base = getR2PublicUrl();
  // Already stored on Cloudflare R2
  if (r2Base && imageVal.startsWith(`${r2Base}/`)) return imageVal;
  // Local /uploads/* path — promote to R2 if configured and present on disk or already in R2
  if (isR2Configured() && imageVal.startsWith('/uploads/')) {
    const relKey = imageVal.replace(/^\/+/, '');
    const localFile = path.resolve(__dirname, '../..', relKey);
    if (fs.existsSync(localFile)) {
      try {
        const buf = fs.readFileSync(localFile);
        return await uploadBufferToR2(relKey, buf, getContentTypeFromPath(relKey));
      } catch (err) {
        console.error('Failed to migrate local upload to R2:', err);
      }
    } else if (await existsInR2(relKey)) {
      return `${r2Base}/${relKey}`;
    }
    return imageVal;
  }
  // Already a branded upload on local server (when R2 is off)
  if ((imageVal.startsWith('/uploads/gazisports24-') || imageVal.startsWith('/uploads/gazisports-')) && imageVal.endsWith('.webp')) return imageVal;
  // Base64 image
  if (imageVal.startsWith('data:image/')) return saveBase64Image(imageVal, slug, suffix);
  // External HTTP/HTTPS URL — download and store
  if (imageVal.startsWith('http://') || imageVal.startsWith('https://')) {
    return downloadAndSaveUrl(imageVal, slug, suffix);
  }
  return imageVal;
};



// Auto-migrate: ensure 'sizes' column exists in products table
db.run(`ALTER TABLE products ADD COLUMN sizes TEXT DEFAULT '[]'`, (err) => {
  if (err && !err.message.includes('duplicate column')) {
    // Column already exists or other error, silently ignore
  }
});

// Helper to keep storefront_config inside system_settings table in sync with real products DB
export const syncStorefrontConfigProducts = (): Promise<void> => {
  return new Promise((resolve) => {
    db.get("SELECT setting_value FROM system_settings WHERE setting_key = 'storefront_config'", [], (err, row: any) => {
      if (err || !row || !row.setting_value) return resolve();
      try {
        const config = JSON.parse(row.setting_value);
        db.all(`SELECT * FROM products`, [], (pErr, rows: any[]) => {
          if (pErr || !rows) return resolve();
          db.all(`SELECT * FROM product_gallery`, [], (gErr, galleryRows: any[]) => {
            const galleryMap: Record<string | number, string[]> = {};
            if (!gErr && galleryRows) {
              galleryRows.forEach(grow => {
                if (!galleryMap[grow.product_id]) galleryMap[grow.product_id] = [];
                galleryMap[grow.product_id].push(grow.image_url);
              });
            }
            const freshProducts = rows.map(r => {
              let features = [], specs = [], sizes = [];
              try { if (r.features) features = JSON.parse(r.features); } catch {}
              try { if (r.specs) specs = JSON.parse(r.specs); } catch {}
              try { if (r.sizes) sizes = JSON.parse(r.sizes); } catch {}
              const gallery = galleryMap[r.id] || [];
              const inStock = r.in_stock === 1 || r.in_stock === true || (r.stock ?? 0) > 0;
              return {
                ...r,
                features,
                specs,
                sizes,
                published: r.published === 1,
                in_stock: inStock,
                inStock: inStock,
                stock: r.stock !== undefined && r.stock !== null ? Number(r.stock) : 50,
                originalPrice: r.original_price ? Number(r.original_price) : null,
                gallery: gallery,
                videoUrl: r.video_url || null,
                photoContent: r.photo_content || null
              };
            });
            config.products = freshProducts;
            db.run(
              "INSERT OR REPLACE INTO system_settings (setting_key, setting_value, group_name, is_public) VALUES ('storefront_config', ?, 'storefront', 1)",
              [JSON.stringify(config)],
              async () => {
                await cacheService.del('settings:storefront').catch(() => {});
                resolve();
              }
            );
          });
        });
      } catch (e) {
        console.error('Failed to sync storefront_config products:', e);
        resolve();
      }
    });
  });
};

export const getProducts = async (req: Request, res: Response) => {
  try {
    // Allow browsers and CDNs to cache for 60 seconds, serve stale for 5 minutes while revalidating
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    const cacheKey = 'products:all';
    const cachedData = await cacheService.get<any[]>(cacheKey);
    if (cachedData) {
      return res.json({ status: 'success', data: cachedData });
    }

    // Single LEFT JOIN query: fetch products + gallery images in one DB round-trip
    // Excludes heavy columns (description, photo_content) to keep list payload small
    const query = `
      SELECT
        p.id, p.name, p.slug, p.sku, p.brand, p.category,
        p.price, p.original_price, p.image, p.rating, p.reviews,
        p.in_stock, p.published, p.stock, p.sold, p.revenue,
        p.features, p.specs, p.sizes, p.video_url,
        p.created_at,
        GROUP_CONCAT(g.image_url) AS gallery_urls
      FROM products p
      LEFT JOIN product_gallery g ON g.product_id = p.id
      GROUP BY p.id
      ORDER BY p.id DESC
    `;

    db.all(query, [], (err, rows: any[]) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ status: 'error', message: 'Database error' });
      }
      if (!rows || rows.length === 0) {
        return res.json({ status: 'success', data: [] });
      }

      const parsedRows = rows.map((row: any) => {
        let features = [];
        let specs = [];
        let sizes = [];
        try { if (row.features) features = JSON.parse(row.features); } catch {}
        try { if (row.specs) specs = JSON.parse(row.specs); } catch {}
        try { if (row.sizes) sizes = JSON.parse(row.sizes); } catch {}

        // Parse gallery from GROUP_CONCAT result
        const gallery = row.gallery_urls
          ? row.gallery_urls.split(',').filter(Boolean)
          : [row.image];

        return {
          id: row.id,
          name: row.name,
          slug: row.slug,
          sku: row.sku,
          brand: row.brand,
          category: row.category,
          price: row.price,
          original_price: row.original_price,
          image: row.image,
          rating: row.rating,
          reviews: row.reviews,
          badge: (row.original_price && row.price < row.original_price) ? 'SALE' : null,
          in_stock: row.in_stock === 1,
          published: row.published === 1,
          stock: row.stock,
          sold: row.sold,
          revenue: row.revenue,
          features,
          specs,
          sizes,
          video_url: row.video_url || null,
          created_at: row.created_at,
          updated_at: row.created_at,
          gallery,
        };
      });

      cacheService.set(cacheKey, parsedRows, 21600).catch(console.error);
      res.json({ status: 'success', data: parsedRows });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
};

export const getProductById = async (req: Request, res: Response) => {
  const { id } = req.params;
  const cacheKey = `products:id:${id}`;
  try {
    // Allow browsers and CDNs to cache single product for 120 seconds
    res.setHeader('Cache-Control', 'public, max-age=120, stale-while-revalidate=300');

    const cachedProduct = await cacheService.get<any>(cacheKey);
    if (cachedProduct) {
      return res.json({ status: 'success', data: cachedProduct });
    }

    // Single LEFT JOIN query: fetch product + gallery in one round-trip
    const query = `
      SELECT
        p.*,
        GROUP_CONCAT(g.image_url) AS gallery_urls
      FROM products p
      LEFT JOIN product_gallery g ON g.product_id = p.id
      WHERE p.id = ? OR p.slug = ?
      GROUP BY p.id
      LIMIT 1
    `;

    db.get(query, [id, id], (err, product: any) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ status: 'error', message: 'Database error' });
      }
      if (!product) {
        return res.status(404).json({ status: 'error', message: 'Product not found' });
      }

      // Parse gallery from GROUP_CONCAT
      const gallery = product.gallery_urls
        ? product.gallery_urls.split(',').filter(Boolean)
        : [product.image];

      let features = [];
      let specs = [];
      let sizes = [];
      try { if (product.features) features = JSON.parse(product.features); } catch {}
      try { if (product.specs) specs = JSON.parse(product.specs); } catch {}
      try { if (product.sizes) sizes = JSON.parse(product.sizes); } catch {}

      const resultData = {
        ...product,
        features,
        specs,
        sizes,
        published: product.published === 1,
        in_stock: product.in_stock === 1,
        gallery: gallery.length > 0 ? gallery : [product.image],
        video_url: product.video_url || null,
        photo_content: product.photo_content || null
      };
      // Remove raw GROUP_CONCAT field
      delete resultData.gallery_urls;

      cacheService.set(cacheKey, resultData, 21600).catch(console.error);
      res.json({ status: 'success', data: resultData });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', message: 'Internal server error' });
  }
};

export const createProduct = async (req: Request, res: Response) => {
  try {
    const { name, slug, sku, brand, category, price, original_price, image, description, stock, published, features, specs, gallery, videoUrl, photoContent, sizes } = req.body;
    const id = 'PRD-' + Math.random().toString(36).substring(2, 8).toUpperCase();
    const slugVal = (slug && String(slug).trim()) || (name ? String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : '') || ('prd-' + Date.now().toString(36));
    const skuVal = (sku && String(sku).trim()) || ('SKU-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).substring(2, 5).toUpperCase());
    const categoryVal = (category && String(category).trim()) || 'Fitness Item';
    const rawImage = image || 'https://picsum.photos/seed/' + id + '/600/600';

    // Process main image — handles base64, external URL, or already local
    const finalImage = await processImageUrl(rawImage, slugVal);

    // Process gallery images in parallel
    let processedGallery: string[] = [];
    if (gallery && Array.isArray(gallery)) {
      const validImages = (gallery as string[]).filter((img) => img && img.trim());
      processedGallery = await Promise.all(
        validImages.map((img, idx) => processImageUrl(img, slugVal, `gallery-${idx + 1}`))
      );
    }

    const finalPhotoContent = photoContent ? await processImageUrl(photoContent, slugVal, 'photo-content') : null;

    db.run('BEGIN TRANSACTION', (txErr) => {
      if (txErr) {
        console.error('Failed to start transaction:', txErr);
        return res.status(500).json({ status: 'error', message: 'Database error' });
      }

      db.run(
        `INSERT INTO products (id, name, slug, sku, brand, category, price, original_price, image, description, stock, published, features, specs, video_url, photo_content, sizes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id, name || 'New Product', slugVal, skuVal, brand || '', categoryVal, Number(price) || 0, original_price ? Number(original_price) : null, finalImage, description || '', Number(stock) || 0,
          published ? 1 : 0, JSON.stringify(features || []), JSON.stringify(specs || []),
          videoUrl || null, finalPhotoContent || null, JSON.stringify(sizes || [])
        ],
        function (err) {
          if (err) {
            console.error('Error inserting product:', err);
            db.run('ROLLBACK', (rbErr) => { if (rbErr) console.error('Error rolling back transaction:', rbErr); });
            return res.status(500).json({ status: 'error', message: err.message });
          }

          const commitTransaction = () => {
            db.run('COMMIT', async (commitErr) => {
              if (commitErr) {
                console.error('Error committing transaction:', commitErr);
                db.run('ROLLBACK', (rbErr) => { if (rbErr) console.error('Error rolling back transaction:', rbErr); });
                return res.status(500).json({ status: 'error', message: 'Failed to commit transaction' });
              }
              await Promise.all([
                cacheService.delPattern('products:*').catch(console.error),
                cacheService.del('products:all').catch(console.error),
                cacheService.delPattern('seo:product:*').catch(console.error),
                cacheService.delPattern('feed:*').catch(console.error),
                cacheService.del('sitemap:xml').catch(console.error),
                cacheService.del('settings:storefront').catch(console.error),
                syncStorefrontConfigProducts().catch(console.error)
              ]);
              const actor = (req as any).user;
              logSecurityAction(actor?.id || null, actor?.email || null, 'PRODUCT_CREATE',
                `Product created: ${name} (SKU: ${skuVal}, ID: ${id}, Price: ৳${price})`, req);
              res.json({ status: 'success', message: 'Product created', data: { id } });
              generateSitemap().catch(console.error);
            });
          };

          if (processedGallery.length === 0) return commitTransaction();

          const stmt = db.prepare(`INSERT INTO product_gallery (product_id, image_url) VALUES (?, ?)`);
          let hasError = false;
          let pending = processedGallery.length;
          processedGallery.forEach((finalGalleryImage) => {
            stmt.run([id, finalGalleryImage], (runErr: any) => {
              if (runErr) { console.error('Error inserting gallery image:', runErr); hasError = true; }
              pending--;
              if (pending === 0) {
                stmt.finalize((finalizeErr: any) => {
                  if (hasError || finalizeErr) {
                    db.run('ROLLBACK', (rbErr) => { if (rbErr) console.error(rbErr); });
                    return res.status(500).json({ status: 'error', message: 'Failed to insert gallery images' });
                  }
                  commitTransaction();
                });
              }
            });
          });
        }
      );
    });
  } catch (err: any) {
    console.error('Unexpected error in createProduct:', err);
    res.status(500).json({ status: 'error', message: err.message || 'Server error' });
  }
};

export const updateProduct = async (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, price, original_price, stock, description, image, brand, category, published, features, specs, gallery, videoUrl, photoContent, sizes } = req.body;

  db.get("SELECT name, slug FROM products WHERE id = ?", [id], async (findErr, existingProd: any) => {
    if (findErr || !existingProd) {
      return res.status(404).json({ status: 'error', message: 'Product not found' });
    }

    const slugVal = existingProd.slug || (name || existingProd.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
    // Process main image — handles base64, external URL, or already local
    const finalImage = image ? await processImageUrl(image, slugVal) : image;

    // Pre-process gallery images (if any) before opening the DB transaction
    let processedGallery: string[] | null = null;
    if (gallery && Array.isArray(gallery)) {
      const validImages = (gallery as string[]).filter((img) => img && img.trim());
      processedGallery = await Promise.all(
        validImages.map((img, idx) => processImageUrl(img, slugVal, `gallery-${idx + 1}`))
      );
    }

    const finalPhotoContent = photoContent ? await processImageUrl(photoContent, slugVal, 'photo-content') : photoContent;

    db.run('BEGIN TRANSACTION', (txErr) => {
      if (txErr) {
        console.error('Failed to start transaction:', txErr);
        return res.status(500).json({ status: 'error', message: 'Database error' });
      }

      db.run(
        `UPDATE products 
         SET name = COALESCE(?, name), 
             price = COALESCE(?, price), 
             original_price = COALESCE(?, original_price), 
             stock = COALESCE(?, stock), 
             description = COALESCE(?, description), 
             image = COALESCE(?, image),
             brand = COALESCE(?, brand),
             category = COALESCE(?, category),
             published = COALESCE(?, published),
             features = COALESCE(?, features),
             specs = COALESCE(?, specs),
             video_url = COALESCE(?, video_url),
             photo_content = COALESCE(?, photo_content),
             sizes = COALESCE(?, sizes)
         WHERE id = ?`,
        [
          name, price, original_price, stock, description, finalImage, brand, category, 
          published === undefined ? null : (published ? 1 : 0),
          features ? JSON.stringify(features) : null,
          specs ? JSON.stringify(specs) : null,
          videoUrl === undefined ? null : videoUrl,
          finalPhotoContent === undefined ? null : finalPhotoContent,
          sizes ? JSON.stringify(sizes) : null,
          id
        ],
        function (err) {
          if (err) {
            console.error('Error updating product:', err);
            db.run('ROLLBACK', (rbErr) => {
              if (rbErr) console.error('Error rolling back transaction:', rbErr);
            });
            return res.status(500).json({ status: 'error', message: 'Database error' });
          }

          const commitTransaction = () => {
            db.run('COMMIT', async (commitErr) => {
              if (commitErr) {
                console.error('Error committing transaction:', commitErr);
                db.run('ROLLBACK', (rbErr) => {
                  if (rbErr) console.error('Error rolling back transaction:', rbErr);
                });
                return res.status(500).json({ status: 'error', message: 'Failed to commit transaction' });
              }
              await Promise.all([
                cacheService.delPattern('products:*').catch(console.error),
                cacheService.del('products:all').catch(console.error),
                cacheService.del(`products:id:${id}`).catch(console.error),
                cacheService.delPattern('seo:product:*').catch(console.error),
                cacheService.delPattern('feed:*').catch(console.error),
                cacheService.del('sitemap:xml').catch(console.error),
                cacheService.del('settings:storefront').catch(console.error),
                syncStorefrontConfigProducts().catch(console.error)
              ]);
              const actor = (req as any).user;
              logSecurityAction(
                actor?.id || null,
                actor?.email || null,
                'PRODUCT_UPDATE',
                `Product updated: ${name || 'ID: ' + id} (ID: ${id}, Price: ৳${price || 'unchanged'}, Stock: ${stock || 'unchanged'})`,
                req
              );
              res.json({ status: 'success', message: 'Product updated' });
              generateSitemap().catch(console.error);
            });
          };

          if (processedGallery !== null) {
            db.run(`DELETE FROM product_gallery WHERE product_id = ?`, [id], (deleteErr) => {
              if (deleteErr) {
                console.error('Error deleting gallery:', deleteErr);
                db.run('ROLLBACK', (rbErr) => { if (rbErr) console.error(rbErr); });
                return res.status(500).json({ status: 'error', message: 'Failed to clear old gallery' });
              }

              if (processedGallery!.length === 0) return commitTransaction();

              const stmt = db.prepare(`INSERT INTO product_gallery (product_id, image_url) VALUES (?, ?)`);
              let hasError = false;
              let pending = processedGallery!.length;

              processedGallery!.forEach((finalGalleryImage) => {
                stmt.run([id, finalGalleryImage], (runErr: any) => {
                  if (runErr) { console.error('Error inserting gallery image:', runErr); hasError = true; }
                  pending--;
                  if (pending === 0) {
                    stmt.finalize((finalizeErr: any) => {
                      if (hasError || finalizeErr) {
                        db.run('ROLLBACK', (rbErr) => { if (rbErr) console.error(rbErr); });
                        return res.status(500).json({ status: 'error', message: 'Failed to insert gallery images' });
                      }
                      commitTransaction();
                    });
                  }
                });
              });
            });
          } else {
            commitTransaction();
          }
        }
      );
    });
  });
};

export const deleteProduct = (req: Request, res: Response) => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : (req.params.id || '');
  const id = String(rawId);

  // Build alternate ID forms:
  // If numeric 1-8 → also try PRD-00X
  // If PRD-00X (legacy seeded) → also try numeric
  // If PRD-XXXXXX (new random) → just use as-is, no altId needed
  let altId = id;
  if (/^PRD-00[1-8]$/.test(id)) {
    altId = String(parseInt(id.replace('PRD-00', '')));
  } else if (/^[1-8]$/.test(id)) {
    altId = `PRD-00${id}`;
  }

  db.run(`DELETE FROM product_gallery WHERE product_id = ? OR product_id = ?`, [id, altId], (galleryErr) => {
    if (galleryErr) {
      console.error('Error deleting product gallery:', galleryErr);
    }
    db.run(`DELETE FROM products WHERE id = ? OR id = ?`, [id, altId], async function (err) {
      if (err) {
        console.error('Error deleting product:', err);
        return res.status(500).json({ status: 'error', message: 'Database error' });
      }

      console.log(`[DELETE] Product ${id} — rows deleted: ${this.changes}`);

      // Invalidate cache thoroughly and await sync before response
      await Promise.all([
        cacheService.delPattern('products:*').catch(console.error),
        cacheService.del('products:all').catch(console.error),
        cacheService.del(`products:id:${id}`).catch(console.error),
        cacheService.del(`products:id:${altId}`).catch(console.error),
        cacheService.delPattern('seo:product:*').catch(console.error),
        cacheService.delPattern('feed:*').catch(console.error),
        cacheService.del('sitemap:xml').catch(console.error),
        cacheService.del('settings:storefront').catch(console.error),
        syncStorefrontConfigProducts().catch(console.error)
      ]);

      const actor = (req as any).user;
      logSecurityAction(
        actor?.id || null,
        actor?.email || null,
        'PRODUCT_DELETE',
        `Product deleted: ID: ${id} (${this.changes} rows affected)`,
        req
      );
      res.json({ status: 'success', message: 'Product deleted', changes: this.changes });
      generateSitemap().catch(console.error);
    });
  });
};

export const getFacebookFeed = async (_req: Request, res: Response) => {
  const cacheKey = 'feed:facebook_xml';
  const cachedXml = await cacheService.get<string>(cacheKey);
  if (cachedXml) {
    res.header('Content-Type', 'application/xml; charset=utf-8');
    res.header('Cache-Control', 'public, max-age=3600');
    return res.send(cachedXml);
  }

  const escapeXml = (unsafe: any): string => {
    if (unsafe === null || unsafe === undefined) return '';
    return String(unsafe).replace(/[&<>'"]/g, (c: string) => {
      switch (c) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case "'": return '&apos;';
        case '"': return '&quot;';
        default: return c;
      }
    });
  };

  const productQuery = `
    SELECT id, name, slug, sku, brand, category, price, original_price, image, description, stock, in_stock, published 
    FROM products 
    WHERE published = 1 
    ORDER BY id DESC
  `;

  db.all(productQuery, [], (err, rows: any[]) => {
    if (err) {
      console.error('Error generating Facebook feed:', err);
      return res.status(500).send('Database error');
    }

    db.all(`SELECT product_id, image_url FROM product_gallery`, [], (_gErr, galleryRows: any[]) => {
      const galleryMap: Record<string, string[]> = {};
      (galleryRows || []).forEach(r => {
        if (!galleryMap[r.product_id]) galleryMap[r.product_id] = [];
        if (r.image_url) galleryMap[r.product_id].push(r.image_url);
      });

      const domain = process.env.STORE_URL || 'https://gazisportsonline.com';
      const storeName = process.env.STORE_NAME || 'Gazi Sports';

      let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      xml += `<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">\n`;
      xml += `  <channel>\n`;
      xml += `    <title>${escapeXml(storeName)} - Product Catalog Feed</title>\n`;
      xml += `    <link>${domain}</link>\n`;
      xml += `    <description>Dynamic Product Catalog Feed for Meta Facebook Ads &amp; Commerce Manager</description>\n`;

      (rows || []).forEach((p: any) => {
        const rawDesc = p.description || `${p.name} - Premium sports item from ${storeName}.`;
        const cleanDesc = rawDesc.replace(/<[^>]*>/g, '').trim().substring(0, 5000);
        
        let imageLink = p.image || '';
        if (imageLink && !imageLink.startsWith('http')) {
          imageLink = `${domain}${imageLink.startsWith('/') ? '' : '/'}${imageLink}`;
        }

        // Gallery additional images
        const galleryList: string[] = galleryMap[p.id] || [];

        const inStock = p.in_stock === 1 || (p.stock !== undefined ? Number(p.stock) > 0 : true);
        const availability = inStock ? 'in stock' : 'out of stock';

        // Price & Sale Price formatting
        const currentPrice = Number(p.price) || 0;
        const origPrice = Number(p.original_price) || 0;
        const hasDiscount = origPrice > currentPrice && currentPrice > 0;

        const basePriceFormatted = hasDiscount ? `${origPrice} BDT` : `${currentPrice} BDT`;
        const salePriceFormatted = hasDiscount ? `${currentPrice} BDT` : null;

        const productLink = p.slug 
          ? `${domain}/product/${encodeURIComponent(p.slug)}` 
          : `${domain}/product/${p.id}`;

        xml += `    <item>\n`;
        xml += `      <g:id>${escapeXml(p.id)}</g:id>\n`;
        xml += `      <g:title>${escapeXml(p.name)}</g:title>\n`;
        xml += `      <g:description>${escapeXml(cleanDesc)}</g:description>\n`;
        xml += `      <g:link>${escapeXml(productLink)}</g:link>\n`;
        xml += `      <g:image_link>${escapeXml(imageLink)}</g:image_link>\n`;

        galleryList.slice(0, 10).forEach(gUrl => {
          let fullGUrl = gUrl.trim();
          if (fullGUrl && !fullGUrl.startsWith('http')) {
            fullGUrl = `${domain}${fullGUrl.startsWith('/') ? '' : '/'}${fullGUrl}`;
          }
          if (fullGUrl && fullGUrl !== imageLink) {
            xml += `      <g:additional_image_link>${escapeXml(fullGUrl)}</g:additional_image_link>\n`;
          }
        });

        xml += `      <g:brand>${escapeXml(p.brand || storeName)}</g:brand>\n`;
        xml += `      <g:condition>new</g:condition>\n`;
        xml += `      <g:availability>${escapeXml(availability)}</g:availability>\n`;
        xml += `      <g:price>${escapeXml(basePriceFormatted)}</g:price>\n`;
        if (salePriceFormatted) {
          xml += `      <g:sale_price>${escapeXml(salePriceFormatted)}</g:sale_price>\n`;
        }
        if (p.category) {
          xml += `      <g:google_product_category>Sporting Goods</g:google_product_category>\n`;
          xml += `      <g:product_type>${escapeXml(p.category)}</g:product_type>\n`;
        }
        xml += `    </item>\n`;
      });

      xml += `  </channel>\n`;
      xml += `</rss>\n`;

      cacheService.set(cacheKey, xml, 21600).catch(() => {});
      res.header('Content-Type', 'application/xml; charset=utf-8');
      res.header('Cache-Control', 'public, max-age=3600'); // 1 hour HTTP cache
      res.send(xml);
    });
  });
};

export const getFacebookCsvFeed = async (_req: Request, res: Response) => {
  const cacheKey = 'feed:facebook_csv';
  const cachedCsv = await cacheService.get<string>(cacheKey);
  if (cachedCsv) {
    res.header('Content-Type', 'text/csv; charset=utf-8');
    res.header('Content-Disposition', 'inline; filename="facebook-catalog-feed.csv"');
    res.header('Cache-Control', 'public, max-age=3600');
    return res.send(cachedCsv);
  }

  const escapeCsv = (str: any): string => {
    if (str === null || str === undefined) return '""';
    const clean = String(str).replace(/"/g, '""').replace(/[\r\n]+/g, ' ');
    return `"${clean}"`;
  };

  const productQuery = `
    SELECT id, name, slug, sku, brand, category, price, original_price, image, description, stock, in_stock, published 
    FROM products 
    WHERE published = 1 
    ORDER BY id DESC
  `;

  db.all(productQuery, [], (err, rows: any[]) => {
    if (err) {
      console.error('Error generating CSV feed:', err);
      return res.status(500).send('Database error');
    }

    db.all(`SELECT product_id, image_url FROM product_gallery`, [], (_gErr, galleryRows: any[]) => {
      const galleryMap: Record<string, string[]> = {};
      (galleryRows || []).forEach(r => {
        if (!galleryMap[r.product_id]) galleryMap[r.product_id] = [];
        if (r.image_url) galleryMap[r.product_id].push(r.image_url);
      });

      const domain = process.env.STORE_URL || 'https://gazisportsonline.com';
      const storeName = process.env.STORE_NAME || 'Gazi Sports';

      const headers = [
        'id', 'title', 'description', 'availability', 'condition',
        'price', 'sale_price', 'link', 'image_link', 'additional_image_link', 'brand',
        'google_product_category', 'product_type'
      ];

      let csv = headers.join(',') + '\n';

      (rows || []).forEach((p: any) => {
        const rawDesc = p.description || `${p.name} - Premium sports item from ${storeName}.`;
        const cleanDesc = rawDesc.replace(/<[^>]*>/g, '').trim().substring(0, 5000);

        let imageLink = p.image || '';
        if (imageLink && !imageLink.startsWith('http')) {
          imageLink = `${domain}${imageLink.startsWith('/') ? '' : '/'}${imageLink}`;
        }

        const galleryList: string[] = (galleryMap[p.id] || [])
          .map(u => {
            let full = u.trim();
            if (full && !full.startsWith('http')) {
              full = `${domain}${full.startsWith('/') ? '' : '/'}${full}`;
            }
            return full;
          })
          .filter(u => u && u !== imageLink);

        const inStock = p.in_stock === 1 || (p.stock !== undefined ? Number(p.stock) > 0 : true);
        const availability = inStock ? 'in stock' : 'out of stock';

        const currentPrice = Number(p.price) || 0;
        const origPrice = Number(p.original_price) || 0;
        const hasDiscount = origPrice > currentPrice && currentPrice > 0;

        const basePrice = hasDiscount ? `${origPrice} BDT` : `${currentPrice} BDT`;
        const salePrice = hasDiscount ? `${currentPrice} BDT` : '';

        const productLink = p.slug 
          ? `${domain}/product/${encodeURIComponent(p.slug)}` 
          : `${domain}/product/${p.id}`;

        const row = [
          escapeCsv(p.id),
          escapeCsv(p.name),
          escapeCsv(cleanDesc),
          escapeCsv(availability),
          escapeCsv('new'),
          escapeCsv(basePrice),
          escapeCsv(salePrice),
          escapeCsv(productLink),
          escapeCsv(imageLink),
          escapeCsv(galleryList.slice(0, 5).join(',')),
          escapeCsv(p.brand || storeName),
          escapeCsv('Sporting Goods'),
          escapeCsv(p.category || 'Sports')
        ];

        csv += row.join(',') + '\n';
      });

      cacheService.set(cacheKey, csv, 21600).catch(() => {});
      res.header('Content-Type', 'text/csv; charset=utf-8');
      res.header('Content-Disposition', 'inline; filename="facebook-catalog-feed.csv"');
      res.header('Cache-Control', 'public, max-age=3600');
      res.send(csv);
    });
  });
};
