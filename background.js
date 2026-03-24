/**
 * 文档抓取器 - Background Service Worker
 * Version: 1.0.0
 */

// 更新 action badge（显示抓取页数）
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'UPDATE_BADGE') {
    const count = msg.count || 0;
    chrome.action.setBadgeText({
      text: count > 0 ? String(count) : '',
      tabId: sender.tab?.id,
    });
    chrome.action.setBadgeBackgroundColor({ color: '#1a56db' });
  }

  if (msg.type === 'GET_PAGES') {
    chrome.storage.local.get('doc_grabber_pages', r => {
      sendResponse({ pages: r.doc_grabber_pages || [] });
    });
    return true; // 保持异步
  }

  if (msg.type === 'CLEAR_PAGES') {
    chrome.storage.local.remove('doc_grabber_pages', () => {
      chrome.action.setBadgeText({ text: '' });
      sendResponse({ ok: true });
    });
    return true;
  }
});
