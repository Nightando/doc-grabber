/**
 * 文档抓取器 - Content Script
 * Version: 1.2.0
 * 功能：悬浮工具栏、智能内容提取、多页连续抓取拼接、图片 base64 内嵌导出
 */
(function () {
  'use strict';
  if (window.__docGrabberLoaded) return;
  window.__docGrabberLoaded = true;

  const VERSION = '1.2.1';
  const STORAGE_KEY = 'doc_grabber_pages';
  const POS_KEY = 'doc_grabber_btn_pos';

  // ─── 内容提取 ────────────────────────────────────────────────
  const CONTENT_SELECTORS = [
    'article',
    '[role="main"]',
    'main',
    '.doc-content',
    '.document-content',
    '.page-content',
    '.markdown-body',
    '.content-body',
    '.article-body',
    '.post-content',
    '.entry-content',
    '.docs-content',
    '.theme-default-content',
    '.vp-doc',
    '#article-content',
    '.article',
    '#content',
    '.content',
    '.container',
  ];

  const REMOVE_SELECTORS = [
    'script', 'style', 'noscript', 'iframe', 'nav', 'header', 'footer',
    'aside', '.sidebar', '.toc', '.table-of-contents', '.nav', '.navigation',
    '.breadcrumb', '.pagination', '.ad', '.ads', '.advertisement',
    '.social-share', '.share', '.comments', '#comments', '.cookie-notice',
    '.popup', '.modal', '.feedback', '.rating', '.edit-link',
    '[aria-hidden="true"]',
    // 过滤插件自己的元素
    '[data-dg-ignore]',
  ];

  function extractContent() {
    try {
      const clone = document.cloneNode(true);

      // 移除干扰元素
      REMOVE_SELECTORS.forEach(sel => {
        try { clone.querySelectorAll(sel).forEach(el => el.remove()); } catch (e) {}
      });

      // 尝试语义选择器
      for (const sel of CONTENT_SELECTORS) {
        const els = clone.querySelectorAll(sel);
        let best = null, maxLen = 0;
        els.forEach(el => {
          const len = (el.textContent || '').trim().length;
          if (len > maxLen) { maxLen = len; best = el; }
        });
        if (best && maxLen > 200) {
          return cleanHTML(best.innerHTML);
        }
      }

      // 降级：body
      return cleanHTML(clone.body ? clone.body.innerHTML : '');
    } catch (e) {
      return document.body ? cleanHTML(document.body.innerHTML) : '';
    }
  }

  function cleanHTML(html) {
    const div = document.createElement('div');
    div.innerHTML = html;

    // 移除脚本/样式/交互元素
    div.querySelectorAll('script,style,noscript,iframe,form,input,button,select,textarea,canvas,svg').forEach(el => el.remove());

    // 处理图片：移除懒加载属性，确保 src 正确
    div.querySelectorAll('img').forEach(img => {
      const lazySrc = img.getAttribute('data-src') || img.getAttribute('data-original') || img.getAttribute('data-lazy-src');
      if (lazySrc) img.src = lazySrc;
      img.removeAttribute('data-src');
      img.removeAttribute('data-original');
      img.removeAttribute('data-lazy-src');
      img.removeAttribute('loading');
      img.removeAttribute('decoding');
      // 转为绝对路径
      if (img.src && !img.src.startsWith('http') && !img.src.startsWith('data:')) {
        try { img.src = new URL(img.src, location.href).href; } catch (e) {}
      }
      img.style.cssText = 'max-width:100%!important;height:auto!important;display:block!important;margin:12px auto!important;';
    });

    // 修复链接为绝对路径
    div.querySelectorAll('a[href]').forEach(a => {
      try {
        const abs = new URL(a.getAttribute('href'), location.href).href;
        a.setAttribute('href', abs);
      } catch (e) {}
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
    });

    // 代码块保留
    div.querySelectorAll('pre,code').forEach(el => {
      el.style.cssText = 'background:#f4f4f4;padding:' + (el.tagName==='PRE'?'14px':'2px 6px') + ';border-radius:4px;font-family:monospace;font-size:13px;overflow:auto;white-space:pre-wrap;word-break:break-all;';
    });

    // 移除空节点
    div.querySelectorAll('p,div,span').forEach(el => {
      if (!el.textContent.trim() && !el.querySelector('img')) el.remove();
    });

    return div.innerHTML;
  }

  function getPageTitle() {
    return document.title || location.href;
  }

  // ─── 存储操作 ─────────────────────────────────────────────────
  function loadPages(cb) {
    chrome.storage.local.get(STORAGE_KEY, r => cb(r[STORAGE_KEY] || []));
  }

  function savePages(pages, cb) {
    chrome.storage.local.set({ [STORAGE_KEY]: pages }, cb);
  }

  function addPage(html, title, url) {
    loadPages(pages => {
      const entry = {
        id: Date.now(),
        title,
        url,
        html,
        time: new Date().toLocaleString('zh-CN'),
        charCount: (html || '').replace(/<[^>]+>/g, '').length,
      };
      pages.push(entry);
      savePages(pages, () => {
        showToast(`✅ 第 ${pages.length} 页已抓取`, 'success');
        updateBadge(pages.length);
      });
    });
  }

  function clearPages(cb) {
    chrome.storage.local.remove(STORAGE_KEY, () => {
      updateBadge(0);
      if (cb) cb();
    });
  }

  function updateBadge(count) {
    // 更新悬浮球上的数字
    const badge = document.getElementById('dg-badge');
    if (badge) {
      badge.textContent = count;
      badge.style.display = count > 0 ? 'flex' : 'none';
    }
    // 通知 background 更新 action badge
    chrome.runtime.sendMessage({ type: 'UPDATE_BADGE', count });
  }

  // ─── Toast 提示 ───────────────────────────────────────────────
  function showToast(msg, type = 'success') {
    const existing = document.getElementById('dg-toast');
    if (existing) existing.remove();

    const t = document.createElement('div');
    t.id = 'dg-toast';
    t.setAttribute('data-dg-ignore', '');
    const colors = { success: '#1a7a4a', error: '#c0392b', info: '#2980b9', warn: '#d68910' };
    t.style.cssText = `
      position: fixed; top: 24px; left: 50%; transform: translateX(-50%);
      padding: 10px 22px; border-radius: 8px; font-size: 14px; font-weight: 600;
      color: #fff; z-index: 2147483647; background: ${colors[type] || colors.info};
      font-family: -apple-system, "PingFang SC", sans-serif;
      box-shadow: 0 4px 16px rgba(0,0,0,0.25); pointer-events: none;
      transition: opacity 0.4s; white-space: nowrap;
    `;
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 400); }, 2400);
  }

  // ─── 悬浮球 ──────────────────────────────────────────────────
  function createFloatBtn() {
    if (document.getElementById('dg-float')) return;

    let savedPos = null;
    try { savedPos = JSON.parse(localStorage.getItem(POS_KEY)); } catch (e) {}
    const defPos = { right: 24, bottom: 100 };
    const pos = savedPos || defPos;

    const wrap = document.createElement('div');
    wrap.id = 'dg-float';
    wrap.setAttribute('data-dg-ignore', '');
    wrap.style.cssText = `
      position: fixed; right: ${pos.right}px; bottom: ${pos.bottom}px;
      z-index: 2147483646; user-select: none;
    `;

    // 主按钮
    const btn = document.createElement('div');
    btn.id = 'dg-btn';
    btn.style.cssText = `
      width: 58px; height: 58px;
      background: linear-gradient(145deg, #1a56db, #1e3a8a);
      border-radius: 50%;
      box-shadow: 0 6px 24px rgba(26,86,219,0.45), 0 0 0 3px rgba(255,255,255,0.12);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      cursor: pointer; transition: transform 0.2s, box-shadow 0.2s;
      position: relative; overflow: visible;
    `;
    btn.innerHTML = `
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M9 12h6M9 8h6M9 16h4M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="white" stroke-width="1.8" stroke-linecap="round"/>
        <circle cx="19" cy="5" r="3" fill="#22c55e"/>
        <path d="M18 5l.8.8 1.4-1.6" stroke="white" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <div style="font-size:9px;color:rgba(255,255,255,0.85);margin-top:2px;font-weight:700;letter-spacing:0.5px;">抓取</div>
    `;

    // 数字角标
    const badge = document.createElement('div');
    badge.id = 'dg-badge';
    badge.style.cssText = `
      position: absolute; top: -4px; right: -4px;
      width: 20px; height: 20px; background: #ef4444;
      border-radius: 50%; color: #fff; font-size: 11px; font-weight: 700;
      display: none; align-items: center; justify-content: center;
      border: 2px solid #fff; font-family: -apple-system, sans-serif;
    `;
    btn.appendChild(badge);
    wrap.appendChild(btn);
    document.body.appendChild(wrap);

    // 初始化角标
    loadPages(pages => updateBadge(pages.length));

    // 拖拽逻辑
    let isDragging = false, hasMoved = false;
    let startX, startY, startRight, startBottom;

    btn.addEventListener('mousedown', e => {
      isDragging = true; hasMoved = false;
      startX = e.clientX; startY = e.clientY;
      startRight = parseInt(wrap.style.right) || pos.right;
      startBottom = parseInt(wrap.style.bottom) || pos.bottom;
      btn.style.transition = 'none';
      btn.style.opacity = '0.82';
      e.preventDefault();
    });

    document.addEventListener('mousemove', e => {
      if (!isDragging) return;
      const dx = startX - e.clientX;
      const dy = startY - e.clientY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasMoved = true;
      const nr = Math.max(8, Math.min(window.innerWidth - 70, startRight + dx));
      const nb = Math.max(8, Math.min(window.innerHeight - 70, startBottom + dy));
      wrap.style.right = nr + 'px';
      wrap.style.bottom = nb + 'px';
    });

    document.addEventListener('mouseup', () => {
      if (!isDragging) return;
      isDragging = false;
      btn.style.transition = 'transform 0.2s, box-shadow 0.2s';
      btn.style.opacity = '1';
      const nr = parseInt(wrap.style.right);
      const nb = parseInt(wrap.style.bottom);
      localStorage.setItem(POS_KEY, JSON.stringify({ right: nr, bottom: nb }));
    });

    // 悬停效果
    btn.addEventListener('mouseenter', () => {
      if (!isDragging) btn.style.transform = 'scale(1.1)';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.transform = 'scale(1)';
    });

    // 点击：打开工具栏
    btn.addEventListener('click', () => {
      if (!hasMoved) toggleToolbar();
    });

    // 双击：重置位置
    btn.addEventListener('dblclick', e => {
      e.stopPropagation();
      wrap.style.right = defPos.right + 'px';
      wrap.style.bottom = defPos.bottom + 'px';
      localStorage.removeItem(POS_KEY);
      showToast('位置已重置', 'info');
    });
  }

  // ─── 工具栏面板 ───────────────────────────────────────────────
  function createToolbar() {
    if (document.getElementById('dg-toolbar')) return;

    const tb = document.createElement('div');
    tb.id = 'dg-toolbar';
    tb.setAttribute('data-dg-ignore', '');
    tb.style.cssText = `
      position: fixed; right: 24px; bottom: 170px;
      width: 300px; background: #fff;
      border-radius: 16px;
      box-shadow: 0 12px 48px rgba(0,0,0,0.22), 0 0 0 1px rgba(0,0,0,0.06);
      z-index: 2147483647; overflow: hidden;
      font-family: -apple-system, "PingFang SC", sans-serif;
      display: none; flex-direction: column;
      opacity: 0; transform: translateY(12px) scale(0.97);
      transition: opacity 0.25s, transform 0.25s;
    `;

    tb.innerHTML = `
      <!-- 头部 -->
      <div style="background: linear-gradient(135deg, #1a56db, #1e3a8a); padding: 14px 16px; display: flex; align-items: center; justify-content: space-between;">
        <div style="display:flex;align-items:center;gap:8px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path d="M9 12h6M9 8h6M9 16h4M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="white" stroke-width="1.8" stroke-linecap="round"/>
          </svg>
          <span style="color:#fff;font-size:14px;font-weight:700;">文档抓取器</span>
          <span style="background:rgba(255,255,255,0.18);color:rgba(255,255,255,0.85);font-size:10px;padding:2px 7px;border-radius:8px;">v${VERSION}</span>
        </div>
        <button id="dg-close" style="background:rgba(255,255,255,0.18);border:none;color:#fff;width:26px;height:26px;border-radius:6px;cursor:pointer;font-size:16px;display:flex;align-items:center;justify-content:center;">×</button>
      </div>

      <!-- 当前页信息 -->
      <div id="dg-page-info" style="padding:10px 16px;background:#f0f7ff;border-bottom:1px solid #e0ecff;font-size:12px;color:#1a56db;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        📄 ${document.title || location.href}
      </div>

      <!-- 操作按钮区 -->
      <div style="padding:14px 16px;display:flex;flex-direction:column;gap:10px;">

        <!-- 抓取当前页 -->
        <button id="dg-grab-btn" style="
          background: linear-gradient(135deg, #1a56db, #2563eb);
          color: #fff; border: none; border-radius: 10px;
          padding: 12px; font-size: 14px; font-weight: 700;
          cursor: pointer; transition: all 0.2s;
          display: flex; align-items: center; justify-content: center; gap: 8px;
          box-shadow: 0 3px 12px rgba(26,86,219,0.35);
        ">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12l7 7 7-7" stroke="white" stroke-width="2" stroke-linecap="round"/></svg>
          抓取当前页
        </button>

        <!-- 统计 + 操作行 -->
        <div style="display:flex;gap:8px;align-items:stretch;">
          <div id="dg-count-box" style="
            flex:1; background:#f8faff; border:1px solid #dbeafe;
            border-radius:8px; padding:8px 10px; text-align:center;
          ">
            <div id="dg-count-num" style="font-size:22px;font-weight:800;color:#1a56db;line-height:1.2;">0</div>
            <div style="font-size:10px;color:#64748b;margin-top:1px;">已抓取页数</div>
          </div>
          <div id="dg-char-box" style="
            flex:1; background:#f8faff; border:1px solid #dbeafe;
            border-radius:8px; padding:8px 10px; text-align:center;
          ">
            <div id="dg-char-num" style="font-size:22px;font-weight:800;color:#0891b2;line-height:1.2;">0</div>
            <div style="font-size:10px;color:#64748b;margin-top:1px;">总字符数(千)</div>
          </div>
        </div>

        <!-- 页面列表预览 -->
        <div id="dg-pages-list" style="
          max-height: 140px; overflow-y: auto;
          border: 1px solid #e2e8f0; border-radius:8px;
          background:#fafafa; display:none;
        "></div>

        <!-- 底部操作 -->
        <div style="display:flex;gap:8px;">
          <button id="dg-view-btn" style="
            flex:1; background:#f1f5f9; color:#334155;
            border:1px solid #e2e8f0; border-radius:8px;
            padding:9px; font-size:12px; font-weight:600; cursor:pointer;
            transition:all 0.2s; display:flex;align-items:center;justify-content:center;gap:5px;
          ">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="#334155" stroke-width="2"/><circle cx="12" cy="12" r="3" stroke="#334155" stroke-width="2"/></svg>
            预览
          </button>
          <button id="dg-export-btn" style="
            flex:1; background:#f1f5f9; color:#334155;
            border:1px solid #e2e8f0; border-radius:8px;
            padding:9px; font-size:12px; font-weight:600; cursor:pointer;
            transition:all 0.2s; display:flex;align-items:center;justify-content:center;gap:5px;
          ">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="#334155" stroke-width="2" stroke-linecap="round"/></svg>
            导出
          </button>
          <button id="dg-clear-btn" style="
            background:#fff0f0; color:#dc2626;
            border:1px solid #fecaca; border-radius:8px;
            padding:9px 10px; font-size:12px; font-weight:600; cursor:pointer;
            transition:all 0.2s; display:flex;align-items:center;justify-content:center;
          ">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M3 6h18M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6M10 11v6M14 11v6M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
        </div>
      </div>

      <!-- 提示 -->
      <div style="padding:8px 16px 12px;font-size:11px;color:#94a3b8;text-align:center;border-top:1px solid #f1f5f9;">
        翻到下一页后再次点击"抓取当前页"，内容将自动拼接
      </div>
    `;

    document.body.appendChild(tb);
    initToolbarEvents(tb);
    refreshStats();
  }

  function initToolbarEvents(tb) {
    // 关闭
    document.getElementById('dg-close').addEventListener('click', () => {
      tb.style.opacity = '0';
      tb.style.transform = 'translateY(12px) scale(0.97)';
      setTimeout(() => { tb.style.display = 'none'; }, 250);
    });

    // 抓取当前页
    document.getElementById('dg-grab-btn').addEventListener('click', () => {
      const grabBtn = document.getElementById('dg-grab-btn');
      grabBtn.style.opacity = '0.6';
      grabBtn.textContent = '⏳ 抓取中...';
      grabBtn.disabled = true;

      setTimeout(() => {
        const html = extractContent();
        const title = getPageTitle();
        const url = location.href;
        addPage(html, title, url);
        refreshStats();

        grabBtn.style.opacity = '1';
        grabBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12l7 7 7-7" stroke="white" stroke-width="2" stroke-linecap="round"/></svg> 抓取当前页`;
        grabBtn.disabled = false;
      }, 300);
    });

    // 预览
    document.getElementById('dg-view-btn').addEventListener('click', () => {
      loadPages(pages => {
        if (pages.length === 0) { showToast('暂无抓取内容', 'warn'); return; }
        openPreview(pages);
      });
    });

    // 导出
    document.getElementById('dg-export-btn').addEventListener('click', () => {
      loadPages(pages => {
        if (pages.length === 0) { showToast('暂无内容可导出', 'warn'); return; }
        showExportMenu(pages);
      });
    });

    // 清空
    document.getElementById('dg-clear-btn').addEventListener('click', () => {
      if (!confirm(`确定要清空所有已抓取的内容吗？`)) return;
      clearPages(() => {
        refreshStats();
        showToast('已清空所有内容', 'info');
      });
    });

    // 点击外部关闭
    document.addEventListener('click', e => {
      if (tb.style.display === 'flex' &&
          !tb.contains(e.target) &&
          !document.getElementById('dg-float').contains(e.target)) {
        document.getElementById('dg-close').click();
      }
    });
  }

  function refreshStats() {
    loadPages(pages => {
      const countNum = document.getElementById('dg-count-num');
      const charNum = document.getElementById('dg-char-num');
      const listEl = document.getElementById('dg-pages-list');

      if (countNum) countNum.textContent = pages.length;
      if (charNum) {
        const total = pages.reduce((s, p) => s + (p.charCount || 0), 0);
        charNum.textContent = (total / 1000).toFixed(1);
      }

      // 页面列表
      if (listEl) {
        if (pages.length > 0) {
          listEl.style.display = 'block';
          listEl.innerHTML = pages.map((p, i) => `
            <div style="
              padding: 7px 10px; display:flex; align-items:center; gap:6px;
              border-bottom: ${i < pages.length-1 ? '1px solid #e2e8f0' : 'none'};
              font-size:11px;
            ">
              <span style="
                background:#1a56db; color:#fff; border-radius:4px;
                padding:1px 6px; font-size:10px; font-weight:700; flex-shrink:0;
              ">P${i+1}</span>
              <span style="color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;" title="${p.title}">${p.title}</span>
              <span style="color:#94a3b8;flex-shrink:0;">${(p.charCount/1000).toFixed(1)}K</span>
            </div>
          `).join('');
        } else {
          listEl.style.display = 'none';
        }
      }

      updateBadge(pages.length);
    });
  }

  // ─── 预览窗口 ─────────────────────────────────────────────────
  function openPreview(pages) {
    const existing = document.getElementById('dg-preview-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'dg-preview-modal';
    modal.setAttribute('data-dg-ignore', '');
    modal.style.cssText = `
      position: fixed; inset: 0; z-index: 2147483646;
      background: rgba(0,0,0,0.5); display: flex;
      align-items: center; justify-content: center;
      font-family: -apple-system, "PingFang SC", sans-serif;
    `;

    const combined = pages.map((p, i) => `
      <div style="margin-bottom:32px;padding-bottom:24px;border-bottom:${i<pages.length-1?'2px dashed #e2e8f0':'none'}">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;padding:8px 12px;background:#f0f7ff;border-radius:8px;border-left:4px solid #1a56db;">
          <span style="background:#1a56db;color:#fff;border-radius:6px;padding:3px 10px;font-size:12px;font-weight:700;">第 ${i+1} 页</span>
          <span style="font-size:13px;color:#1a56db;font-weight:600;">${p.title}</span>
          <span style="font-size:11px;color:#94a3b8;margin-left:auto;">${p.time}</span>
        </div>
        <div style="font-size:15px;line-height:1.8;color:#334155;">${p.html}</div>
      </div>
    `).join('');

    modal.innerHTML = `
      <div style="
        background:#fff; border-radius:16px; width:860px; max-width:96vw;
        height:88vh; display:flex;flex-direction:column;overflow:hidden;
        box-shadow:0 24px 80px rgba(0,0,0,0.3);
      ">
        <!-- 头部 -->
        <div style="background:linear-gradient(135deg,#1a56db,#1e3a8a);padding:16px 20px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
          <div style="color:#fff;font-size:16px;font-weight:700;display:flex;align-items:center;gap:8px;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M9 12h6M9 8h6M9 16h4M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="white" stroke-width="1.8" stroke-linecap="round"/></svg>
            文档预览 — 共 ${pages.length} 页
          </div>
          <div style="display:flex;gap:8px;">
            <button id="dg-prev-export" style="background:rgba(255,255,255,0.2);color:#fff;border:none;border-radius:8px;padding:7px 16px;font-size:13px;font-weight:600;cursor:pointer;">导出</button>
            <button id="dg-prev-close" style="background:rgba(255,255,255,0.18);color:#fff;border:none;border-radius:8px;width:32px;height:32px;cursor:pointer;font-size:18px;display:flex;align-items:center;justify-content:center;">×</button>
          </div>
        </div>
        <!-- 内容 -->
        <div id="dg-preview-content" style="flex:1;overflow-y:auto;padding:28px 36px;font-size:15px;line-height:1.85;color:#1e293b;">
          ${combined}
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    document.getElementById('dg-prev-close').addEventListener('click', () => modal.remove());
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    document.getElementById('dg-prev-export').addEventListener('click', () => showExportMenu(pages));
  }

  // ─── 导出菜单 ─────────────────────────────────────────────────
  function showExportMenu(pages) {
    const existing = document.getElementById('dg-export-menu');
    if (existing) { existing.remove(); return; }

    const menu = document.createElement('div');
    menu.id = 'dg-export-menu';
    menu.setAttribute('data-dg-ignore', '');
    menu.style.cssText = `
      position: fixed; right: 90px; bottom: 170px; z-index: 2147483647;
      background: #fff; border-radius: 12px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.06);
      width: 200px; overflow: hidden;
      font-family: -apple-system, "PingFang SC", sans-serif;
    `;

    const options = [
      { icon: '🌐', label: '导出为 HTML 文件', action: () => exportHTML(pages) },
      { icon: '🖨️', label: '导出为 PDF 文件', action: () => exportPDF(pages) },
      { icon: '📄', label: '导出为纯文本 TXT', action: () => exportTXT(pages) },
      { icon: '📋', label: '复制 HTML 到剪贴板', action: () => copyHTML(pages) },
      { icon: '📝', label: '复制纯文本到剪贴板', action: () => copyText(pages) },
    ];

    menu.innerHTML = `
      <div style="padding:8px 14px;font-size:11px;color:#94a3b8;font-weight:600;border-bottom:1px solid #f1f5f9;">选择导出格式</div>
      ${options.map((o, i) => `
        <div class="dg-export-opt" data-idx="${i}" style="
          padding:11px 14px;display:flex;align-items:center;gap:10px;
          font-size:13px;color:#334155;cursor:pointer;
          transition:background 0.15s;
          border-bottom:${i<options.length-1?'1px solid #f8fafc':'none'};
        ">
          <span>${o.icon}</span><span>${o.label}</span>
        </div>
      `).join('')}
    `;

    document.body.appendChild(menu);

    menu.querySelectorAll('.dg-export-opt').forEach(el => {
      el.addEventListener('mouseenter', () => el.style.background = '#f0f7ff');
      el.addEventListener('mouseleave', () => el.style.background = '');
      el.addEventListener('click', () => {
        options[parseInt(el.dataset.idx)].action();
        menu.remove();
      });
    });

    setTimeout(() => {
      document.addEventListener('click', function handler(e) {
        if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('click', handler); }
      });
    }, 100);
  }

  // ─── 图片转 base64（导出时调用）────────────────────────────────
  /**
   * 将 HTML 字符串中所有 <img src="http..."> 替换为 base64 dataURL
   * 使用 fetch 请求图片，失败的图片保留原始 src（不中断流程）
   */
  async function inlineImages(html) {
    const div = document.createElement('div');
    div.innerHTML = html;
    const imgs = Array.from(div.querySelectorAll('img[src]'));
    if (!imgs.length) return div.innerHTML;

    await Promise.allSettled(imgs.map(async img => {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:')) return; // 已是 base64 跳过
      try {
        const resp = await fetch(src, { mode: 'cors', credentials: 'omit' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const blob = await resp.blob();
        const dataUrl = await new Promise((res, rej) => {
          const reader = new FileReader();
          reader.onload = () => res(reader.result);
          reader.onerror = rej;
          reader.readAsDataURL(blob);
        });
        img.setAttribute('src', dataUrl);
      } catch (e) {
        // 跨域/网络失败时保留原 src，不影响其他图片
        console.warn('[DocGrabber] 图片转换失败:', src, e.message);
      }
    }));

    return div.innerHTML;
  }

  // ─── 导出功能 ─────────────────────────────────────────────────
  function buildFullHTML(pages) {
    const title = pages.length === 1 ? pages[0].title : `文档合集（${pages.length}页）`;
    const body = pages.map((p, i) => `
      <section class="page-section">
        <div class="page-header">
          <span class="page-badge">第 ${i+1} 页</span>
          <span class="page-title">${escapeHTML(p.title)}</span>
          <span class="page-meta">${p.url} · ${p.time}</span>
        </div>
        <div class="page-body">${p.html}</div>
      </section>
    `).join('\n<hr class="page-divider">\n');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHTML(title)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 16px; line-height: 1.85; color: #1e293b; background: #f8fafc; }
  .wrapper { max-width: 820px; margin: 0 auto; padding: 40px 24px; }
  h1.doc-title { font-size: 26px; font-weight: 800; color: #1a56db; margin-bottom: 8px; }
  .doc-meta { font-size: 13px; color: #94a3b8; margin-bottom: 40px; }
  .page-section { background: #fff; border-radius: 14px; padding: 28px 32px; margin-bottom: 24px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); }
  .page-header { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 20px; padding-bottom: 14px; border-bottom: 1px solid #e2e8f0; }
  .page-badge { background: #1a56db; color: #fff; border-radius: 6px; padding: 3px 10px; font-size: 12px; font-weight: 700; }
  .page-title { font-size: 15px; color: #1a56db; font-weight: 600; }
  .page-meta { font-size: 11px; color: #94a3b8; margin-left: auto; }
  .page-body h1, .page-body h2, .page-body h3 { margin: 20px 0 10px; font-weight: 700; color: #1e293b; line-height: 1.4; }
  .page-body h1 { font-size: 24px; } .page-body h2 { font-size: 20px; } .page-body h3 { font-size: 17px; }
  .page-body p { margin: 0 0 14px; color: #334155; }
  .page-body ul, .page-body ol { margin: 0 0 14px 24px; color: #334155; }
  .page-body li { margin-bottom: 6px; }
  .page-body a { color: #1a56db; text-decoration: none; }
  .page-body img { max-width: 100%; height: auto; border-radius: 8px; margin: 12px 0; display: block; }
  .page-body pre, .page-body code { font-family: "JetBrains Mono", "Fira Code", monospace; font-size: 13px; background: #f1f5f9; border-radius: 6px; }
  .page-body pre { padding: 14px 16px; overflow-x: auto; margin: 12px 0; }
  .page-body code { padding: 2px 6px; }
  .page-body table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 14px; }
  .page-body th { background: #f0f7ff; color: #1a56db; font-weight: 600; }
  .page-body th, .page-body td { border: 1px solid #e2e8f0; padding: 8px 12px; text-align: left; }
  .page-body blockquote { border-left: 4px solid #1a56db; padding: 12px 16px; background: #f0f7ff; margin: 14px 0; border-radius: 0 8px 8px 0; color: #334155; }
  hr.page-divider { display: none; }
  @media print { body { background: #fff; } .page-section { box-shadow: none; border: 1px solid #e2e8f0; } }
</style>
</head>
<body>
<div class="wrapper">
  <h1 class="doc-title">📄 ${escapeHTML(title)}</h1>
  <div class="doc-meta">共 ${pages.length} 页 · 由文档抓取器导出 · ${new Date().toLocaleString('zh-CN')}</div>
  ${body}
</div>
</body>
</html>`;
  }

  function escapeHTML(str) {
    return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
  }

  async function exportHTML(pages) {
    showToast('⏳ 正在内嵌图片，请稍候…', 'info');
    // 对每页 html 做图片 base64 内嵌
    const inlinedPages = await Promise.all(pages.map(async p => ({
      ...p,
      html: await inlineImages(p.html)
    })));
    const html = buildFullHTML(inlinedPages);
    const title = pages.length === 1 ? pages[0].title : `文档合集_${pages.length}页`;
    downloadFile(html, `${title}_${formatDate()}.html`, 'text/html;charset=utf-8');
    showToast('✅ HTML 已导出（含图片）', 'success');
  }

  async function exportPDF(pages) {
    showToast('⏳ 正在准备 PDF，图片处理中…', 'info');
    const inlinedPages = await Promise.all(pages.map(async p => ({
      ...p,
      html: await inlineImages(p.html)
    })));
    const html = buildPrintHTML(inlinedPages);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    // 在新标签页打开，页面内嵌 window.print() 自动弹出打印对话框
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    showToast('✅ 打印预览已打开，选择「另存为 PDF」', 'success');
  }

  function buildPrintHTML(pages) {
    const title = pages.length === 1 ? pages[0].title : `文档合集（${pages.length}页）`;
    const body = pages.map((p, i) => `
      <section class="page-section">
        <div class="page-header">
          <span class="page-badge">第 ${i+1} 页</span>
          <span class="page-title-inner">${escapeHTML(p.title)}</span>
          <span class="page-meta">${p.url} · ${p.time}</span>
        </div>
        <div class="page-body">${p.html}</div>
      </section>
    `).join('\n');

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>${escapeHTML(title)}</title>
<style>
  @page { size: A4; margin: 18mm 15mm 18mm 15mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, "PingFang SC", "Microsoft YaHei", "SimSun", sans-serif; font-size: 14px; line-height: 1.8; color: #1e293b; background: #fff; }
  .print-tip { font-size: 13px; color: #64748b; text-align: center; padding: 16px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; margin-bottom: 20px; }
  @media print { .print-tip { display: none; } }
  .doc-title { font-size: 22px; font-weight: 800; color: #1a56db; margin-bottom: 4px; }
  .doc-meta { font-size: 12px; color: #94a3b8; margin-bottom: 28px; padding-bottom: 12px; border-bottom: 2px solid #e2e8f0; }
  .page-section { margin-bottom: 28px; page-break-inside: avoid; }
  .page-section + .page-section { padding-top: 20px; border-top: 1px dashed #cbd5e1; }
  .page-header { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0; }
  .page-badge { background: #1a56db; color: #fff; border-radius: 5px; padding: 2px 9px; font-size: 11px; font-weight: 700; }
  .page-title-inner { font-size: 14px; color: #1a56db; font-weight: 600; }
  .page-meta { font-size: 10px; color: #94a3b8; margin-left: auto; word-break: break-all; }
  .page-body h1, .page-body h2, .page-body h3, .page-body h4 { margin: 16px 0 8px; font-weight: 700; color: #1e293b; line-height: 1.4; page-break-after: avoid; }
  .page-body h1 { font-size: 20px; } .page-body h2 { font-size: 17px; } .page-body h3 { font-size: 15px; } .page-body h4 { font-size: 14px; }
  .page-body p { margin: 0 0 10px; color: #334155; }
  .page-body ul, .page-body ol { margin: 0 0 10px 22px; color: #334155; }
  .page-body li { margin-bottom: 4px; }
  .page-body a { color: #1a56db; text-decoration: none; word-break: break-all; }
  .page-body img { max-width: 100%; height: auto; display: block; margin: 10px auto; page-break-inside: avoid; border-radius: 4px; }
  .page-body pre { font-family: "JetBrains Mono","Fira Code","Courier New",monospace; font-size: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; overflow-x: auto; margin: 10px 0; white-space: pre-wrap; word-break: break-all; page-break-inside: avoid; }
  .page-body code { font-family: "JetBrains Mono","Fira Code","Courier New",monospace; font-size: 12px; background: #f1f5f9; border-radius: 4px; padding: 1px 5px; }
  .page-body pre code { background: transparent; padding: 0; }
  .page-body table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; page-break-inside: avoid; }
  .page-body th { background: #f0f7ff; color: #1a56db; font-weight: 600; }
  .page-body th, .page-body td { border: 1px solid #e2e8f0; padding: 7px 10px; text-align: left; }
  .page-body blockquote { border-left: 4px solid #1a56db; padding: 10px 14px; background: #f0f7ff; margin: 12px 0; border-radius: 0 6px 6px 0; color: #334155; }
</style>
</head>
<body>
<div class="print-tip">💡 点击打印对话框中「目标打印机」→ 选择「<strong>另存为 PDF</strong>」即可保存为 PDF</div>
<h1 class="doc-title">📄 ${escapeHTML(title)}</h1>
<div class="doc-meta">共 ${pages.length} 页 &nbsp;·&nbsp; 由文档抓取器 v${VERSION} 导出 &nbsp;·&nbsp; ${new Date().toLocaleString('zh-CN')}</div>
${body}
<script>window.addEventListener('load', function(){ setTimeout(function(){ window.print(); }, 600); });<\/script>
</body>
</html>`;
  }

  function exportTXT(pages) {
    const txt = pages.map((p, i) => {
      const text = new DOMParser().parseFromString(p.html, 'text/html').body.innerText;
      return `【第 ${i+1} 页】${p.title}\n来源：${p.url}\n时间：${p.time}\n${'─'.repeat(50)}\n${text}\n`;
    }).join('\n' + '═'.repeat(60) + '\n\n');
    downloadFile(txt, `文档_${formatDate()}.txt`, 'text/plain;charset=utf-8');
    showToast('✅ TXT 已导出', 'success');
  }

  function copyHTML(pages) {
    const html = buildFullHTML(pages);
    navigator.clipboard.writeText(html).then(() => showToast('✅ HTML 已复制', 'success')).catch(() => showToast('复制失败', 'error'));
  }

  function copyText(pages) {
    const txt = pages.map((p, i) => {
      const text = new DOMParser().parseFromString(p.html, 'text/html').body.innerText;
      return `第 ${i+1} 页 · ${p.title}\n${text}`;
    }).join('\n\n' + '─'.repeat(40) + '\n\n');
    navigator.clipboard.writeText(txt).then(() => showToast('✅ 文本已复制', 'success')).catch(() => showToast('复制失败', 'error'));
  }

  function formatDate() {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  }

  // ─── 开关工具栏 ───────────────────────────────────────────────
  function toggleToolbar() {
    createToolbar();
    const tb = document.getElementById('dg-toolbar');
    const float = document.getElementById('dg-float');

    // 跟随悬浮球位置
    const btnRight = parseInt(float.style.right) || 24;
    const btnBottom = parseInt(float.style.bottom) || 100;
    tb.style.right = Math.max(10, btnRight) + 'px';
    tb.style.bottom = (btnBottom + 70) + 'px';

    const visible = tb.style.display === 'flex';
    if (visible) {
      tb.style.opacity = '0';
      tb.style.transform = 'translateY(12px) scale(0.97)';
      setTimeout(() => { tb.style.display = 'none'; }, 250);
    } else {
      tb.style.display = 'flex';
      setTimeout(() => {
        tb.style.opacity = '1';
        tb.style.transform = 'translateY(0) scale(1)';
      }, 10);
      refreshStats();
    }
  }

  // ─── 快捷键 ───────────────────────────────────────────────────
  document.addEventListener('keydown', e => {
    // Ctrl+Shift+G 开关工具栏
    if (e.ctrlKey && e.shiftKey && e.key === 'G') {
      e.preventDefault(); toggleToolbar();
    }
    // Ctrl+Shift+C 快速抓取当前页
    if (e.ctrlKey && e.shiftKey && e.key === 'C') {
      e.preventDefault();
      const html = extractContent();
      addPage(html, getPageTitle(), location.href);
      refreshStats();
    }
  });

  // ─── 初始化 ───────────────────────────────────────────────────
  function init() {
    createFloatBtn();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 800));
  } else {
    setTimeout(init, 800);
  }
})();
