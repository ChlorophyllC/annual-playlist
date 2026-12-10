const $ = selector => document.querySelector(selector);
const input = $('#playlist-url');
const importButton = $('#import');
const startInput = $('#playlist-start');
const endInput = $('#playlist-end');
const nextButton = $('#import-next');
const status = $('#status');
const savedKey = 'annual-playlist:last-import';
const welcome = $('#welcome');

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
      if (panel) panel.hidden = !selected;
    }
  };
  tablist.addEventListener('click', event => {
    const tab = event.target.closest(tabSelector);
    if (tab) activate(nameOf(tab));
  });
  tablist.addEventListener('keydown', event => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const index = tabs.indexOf(document.activeElement);
    if (index < 0) return;
    event.preventDefault();
    const next = tabs[(index + step + tabs.length) % tabs.length];
    next.focus();
    activate(nameOf(next));
  });
  activate(nameOf(tabs[0]));
  return activate;
}
const activatePanelTab = setupTabs($('.panel__tabs'), '[data-tab]');
const activateAddTab = setupTabs($('.dialog__tabs'), '[data-add-tab]');

const addDialog = $('#add-dialog');
function openAdd(tab = 'netease') {
  activateAddTab(tab);
  if (!addDialog.open) addDialog.showModal();
}
$('#open-add').addEventListener('click', () => openAdd());
$('#add-close').addEventListener('click', () => addDialog.close());
addDialog.addEventListener('click', event => {
  if (event.target === addDialog) addDialog.close();
});
function requestExport() {
  activatePanelTab('export');
  $('#export-button').click();
}
$('#export-primary').addEventListener('click', requestExport);

function closeWelcome() { welcome.hidden = true; }
function showWelcome(hasDraft) {
  welcome.hidden = false;
  $('#welcome-first').hidden = hasDraft;
  $('#welcome-existing').hidden = !hasDraft;
  $('#welcome-title').textContent = hasDraft ? '发现上次的榜单' : '把这一年的音乐，整理成你的榜单。';
  $('#welcome-copy').textContent = hasDraft ? '本设备保存了上次的编辑内容，要继续使用吗？' : '选择已有歌单，或从零开始添加歌曲和专辑。';
}
$('#welcome-import').addEventListener('click', () => { closeWelcome(); openAdd('netease'); input.focus(); });
$('#welcome-new').addEventListener('click', () => { closeWelcome(); openAdd('new'); $('#new-title').focus(); });
$('#welcome-enter').addEventListener('click', closeWelcome);
$('#welcome-clear').addEventListener('click', async () => { await ChartAssets.clear(); localStorage.removeItem(savedKey); location.reload(); });
$('#mobile-save').addEventListener('click', () => $('#project-export').click());
$('#mobile-export').addEventListener('click', requestExport);

const undoBar = $('#undo-bar');
let undoSnapshot = null;
window.addEventListener('chart-deleted', event => {
  undoSnapshot = event.detail;
  $('#undo-message').textContent = `已删除「${event.detail.name}」`;
  undoBar.hidden = false;
  clearTimeout(window.undoTimer);
  window.undoTimer = setTimeout(() => { undoSnapshot = null; undoBar.hidden = true; }, 8000);
});
$('#undo-delete').addEventListener('click', async () => {
  if (!undoSnapshot) return;
  const snapshot = undoSnapshot; undoSnapshot = null; undoBar.hidden = true;
  await window.loadProjectState(snapshot.before);
  showStatus('已撤销删除，条目和相关设置已恢复。');
});
window.addEventListener('beforeunload', event => {
  if ($('#workspace-save')?.textContent === '正在保存…') { event.preventDefault(); event.returnValue = ''; }
});

let statusTimer;
function showStatus(message, error = false) {
  clearTimeout(statusTimer);
  status.hidden = false; status.textContent = message; status.className = `status${error ? ' error' : ''}`;
  statusTimer = setTimeout(() => { status.hidden = true; }, error ? 12000 : 8000);
}
function setSaveState(text, error = false) { const node = $('#workspace-save'); node.textContent = text; node.style.color = error ? '#983b27' : ''; }
function updateWorkspaceStatus(data) {
  const name = $('#workspace-name'), meta = $('#workspace-meta');
  if (!data?.playlist) { name.textContent = '准备开始'; meta.textContent = '选择导入歌单或从零开始'; return; }
  const count = data.items?.length || 0;
  const type = data.preferredType === 'albums' ? '专辑榜' : '歌曲榜';
  name.textContent = data.playlist.name || '未命名歌单';
  meta.textContent = `${type} · ${count} 项 · 可继续编辑`;
}
window.updateImportedData = async (data, replace = false) => {
  // Keep the draft usable even when device storage is full; report the failure.
  window.dispatchEvent(new CustomEvent(replace ? 'playlist-loaded' : 'playlist-updated', {detail: data}));
  try { setSaveState('正在保存…'); await ChartAssets.store(data); setSaveState('已保存'); }
  catch (_) { setSaveState('保存失败', true); showStatus('设备空间不足或浏览器禁止保存，请下载工程文件备份。', true); throw new Error('自动保存失败，请下载工程文件'); }
};
async function importPlaylist(append = false) {
  // The dialog sits in the top layer, so a page-level toast would stay hidden
  // behind it; import progress has to be reported inside the dialog.
  const dialogStatus = $('#manual-status');
  const start = Math.max(1, Number(startInput.value) || 1), end = Math.max(start, Number(endInput.value) || start + 99);
  if (end - start + 1 > 100) { dialogStatus.textContent = '每次最多导入 100 首，请调整起止位置。'; return; }
  importButton.disabled = true; nextButton.disabled = true; dialogStatus.textContent = `正在读取第 ${start}–${end} 首，并匹配歌曲详情…`;
  try {
    const response = await fetch(ChartAssets.api('api/import'), {cache:'no-store',method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:input.value,start,end})});
    const data = await response.json(); if (!response.ok) throw new Error(data.error || '导入失败');
    let result = data;
    const previous = window.getProjectState().playlist;
    if (append && previous?.playlist?.id === data.playlist.id) {
      const existing = new Map(previous.items.map(item => [Number(item.position), item]));
      data.items.forEach(item => existing.set(Number(item.position), item));
      result = {...data, items: [...existing.values()].sort((a,b) => a.position - b.position)};
    } else window.dispatchEvent(new CustomEvent('playlist-refresh', {detail: data.playlist.id}));
    await window.updateImportedData(result, true); updateWorkspaceStatus(result);
    if (data.hasMore) { startInput.value = data.rangeEnd + 1; endInput.value = Math.min(data.rangeEnd + 100, data.sourceCount); }
    nextButton.disabled = !data.hasMore;
    dialogStatus.textContent = `已读取第 ${data.rangeStart}–${data.rangeEnd} 首，匹配 ${data.items.filter(x=>x.matched).length} 首；当前已保存 ${result.items.length} 首。${data.hasMore ? '可以继续导入下一页。' : '已到歌单末尾。'}`;
  } catch (error) { dialogStatus.textContent = error.message; nextButton.disabled = false; } finally { importButton.disabled = !ChartAssets.localServer(); }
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
    if (data) { updateWorkspaceStatus(data); window.dispatchEvent(new CustomEvent('playlist-loaded', {detail: data})); showStatus('已恢复上次草稿（保存在此设备）。'); setSaveState('已保存'); showWelcome(true); }
    else showWelcome(false);
  } catch (_) { showStatus('浏览器未能读取本地草稿，仍可导入工程文件。', true); }
})();
