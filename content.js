(() => {
  if (window.__fontSpyLoaded) return;
  window.__fontSpyLoaded = true;

  let active     = false;
  let floater    = null;   // the single following tooltip
  let lastTarget = null;
  let pinnedTips = [];     // array of stuck tooltips
  let tipCounter = 0;

  const svgCopy  = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
  const svgCheck = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
  const svgClose = `<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  const svgExp   = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
  const svgCol   = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>`;

  /* ── helpers ── */
  function isOurUI(el) {
    if (!el || !el.closest) return false;
    return !!(el.closest('#fs-floater') || el.closest('.fs-pinned'));
  }

  function rgbToHex(rgb) {
    const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!m) return rgb;
    return '#' + [m[1],m[2],m[3]].map(n=>parseInt(n).toString(16).padStart(2,'0')).join('').toUpperCase();
  }

  function pxToRem(px) {
    const base = parseFloat(getComputedStyle(document.documentElement).fontSize)||16;
    return (parseFloat(px)/base).toFixed(2).replace(/\.?0+$/,'')+'rem';
  }

  function firstFamily(f) { return f.split(',')[0].trim().replace(/['"]/g,''); }
  function cleanFamily(f) { return f.split(',').map(s=>s.trim().replace(/['"]/g,'')).filter(Boolean).join(', '); }

  function getPreview(el) {
    for (const n of el.childNodes)
      if (n.nodeType===3 && n.textContent.trim()) return n.textContent.trim().slice(0,30);
    return el.textContent.trim().slice(0,30) || 'Aa Bb 123';
  }

  function getData(el) {
    const cs  = window.getComputedStyle(el);
    const rgb = cs.color, spx = cs.fontSize, lhR = cs.lineHeight;
    let lh = lhR;
    if (lhR !== 'normal' && lhR.endsWith('px'))
      lh = `${lhR} (×${(parseFloat(lhR)/parseFloat(spx)).toFixed(2)})`;
    return {
      family:  cleanFamily(cs.fontFamily),
      first:   firstFamily(cs.fontFamily),
      sizePx:  spx, sizeRem: pxToRem(spx),
      weight:  cs.fontWeight, style: cs.fontStyle,
      colorRgb: rgb, colorHex: rgbToHex(rgb),
      lh, ls: cs.letterSpacing==='0px'?'normal':cs.letterSpacing,
      tx: cs.textTransform==='none'?'—':cs.textTransform,
      dec: cs.textDecoration.split(' ')[0],
      align: cs.textAlign, tag: el.tagName.toLowerCase(),
      preview: getPreview(el),
    };
  }

  /* ── tooltip HTML (shared by floater and pinned) ── */
  function tipHTML(d, pinned) {
    return `
      <div class="fs-tip-head">
        <div class="fs-tip-top">
          <span class="fs-family">${d.first}</span>
          <div class="fs-tip-actions">
            ${pinned ? `<button class="fs-expand-btn" title="Details">${svgExp}</button>` : ''}
            ${pinned ? `<button class="fs-close-btn" title="Remove">${svgClose}</button>` : ''}
          </div>
        </div>
        <div class="fs-row">
          <div class="fs-chip"><span class="fs-lbl">Size</span><span class="fs-val">${d.sizePx}</span></div>
          <div class="fs-chip"><span class="fs-lbl">Weight</span><span class="fs-val">${d.weight}</span></div>
          <div class="fs-chip">
            <span class="fs-lbl">Color</span>
            <span class="fs-val fs-color-val">
              <span class="fs-swatch" style="background:${d.colorRgb}"></span>${d.colorHex}
            </span>
          </div>
        </div>
        ${!pinned ? `<div class="fs-hint">⌥ Alt+Click to pin</div>` : ''}
      </div>
      <div class="fs-detail" style="display:none">
        <div class="fs-preview" style="font-family:${d.family};font-weight:${d.weight};font-style:${d.style}">${d.preview}</div>
        <div class="fs-rows">
          ${detailRows(d)}
        </div>
        <div class="fs-det-footer">
          <button class="fs-copy-all-btn">Copy All</button>
        </div>
      </div>
    `;
  }

  function detailRows(d) {
    return [
      ['Family',      d.family,    false],
      ['Size',        `${d.sizePx} / ${d.sizeRem}`, false],
      ['Weight',      d.weight,    false],
      ['Style',       d.style,     false],
      ['Color',       d.colorRgb,  true ],
      ['Line Height', d.lh,        false],
      ['Let. Space',  d.ls,        false],
      ['Transform',   d.tx,        false],
      ['Decoration',  d.dec,       false],
      ['Align',       d.align,     false],
      ['Element',     `<${d.tag}>`,false],
    ].map(([k,v,ic]) => {
      const display = ic ? `<span class="fs-cs" style="background:${v}"></span>${rgbToHex(v)}` : v;
      const copy = (ic ? rgbToHex(v) : v).replace(/"/g,'&quot;');
      return `<div class="fs-pr">
        <span class="fs-pk">${k}</span>
        <span class="fs-pv${ic?' fs-cv':''}">${display}</span>
        <button class="fs-cb" data-copy="${copy}">${svgCopy}</button>
      </div>`;
    }).join('');
  }

  /* ── position a tip element near a point, staying in viewport ── */
  function positionTip(el, cx, cy) {
    const W = 240, H = 110; // rough collapsed size
    const vw = window.innerWidth, vh = window.innerHeight;
    let x = cx + 14, y = cy + 14;
    if (x + W > vw - 6) x = cx - W - 14;
    if (y + H > vh - 6) y = cy - H - 14;
    if (x < 4) x = 4;
    if (y < 4) y = 4;
    el.style.left = x + 'px';
    el.style.top  = y + 'px';
  }

  /* ── bind events on a pinned tip ── */
  function bindPinned(tip, d) {
    let expanded = false;
    let dragging = false, ddx = 0, ddy = 0;

    function re() {
      tip.innerHTML = tipHTML(d, true);
      tip.querySelector('.fs-detail').style.display = expanded ? 'block' : 'none';
      tip.querySelector('.fs-expand-btn').innerHTML = expanded ? svgCol : svgExp;
      attachBtns();
    }

    function attachBtns() {
      // expand/collapse
      tip.querySelector('.fs-expand-btn').addEventListener('click', ev => {
        ev.stopPropagation(); ev.preventDefault();
        expanded = !expanded;
        tip.querySelector('.fs-detail').style.display = expanded ? 'block' : 'none';
        tip.querySelector('.fs-expand-btn').innerHTML = expanded ? svgCol : svgExp;
      }, true);

      // close
      tip.querySelector('.fs-close-btn').addEventListener('click', ev => {
        ev.stopPropagation(); ev.preventDefault();
        removePinned(tip);
      }, true);

      // per-row copy
      tip.querySelectorAll('.fs-cb').forEach(btn => {
        btn.addEventListener('click', ev => {
          ev.stopPropagation(); ev.preventDefault();
          navigator.clipboard.writeText(btn.dataset.copy).catch(()=>{});
          btn.innerHTML = svgCheck; btn.classList.add('fs-copied');
          setTimeout(()=>{ if(btn.isConnected){btn.innerHTML=svgCopy;btn.classList.remove('fs-copied');}},1400);
        }, true);
      });

      // copy all
      const ca = tip.querySelector('.fs-copy-all-btn');
      if (ca) ca.addEventListener('click', ev => {
        ev.stopPropagation(); ev.preventDefault();
        const txt = [
          `Family: ${d.family}`, `Size: ${d.sizePx} / ${d.sizeRem}`,
          `Weight: ${d.weight}`, `Style: ${d.style}`,
          `Color: ${d.colorHex}`, `Line Height: ${d.lh}`,
          `Letter Spacing: ${d.ls}`, `Transform: ${d.tx}`,
          `Decoration: ${d.dec}`, `Align: ${d.align}`,
          `Element: <${d.tag}>`,
        ].join('\n');
        navigator.clipboard.writeText(txt).catch(()=>{});
        const orig = ca.textContent; ca.textContent = '✓ Copied!';
        setTimeout(()=>{ if(ca.isConnected) ca.textContent=orig; },1500);
      }, true);
    }

    attachBtns();

    // drag on the head
    tip.addEventListener('mousedown', ev => {
      const head = ev.target.closest('.fs-tip-head');
      if (!head || ev.target.closest('button')) return;
      dragging = true;
      const r = tip.getBoundingClientRect();
      ddx = ev.clientX - r.left; ddy = ev.clientY - r.top;
      ev.preventDefault(); ev.stopPropagation();
    }, true);

    function onMove(ev) {
      if (!dragging) return;
      let nx = ev.clientX - ddx, ny = ev.clientY - ddy;
      nx = Math.max(0, Math.min(window.innerWidth - 244, nx));
      ny = Math.max(0, Math.min(window.innerHeight - 40, ny));
      tip.style.left = nx + 'px'; tip.style.top = ny + 'px';
      // update page anchor so scroll stays correct after drag
      anchorPageX = nx + window.scrollX;
      anchorPageY = ny + window.scrollY;
    }
    function onUp() { dragging = false; }
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup',   onUp,   true);

    // scroll-aware: tip is position:fixed so viewport coords stay constant —
    // we store the page-absolute anchor on pin/drag and recompute fixed coords on scroll.
    let anchorPageX = parseFloat(tip.style.left) + window.scrollX;
    let anchorPageY = parseFloat(tip.style.top)  + window.scrollY;

    function onScroll() {
      let nx = anchorPageX - window.scrollX;
      let ny = anchorPageY - window.scrollY;
      nx = Math.max(0, Math.min(window.innerWidth  - 244, nx));
      ny = Math.max(0, Math.min(window.innerHeight -  40, ny));
      tip.style.left = nx + 'px';
      tip.style.top  = ny + 'px';
    }
    window.addEventListener('scroll', onScroll, { passive: true });

    tip._cleanup = () => {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup',   onUp,   true);
      window.removeEventListener('scroll', onScroll);
    };
  }

  function removePinned(tip) {
    if (tip._cleanup) tip._cleanup();
    tip.remove();
    pinnedTips = pinnedTips.filter(t => t !== tip);
  }

  function removeAllPinned() {
    [...pinnedTips].forEach(removePinned);
  }

  /* ── floater (follows cursor) ── */
  function ensureFloater() {
    if (floater) return;
    floater = document.createElement('div');
    floater.id = 'fs-floater';
    floater.style.display = 'none';
    document.documentElement.appendChild(floater);
  }

  function updateFloater(e, d) {
    floater.innerHTML = tipHTML(d, false);
    floater.style.display = 'block';
    // hide briefly to measure then reposition
    floater.style.visibility = 'hidden';
    requestAnimationFrame(() => {
      positionTip(floater, e.clientX, e.clientY);
      floater.style.visibility = '';
    });
  }

  function hideFloater() {
    if (floater) floater.style.display = 'none';
  }

  /* ── mouse handlers ── */
  function onMouseMove(e) {
    if (!active) return;
    if (isOurUI(e.target)) { hideFloater(); return; }

    if (floater) floater.style.visibility = 'hidden';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (floater) floater.style.visibility = '';

    if (!el || isOurUI(el)) { hideFloater(); return; }

    if (el !== lastTarget) {
      if (lastTarget && !isOurUI(lastTarget)) lastTarget.classList.remove('fs-hl');
      el.classList.add('fs-hl');
      lastTarget = el;
    }

    updateFloater(e, getData(el));
    positionTip(floater, e.clientX, e.clientY);
  }

  function onMouseOut(e) {
    if (!active || isOurUI(e.target)) return;
    if (e.target?.classList) e.target.classList.remove('fs-hl');
    hideFloater();
  }

  function onClick(e) {
    if (!active || isOurUI(e.target)) return;
    if (!e.altKey) return;
    e.preventDefault(); e.stopPropagation();

    if (floater) floater.style.visibility = 'hidden';
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (floater) floater.style.visibility = '';
    if (!el || isOurUI(el)) return;

    const d = getData(el);
    const tip = document.createElement('div');
    tip.className = 'fs-pinned';
    tip.innerHTML = tipHTML(d, true);
    document.documentElement.appendChild(tip);
    positionTip(tip, e.clientX, e.clientY);
    pinnedTips.push(tip);
    bindPinned(tip, d);

    hideFloater();
  }

  /* ── activate / deactivate ── */
  function activate() {
    if (active) return;
    active = true;
    ensureFloater();
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('mouseout',  onMouseOut,  true);
    document.addEventListener('click',     onClick,     true);
  }

  function deactivate() {
    if (!active) return;
    active = false;
    hideFloater();
    if (lastTarget && !isOurUI(lastTarget)) { lastTarget.classList.remove('fs-hl'); lastTarget = null; }
    removeAllPinned();
    if (floater) { floater.remove(); floater = null; }
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('mouseout',  onMouseOut,  true);
    document.removeEventListener('click',     onClick,     true);
  }

  /* ── message bus ── */
  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg.action === 'toggle') { if (active) deactivate(); else activate(); sendResponse({ active }); return true; }
    if (msg.action === 'status') { sendResponse({ active }); return true; }
  });
})();
