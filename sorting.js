function chartItemKey(item, type) {
  return type === 'albums' ? `album:${item.id}` : `song:${item.id}:${item.position}`;
}
function applyChartOrder(items, order, type) {
  const positions = new Map(order.map((key, index) => [key, index]));
  return [...items].sort((a, b) => (positions.get(chartItemKey(a, type)) ?? Infinity) - (positions.get(chartItemKey(b, type)) ?? Infinity));
}
function moveChartSelection(keys, selected, target, after) {
  if (selected.has(target) || !keys.includes(target)) return keys;
  const moving = keys.filter(key => selected.has(key));
  const remaining = keys.filter(key => !selected.has(key));
  remaining.splice(remaining.indexOf(target) + (after ? 1 : 0), 0, ...moving);
  return remaining.every((key, index) => key === keys[index]) ? keys : remaining;
}

// Pointer events work with mouse and with the explicit touch drag handle.
function installChartDrag({active, selection, select, move}) {
  let drag = null;
  let suppressClick = false;
  let scrollFrame = null;
  let line = null;
  const clearMarks = () => { if (line) line.hidden = true; };
  function markTarget(card, after) {
    // A poster grid has no meaningful place between two rows, so the mark is
    // only drawn in the list.
    if (card.closest('.poster')) return;
    const host = card.parentElement;
    const rect = card.getBoundingClientRect(), hostRect = host.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(host).rowGap) || 0;
    if (!line) { line = document.createElement('div'); line.className = 'drop-line'; line.setAttribute('aria-hidden', 'true'); }
    if (line.parentElement !== host) host.append(line);
    line.hidden = false;
    line.style.top = `${(after ? rect.bottom + gap / 2 : rect.top - gap / 2) - hostRect.top}px`;
  }
  function findTarget(x, y) {
    const card = document.elementFromPoint(x, y)?.closest('[data-sort-key]');
    clearMarks();
    if (!card) return null;
    const picked = selection();
    const cards = [...card.parentElement.children].filter(node => node.dataset?.sortKey);
    const rect = card.getBoundingClientRect();
    let target = card, after = y > rect.top + rect.height / 2;
    if (picked.has(card.dataset.sortKey)) {
      // Over the dragged group the mark snaps to the nearest row outside it, so
      // the indicator shows where the group sits instead of disappearing.
      const index = cards.indexOf(card);
      const before = cards.slice(0, index).reverse().find(node => !picked.has(node.dataset.sortKey));
      const next = cards.slice(index + 1).find(node => !picked.has(node.dataset.sortKey));
      if (after) { if (next) { target = next; after = false; } else if (before) { target = before; after = true; } else return null; }
      else if (before) { target = before; after = true; }
      else if (next) { target = next; after = false; }
      else return null;
    }
    markTarget(target, after);
    return {key: target.dataset.sortKey, after};
  }
  function autoScroll() {
    if (!drag?.started) return;
    const box = drag.scroller === document.scrollingElement ? {top: 0, bottom: innerHeight} : drag.scroller.getBoundingClientRect();
    const speed = drag.y < box.top + 70 ? -14 : drag.y > box.bottom - 70 ? 14 : 0;
    if (speed) { drag.scroller.scrollBy(0, speed); drag.target = findTarget(drag.x, drag.y); }
    scrollFrame = requestAnimationFrame(autoScroll);
  }
  document.addEventListener('pointerdown', event => {
    // The cover is a button for its own tools, but in sort mode the whole row
    // is a drag surface, so it does not opt out here.
    if (!active() || event.button !== 0 || event.target.closest('input,button:not(.cover-button)')) return;
    const card = event.target.closest('[data-sort-key]');
    if (!card || (event.pointerType !== 'mouse' && !event.target.closest('.drag-handle'))) return;
    // Cancel native text selection before the drag threshold is reached.
    event.preventDefault();
    window.getSelection()?.removeAllRanges();
    // The list scrolls inside its own pane on wide screens.
    const pane = card.closest('.library__scroll');
    const scroller = pane && /auto|scroll/.test(getComputedStyle(pane).overflowY) ? pane : document.scrollingElement;
    drag = {key: card.dataset.sortKey, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, id: event.pointerId, scroller};
  }, {passive: false});
  document.addEventListener('selectstart', event => {
    const target = event.target.nodeType === 1 ? event.target : event.target.parentElement;
    if (active() && target?.closest('[data-sort-key]') && !target.closest('input,button:not(.cover-button)')) event.preventDefault();
  });
  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.x = event.clientX; drag.y = event.clientY;
    if (!drag.started && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) > 6) {
      drag.started = true;
      if (!selection().has(drag.key)) select(new Set([drag.key]));
      document.body.classList.add('chart-dragging');
      autoScroll();
    }
    if (drag.started) { event.preventDefault(); drag.target = findTarget(drag.x, drag.y); }
  }, {passive: false});
  function end(event) {
    if (!drag) return;
    const finished = drag; drag = null;
    cancelAnimationFrame(scrollFrame); clearMarks(); document.body.classList.remove('chart-dragging');
    if (finished.started) {
      suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
      if (event.type === 'pointerup' && finished.target) move(finished.target.key, finished.target.after);
    }
  }
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  window.addEventListener('blur', end);
  document.addEventListener('click', event => { if (suppressClick) { event.preventDefault(); event.stopPropagation(); } }, true);
  document.addEventListener('dragstart', event => { if (active() && event.target.closest('[data-sort-key]')) event.preventDefault(); });
}
