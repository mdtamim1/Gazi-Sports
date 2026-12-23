import crypto from 'crypto';
import path from 'path';
import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';

let cachedClient: S3Client | null = null;
let cachedCredSig = '';

const getConfig = () => ({
  accountId: (process.env.R2_ACCOUNT_ID || '').trim(),
  accessKeyId: (process.env.R2_ACCESS_KEY_ID || '').trim(),
  secretAccessKey: (process.env.R2_SECRET_ACCESS_KEY || '').trim(),
  bucket: (process.env.R2_BUCKET || '').trim(),
  publicUrl: (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, ''),
});

export const isR2Configured = (): boolean => {
  const cfg = getConfig();
  return Boolean(cfg.accountId && cfg.accessKeyId && cfg.secretAccessKey && cfg.bucket && cfg.publicUrl);
};

export const getR2PublicUrl = (): string => getConfig().publicUrl;

export const getR2Client = (): S3Client | null => {
  const cfg = getConfig();
  if (!cfg.accountId || !cfg.accessKeyId || !cfg.secretAccessKey || !cfg.bucket) {
    return null;
  }
  const sig = `${cfg.accountId}:${cfg.accessKeyId}:${cfg.secretAccessKey}`;
  if (!cachedClient || cachedCredSig !== sig) {
    cachedClient = new S3Client({
      region: 'auto',
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
    cachedCredSig = sig;
  }
  return cachedClient;
};

export const getContentTypeFromPath = (fileOrKey: string): string => {
  const ext = path.extname(fileOrKey.split('?')[0]).toLowerCase();
  const map: Record<string, string> = {
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.avif': 'image/avif',
    '.ico': 'image/x-icon',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
  };
  return map[ext] || 'application/octet-stream';
};

/**
 * Upload a Buffer directly to Cloudflare R2 and return its public CDN URL.
 */
export const uploadBufferToR2 = async (
  objectKey: string,
  buffer: Buffer,
  contentType?: string,
  cacheControl = 'public, max-age=31536000, immutable'
): Promise<string> => {
  const client = getR2Client();
  const cfg = getConfig();
  if (!client || !cfg.publicUrl) {
    throw new Error('Cloudflare R2 is not configured');
  }

  const cleanKey = objectKey.replace(/^\/+/, '');
  await client.send(
    new PutObjectCommand({
      Bucket: cfg.bucket,
      Key: cleanKey,
      Body: buffer,
      ContentType: contentType || getContentTypeFromPath(cleanKey),
      CacheControl: cacheControl,
    })
  );

  return `${cfg.publicUrl}/${cleanKey}`;
};

/**
 * Check if an object key already exists in R2.
 */
export const existsInR2 = async (objectKey: string): Promise<boolean> => {
  const client = getR2Client();
  const cfg = getConfig();
  if (!client) return false;
  try {
    await client.send(new HeadObjectCommand({ Bucket: cfg.bucket, Key: objectKey.replace(/^\/+/, '') }));
    return true;
  } catch {
    return false;
  }
};

/**
 * Delete an object from R2 when given its full public URL or object key.
 */
export const deleteFromR2 = async (urlOrKey: string): Promise<boolean> => {
  const client = getR2Client();
  const cfg = getConfig();
  if (!client || !urlOrKey) return false;

  let key = urlOrKey.trim();
  if (cfg.publicUrl && key.startsWith(`${cfg.publicUrl}/`)) {
    key = key.slice(cfg.publicUrl.length + 1);
  } else if (key.startsWith('http://') || key.startsWith('https://')) {
    return false;
  }
  key = key.replace(/^\/+/, '');
  if (!key) return false;

  try {
    await client.send(new DeleteObjectCommand({ Bucket: cfg.bucket, Key: key }));
    return true;
  } catch (err) {
    console.error('Failed to delete R2 object:', key, err);
    return false;
  }
};

/**
 * Compress (when sharp is available) and upload a base64 data:image/* string to R2.
 */
export const uploadDataUriImageToR2 = async (
  dataUri: string,
  keyPrefix = 'uploads/storefront',
  maxWidth = 1600
): Promise<string> => {
  if (!dataUri || !dataUri.startsWith('data:image/') || !isR2Configured()) return dataUri;
  const matches = dataUri.match(/^data:image\/([A-Za-z0-9\-+]+);base64,(.+)$/);
  if (!matches || matches.length !== 3) return dataUri;

  const rawType = matches[1].toLowerCase();
  const rawBuffer = Buffer.from(matches[2], 'base64');
  const hash = crypto.createHash('sha1').update(rawBuffer).digest('hex').slice(0, 12);

  // Preserve SVGs directly as vector SVG without rasterizing
  if (rawType.includes('svg')) {
    const key = `${keyPrefix.replace(/^\/+|\/+$/g, '')}/${hash}.svg`;
    return uploadBufferToR2(key, rawBuffer, 'image/svg+xml');
  }

  try {
    const sharpMod = await import('sharp');
    const sharp = (sharpMod as any).default || sharpMod;
    const webpBuf = await sharp(rawBuffer)
      .resize(maxWidth, maxWidth, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();
    const key = `${keyPrefix.replace(/^\/+|\/+$/g, '')}/${hash}.webp`;
    return uploadBufferToR2(key, webpBuf, 'image/webp');
  } catch {
    const ext = rawType === 'jpeg' ? 'jpg' : rawType.split('+')[0];
    const key = `${keyPrefix.replace(/^\/+|\/+$/g, '')}/${hash}.${ext}`;
    return uploadBufferToR2(key, rawBuffer, getContentTypeFromPath(key));
  }
};

/**
 * Recursively convert any embedded data:image/* base64 strings in JSON objects to R2 URLs.
 */
export const offloadBase64ImagesInObject = async (
  node: any,
  keyPrefix = 'uploads/storefront'
): Promise<any> => {
  if (!isR2Configured() || node === null || node === undefined) return node;
  if (typeof node === 'string') {
    if (node.startsWith('data:image/')) {
      try {
        return await uploadDataUriImageToR2(node, keyPrefix);
      } catch (err) {
        console.error('Failed to offload base64 image to R2:', err);
        return node;
      }
    }
    return node;
  }
  if (Array.isArray(node)) {
    return Promise.all(node.map((item) => offloadBase64ImagesInObject(item, keyPrefix)));
  }
  if (typeof node === 'object') {
    const entries = await Promise.all(
      Object.entries(node).map(async ([k, v]) => [k, await offloadBase64ImagesInObject(v, keyPrefix)])
    );
    return Object.fromEntries(entries);
  }
  return node;
};
