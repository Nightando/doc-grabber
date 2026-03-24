/**
 * 文档抓取器 - Popup Script
 * Version: 1.2.0
 */

const STORAGE_KEY = 'doc_grabber_pages';
const VERSION = '1.2.0';

document.getElementById('ver-text').textContent = 'v' + VERSION;

function loadPages(cb) {
  chrome.storage.local.get(STORAGE_KEY, r => cb(r[STORAGE_KEY] || []));
}

function formatDate() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
}

function escapeHTML(str) {
  return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function renderPages(pages) {
  const listEl = document.getElementById('pages-list');
  const actionRow = document.getElementById('action-row');

  // 更新统计
  document.getElementById('stat-pages').textContent = pages.length;
  const totalChars = pages.reduce((s, p) => s + (p.charCount || 0), 0);
  document.getElementById('stat-chars').textContent = (totalChars / 1000).toFixed(1);
  document.getElementById('stat-words').textContent = (totalChars / 2000).toFixed(1); // 估算

  if (pages.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📭</div>
        <div class="empty-tip">暂无已抓取内容<br>打开文档页面，点击悬浮按钮开始抓取</div>
      </div>`;
    actionRow.style.display = 'none';
    return;
  }

  actionRow.style.display = 'flex';
  listEl.innerHTML = pages.map((p, i) => `
    <div class="page-item" title="${escapeHTML(p.url)}">
      <span class="page-num">P${i+1}</span>
      <span class="page-title-text" title="${escapeHTML(p.title)}">${escapeHTML(p.title)}</span>
      <span class="page-chars">${(p.charCount/1000).toFixed(1)}K</span>
      <button class="page-del" data-idx="${i}" title="删除此页">×</button>
    </div>
  `).join('');

  // 删除单页
  listEl.querySelectorAll('.page-del').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const idx = parseInt(btn.dataset.idx);
      pages.splice(idx, 1);
      chrome.storage.local.set({ [STORAGE_KEY]: pages }, () => renderPages(pages));
    });
  });
}

// 图片 src 转 base64 dataURL（导出时调用，保持图片离线可用）
async function inlineImages(html) {
  const div = document.createElement('div');
  div.innerHTML = html;
  const imgs = Array.from(div.querySelectorAll('img[src]'));
  if (!imgs.length) return div.innerHTML;

  await Promise.allSettled(imgs.map(async img => {
    const src = img.getAttribute('src');
    if (!src || src.startsWith('data:')) return;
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
      // 跨域图片保留原 src，不中断流程
    }
  }));

  return div.innerHTML;
}

// 构建完整 HTML 用于导出
function buildFullHTML(pages) {
  const title = pages.length === 1 ? pages[0].title : `文档合集（${pages.length}页）`;
  const body = pages.map((p, i) => `
    <section class="page-section">
      <div class="page-header">
        <span class="page-badge">第 ${i+1} 页</span>
        <span class="page-title-inner">${escapeHTML(p.title)}</span>
        <span class="page-meta"><a href="${p.url}" target="_blank">${p.url}</a> · ${p.time}</span>
      </div>
      <div class="page-body">${p.html}</div>
    </section>
  `).join('\n');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHTML(title)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;font-size:16px;line-height:1.85;color:#1e293b;background:#f8fafc}
  .wrapper{max-width:840px;margin:0 auto;padding:40px 24px}
  h1.doc-title{font-size:26px;font-weight:800;color:#1a56db;margin-bottom:6px}
  .doc-meta{font-size:13px;color:#94a3b8;margin-bottom:36px}
  .page-section{background:#fff;border-radius:14px;padding:28px 32px;margin-bottom:24px;box-shadow:0 2px 12px rgba(0,0,0,0.06)}
  .page-header{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:20px;padding-bottom:14px;border-bottom:1px solid #e2e8f0}
  .page-badge{background:#1a56db;color:#fff;border-radius:6px;padding:3px 10px;font-size:12px;font-weight:700}
  .page-title-inner{font-size:15px;color:#1a56db;font-weight:600}
  .page-meta{font-size:11px;color:#94a3b8;margin-left:auto}
  .page-meta a{color:#94a3b8;text-decoration:none}
  .page-body h1,.page-body h2,.page-body h3,.page-body h4{margin:20px 0 10px;font-weight:700;color:#1e293b;line-height:1.4}
  .page-body h1{font-size:24px}.page-body h2{font-size:20px}.page-body h3{font-size:17px}.page-body h4{font-size:15px}
  .page-body p{margin:0 0 14px;color:#334155}
  .page-body ul,.page-body ol{margin:0 0 14px 24px;color:#334155}
  .page-body li{margin-bottom:6px}
  .page-body a{color:#1a56db;text-decoration:none}
  .page-body img{max-width:100%;height:auto;border-radius:8px;margin:12px 0;display:block}
  .page-body pre,.page-body code{font-family:"JetBrains Mono","Fira Code",monospace;font-size:13px;background:#f1f5f9;border-radius:6px}
  .page-body pre{padding:14px 16px;overflow-x:auto;margin:12px 0}
  .page-body code{padding:2px 6px}
  .page-body table{width:100%;border-collapse:collapse;margin:14px 0;font-size:14px}
  .page-body th{background:#f0f7ff;color:#1a56db;font-weight:600}
  .page-body th,.page-body td{border:1px solid #e2e8f0;padding:8px 12px;text-align:left}
  .page-body blockquote{border-left:4px solid #1a56db;padding:12px 16px;background:#f0f7ff;margin:14px 0;border-radius:0 8px 8px 0;color:#334155}
  @media print{body{background:#fff}.page-section{box-shadow:none;border:1px solid #e2e8f0}}
</style>
</head>
<body>
<div class="wrapper">
  <h1 class="doc-title">📄 ${escapeHTML(title)}</h1>
  <div class="doc-meta">共 ${pages.length} 页 &nbsp;·&nbsp; 由文档抓取器 v${VERSION} 导出 &nbsp;·&nbsp; ${new Date().toLocaleString('zh-CN')}</div>
  ${body}
</div>
</body>
</html>`;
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
  @page {
    size: A4;
    margin: 18mm 15mm 18mm 15mm;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, "PingFang SC", "Microsoft YaHei", "SimSun", sans-serif;
    font-size: 14px; line-height: 1.8; color: #1e293b; background: #fff;
  }
  .doc-title { font-size: 22px; font-weight: 800; color: #1a56db; margin-bottom: 4px; }
  .doc-meta { font-size: 12px; color: #94a3b8; margin-bottom: 28px; padding-bottom: 12px; border-bottom: 2px solid #e2e8f0; }
  .page-section { margin-bottom: 28px; page-break-inside: avoid; }
  .page-section + .page-section { padding-top: 20px; border-top: 1px dashed #cbd5e1; }
  .page-header { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0; }
  .page-badge { background: #1a56db; color: #fff; border-radius: 5px; padding: 2px 9px; font-size: 11px; font-weight: 700; }
  .page-title-inner { font-size: 14px; color: #1a56db; font-weight: 600; }
  .page-meta { font-size: 10px; color: #94a3b8; margin-left: auto; word-break: break-all; }
  .page-body h1, .page-body h2, .page-body h3, .page-body h4 { margin: 16px 0 8px; font-weight: 700; color: #1e293b; line-height: 1.4; page-break-after: avoid; }
  .page-body h1 { font-size: 20px; } .page-body h2 { font-size: 17px; }
  .page-body h3 { font-size: 15px; } .page-body h4 { font-size: 14px; }
  .page-body p { margin: 0 0 10px; color: #334155; }
  .page-body ul, .page-body ol { margin: 0 0 10px 22px; color: #334155; }
  .page-body li { margin-bottom: 4px; }
  .page-body a { color: #1a56db; text-decoration: none; word-break: break-all; }
  .page-body img { max-width: 100%; height: auto; display: block; margin: 10px 0; page-break-inside: avoid; }
  .page-body pre { font-family: "JetBrains Mono","Fira Code","Courier New",monospace; font-size: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 14px; overflow-x: auto; margin: 10px 0; white-space: pre-wrap; word-break: break-all; page-break-inside: avoid; }
  .page-body code { font-family: "JetBrains Mono","Fira Code","Courier New",monospace; font-size: 12px; background: #f1f5f9; border-radius: 4px; padding: 1px 5px; }
  .page-body pre code { background: transparent; padding: 0; }
  .page-body table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; page-break-inside: avoid; }
  .page-body th { background: #f0f7ff; color: #1a56db; font-weight: 600; }
  .page-body th, .page-body td { border: 1px solid #e2e8f0; padding: 7px 10px; text-align: left; }
  .page-body blockquote { border-left: 4px solid #1a56db; padding: 10px 14px; background: #f0f7ff; margin: 12px 0; border-radius: 0 6px 6px 0; color: #334155; }
  .print-tip { display: block; font-size: 12px; color: #64748b; text-align: center; padding: 20px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; margin-bottom: 20px; }
  @media print { .print-tip { display: none; } }
</style>
</head>
<body>
<div class="print-tip">
  💡 正在准备打印预览 — 点击浏览器打印对话框中的「<strong>目标打印机</strong>」，选择「<strong>另存为 PDF</strong>」即可保存为 PDF 文件
</div>
<h1 class="doc-title">📄 ${escapeHTML(title)}</h1>
<div class="doc-meta">共 ${pages.length} 页 &nbsp;·&nbsp; 由文档抓取器 v${VERSION} 导出 &nbsp;·&nbsp; ${new Date().toLocaleString('zh-CN')}</div>
${body}
<script>
  // 延迟触发打印，确保样式和内容完全加载
  window.addEventListener('load', function() {
    setTimeout(function() { window.print(); }, 500);
  });
<\/script>
</body>
</html>`;
}

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

// ─── 事件绑定 ─────────────────────────────────────────────────
document.getElementById('btn-export-html').addEventListener('click', async () => {
  loadPages(async pages => {
    if (!pages.length) return;
    const btn = document.getElementById('btn-export-html');
    btn.disabled = true;
    btn.innerHTML = '⏳ 处理图片中…';
    try {
      const inlinedPages = await Promise.all(pages.map(async p => ({
        ...p, html: await inlineImages(p.html)
      })));
      const html = buildFullHTML(inlinedPages);
      const name = (pages.length === 1 ? pages[0].title : `文档合集_${pages.length}页`).replace(/[\\/:*?"<>|]/g, '_');
      downloadBlob(html, `${name}_${formatDate()}.html`, 'text/html;charset=utf-8');
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" stroke="white" stroke-width="2" stroke-linecap="round"/></svg> 导出 HTML`;
    }
  });
});

document.getElementById('btn-export-txt').addEventListener('click', () => {
  loadPages(pages => {
    if (!pages.length) return;
    const txt = pages.map((p, i) => {
      const text = new DOMParser().parseFromString(p.html, 'text/html').body.innerText;
      return `【第 ${i+1} 页】${p.title}\n来源：${p.url}\n时间：${p.time}\n${'─'.repeat(50)}\n${text}\n`;
    }).join('\n' + '═'.repeat(60) + '\n\n');
    downloadBlob(txt, `文档_${formatDate()}.txt`, 'text/plain;charset=utf-8');
  });
});

document.getElementById('btn-export-pdf').addEventListener('click', async () => {
  loadPages(async pages => {
    if (!pages.length) return;
    const btn = document.getElementById('btn-export-pdf');
    btn.disabled = true;
    btn.innerHTML = '⏳ 处理图片中…';
    try {
      const inlinedPages = await Promise.all(pages.map(async p => ({
        ...p, html: await inlineImages(p.html)
      })));
      const html = buildPrintHTML(inlinedPages);
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      chrome.tabs.create({ url }, () => {
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" stroke="#dc2626" stroke-width="2"/><path d="M14 2v6h6" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/><path d="M9 13h1.5a1.5 1.5 0 010 3H9v-3zM9 16v2M15 13v5M12 13v2.5a1.5 1.5 0 003 0" stroke="#dc2626" stroke-width="1.5" stroke-linecap="round"/></svg> 导出 PDF`;
    }
  });
});

document.getElementById('btn-clear').addEventListener('click', () => {
  if (!confirm('确定清空所有已抓取内容？')) return;
  chrome.storage.local.remove(STORAGE_KEY, () => {
    chrome.runtime.sendMessage({ type: 'UPDATE_BADGE', count: 0 });
    loadPages(renderPages);
  });
});

// 初始化渲染
loadPages(renderPages);
