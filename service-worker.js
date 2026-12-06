importScripts('shared.js');
'use strict';

// This worker intentionally accepts only a narrow popup validation request. It never
// accepts external messages and does not initiate a second credentialed network fetch.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !ImageDownloadSecurity.validateMessage(message)) {
    sendResponse({ ok: false });
    return false;
  }
  const senderIsExtensionPage = !sender.tab && typeof sender.url === 'string' && sender.url.startsWith(chrome.runtime.getURL(''));
  if (!senderIsExtensionPage) { sendResponse({ ok: false }); return false; }
  // Bind blob URL validation to the page that was scanned, not to the blob itself.
  const url = ImageDownloadSecurity.validateImageUrl(message.url, message.pageUrl);
  sendResponse({ ok: Boolean(url), url });
  return false;
});
