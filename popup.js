'use strict';
const { validateImageUrl, safeFilename, detectImageType } = ImageDownloadSecurity;
const byId = id => document.getElementById(id);
const state = { items: [], tabId: null, pageUrl: null, pageOrigin: null, abort: null, existingOrigins: [], previewEnabled: false, previewEntries: [], previewObserver: null };
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_BATCH_BYTES = 100 * 1024 * 1024;

function setStatus(text) { byId('status').querySelector('span:last-child').textContent = text; }
function addOption(value) {
  if ([...byId('format').options].some(option => option.value === value)) return;
  const option = document.createElement('option'); option.value = value; option.textContent = value; byId('format').append(option);
}

async function scan() {
  byId('images').replaceChildren(); byId('download').disabled = true; byId('select-all').checked = false;
  setStatus('Analisando a aba…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) throw new Error('unsupported');
    state.tabId = tab.id; state.pageUrl = tab.url; state.pageOrigin = new URL(tab.url).origin;
    const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: collectImages, args: [1000] });
    const raw = results?.[0]?.result || [];
    state.items = raw.map(item => ({ ...item, url: validateImageUrl(item.url, tab.url) })).filter(item => item.url).slice(0, 1000);
    const permissions = await chrome.permissions.getAll();
    state.existingOrigins = permissions.origins || [];
    for (const item of state.items) addOption(item.format || 'Unknown');
    render();
    setStatus(`${state.items.length} imagens encontradas.`);
  } catch { setStatus('Não foi possível analisar. Páginas internas do Chrome não permitem acesso.'); }
}

// Runs in the page's isolated world only after the user asks to scan. Traversal
// is incremental, capped, and yields periodically; oversized SVGs are skipped.
async function collectImages(maxItems) {
  const found = new Map();
  const add = (url, alt = '', width = 0, height = 0) => {
    if (found.size >= maxItems || typeof url !== 'string' || !url.trim()) return;
    const key = url.trim(); if (key.length > 8192 || found.has(key)) return;
    const timing = performance.getEntriesByName(key).at(-1);
    found.set(key, { url: key, alt: String(alt).slice(0, 300), width: Number(width) || 0, height: Number(height) || 0, format: (key.match(/\.([a-z0-9]{2,5})(?:[?#]|$)/i)?.[1] || 'Unknown').toUpperCase(), estimatedBytes: Number(timing?.transferSize) || 0 });
  };
  const root = document.documentElement;
  if (!root) return [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let element = walker.currentNode, visited = 0;
  while (element && visited < 10000 && found.size < maxItems) {
    visited++;
    const tag = element.tagName;
    if (tag === 'IMG') {
      add(element.currentSrc || element.src, element.alt, element.naturalWidth || element.width, element.naturalHeight || element.height);
      const srcset = element.getAttribute('srcset');
      if (srcset && srcset.length <= 16000) for (const part of srcset.split(',').slice(0, 20)) add(part.trim().split(/\s+/)[0], element.alt, element.naturalWidth, element.naturalHeight);
    } else if (tag === 'SOURCE') {
      const srcset = element.getAttribute('srcset') || '';
      if (srcset.length <= 16000) for (const part of srcset.split(',').slice(0, 20)) add(part.trim().split(/\s+/)[0], '', 0, 0);
    } else if (tag === 'LINK' && /(?:^|\s)(?:icon|shortcut icon)(?:\s|$)/i.test(element.rel || '')) {
      add(element.href, 'favicon', 0, 0);
    }
    if (found.size < maxItems && tag === 'SVG' && !element.parentElement?.closest('svg') && boundedSvg(element)) {
      try { const xml = new XMLSerializer().serializeToString(element); add('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml), element.getAttribute('aria-label') || '', element.clientWidth, element.clientHeight); } catch { /* ignore malformed inline SVG */ }
    }
    if (found.size < maxItems) {
      const background = getComputedStyle(element).backgroundImage;
      if (background && background !== 'none' && background.length <= 2048) for (const match of background.matchAll(/url\(["']?(.*?)['"]?\)/g)) add(match[1], '', 0, 0);
    }
    element = walker.nextNode();
    if (visited % 200 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  return [...found.values()];

  function boundedSvg(svg) {
    const svgWalker = document.createTreeWalker(svg, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let node = svgWalker.currentNode, nodes = 0, characters = 0;
    while (node) {
      if (++nodes > 500) return false;
      if (node.nodeType === Node.ELEMENT_NODE) {
        for (const attr of node.attributes) { characters += attr.name.length + attr.value.length; if (characters > 2200) return false; }
      } else { characters += node.nodeValue?.length || 0; if (characters > 2200) return false; }
      node = svgWalker.nextNode();
    }
    return true;
  }
}

function visibleItems() {
  const min = Math.max(0, Number(byId('min-size').value) || 0), format = byId('format').value;
  return state.items.filter(item => Math.max(item.width, item.height) >= min && (format === 'all' || item.format === format));
}

function render() {
  state.previewObserver?.disconnect(); state.previewObserver = null; state.previewEntries = [];
  const list = byId('images'); list.replaceChildren();
  const items = visibleItems();
  byId('empty-state').hidden = items.length > 0;
  if (state.items.length && items.length === 0) {
    byId('empty-state').querySelector('strong').textContent = 'Nenhum resultado com esses filtros';
    byId('empty-state').querySelector('span:last-child').textContent = 'Ajuste o tamanho mínimo ou o formato.';
  } else {
    byId('empty-state').querySelector('strong').textContent = 'Sua seleção começa aqui';
    byId('empty-state').querySelector('span:last-child').textContent = 'Analise a aba para encontrar imagens.';
  }
  for (const item of items) {
    const li = document.createElement('li'); li.className = 'item';
    const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.className = 'pick'; checkbox.setAttribute('aria-label', 'Selecionar imagem');
    const thumbnail = document.createElement('div'); thumbnail.className = 'thumb-cell';
    const previewButton = document.createElement('button'); previewButton.type = 'button'; previewButton.className = 'preview-button'; previewButton.textContent = 'Ver prévia';
    const img = document.createElement('img'); img.hidden = true; img.loading = 'lazy'; img.alt = ''; img.referrerPolicy = 'no-referrer';
    const previewEntry = { item, thumbnail, previewButton, img, loading: false, failed: false, allow: false, generation: 0 };
    previewButton.addEventListener('click', () => loadPreview(previewEntry));
    state.previewEntries.push(previewEntry);
    thumbnail.append(previewButton, img);
    const meta = document.createElement('div'); meta.className = 'meta';
    const title = document.createElement('strong'); title.textContent = item.alt || 'Imagem sem descrição';
    const details = document.createElement('span'); details.textContent = `${item.width || '?'} × ${item.height || '?'} · ${item.format} · ${item.estimatedBytes ? `~${formatBytes(item.estimatedBytes)}` : 'tamanho indisponível'} (estimativa)`;
    meta.append(title, details);
    if (item.url.startsWith('http:')) { const insecure = document.createElement('span'); insecure.className = 'warning'; insecure.textContent = ' HTTP sem criptografia'; meta.append(insecure); }
    if (item.format === 'SVG') { const warning = document.createElement('span'); warning.className = 'warning'; warning.textContent = ' SVG pode conter scripts'; meta.append(warning); }
    li.append(checkbox, thumbnail, meta); list.append(li);
  }
  byId('download').disabled = !list.querySelector('.pick');
  if (state.previewEnabled) activatePreviews();
}

function loadPreview(entry) {
  if (entry.loading || entry.failed) return;
  entry.loading = true; entry.allow = true;
  const generation = ++entry.generation;
  entry.img.hidden = false; entry.previewButton.hidden = true;
  // Remote previews are opt-in. Anonymous CORS omits cookies; no referrer is sent.
  if (/^https?:/i.test(entry.item.url)) entry.img.crossOrigin = 'anonymous';
  entry.img.addEventListener('error', () => {
    if (!entry.allow || entry.generation !== generation) return;
    entry.loading = false; entry.failed = true; entry.img.hidden = true;
    entry.previewButton.hidden = false; entry.previewButton.textContent = 'Sem prévia'; entry.previewButton.disabled = true;
  }, { once: true });
  entry.img.addEventListener('load', () => { if (!entry.allow || entry.generation !== generation) return; entry.loading = false; entry.img.hidden = false; entry.previewButton.hidden = true; }, { once: true });
  entry.img.src = entry.item.url;
}

function activatePreviews() {
  state.previewObserver?.disconnect(); state.previewObserver = null;
  if (!state.previewEnabled) {
    for (const entry of state.previewEntries) {
      entry.allow = false; entry.generation++;
      entry.img.removeAttribute('src'); entry.img.hidden = true; entry.loading = false;
      entry.failed = false; entry.previewButton.disabled = false; entry.previewButton.textContent = 'Ver prévia'; entry.previewButton.hidden = false;
    }
    return;
  }
  if ('IntersectionObserver' in window) {
    state.previewObserver = new IntersectionObserver(entries => {
      for (const observed of entries) {
        if (!observed.isIntersecting) continue;
        const entry = state.previewEntries.find(candidate => candidate.thumbnail === observed.target);
        if (entry) loadPreview(entry);
        state.previewObserver?.unobserve(observed.target);
      }
    }, { root: byId('images'), rootMargin: '100px' });
    for (const entry of state.previewEntries) state.previewObserver.observe(entry.thumbnail);
  } else {
    for (const entry of state.previewEntries) loadPreview(entry);
  }
}

function hostPatternFor(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return `${url.protocol}//${url.hostname}/*`;
}

function patternCovers(value, patterns) {
  const url = new URL(value);
  return patterns.some(pattern => {
    if (pattern === '<all_urls>' || pattern === '*://*/*') return true;
    const match = pattern.match(/^(\*|https?|file):\/\/([^/]+)\//);
    if (!match || (match[1] !== '*' && match[1] !== url.protocol.slice(0, -1))) return false;
    const host = match[2].toLowerCase(), target = url.hostname.toLowerCase();
    if (host === '*') return true;
    if (host.startsWith('*.')) return target === host.slice(2) || target.endsWith(`.${host.slice(2)}`);
    return host === target;
  });
}

async function downloadSelected() {
  const selectedCheckboxes = [...byId('images').querySelectorAll('.pick:checked')];
  if (!selectedCheckboxes.length) return;
  const rows = [...byId('images').querySelectorAll('.pick')];
  const visible = visibleItems();
  const selected = selectedCheckboxes.map(checkbox => ({ item: visible[rows.indexOf(checkbox)], row: checkbox.closest('.item') })).filter(entry => entry.item);
  if (selected.length > 200) { setStatus('O limite por lote é 200 arquivos.'); return; }
  const requestedPatterns = [...new Set(selected.map(({ item }) => {
    if (/^(?:data|blob):/i.test(item.url)) return null;
    if (new URL(item.url).origin === state.pageOrigin) return null;
    return hostPatternFor(item.url);
  }).filter(Boolean))];
  const permissionNotice = requestedPatterns.length
    ? `O Chrome pedirá acesso temporário a ${requestedPatterns.length} domínio(s) selecionado(s). Esse acesso será removido ao final do lote.`
    : '';
  if ((selected.length > 25 || permissionNotice) && !confirm(`${selected.length > 25 ? `Você selecionou ${selected.length} arquivos. ` : ''}${permissionNotice}${selected.length > 25 || permissionNotice ? '\n\n' : ''}Continuar?`)) return;

  // Request only origins represented by explicitly selected images, directly from the click gesture.
  const beforeOrigins = [...state.existingOrigins];
  if (requestedPatterns.length) {
    try { await chrome.permissions.request({ origins: requestedPatterns }); }
    catch { /* permissions below are checked against the resulting grant set */ }
  }
  let originsAfterRequest = beforeOrigins;
  try { originsAfterRequest = (await chrome.permissions.getAll()).origins || beforeOrigins; } catch { /* use the previously known grants */ }
  const newlyGranted = requestedPatterns.filter(pattern => !beforeOrigins.includes(pattern) && originsAfterRequest.includes(pattern));

  state.abort = new AbortController(); byId('cancel').hidden = false;
  let completed = 0, batchBytes = 0;
  try {
    for (const { item, row } of selected) {
      if (state.abort.signal.aborted) break;
      let urlObject;
      try { urlObject = new URL(item.url); } catch { continue; }
      if ((urlObject.protocol === 'http:' || urlObject.protocol === 'https:') && urlObject.origin !== state.pageOrigin && !patternCovers(item.url, originsAfterRequest)) continue;
      let timeout, activeController;
      const cancelCurrent = () => activeController?.abort();
      state.abort.signal.addEventListener('abort', cancelCurrent, { once: true });
      try {
        const approval = await chrome.runtime.sendMessage({ type: 'VALIDATE_DOWNLOAD', url: item.url, pageUrl: state.pageUrl });
        if (!approval?.ok) throw new Error('invalid');
        if (state.abort.signal.aborted) break;
        activeController = new AbortController();
        timeout = setTimeout(() => activeController.abort(), 20000);
        const response = await fetch(approval.url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow', signal: activeController.signal });
        if (!response.ok) throw new Error('fetch');
        const initialUrl = new URL(approval.url), finalUrl = new URL(response.url);
        if (finalUrl.username || finalUrl.password || (initialUrl.protocol === 'https:' && finalUrl.protocol !== 'https:') || finalUrl.origin !== initialUrl.origin) throw new Error('redirect');
        const reader = response.body?.getReader(); if (!reader) throw new Error('body');
        const chunks = []; let total = 0;
        while (true) {
          const { done, value } = await reader.read(); if (done) break;
          total += value.byteLength;
          if (total > MAX_FILE_BYTES || batchBytes + total > MAX_BATCH_BYTES) { await reader.cancel(); throw new Error('size'); }
          chunks.push(value);
        }
        const blob = new Blob(chunks, { type: 'application/octet-stream' });
        const type = detectImageType(new Uint8Array(await blob.slice(0, Math.min(total, 8192)).arrayBuffer()));
        if (!type) throw new Error('type');
        if (type === 'SVG' && !confirm('Este SVG pode conter conteúdo ativo. Baixar o arquivo original mesmo assim?')) continue;
        const objectUrl = URL.createObjectURL(blob);
        const base = item.alt || urlObject.pathname.split('/').pop() || `image-${new Date().toISOString().slice(0, 10)}`;
        const filename = safeFilename(decodeURIComponent(base), type, `image-${new Date().toISOString().slice(0, 10)}`);
        try { await chrome.downloads.download({ url: objectUrl, filename, conflictAction: 'uniquify', saveAs: false }); }
        catch (error) { URL.revokeObjectURL(objectUrl); throw error; }
        batchBytes += total;
        // Batch memory is capped; keep each object URL only while Chrome starts consuming it.
        setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
        completed++;
      } catch { if (row) row.classList.add('warning'); }
      finally { clearTimeout(timeout); state.abort?.signal.removeEventListener('abort', cancelCurrent); }
      setStatus(`Downloads iniciados: ${completed} de ${selected.length}.`);
    }
  } finally {
    state.abort = null; byId('cancel').hidden = true;
    if (newlyGranted.length) {
      try { await chrome.permissions.remove({ origins: newlyGranted }); } catch { setStatus('Lote encerrado; não foi possível remover um acesso temporário. Revise as permissões da extensão no Chrome.'); }
    }
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

byId('scan').addEventListener('click', scan);
byId('download').addEventListener('click', downloadSelected);
byId('cancel').addEventListener('click', () => state.abort?.abort());
byId('min-size').addEventListener('input', render);
byId('format').addEventListener('change', render);
byId('preview-toggle').addEventListener('change', event => { state.previewEnabled = event.target.checked; activatePreviews(); });
byId('select-all').addEventListener('change', event => { for (const cb of byId('images').querySelectorAll('.pick')) cb.checked = event.target.checked; });
