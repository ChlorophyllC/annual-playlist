const $ = selector => document.querySelector(selector);
const input = $('#playlist-url');
const importButton = $('#import');
const startInput = $('#playlist-start');
const endInput = $('#playlist-end');
const nextButton = $('#import-next');
const status = $('#status');
const savedKey = 'annual-playlist:last-import';
const welcome = $('#welcome');

// Appearance: light in daylight, dark at night, unless the user picks one.
const appearanceKey = 'annual-playlist:appearance';
function resolveAppearance(saved) {
  if (saved !== 'auto') return saved;
  const hour = new Date().getHours();
  return hour >= 6 && hour < 18 ? 'light' : 'dark';
}
function applyAppearance() {
  const saved = document.documentElement.dataset.appearance || 'auto';
  const resolved = resolveAppearance(saved);
  document.documentElement.dataset.theme = resolved;
  document.querySelectorAll('#appearance [data-appearance]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.appearance === saved)));
  $('#appearance [data-appearance=auto]').title = `自动（现在显示${resolved === 'light' ? '浅色' : '深色'}）`;
}
document.querySelectorAll('#appearance [data-appearance]').forEach(button => button.addEventListener('click', () => {
  document.documentElement.dataset.appearance = button.dataset.appearance;
  try { localStorage.setItem(appearanceKey, button.dataset.appearance); } catch (_) {}
  applyAppearance();
}));
applyAppearance();
setInterval(applyAppearance, 60000);

// Tabs replace the old accordion: one visible panel per tablist, arrow keys move
// between tabs, and every control stays reachable without expanding anything.
function setupTabs(tablist, tabSelector) {
  const tabs = [...tablist.querySelectorAll(tabSelector)];
  const nameOf = tab => tab.dataset.tab || tab.dataset.addTab;
  const activate = name => {
    for (const tab of tabs) {
      const selected = nameOf(tab) === name;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute('aria-controls'));
      if (panel && tab.dataset.tab !== 'library') panel.hidden = !selected;
    }
    if (tablist.classList.contains('panel__tabs')) {
      document.body.dataset.panel = name;
      if (matchMedia('(max-width:899px)').matches) {
        window.scrollTo(0, 0);
        if (name !== 'library' && document.body.classList.contains('sorting-mode')) $('#list-browse').click();
      }
    }
  };
  tablist.addEventListener('click', event => {
    const tab = event.target.closest(tabSelector);
    if (tab) activate(nameOf(tab));
  });
  tablist.addEventListener('keydown', event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const visible = tabs.filter(tab => tab.getClientRects().length);
    const index = visible.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next = visible[(index + step + visible.length) % visible.length];
    next.focus();
    activate(nameOf(next));
  });
  activate(nameOf(tabs[0]));
  return activate;
}
const activateAddTab = setupTabs($('.dialog__tabs'), '[data-add-tab]');
const selectPanel = setupTabs($('.panel__tabs'), '[data-tab]');
matchMedia('(max-width:899px)').addEventListener('change', event => {
  if (!event.matches && document.body.dataset.panel === 'library') selectPanel('chart');
  if (event.matches && document.body.classList.contains('sorting-mode')) selectPanel('library');
});

const addDialog = $('#add-dialog');
function openAdd(tab = 'netease') {
  activateAddTab(tab);
  $('#manual-status').textContent = '';
  if (!addDialog.open) addDialog.showModal();
}
$('#open-add').addEventListener('click', () => openAdd());
$('#add-close').addEventListener('click', () => addDialog.close());
addDialog.addEventListener('click', event => {
  if (event.target === addDialog) addDialog.close();
});
// Every entry point exports with the settings currently shown in the panel.
// Switching tabs here would move the user away from what they were editing.
$('#export-primary').addEventListener('click', event => window.runExport(event.currentTarget));


function closeWelcome() { welcome.hidden = true; }
function showWelcome(hasDraft) {
  welcome.hidden = false;
  $('#welcome-art').hidden = hasDraft;
  $('#welcome-first').hidden = hasDraft;
  $('#welcome-existing').hidden = !hasDraft;
  $('#welcome-title').textContent = hasDraft ? '发现上次的榜单' : '把这一年的音乐，整理成你的榜单。';
  $('#welcome-copy').textContent = hasDraft ? '本设备保存了上次的编辑内容，要继续使用吗？' : '选择已有歌单，或从零开始添加歌曲和专辑。';
}
$('#welcome-import').addEventListener('click', () => { closeWelcome(); openAdd('netease'); input.focus(); });
$('#welcome-new').addEventListener('click', () => { closeWelcome(); openAdd('new'); $('#new-title').focus(); });
$('#welcome-enter').addEventListener('click', closeWelcome);
$('#welcome-clear').addEventListener('click', async () => { await ChartAssets.clear(); localStorage.removeItem(savedKey); location.reload(); });
$('#welcome-demo').addEventListener('click', closeWelcome);

const undoBar = $('#undo-bar');
let undoTimer;
window.addEventListener('chart-deleted', event => {
  $('#undo-message').textContent = `已删除「${event.detail.name}」`;
  status.hidden = true;
  undoBar.hidden = false;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undoBar.hidden = true; }, 8000);
});
// The restore action belongs to one specific delete. Retire it as soon as
// a different operation reaches the top of the history.
window.addEventListener('history-changed', () => { undoBar.hidden = true; });
$('#undo-delete').addEventListener('click', () => {
  if (!undoBar.hidden) window.chartHistory.undo();
  undoBar.hidden = true;
});

const activeHistory = () => Creation.active ? Creation : window.chartHistory;
$('#history-undo').addEventListener('click', () => activeHistory().undo());
$('#history-redo').addEventListener('click', () => activeHistory().redo());
window.addEventListener('keydown', event => {
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) activeHistory().redo(); else activeHistory().undo();
});
window.addEventListener('beforeunload', event => {
  if ($('#workspace-save')?.textContent === '正在保存…') { event.preventDefault(); event.returnValue = ''; }
});

// One feedback channel for every action: results go to the toast, and progress
// goes to the control that started it. An open dialog sits in the top layer and
// covers the page toast, so messages are routed to its status line instead.
const statusText = $('#status-text');
let statusTimer;
function showStatus(message, error = false) {
  const dialogStatus = document.querySelector('dialog[open] .dialog__status');
  if (dialogStatus) { dialogStatus.textContent = message; dialogStatus.classList.toggle('is-error', error); return; }
  clearTimeout(statusTimer);
  if (!undoBar.hidden) undoBar.hidden = true;
  statusText.textContent = message; status.hidden = false;
  status.classList.toggle('error', error);
  statusTimer = setTimeout(() => { status.hidden = true; }, error ? 12000 : 8000);
  return statusText;
}
// Reuse the footer invitation once per page, without storing a preference.
let exportThanksShown = false;
function showExportSuccess(message) {
  const toast = showStatus(message);
  if (exportThanksShown || !toast) return;
  toast.append($('.site-footer .footer-support').cloneNode(true));
  exportThanksShown = true;
}
$('#status-close').addEventListener('click', () => { clearTimeout(statusTimer); status.hidden = true; });
function setBusy(node, text) {
  if (!node) return;
  if (!node.classList.contains('is-busy')) node.dataset.label = node.textContent;
  node.textContent = text;
  node.classList.add('is-busy');
  if ('disabled' in node) node.disabled = true;
}
function clearBusy(node) {
  if (!node?.classList.contains('is-busy')) return;
  node.classList.remove('is-busy');
  node.textContent = node.dataset.label;
  if ('disabled' in node) node.disabled = false;
}
function setSaveState(text, error = false) { const node = $('#workspace-save'); node.textContent = text; node.classList.toggle('is-error', error); }
window.updateWorkspaceStatus = (name, chartType, count, sample) => {
  $('#workspace-name').textContent = name || '未命名榜单';
  $('#workspace-meta').textContent = `${sample ? '示例 · ' : ''}${chartType === 'albums' ? '专辑榜' : '歌曲榜'} · ${count} 项`;
};
window.updateImportedData = async (data, replace = false) => {
  // Keep the draft usable even when device storage is full; report the failure.
  window.dispatchEvent(new CustomEvent(replace ? 'playlist-loaded' : 'playlist-updated', {detail: data}));
  return window.saveDraft(data);
};
window.saveDraft = async data => {
  try { setSaveState('正在保存…'); await ChartAssets.store(data); setSaveState('已保存'); }
  catch (_) { setSaveState('保存失败', true); showStatus('设备空间不足或浏览器禁止保存，请下载工程文件备份。', true); throw new Error('自动保存失败，请下载工程文件'); }
};
// Only remote source rows participate in pagination. Older projects stored
// manual/search entries with a source but without a localId.
function mergePlaylistPage(previous, incoming) {
  const local = [], remote = new Map();
  for (const item of previous.items) {
    if (item.localId || item.kind || item.source) local.push(item);
    else remote.set(Number(item.position), item);
  }
  for (const item of incoming.items) remote.set(Number(item.position), item);
  const items = [...remote.values()].sort((a, b) => a.position - b.position).concat(local);
  return {...previous, ...incoming, items, coverOverrides: previous.coverOverrides};
}
function syncImportRange(data) {
  nextButton.disabled = !ChartAssets.localServer() || !data.hasMore;
  if (data.hasMore) {
    startInput.value = data.rangeEnd + 1;
    endInput.value = Math.min(data.rangeEnd + 100, data.sourceCount);
  }
}
window.addEventListener('playlist-loaded', event => {
  const data = event.detail;
  if (data.hasMore && /^\d+$/.test(String(data.playlist.id))) {
    input.value = 'https://music.163.com/playlist?id=' + data.playlist.id;
  }
  syncImportRange(data);
});
async function importPlaylist(append = false) {
  const start = Math.max(1, Number(startInput.value) || 1), end = Math.max(start, Number(endInput.value) || start + 99);
  if (end - start + 1 > 100) { showStatus('每次最多导入 100 首，请调整起止位置。', true); return; }
  let hasMore = !nextButton.disabled;
  const trigger = append ? nextButton : importButton;
  setBusy(trigger, `正在读取 ${start}–${end}…`);
  importButton.disabled = nextButton.disabled = true;
  try {
    const response = await fetch(ChartAssets.api('api/import'), {cache:'no-store',method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:input.value,start,end})});
    const data = await response.json(); if (!response.ok) throw new Error(data.error || '导入失败');
    let result = data;
    const previous = window.getProjectState().playlist;
    if (append) {
      if (!previous || previous.playlist.id !== data.playlist.id) {
        throw new Error('当前榜单与链接不一致，请用原歌单链接继续导入。');
      }
      result = mergePlaylistPage(previous, data);
    } else {
      if (window.hasUserChart() && previous.items.length && !confirm('导入指定区间会替换当前榜单。要继续吗？')) return;
      window.dispatchEvent(new CustomEvent('playlist-refresh', {detail: data.playlist.id}));
    }
    if (append) await window.appendChartPage(result);
    else await window.updateImportedData(result, true);
    hasMore = data.hasMore;
    syncImportRange(result);
    showStatus(`已读取第 ${data.rangeStart}–${data.rangeEnd} 首，匹配 ${data.items.filter(x=>x.matched).length} 首；当前已保存 ${result.items.length} 首。${hasMore ? '可以继续导入下一页。' : '已到歌单末尾。'}`);
  } catch (error) { showStatus(error.message, true); } finally {
    clearBusy(trigger);
    importButton.disabled = !ChartAssets.localServer();
    nextButton.disabled = !hasMore;
  }
}
importButton.addEventListener('click', () => importPlaylist(false));
nextButton.addEventListener('click', () => importPlaylist(true));
input.addEventListener('keydown', event => { if (event.key === 'Enter' && !importButton.disabled) importPlaylist(false); });
if (!ChartAssets.localServer()) {
  importButton.disabled = true; input.disabled = true;
  nextButton.disabled = true;
  input.closest('section').querySelector('.hint').textContent = '此静态版本支持手动添加与工程文件。网易云链接导入需运行本地服务，详见使用说明。';
}
$('#clear').addEventListener('click', async () => {
  await ChartAssets.clear(); localStorage.removeItem(savedKey);
  location.reload();
});
window.draftReady = (async () => {
  try {
    let data = await ChartAssets.restore();
    if (!data) { data = JSON.parse(localStorage.getItem(savedKey) || 'null'); if (data) { await ChartAssets.store(data); localStorage.removeItem(savedKey); } }
    if (data) { window.dispatchEvent(new CustomEvent('playlist-loaded', {detail: data})); showStatus('已恢复上次草稿（保存在此设备）。'); setSaveState('已保存'); showWelcome(true); }
    else showWelcome(false);
  } catch (_) { showStatus('浏览器未能读取本地草稿，仍可导入工程文件。', true); }
})();
