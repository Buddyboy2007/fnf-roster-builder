// Pointer-events drag and drop that works the same for mouse, pen and touch.
// Sources: library cards ([data-drag-id]) and filled slots ([data-slot][data-id]). Targets: slots.
// Mouse drags start after a few pixels; touch drags start after a short press-and-hold, so a swipe on the
// library still scrolls the page. Dropping a slot's fighter outside the lineup removes them.

const MOVE_PX = 6, HOLD_MS = 280, EDGE_PX = 70, SCROLL_MAX = 22;

export function initDrag(root, { onDrop, ghost, lineupSel = '.lineup', topSel = '.topbar' }) {
  let st = null; // { id, fromSlot, el, x0, y0, timer, active, ghostEl, over, pointerId, touch }

  const slotAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-slot]') || null;

  function begin() {
    if (!st || st.active) return;
    st.active = true;
    st.el.classList.add('dragging');
    document.body.classList.add('is-dragging');
    const g = document.createElement('div');
    g.className = 'ghost';
    g.innerHTML = ghost(st.id);
    const tc = st.el.style.getPropertyValue('--tierColor');
    if (tc) g.style.setProperty('--tierColor', tc);
    document.body.appendChild(g);
    st.ghostEl = g;
    place(st.x, st.y);
    autoScroll();
    if (navigator.vibrate && st.touch) try { navigator.vibrate(12); } catch { /* not allowed: fine */ }
  }

  function place(x, y) {
    if (!st?.ghostEl) return;
    st.ghostEl.style.left = x + 'px'; st.ghostEl.style.top = y + 'px';
    const s = slotAt(x, y);
    if (s !== st.over) { st.over?.classList.remove('over'); s?.classList.add('over'); st.over = s; }
  }

  // Near the top or bottom edge, scroll the page so an off-screen lineup can be reached mid-drag.
  function autoScroll() {
    if (!st?.active) return;
    // The edge zone starts under any sticky header, which would otherwise cover the slots.
    const top = document.querySelector(topSel)?.getBoundingClientRect().bottom || 0;
    const h = innerHeight, y = st.y;
    const v = y < top + EDGE_PX ? -(top + EDGE_PX - y) : y > h - EDGE_PX ? (y - (h - EDGE_PX)) : 0;
    if (v) { scrollBy(0, Math.max(-SCROLL_MAX, Math.min(SCROLL_MAX, v / 3 | 0 || Math.sign(v)))); place(st.x, st.y); }
    st.raf = requestAnimationFrame(autoScroll);
  }

  function end(drop) {
    if (!st) return;
    clearTimeout(st.timer); cancelAnimationFrame(st.raf);
    const was = st;
    st = null;
    document.body.classList.remove('is-dragging');
    was.el.classList.remove('dragging');
    was.over?.classList.remove('over');
    was.ghostEl?.remove();
    if (!was.active) return;
    // Swallow the click that follows a drag, so dropping does not also open the spotlight.
    const eat = e => { e.stopPropagation(); e.preventDefault(); };
    window.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', eat, { capture: true }), 50);
    if (!drop) return;
    const target = slotAt(was.x, was.y);
    const inLineup = document.elementFromPoint(was.x, was.y)?.closest?.(lineupSel);
    const to = target ? +target.dataset.slot : null;
    if (to != null || was.fromSlot != null) onDrop({ id: was.id, fromSlot: was.fromSlot, toSlot: to, outside: !inLineup });
  }

  root.addEventListener('pointerdown', e => {
    if (e.button !== 0 || st) return;
    if (e.target.closest('button,input,select,a')) return;
    const el = e.target.closest('[data-drag-id],[data-slot][data-id]');
    if (!el) return;
    const fromSlot = el.dataset.slot != null ? +el.dataset.slot : null;
    st = { id: el.dataset.dragId || el.dataset.id, fromSlot, el, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
           active: false, touch: e.pointerType === 'touch', pointerId: e.pointerId };
    // Touch on a library card waits for a hold so the page can still scroll; slots start straight away.
    if (st.touch && fromSlot == null) st.timer = setTimeout(begin, HOLD_MS);
  });

  window.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.pointerId) return;
    st.x = e.clientX; st.y = e.clientY;
    if (!st.active) {
      const moved = Math.hypot(e.clientX - st.x0, e.clientY - st.y0) > MOVE_PX;
      if (!moved) return;
      if (st.touch && st.fromSlot == null) { clearTimeout(st.timer); st = null; return; } // it was a scroll
      begin();
    }
    e.preventDefault();
    place(e.clientX, e.clientY);
  }, { passive: false });

  // While a touch drag is live, stop the page from scrolling under the finger.
  window.addEventListener('touchmove', e => { if (st?.active) e.preventDefault(); }, { passive: false });
  // Stop the browser's native image drag: it would steal the gesture and fire pointercancel.
  root.addEventListener('dragstart', e => { if (e.target.closest('[data-drag-id],[data-slot]')) e.preventDefault(); });
  // A held card should not pop the long-press context menu.
  root.addEventListener('contextmenu', e => { if (st) e.preventDefault(); });
  window.addEventListener('pointerup', e => { if (st && e.pointerId === st.pointerId) end(true); });
  window.addEventListener('pointercancel', () => end(false));
  window.addEventListener('keydown', e => { if (e.key === 'Escape') end(false); });

  return { get active() { return !!st?.active; } };
}
