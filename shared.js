// Small pure helpers shared by the popup and service worker.
(() => {
  'use strict';
  const MAX_URL = 8192;
  const EXTENSIONS = Object.freeze({ PNG: 'png', JPEG: 'jpg', GIF: 'gif', WEBP: 'webp', AVIF: 'avif', SVG: 'svg', ICO: 'ico', BMP: 'bmp' });

  function validateImageUrl(value, pageUrl) {
    if (typeof value !== 'string' || value.length === 0 || value.length > MAX_URL) return null;
    let url;
    try { url = new URL(value, pageUrl); } catch { return null; }
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.username || url.password ? null : url.href;
    if (url.protocol === 'data:') return /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml|x-icon|vnd\.microsoft\.icon|bmp)(?:;|,)/i.test(value) ? value : null;
    // Blob URLs are only valid when their embedded origin matches the page origin.
    if (url.protocol === 'blob:') {
      try { if (new URL(url.pathname).origin === new URL(pageUrl).origin) return url.href; } catch { return null; }
    }
    return null;
  }

  function safeFilename(input, detectedType, fallback = 'image') {
    const ext = EXTENSIONS[detectedType];
    if (!ext) return null;
    let name = typeof input === 'string' ? input : '';
    name = name.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/\.\.+/g, '_').trim();
    name = name.replace(/\.[^.]*$/, '').replace(/\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i, '').replace(/[. ]+$/g, '').slice(0, 100);
    if (!name || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(name)) name = fallback;
    name = name.replace(/[. ]+$/g, '').slice(0, 100) || 'image';
    return `${name}.${ext}`;
  }

  function detectImageType(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    const starts = (...v) => v.every((x, i) => b[i] === x);
    if (b.length >= 8 && starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'PNG';
    if (b.length >= 3 && starts(0xff, 0xd8, 0xff)) return 'JPEG';
    if (b.length >= 6 && String.fromCharCode(...b.slice(0, 6)).match(/^GIF8[79]a$/)) return 'GIF';
    if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'WEBP';
    if (b.length >= 12 && String.fromCharCode(...b.slice(4, 8)) === 'ftyp' && /^(avif|avis)$/.test(String.fromCharCode(...b.slice(8, 12)))) return 'AVIF';
    if (b.length >= 6 && starts(0, 0) && b[2] === 1 && b[3] === 0) return 'ICO';
    if (b.length >= 2 && starts(0x42, 0x4d)) return 'BMP';
    // SVG is text-based: accept only a bounded, UTF-8-decodable XML/SVG root after a BOM/whitespace.
    if (b.length <= 50 * 1024 * 1024) {
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(b.slice(0, Math.min(b.length, 8192))).replace(/^\uFEFF/, '').trimStart();
        if (/^(?:<\?xml\s[^>]*>\s*)?(?:<!--[^]*?-->\s*)*<svg(?:\s|>)/i.test(text)) return 'SVG';
      } catch { /* not valid UTF-8 SVG */ }
    }
    return null;
  }

  function validateMessage(message) {
    if (!message || typeof message !== 'object' || Array.isArray(message) || Object.keys(message).length !== 3) return false;
    if (message.type !== 'VALIDATE_DOWNLOAD' || typeof message.url !== 'string' || !message.url || message.url.length > MAX_URL) return false;
    if (typeof message.pageUrl !== 'string' || !message.pageUrl || message.pageUrl.length > MAX_URL) return false;
    try { const page = new URL(message.pageUrl); return page.protocol === 'https:' || page.protocol === 'http:'; } catch { return false; }
  }

  globalThis.ImageDownloadSecurity = Object.freeze({ validateImageUrl, safeFilename, detectImageType, validateMessage, MAX_URL });
})();
