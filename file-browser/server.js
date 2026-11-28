import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { spawn, spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import multer from 'multer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let fileConfig = {};
try {
  const configPath = path.resolve(__dirname, 'config.js');
  if (fs.existsSync(configPath)) {
    const mod = await import(pathToFileURL(configPath).href);
    if (mod && mod.default && typeof mod.default === 'object') {
      fileConfig = mod.default;
    }
  }
} catch (err) {
  console.warn('[File Server] Failed to load config.js, using defaults:', err.message);
}

const PORT = Number(process.env.PORT) || Number(fileConfig.port) || 3000;
const MAX_UPLOAD_MB = Math.max(
  1,
  Number(process.env.MAX_UPLOAD_MB) || Number(fileConfig.maxUploadMb) || 2048
);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const DEFAULT_DIR =
  typeof fileConfig.defaultDir === 'string' ? fileConfig.defaultDir.trim() : '';
const DEFAULT_BOOKMARKS = Array.isArray(fileConfig.defaultBookmarks)
  ? fileConfig.defaultBookmarks
      .filter((b) => b && typeof b.path === 'string' && b.path.trim() !== '')
      .map((b) => ({
        name: typeof b.name === 'string' ? b.name.trim() : '',
        path: b.path.trim(),
      }))
  : [];

const PREVIEWABLE_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.ico',
  '.mp4', '.mov', '.mkv', '.webm', '.m4v', '.avi',
  '.mp3', '.wav', '.aac', '.flac', '.ogg', '.m4a',
  '.txt', '.log', '.json', '.srt', '.vtt',
]);

const VIDEO_THUMB_EXTS = new Set([
  '.mp4', '.mov', '.mkv', '.webm', '.m4v', '.avi', '.flv', '.ts', '.wmv',
]);

const IMAGE_THUMB_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tiff', '.tif', '.jfif', '.avif',
]);

function isExecutableFfmpeg(binPath) {
  if (!binPath || typeof binPath !== 'string') return false;
  try {
    const res = spawnSync(binPath, ['-version'], {
      timeout: 3000,
      windowsHide: true,
      stdio: 'ignore',
    });
    return !res.error && res.status === 0;
  } catch (_) {
    return false;
  }
}

function detectFfmpegBinary() {
  const candidates = [];
  if (typeof fileConfig.ffmpegPath === 'string' && fileConfig.ffmpegPath.trim()) {
    candidates.push(fileConfig.ffmpegPath.trim());
  }
  const localBin = path.resolve(__dirname, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  if (fs.existsSync(localBin)) {
    candidates.push(localBin);
  }
  if (typeof process.env.FFMPEG_PATH === 'string' && process.env.FFMPEG_PATH.trim()) {
    candidates.push(process.env.FFMPEG_PATH.trim());
  }
  candidates.push('ffmpeg');

  for (const candidate of candidates) {
    if (isExecutableFfmpeg(candidate)) {
      return candidate;
    }
  }
  return null;
}

const FFMPEG_BIN = detectFfmpegBinary();

// Server-side in-memory dual LRU caches (160px icons + 720p OBS previews) + in-flight deduplication + 2-slot queue
const THUMB_CACHE_MAX_ITEMS = 300;
const THUMB_CACHE_MAX_BYTES = 5 * 1024 * 1024;
const PREVIEW_CACHE_MAX_ITEMS = 60;
const PREVIEW_CACHE_MAX_BYTES = 15 * 1024 * 1024;
const RTSP_THUMB_TTL_MS = 30 * 1000;
const FFMPEG_MAX_CONCURRENT = 2;
const FFMPEG_MAX_QUEUE = 30;
const FFMPEG_MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

function createThumbLruCache(maxItems, maxBytes) {
  const map = new Map(); // key -> { buffer, createdAt, expiresAt }
  let totalBytes = 0;
  return {
    get(key) {
      const entry = map.get(key);
      if (!entry) return null;
      if (entry.expiresAt && Date.now() > entry.expiresAt) {
        map.delete(key);
        totalBytes = Math.max(0, totalBytes - entry.buffer.length);
        return null;
      }
      map.delete(key);
      map.set(key, entry);
      return entry.buffer;
    },
    set(key, buffer, ttlMs = 0) {
      if (!buffer || !buffer.length || buffer.length > FFMPEG_MAX_OUTPUT_BYTES) return;
      const existing = map.get(key);
      if (existing) {
        map.delete(key);
        totalBytes = Math.max(0, totalBytes - existing.buffer.length);
      }
      map.set(key, {
        buffer,
        createdAt: Date.now(),
        expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
      });
      totalBytes += buffer.length;

      while (map.size > maxItems || totalBytes > maxBytes) {
        const oldestKey = map.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = map.get(oldestKey);
        map.delete(oldestKey);
        if (oldest) totalBytes = Math.max(0, totalBytes - oldest.buffer.length);
      }
    },
  };
}

const thumbCache = createThumbLruCache(THUMB_CACHE_MAX_ITEMS, THUMB_CACHE_MAX_BYTES);
const previewCache = createThumbLruCache(PREVIEW_CACHE_MAX_ITEMS, PREVIEW_CACHE_MAX_BYTES);
const pendingThumbJobs = new Map(); // key -> { promise, controller, waiters }
const ffmpegQueue = [];
let ffmpegActiveCount = 0;

function makeThumbError(message, code) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function runFfmpegQueued(taskFn, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      return reject(makeThumbError('Thumbnail request aborted', 'ABORTED'));
    }

    let queueItem = null;
    const onAbortWhileQueued = () => {
      if (!queueItem) return;
      const idx = ffmpegQueue.indexOf(queueItem);
      if (idx !== -1) {
        ffmpegQueue.splice(idx, 1);
      }
      queueItem = null;
      reject(makeThumbError('Thumbnail request aborted', 'ABORTED'));
    };

    const startNext = () => {
      if (signal) signal.removeEventListener('abort', onAbortWhileQueued);
      queueItem = null;
      if (signal?.aborted) {
        reject(makeThumbError('Thumbnail request aborted', 'ABORTED'));
        if (ffmpegQueue.length > 0 && ffmpegActiveCount < FFMPEG_MAX_CONCURRENT) {
          const next = ffmpegQueue.shift();
          next();
        }
        return;
      }
      ffmpegActiveCount++;
      Promise.resolve()
        .then(() => taskFn(signal))
        .then(resolve, reject)
        .finally(() => {
          ffmpegActiveCount = Math.max(0, ffmpegActiveCount - 1);
          if (ffmpegQueue.length > 0) {
            const next = ffmpegQueue.shift();
            next();
          }
        });
    };

    if (ffmpegActiveCount < FFMPEG_MAX_CONCURRENT) {
      startNext();
    } else {
      if (ffmpegQueue.length >= FFMPEG_MAX_QUEUE) {
        return reject(makeThumbError('Thumbnail queue is busy', 'EQUEUEFULL'));
      }
      queueItem = startNext;
      ffmpegQueue.push(queueItem);
      if (signal) {
        signal.addEventListener('abort', onAbortWhileQueued, { once: true });
      }
    }
  });
}

function runFfmpegFrameCapture(args, timeoutMs, signal, inputBuffer = null) {
  return new Promise((resolve, reject) => {
    if (!FFMPEG_BIN) return reject(makeThumbError('FFmpeg is not available on this server', 'ENOFFMPEG'));
    if (signal?.aborted) return reject(makeThumbError('Thumbnail request aborted', 'ABORTED'));

    const proc = spawn(FFMPEG_BIN, args, {
      shell: false,
      windowsHide: true,
      stdio: [inputBuffer ? 'pipe' : 'ignore', 'pipe', 'ignore'],
    });
    if (inputBuffer && proc.stdin) {
      proc.stdin.on('error', () => {});
      proc.stdin.end(inputBuffer);
    }
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const onAbort = () => {
      try { proc.kill('SIGKILL'); } catch (_) {}
      finish(makeThumbError('Thumbnail request aborted', 'ABORTED'));
    };

    const finish = (err, buf) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve(buf);
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch (_) {}
      finish(makeThumbError('Thumbnail capture timed out', 'ETIMEDOUT'));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > FFMPEG_MAX_OUTPUT_BYTES) {
        try { proc.kill('SIGKILL'); } catch (_) {}
        finish(makeThumbError('Thumbnail output exceeded limit', 'ELIMIT'));
        return;
      }
      chunks.push(chunk);
    });

    proc.on('error', () => {
      finish(makeThumbError('Failed to start FFmpeg', 'ESPAWN'));
    });

    proc.on('close', (code) => {
      const buf = Buffer.concat(chunks);
      if (code === 0 && buf.length > 0) {
        finish(null, buf);
      } else {
        finish(makeThumbError('FFmpeg did not produce a frame', 'ENOFRAME'));
      }
    });
  });
}

function normalizeThumbWidth(rawWidth) {
  const n = Number(rawWidth);
  if (!Number.isFinite(n) || n <= 0) return 160;
  return Math.max(48, Math.min(480, Math.round(n)));
}

function isValidRtspUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\r\n\x00]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'rtsp:' || parsed.protocol === 'rtsps:';
  } catch (_) {
    return false;
  }
}

function createRequestAbortSignal(req, res) {
  const ac = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      ac.abort();
    }
  };
  req.on('aborted', onClose);
  res.on('close', onClose);
  return {
    signal: ac.signal,
    cleanup: () => {
      req.off('aborted', onClose);
      res.off('close', onClose);
    },
  };
}

function getOrGenerateThumbnail(cacheKey, ttlMs, generatorFn, reqSignal, cacheStore = thumbCache) {
  const cached = cacheStore.get(cacheKey);
  if (cached) return Promise.resolve(cached);
  if (reqSignal?.aborted) {
    return Promise.reject(makeThumbError('Thumbnail request aborted', 'ABORTED'));
  }

  let entry = pendingThumbJobs.get(cacheKey);
  if (!entry) {
    const controller = new AbortController();
    const promise = runFfmpegQueued((sig) => generatorFn(sig), controller.signal)
      .then((buf) => {
        cacheStore.set(cacheKey, buf, ttlMs);
        return buf;
      })
      .finally(() => {
        pendingThumbJobs.delete(cacheKey);
      });
    entry = { promise, controller, waiters: 0 };
    pendingThumbJobs.set(cacheKey, entry);
  }

  entry.waiters++;
  return new Promise((resolve, reject) => {
    let done = false;
    const onReqAbort = () => {
      if (done) return;
      done = true;
      entry.waiters = Math.max(0, entry.waiters - 1);
      if (entry.waiters === 0) {
        entry.controller.abort();
      }
      reject(makeThumbError('Thumbnail request aborted', 'ABORTED'));
    };

    if (reqSignal) {
      if (reqSignal.aborted) return onReqAbort();
      reqSignal.addEventListener('abort', onReqAbort, { once: true });
    }

    entry.promise.then(
      (buf) => {
        if (done) return;
        done = true;
        if (reqSignal) reqSignal.removeEventListener('abort', onReqAbort);
        resolve(buf);
      },
      (err) => {
        if (done) return;
        done = true;
        if (reqSignal) reqSignal.removeEventListener('abort', onReqAbort);
        reject(err);
      }
    );
  });
}

function buildThumbScaleFilter(width, isPreview) {
  if (isPreview) {
    return "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,format=yuvj420p";
  }
  return `scale=${width}:-2:force_original_aspect_ratio=decrease,format=yuvj420p`;
}

async function downscaleJpegBuffer(jpegBuf, width, signal) {
  const scaleFilter = buildThumbScaleFilter(width, false);
  const args = [
    '-hide_banner', '-loglevel', 'error',
    '-i', 'pipe:0',
    '-frames:v', '1', '-vf', scaleFilter,
    '-q:v', '5', '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
  ];
  return await runFfmpegFrameCapture(args, 2000, signal, jpegBuf);
}

async function generateFileVideoThumbnail(resolvedPath, width, signal, isPreview = false) {
  const scaleFilter = buildThumbScaleFilter(width, isPreview);
  const qv = isPreview ? '4' : '5';
  const seekArgs = [
    '-hide_banner', '-loglevel', 'error',
    '-ss', '1', '-i', resolvedPath,
    '-frames:v', '1', '-vf', scaleFilter,
    '-q:v', qv, '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
  ];
  try {
    return await runFfmpegFrameCapture(seekArgs, 2500, signal);
  } catch (err) {
    // Only retry from 0s if -ss 1 exited quickly (e.g. <1s clip); skip retry on timeout/abort
    if (err?.code === 'ETIMEDOUT' || err?.code === 'ABORTED' || signal?.aborted) {
      throw err;
    }
    const startArgs = [
      '-hide_banner', '-loglevel', 'error',
      '-i', resolvedPath,
      '-frames:v', '1', '-vf', scaleFilter,
      '-q:v', qv, '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
    ];
    return await runFfmpegFrameCapture(startArgs, 2500, signal);
  }
}

async function generateFileImageThumbnail(resolvedPath, width, signal, isPreview = false) {
  const scaleFilter = buildThumbScaleFilter(width, isPreview);
  const qv = isPreview ? '4' : '5';
  const args = [
    '-hide_banner', '-loglevel', 'error',
    '-i', resolvedPath,
    '-frames:v', '1', '-vf', scaleFilter,
    '-q:v', qv, '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
  ];
  return await runFfmpegFrameCapture(args, 2500, signal);
}

async function generateRtspThumbnail(rtspUrl, width, signal, isPreview = false) {
  const scaleFilter = buildThumbScaleFilter(width, isPreview);
  const qv = isPreview ? '4' : '5';
  const buildArgs = (transport) => [
    '-hide_banner', '-loglevel', 'error',
    '-rtsp_transport', transport,
    '-i', rtspUrl,
    '-frames:v', '1', '-vf', scaleFilter,
    '-q:v', qv, '-f', 'image2pipe', '-vcodec', 'mjpeg', 'pipe:1',
  ];
  try {
    return await runFfmpegFrameCapture(buildArgs('tcp'), 4000, signal);
  } catch (err) {
    if (err?.code === 'ABORTED' || signal?.aborted) {
      throw err;
    }
    return await runFfmpegFrameCapture(buildArgs('udp'), 4000, signal);
  }
}

async function resolveDualOrSingleFrame({
  isPreview,
  isDual,
  thumbKey,
  previewKey,
  ttlMs,
  width,
  generateThumbFn,
  generatePreviewFn,
  signal,
}) {
  if (isPreview) {
    return await getOrGenerateThumbnail(previewKey, ttlMs, generatePreviewFn, signal, previewCache);
  }
  const cachedThumb = thumbCache.get(thumbKey);
  if (cachedThumb) return cachedThumb;

  if (isDual) {
    // Decode once at 720p into previewCache (shared across clients), then downscale in RAM to icon size
    const previewBuf = await getOrGenerateThumbnail(previewKey, ttlMs, generatePreviewFn, signal, previewCache);
    if (signal?.aborted) throw makeThumbError('Thumbnail request aborted', 'ABORTED');
    return await getOrGenerateThumbnail(
      thumbKey,
      ttlMs,
      (sig) => downscaleJpegBuffer(previewBuf, width, sig),
      signal,
      thumbCache
    );
  }

  return await getOrGenerateThumbnail(thumbKey, ttlMs, generateThumbFn, signal, thumbCache);
}

function getConfiguredPassword() {
  if (process.env.FILE_SERVER_PASSWORD) return process.env.FILE_SERVER_PASSWORD;
  if (process.env.OBS_PASSWORD) return process.env.OBS_PASSWORD;
  return typeof fileConfig.password === 'string' ? fileConfig.password : '';
}

function getConfiguredDeletePassword() {
  if (process.env.DELETE_PASSWORD !== undefined) return process.env.DELETE_PASSWORD;
  return typeof fileConfig.deletePassword === 'string' ? fileConfig.deletePassword : '';
}

function extractRequestPassword(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  if (typeof req.query?.password === 'string' && req.query.password.length > 0) {
    return req.query.password;
  }
  return '';
}

function isPasswordValid(provided, configured) {
  if (!configured) return true;
  if (!provided) return false;
  const a = crypto.createHash('sha256').update(String(provided)).digest();
  const b = crypto.createHash('sha256').update(String(configured)).digest();
  return crypto.timingSafeEqual(a, b);
}

function isDeletePasswordValid(provided, configured) {
  if (typeof provided !== 'string') return false;
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(String(configured)).digest();
  return crypto.timingSafeEqual(a, b);
}

function requireAuth(req, res, next) {
  const configured = getConfiguredPassword();
  if (!configured) return next();
  const provided = extractRequestPassword(req);
  if (!isPasswordValid(provided, configured)) {
    return res.status(401).json({ error: 'Unauthorized: invalid or missing file server password' });
  }
  next();
}

function requireDeleteAuth(req, res, next) {
  if (req.headers['x-delete-unlocked'] !== 'true') {
    return res.status(403).json({ error: 'Delete lock is enabled. Unlock delete mode first.' });
  }
  const provided = typeof req.headers['x-delete-password'] === 'string' ? req.headers['x-delete-password'] : '';
  if (!isDeletePasswordValid(provided, getConfiguredDeletePassword())) {
    return res.status(403).json({ error: 'Invalid delete password.' });
  }
  next();
}

function isPathInside(targetPath, baseDir) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedBase = path.resolve(baseDir);
  const rel = path.relative(resolvedBase, resolvedTarget);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function resolveExistingDirectory(rawDir) {
  const trimmed = rawDir ? String(rawDir).trim() : '';
  if (!trimmed || trimmed === '__DRIVES__') {
    return null;
  }
  let candidate = trimmed === '__PROJECT__' || trimmed === '__ROOT__' ? __dirname : trimmed;
  if (process.platform === 'win32' && /^[a-zA-Z]:$/.test(candidate)) {
    candidate = `${candidate}\\`;
  }
  try {
    const resolved = path.resolve(candidate);
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
      return resolved;
    }
  } catch (_) {}
  return null;
}

function resolveUniqueFilename(destDir, originalName) {
  let safeName = path.basename(originalName || 'upload.bin').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  if (!safeName || safeName === '.' || safeName === '..') {
    safeName = 'upload.bin';
  }
  const ext = path.extname(safeName);
  const stem = ext ? safeName.slice(0, safeName.length - ext.length) : safeName;
  let candidate = safeName;
  let idx = 1;
  while (fs.existsSync(path.join(destDir, candidate))) {
    candidate = `${stem} (${idx})${ext}`;
    idx++;
  }
  return candidate;
}

function validateDeletableTarget(targetPath) {
  if (path.dirname(targetPath) === targetPath) {
    return { status: 400, error: 'Cannot delete a filesystem root or drive.' };
  }
  if (!fs.existsSync(targetPath)) {
    return { status: 404, error: 'File or folder not found' };
  }
  const st = fs.lstatSync(targetPath);
  if (st.isDirectory()) {
    const children = fs.readdirSync(targetPath);
    if (children.length > 0) {
      return { status: 400, error: 'Folder is not empty. Delete its contents first.' };
    }
  }
  return { ok: true, isDirectory: st.isDirectory() };
}

function deleteValidatedTarget(targetPath, isDirectory) {
  if (isDirectory) {
    fs.rmdirSync(targetPath);
  } else {
    fs.unlinkSync(targetPath);
  }
}

function getWindowsDrives() {
  const drives = [];
  for (let code = 65; code <= 90; code++) {
    const driveRoot = `${String.fromCharCode(code)}:\\`;
    try {
      const st = fs.statSync(driveRoot);
      if (st.isDirectory()) {
        drives.push({
          name: driveRoot,
          path: driveRoot,
          isDirectory: true,
          isDrive: true,
          size: 0,
          ext: '',
        });
      }
    } catch (_) {}
  }
  return drives;
}

async function copyRecursiveAsync(src, dest) {
  const st = await fs.promises.stat(src);
  if (st.isDirectory()) {
    if (isPathInside(dest, src) || path.resolve(src) === path.resolve(dest)) {
      throw new Error('Cannot copy a folder into itself');
    }
    if (typeof fs.promises.cp === 'function') {
      await fs.promises.cp(src, dest, { recursive: true, force: true });
      return;
    }
    await fs.promises.mkdir(dest, { recursive: true });
    const children = await fs.promises.readdir(src);
    for (const entry of children) {
      await copyRecursiveAsync(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    await fs.promises.copyFile(src, dest);
  }
}

async function moveEntryAsync(src, dest) {
  try {
    await fs.promises.rename(src, dest);
  } catch (err) {
    if (err.code === 'EXDEV') {
      await copyRecursiveAsync(src, dest);
      await fs.promises.rm(src, { recursive: true, force: true });
    } else {
      throw err;
    }
  }
}

async function countVisibleDirEntriesAsync(dirPath) {
  let count = 0;
  let dir = null;
  try {
    dir = await fs.promises.opendir(dirPath);
    for await (const dirent of dir) {
      if (!dirent.name.startsWith('.')) count++;
    }
    return count;
  } catch (_) {
    return null;
  }
}

// Multer disk storage streams uploads directly to the requested target directory
const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const resolved = resolveExistingDirectory(req.query?.dir);
    if (!resolved) {
      const err = new Error('Target directory is required and must be an existing folder');
      err.statusCode = 400;
      return cb(err);
    }
    req.uploadTargetDir = resolved;
    cb(null, resolved);
  },
  filename: (req, file, cb) => {
    const destDir = req.uploadTargetDir || resolveExistingDirectory(req.query?.dir);
    if (!destDir) {
      const err = new Error('Target directory is required and must be an existing folder');
      err.statusCode = 400;
      return cb(err);
    }
    cb(null, resolveUniqueFilename(destDir, file.originalname));
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const app = express();
app.disable('x-powered-by');

const server = http.createServer(app);
// Disable request timeout so large (>100 MB) Wi-Fi uploads do not drop at Node's 5m default
server.requestTimeout = 0;
server.headersTimeout = 60000;
server.keepAliveTimeout = 65000;

app.use(express.json({ limit: '1mb' }));

// CORS for LAN / IIS cross-origin dashboard calls
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header(
    'Access-Control-Allow-Headers',
    'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Delete-Unlocked, X-Delete-Password'
  );
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Serve standalone UI entry only (never expose server.js / config.js over HTTP)
app.get(['/', '/index.html'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.resolve(__dirname, 'index.html'));
});

/**
 * Health & Auth Check API
 */
app.get('/api/status', (req, res) => {
  const configuredPass = getConfiguredPassword();
  const reqPass = extractRequestPassword(req);
  const authValid = isPasswordValid(reqPass, configuredPass);

  res.json({
    service: 'OBS Host File Browser',
    status: 'online',
    platform: process.platform,
    port: PORT,
    maxUploadBytes: MAX_UPLOAD_BYTES,
    maxUploadMb: MAX_UPLOAD_MB,
    ffmpegAvailable: Boolean(FFMPEG_BIN),
    authRequired: Boolean(configuredPass),
    authValid,
    ...(authValid
      ? {
          defaultDir: DEFAULT_DIR,
          defaultBookmarks: DEFAULT_BOOKMARKS,
        }
      : {}),
    time: new Date().toISOString(),
  });
});

/**
 * Dedicated Login Verification API
 */
app.post('/api/auth/login', (req, res) => {
  const configuredPass = getConfiguredPassword();
  const provided = typeof req.body?.password === 'string' ? req.body.password : extractRequestPassword(req);
  if (!isPasswordValid(provided, configuredPass)) {
    return res.status(401).json({ success: false, error: 'Invalid password' });
  }
  res.json({
    success: true,
    ffmpegAvailable: Boolean(FFMPEG_BIN),
    authRequired: Boolean(configuredPass),
    authValid: true,
    defaultDir: DEFAULT_DIR,
    defaultBookmarks: DEFAULT_BOOKMARKS,
  });
});

/**
 * Delete Mode Password Verification API
 */
app.post('/api/auth/verify-delete', requireAuth, (req, res) => {
  const provided = typeof req.body?.password === 'string' ? req.body.password : null;
  if (provided === null || !isDeletePasswordValid(provided, getConfiguredDeletePassword())) {
    return res.status(403).json({ success: false, error: 'Invalid delete password' });
  }
  res.json({ success: true });
});

/**
 * Direct File Upload API
 * Streams multipart/form-data ('media') directly to the specified target directory (?dir=...)
 */
app.post('/api/upload', requireAuth, (req, res) => {
  const destDir = resolveExistingDirectory(req.query?.dir);
  if (!destDir) {
    return res.status(400).json({ error: 'Target directory is required and must be an existing folder' });
  }
  req.uploadTargetDir = destDir;
  let aborted = false;
  const cleanupPartial = () => {
    if (req.file?.path) {
      fs.unlink(req.file.path, () => {});
    }
  };

  req.on('aborted', () => {
    aborted = true;
    cleanupPartial();
  });

  res.on('close', () => {
    if (!res.writableFinished) {
      aborted = true;
      cleanupPartial();
    }
  });

  upload.single('media')(req, res, (err) => {
    if (aborted) return;

    if (err) {
      cleanupPartial();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: `File exceeds server limit of ${MAX_UPLOAD_MB} MB`,
            code: err.code,
          });
        }
        return res.status(400).json({ error: err.message, code: err.code });
      }
      if (err.statusCode === 400) {
        return res.status(400).json({ error: err.message });
      }
      if (err.code === 'ENOSPC') {
        return res.status(507).json({ error: 'Insufficient disk space on OBS host' });
      }
      return res.status(500).json({ error: 'Upload failed', details: err.message });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No media file provided' });
    }

    const absolutePath = path.resolve(req.file.path);

    console.log(`[Upload] Saved (${req.file.size} bytes): ${absolutePath}`);

    res.json({
      success: true,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      mimetype: req.file.mimetype,
      path: absolutePath,
    });
  });
});

/**
 * Delete File or Empty Folder from Filesystem Browser (requires unlock header & delete password)
 */
app.delete('/api/fs/file', requireAuth, requireDeleteAuth, (req, res) => {
  const rawPath = req.query.path ? String(req.query.path) : '';
  if (!rawPath) {
    return res.status(400).json({ error: 'Missing file path' });
  }

  const targetPath = path.resolve(rawPath);

  try {
    const check = validateDeletableTarget(targetPath);
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }
    deleteValidatedTarget(targetPath, check.isDirectory);
    console.log(`[Delete] Removed ${check.isDirectory ? 'empty folder' : 'file'}: ${targetPath}`);
    res.json({ success: true, path: targetPath });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete item', details: err.message });
  }
});

/**
 * Low-Memory Streaming Media Preview API
 * Uses res.sendFile() with Accept-Ranges (206 Partial Content) so large videos stream with minimal RAM.
 */
app.get('/api/fs/preview', requireAuth, (req, res) => {
  const rawPath = req.query.path ? String(req.query.path) : '';
  if (!rawPath) {
    return res.status(400).json({ error: 'Missing file path' });
  }

  const resolvedPath = path.resolve(rawPath);
  const ext = path.extname(resolvedPath).toLowerCase();
  if (!PREVIEWABLE_EXTS.has(ext)) {
    return res.status(415).json({ error: 'Preview is not supported for this file type' });
  }

  try {
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'File not found' });
    }
    const st = fs.statSync(resolvedPath);
    if (!st.isFile()) {
      return res.status(400).json({ error: 'Target is not a file' });
    }

    res.sendFile(resolvedPath, {
      dotfiles: 'allow',
      headers: {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to preview file', details: err.message });
  }
});

/**
 * Local Video Thumbnail API (FFmpeg-powered with server LRU cache & HTTP caching)
 */
app.get('/api/fs/thumbnail', requireAuth, async (req, res) => {
  if (!FFMPEG_BIN) {
    return res.status(503).json({ error: 'FFmpeg is not available on this server' });
  }
  const rawPath = req.query.path ? String(req.query.path) : '';
  if (!rawPath) {
    return res.status(400).json({ error: 'Missing file path' });
  }
  const resolvedPath = path.resolve(rawPath);
  const ext = path.extname(resolvedPath).toLowerCase();
  const isVideo = VIDEO_THUMB_EXTS.has(ext);
  const isImage = IMAGE_THUMB_EXTS.has(ext);
  if (!isVideo && !isImage) {
    return res.status(415).json({ error: 'Thumbnail is not supported for this file type' });
  }
  const abortCtx = createRequestAbortSignal(req, res);
  try {
    let st;
    try {
      st = await fs.promises.stat(resolvedPath);
    } catch (_) {
      return res.status(404).json({ error: 'File not found' });
    }
    if (!st.isFile()) {
      return res.status(400).json({ error: 'Target is not a file' });
    }
    const width = normalizeThumbWidth(req.query.w || req.query.width);
    const isPreview = String(req.query.mode || '').toLowerCase() === 'preview';
    const isDual = !isPreview && (req.query.dual === '1' || req.query.dual === 'true');
    const fileSig = `${resolvedPath}|${st.size}|${Math.floor(st.mtimeMs)}`;
    const thumbKey = `file:${fileSig}|w=${width}`;
    const previewKey = `preview:file:${fileSig}`;
    const buf = await resolveDualOrSingleFrame({
      isPreview,
      isDual,
      thumbKey,
      previewKey,
      ttlMs: 0,
      width,
      generateThumbFn: (sig) =>
        isImage
          ? generateFileImageThumbnail(resolvedPath, width, sig, false)
          : generateFileVideoThumbnail(resolvedPath, width, sig, false),
      generatePreviewFn: (sig) =>
        isImage
          ? generateFileImageThumbnail(resolvedPath, 1280, sig, true)
          : generateFileVideoThumbnail(resolvedPath, 1280, sig, true),
      signal: abortCtx.signal,
    });
    if (abortCtx.signal.aborted || res.writableEnded) return;
    res.set({
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(buf);
  } catch (err) {
    if (abortCtx.signal.aborted || res.writableEnded) return;
    if (err?.code === 'EQUEUEFULL') {
      return res.status(503).json({ error: 'Thumbnail queue is busy, please retry' });
    }
    res.status(502).json({ error: 'Failed to generate thumbnail' });
  } finally {
    abortCtx.cleanup();
  }
});

/**
 * Video / RTSP Thumbnail & 720p Preview API (POST body keeps RTSP credentials out of URLs and logs)
 */
app.post('/api/fs/thumbnail', requireAuth, async (req, res) => {
  if (!FFMPEG_BIN) {
    return res.status(503).json({ error: 'FFmpeg is not available on this server' });
  }
  const width = normalizeThumbWidth(req.body?.width || req.body?.w);
  const isPreview = String(req.body?.mode || '').toLowerCase() === 'preview';
  const isDual = !isPreview && (req.body?.dual === true || req.body?.dual === '1');
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const rawPath = typeof req.body?.path === 'string' ? req.body.path.trim() : '';
  const abortCtx = createRequestAbortSignal(req, res);

  try {
    if (rawUrl) {
      if (!isValidRtspUrl(rawUrl)) {
        return res.status(400).json({ error: 'Only rtsp:// and rtsps:// stream URLs are supported' });
      }
      try {
        const urlHash = crypto.createHash('sha256').update(rawUrl).digest('hex');
        const thumbKey = `rtsp:${urlHash}|w=${width}`;
        const previewKey = `preview:rtsp:${urlHash}`;
        const buf = await resolveDualOrSingleFrame({
          isPreview,
          isDual,
          thumbKey,
          previewKey,
          ttlMs: RTSP_THUMB_TTL_MS,
          width,
          generateThumbFn: (sig) => generateRtspThumbnail(rawUrl, width, sig, false),
          generatePreviewFn: (sig) => generateRtspThumbnail(rawUrl, 1280, sig, true),
          signal: abortCtx.signal,
        });
        if (abortCtx.signal.aborted || res.writableEnded) return;
        res.set({
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.send(buf);
      } catch (err) {
        if (abortCtx.signal.aborted || res.writableEnded) return;
        if (err?.code === 'EQUEUEFULL') {
          return res.status(503).json({ error: 'Thumbnail queue is busy, please retry' });
        }
        return res.status(502).json({ error: 'Failed to capture RTSP thumbnail' });
      }
    }

    if (rawPath) {
      const resolvedPath = path.resolve(rawPath);
      const ext = path.extname(resolvedPath).toLowerCase();
      const isVideo = VIDEO_THUMB_EXTS.has(ext);
      const isImage = IMAGE_THUMB_EXTS.has(ext);
      if (!isVideo && !isImage) {
        return res.status(415).json({ error: 'Thumbnail is not supported for this file type' });
      }
      try {
        let st;
        try {
          st = await fs.promises.stat(resolvedPath);
        } catch (_) {
          return res.status(404).json({ error: 'File not found' });
        }
        if (!st.isFile()) {
          return res.status(404).json({ error: 'File not found' });
        }
        const fileSig = `${resolvedPath}|${st.size}|${Math.floor(st.mtimeMs)}`;
        const thumbKey = `file:${fileSig}|w=${width}`;
        const previewKey = `preview:file:${fileSig}`;
        const buf = await resolveDualOrSingleFrame({
          isPreview,
          isDual,
          thumbKey,
          previewKey,
          ttlMs: 0,
          width,
          generateThumbFn: (sig) =>
            isImage
              ? generateFileImageThumbnail(resolvedPath, width, sig, false)
              : generateFileVideoThumbnail(resolvedPath, width, sig, false),
          generatePreviewFn: (sig) =>
            isImage
              ? generateFileImageThumbnail(resolvedPath, 1280, sig, true)
              : generateFileVideoThumbnail(resolvedPath, 1280, sig, true),
          signal: abortCtx.signal,
        });
        if (abortCtx.signal.aborted || res.writableEnded) return;
        res.set({
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'private, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        });
        return res.send(buf);
      } catch (err) {
        if (abortCtx.signal.aborted || res.writableEnded) return;
        if (err?.code === 'EQUEUEFULL') {
          return res.status(503).json({ error: 'Thumbnail queue is busy, please retry' });
        }
        return res.status(502).json({ error: 'Failed to generate video thumbnail' });
      }
    }

    return res.status(400).json({ error: 'Missing path or RTSP url' });
  } finally {
    abortCtx.cleanup();
  }
});

/**
 * Filesystem Browser API (async I/O with Windows All-Drives support)
 */
app.get('/api/fs/browse', requireAuth, async (req, res) => {
  try {
    let requestedDir = req.query.dir ? String(req.query.dir).trim() : '';
    const isWindows = process.platform === 'win32';

    if (!requestedDir || requestedDir === '__DRIVES__' || (isWindows && requestedDir === '/')) {
      if (isWindows) {
        return res.json({
          currentDir: '__DRIVES__',
          parentDir: null,
          platform: process.platform,
          entries: getWindowsDrives(),
        });
      }
      requestedDir = '/';
    } else if (requestedDir === '__ROOT__' || requestedDir === '__PROJECT__') {
      requestedDir = __dirname;
    } else if (isWindows && /^[a-zA-Z]:$/.test(requestedDir)) {
      requestedDir = `${requestedDir}\\`;
    }

    let targetDir = null;
    try {
      const st = await fs.promises.stat(requestedDir);
      if (st.isDirectory()) {
        targetDir = path.resolve(requestedDir);
      }
    } catch (_) {}

    if (!targetDir) {
      if (isWindows) {
        return res.json({
          currentDir: '__DRIVES__',
          parentDir: null,
          platform: process.platform,
          entries: getWindowsDrives(),
        });
      }
      targetDir = '/';
    }

    const entries = await fs.promises.readdir(targetDir, { withFileTypes: true });
    const visibleEntries = entries.filter((e) => !e.name.startsWith('.'));
    const items = [];
    const BATCH_SIZE = 16;

    for (let i = 0; i < visibleEntries.length; i += BATCH_SIZE) {
      const slice = visibleEntries.slice(i, i + BATCH_SIZE);
      const resolvedBatch = await Promise.all(
        slice.map(async (entry) => {
          try {
            const fullPath = path.join(targetDir, entry.name);
            const st = await fs.promises.stat(fullPath);
            const isDir = st.isDirectory();
            if (!isDir && !st.isFile()) return null;
            const itemCount = isDir ? await countVisibleDirEntriesAsync(fullPath) : null;
            return {
              name: entry.name,
              path: fullPath,
              isDirectory: isDir,
              size: isDir ? 0 : st.size,
              itemCount,
              mtime: st.mtime ? st.mtime.toISOString() : null,
              ext: isDir ? '' : path.extname(entry.name).toLowerCase(),
              deletable: !isDir || itemCount === 0,
            };
          } catch (_) {
            return null;
          }
        })
      );
      for (const item of resolvedBatch) {
        if (item) items.push(item);
      }
    }

    items.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    const computedParent = path.dirname(targetDir);
    let parentDir = computedParent !== targetDir ? computedParent : null;
    if (isWindows && parentDir === null) {
      parentDir = '__DRIVES__';
    }

    res.json({
      currentDir: targetDir,
      parentDir,
      platform: process.platform,
      entries: items,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to browse directory', details: err.message });
  }
});

/**
 * Direct File Download API
 */
app.get('/api/fs/download', requireAuth, (req, res) => {
  const rawPath = req.query.path ? String(req.query.path) : '';
  if (!rawPath) return res.status(400).json({ error: 'Missing file path' });
  const resolvedPath = path.resolve(rawPath);
  try {
    if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
      return res.status(404).json({ error: 'File not found' });
    }
    res.download(resolvedPath, path.basename(resolvedPath));
  } catch (err) {
    res.status(500).json({ error: 'Failed to download file', details: err.message });
  }
});

/**
 * Create New Folder
 */
app.post('/api/fs/mkdir', requireAuth, (req, res) => {
  const parentDir = req.body?.dir ? String(req.body.dir).trim() : '';
  const name = req.body?.name ? String(req.body.name).trim() : '';
  if (!name || /[<>:"/\\|?*\x00-\x1F]/.test(name) || name === '.' || name === '..') {
    return res.status(400).json({ error: 'Invalid folder name' });
  }
  const baseDir = resolveExistingDirectory(parentDir);
  if (!baseDir) {
    return res.status(400).json({ error: 'Target directory is required and must be an existing folder' });
  }
  const targetPath = path.join(baseDir, name);
  try {
    if (fs.existsSync(targetPath)) {
      return res.status(409).json({ error: 'A file or folder with that name already exists' });
    }
    fs.mkdirSync(targetPath, { recursive: true });
    res.json({ success: true, path: targetPath, name });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create folder', details: err.message });
  }
});

/**
 * Create New Text File
 */
app.post('/api/fs/mkfile', requireAuth, (req, res) => {
  const parentDir = req.body?.dir ? String(req.body.dir).trim() : '';
  const name = req.body?.name ? String(req.body.name).trim() : '';
  const content = typeof req.body?.content === 'string' ? req.body.content : '';
  if (!name || /[<>:"/\\|?*\x00-\x1F]/.test(name) || name === '.' || name === '..') {
    return res.status(400).json({ error: 'Invalid file name' });
  }
  const baseDir = resolveExistingDirectory(parentDir);
  if (!baseDir) {
    return res.status(400).json({ error: 'Target directory is required and must be an existing folder' });
  }
  const targetPath = path.join(baseDir, name);
  try {
    if (fs.existsSync(targetPath)) {
      return res.status(409).json({ error: 'A file or folder with that name already exists' });
    }
    fs.writeFileSync(targetPath, content, 'utf8');
    res.json({ success: true, path: targetPath, name });
  } catch (err) {
    res.status(500).json({ error: 'Failed to create file', details: err.message });
  }
});

/**
 * Rename File or Folder
 */
app.post('/api/fs/rename', requireAuth, (req, res) => {
  const rawPath = req.body?.path ? String(req.body.path).trim() : '';
  const newName = req.body?.newName ? String(req.body.newName).trim() : '';
  if (!rawPath || !newName || /[<>:"/\\|?*\x00-\x1F]/.test(newName) || newName === '.' || newName === '..') {
    return res.status(400).json({ error: 'Invalid file path or new name' });
  }
  const sourcePath = path.resolve(rawPath);
  const destPath = path.join(path.dirname(sourcePath), newName);
  try {
    if (!fs.existsSync(sourcePath)) {
      return res.status(404).json({ error: 'Source item not found' });
    }
    if (sourcePath !== destPath && fs.existsSync(destPath)) {
      return res.status(409).json({ error: 'Target name already exists in this folder' });
    }
    fs.renameSync(sourcePath, destPath);
    res.json({ success: true, oldPath: sourcePath, path: destPath, name: newName });
  } catch (err) {
    res.status(500).json({ error: 'Failed to rename item', details: err.message });
  }
});

/**
 * Copy File(s) or Folder(s)
 */
app.post('/api/fs/copy', requireAuth, async (req, res) => {
  const sources = Array.isArray(req.body?.sources)
    ? req.body.sources
    : req.body?.sourcePath ? [req.body.sourcePath] : [];
  const rawDestDir = req.body?.destDir ? String(req.body.destDir).trim() : '';
  if (!sources.length || !rawDestDir) {
    return res.status(400).json({ error: 'Missing source items or destination directory' });
  }
  const destDir = resolveExistingDirectory(rawDestDir);
  if (!destDir) {
    return res.status(400).json({ error: 'Destination directory does not exist' });
  }
  try {
    const copied = [];
    for (const rawSrc of sources) {
      const srcPath = path.resolve(String(rawSrc));
      try {
        await fs.promises.access(srcPath);
      } catch (_) {
        continue;
      }
      const baseName = path.basename(srcPath);
      let targetPath = path.join(destDir, baseName);
      if (path.resolve(srcPath) === path.resolve(targetPath)) {
        const ext = path.extname(baseName);
        const stem = baseName.slice(0, baseName.length - ext.length);
        targetPath = path.join(destDir, `${stem}_copy_${Date.now().toString().slice(-4)}${ext}`);
      }
      await copyRecursiveAsync(srcPath, targetPath);
      copied.push(targetPath);
    }
    res.json({ success: true, copied });
  } catch (err) {
    res.status(500).json({ error: 'Failed to copy items', details: err.message });
  }
});

/**
 * Move File(s) or Folder(s)
 */
app.post('/api/fs/move', requireAuth, async (req, res) => {
  const sources = Array.isArray(req.body?.sources)
    ? req.body.sources
    : req.body?.sourcePath ? [req.body.sourcePath] : [];
  const rawDestDir = req.body?.destDir ? String(req.body.destDir).trim() : '';
  if (!sources.length || !rawDestDir) {
    return res.status(400).json({ error: 'Missing source items or destination directory' });
  }
  const destDir = resolveExistingDirectory(rawDestDir);
  if (!destDir) {
    return res.status(400).json({ error: 'Destination directory does not exist' });
  }
  try {
    const moved = [];
    for (const rawSrc of sources) {
      const srcPath = path.resolve(String(rawSrc));
      try {
        await fs.promises.access(srcPath);
      } catch (_) {
        continue;
      }
      const targetPath = path.join(destDir, path.basename(srcPath));
      if (path.resolve(srcPath) === path.resolve(targetPath)) continue;
      await moveEntryAsync(srcPath, targetPath);
      moved.push(targetPath);
    }
    res.json({ success: true, moved });
  } catch (err) {
    res.status(500).json({ error: 'Failed to move items', details: err.message });
  }
});

/**
 * Move File(s) or Folder(s) to BackUp folder inside current directory
 */
app.post('/api/fs/backup', requireAuth, async (req, res) => {
  const sources = Array.isArray(req.body?.sources)
    ? req.body.sources
    : Array.isArray(req.body?.paths)
      ? req.body.paths
      : req.body?.sourcePath ? [req.body.sourcePath] : [];
  const rawDir = req.body?.dir ? String(req.body.dir).trim() : '';
  if (!sources.length) {
    return res.status(400).json({ error: 'No items provided' });
  }
  const baseDir = resolveExistingDirectory(rawDir);
  if (!baseDir) {
    return res.status(400).json({ error: 'Current directory is required and must exist' });
  }
  try {
    const backupDir = path.join(baseDir, 'BackUp');
    try {
      const backupSt = await fs.promises.stat(backupDir);
      if (!backupSt.isDirectory()) {
        return res.status(409).json({ error: 'A file named BackUp already exists in this folder' });
      }
    } catch (_) {}

    const resolvedBackup = path.resolve(backupDir);
    const validSources = [];
    let skipped = 0;
    for (const rawSrc of sources) {
      const srcPath = path.resolve(String(rawSrc));
      try {
        await fs.promises.access(srcPath);
      } catch (_) {
        continue;
      }
      if (srcPath === resolvedBackup) {
        skipped++;
        continue;
      }
      validSources.push(srcPath);
    }
    if (!validSources.length) {
      return res.status(400).json({ error: 'Cannot move the BackUp folder into itself' });
    }

    await fs.promises.mkdir(backupDir, { recursive: true });
    const moved = [];
    for (const srcPath of validSources) {
      const stat = await fs.promises.stat(srcPath);
      const baseName = path.basename(srcPath);
      const ext = stat.isDirectory() ? '' : path.extname(baseName);
      const stem = ext ? baseName.slice(0, baseName.length - ext.length) : baseName;
      let targetPath = path.join(backupDir, baseName);
      let idx = 1;
      while (fs.existsSync(targetPath)) {
        targetPath = path.join(backupDir, `${stem} (${idx})${ext}`);
        idx++;
      }
      await moveEntryAsync(srcPath, targetPath);
      moved.push(targetPath);
    }
    res.json({ success: true, backupDir, moved, skipped });
  } catch (err) {
    res.status(500).json({ error: 'Failed to move items to BackUp', details: err.message });
  }
});

/**
 * Delete Multiple Files or Empty Folders (requires unlock header & delete password)
 */
app.post('/api/fs/delete', requireAuth, requireDeleteAuth, (req, res) => {
  const paths = Array.isArray(req.body?.paths)
    ? req.body.paths
    : req.body?.path ? [req.body.path] : [];
  if (!paths.length) {
    return res.status(400).json({ error: 'No paths provided to delete' });
  }
  try {
    const validated = [];
    for (const raw of paths) {
      const targetPath = path.resolve(String(raw));
      const check = validateDeletableTarget(targetPath);
      if (!check.ok) {
        return res.status(check.status).json({ error: check.error, path: targetPath });
      }
      validated.push({ targetPath, isDirectory: check.isDirectory });
    }
    const deleted = [];
    for (const item of validated) {
      deleteValidatedTarget(item.targetPath, item.isDirectory);
      deleted.push(item.targetPath);
    }
    res.json({ success: true, deleted });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete items', details: err.message });
  }
});

/**
 * Read & Save Text File Content (In-Browser Text Editor)
 */
app.get('/api/fs/content', requireAuth, (req, res) => {
  const rawPath = req.query.path ? String(req.query.path) : '';
  if (!rawPath) return res.status(400).json({ error: 'Missing file path' });
  const resolvedPath = path.resolve(rawPath);
  try {
    if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
      return res.status(404).json({ error: 'File not found' });
    }
    const st = fs.statSync(resolvedPath);
    if (st.size > 5 * 1024 * 1024) {
      return res.status(413).json({ error: 'File is too large for the text editor (> 5 MB)' });
    }
    const content = fs.readFileSync(resolvedPath, 'utf8');
    res.json({ path: resolvedPath, name: path.basename(resolvedPath), size: st.size, content });
  } catch (err) {
    res.status(500).json({ error: 'Failed to read file content', details: err.message });
  }
});

app.put('/api/fs/content', requireAuth, (req, res) => {
  const rawPath = req.body?.path ? String(req.body.path) : '';
  const content = typeof req.body?.content === 'string' ? req.body.content : '';
  if (!rawPath) return res.status(400).json({ error: 'Missing file path' });
  const resolvedPath = path.resolve(rawPath);
  try {
    if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) {
      return res.status(404).json({ error: 'File not found' });
    }
    fs.writeFileSync(resolvedPath, content, 'utf8');
    const st = fs.statSync(resolvedPath);
    res.json({ success: true, path: resolvedPath, size: st.size });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save file content', details: err.message });
  }
});

// Block direct access to server-side config/source/binary files
app.get(['/config.js', '/server.js', '/package.json', '/server.log', '/StartServer.bat', '/StartServer.vbs', '/ffmpeg', '/ffmpeg.exe'], (_req, res) => {
  res.status(404).end();
});

// Fallback to standalone web UI
app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.resolve(__dirname, 'index.html'));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[File Server] Standalone File Browser running on http://0.0.0.0:${PORT}`);
  console.log(`[File Server] Max Upload: ${MAX_UPLOAD_MB} MB, Auth: ${Boolean(getConfiguredPassword())}, FFmpeg: ${FFMPEG_BIN ? 'available' : 'not found'}`);
});

function shutdown(signal) {
  console.log(`[File Server] Received ${signal}, shutting down...`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => {
  console.error('[File Server] Unhandled rejection:', err);
});
process.on('uncaughtException', (err) => {
  console.error('[File Server] Uncaught exception:', err);
});
