// One color picker for the whole app: the same wheel + sliders + hex as the drawing colors,
// recent picks, and an eyedropper that works on PC and phones.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ColorPicker } from './Tools';

const RKEY = 'recentPicks';
const loadRecent = () => { try { return JSON.parse(localStorage.getItem(RKEY)) || []; } catch { return []; } };
const saveRecent = (c) => { try { localStorage.setItem(RKEY, JSON.stringify([c, ...loadRecent().filter((x) => x !== c)].slice(0, 12))); } catch { /* fine */ } };

const toHex = (css) => {
  const m = String(css || '').match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/);
  if (!m || (m[4] !== undefined && +m[4] < 0.2)) return null;
  return '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('');
};
// Read the color of whatever is under a point: pictures are sampled pixel by pixel, drawn shapes give their fill or line color.
async function colorAt(x, y, skip) {
  const els = document.elementsFromPoint(x, y).filter((el) => !skip.contains(el));
  for (const el of els) {
    if (el.tagName === 'IMG' || el.tagName === 'image') {
      const src = el.currentSrc || el.src || el.getAttribute('href');
      const r = el.getBoundingClientRect();
      try {
        const img = await new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = src; });
        const cv = document.createElement('canvas'); cv.width = cv.height = 1;
        const cx = cv.getContext('2d');
        cx.drawImage(img, ((x - r.left) / r.width) * img.naturalWidth, ((y - r.top) / r.height) * img.naturalHeight, 1, 1, 0, 0, 1, 1);
        const d = cx.getImageData(0, 0, 1, 1).data;
        if (d[3] > 50) return '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      } catch { /* picture can't be read; keep looking underneath */ }
      continue;
    }
    const cs = getComputedStyle(el);
    if (el instanceof SVGElement && el.tagName !== 'svg' && el.tagName !== 'g') {
      const f = cs.fill && !cs.fill.startsWith('url') && cs.fill !== 'none' && +cs.fillOpacity > 0.2 ? toHex(cs.fill) : null;
      const s = cs.stroke && cs.stroke !== 'none' && !cs.stroke.startsWith('url') ? toHex(cs.stroke) : null;
      if (f || s) return f || s;
      continue;
    }
    const bg = toHex(cs.backgroundColor);
    if (bg) return bg;
  }
  return null;
}

// Eyedropper: the browser's own when it has one (exact pixels, PC), otherwise tap anything on the page.
export function useEyedropper() {
  const [on, setOn] = useState(null);
  const start = (onPick) => {
    if (window.EyeDropper) { new window.EyeDropper().open().then((r) => onPick(r.sRGBHex)).catch(() => {}); return; }
    setOn({ onPick });
  };
  const layer = on && createPortal(<DropLayer onPick={(c) => { if (c) on.onPick(c); setOn(null); }} />, document.body);
  return [start, layer];
}
function DropLayer({ onPick }) {
  const ref = useRef(), [at, setAt] = useState(null);
  const probe = async (e, done) => {
    const c = await colorAt(e.clientX, e.clientY, ref.current);
    setAt({ x: e.clientX, y: e.clientY, c });
    if (done) onPick(c);
  };
  useEffect(() => { const k = (e) => e.key === 'Escape' && onPick(null); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onPick]);
  return (
    <div ref={ref} className="droplayer" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); probe(e); }}
      onPointerMove={(e) => (e.buttons || e.pointerType === 'mouse') && probe(e)} onPointerUp={(e) => probe(e, true)}>
      <div className="drophint">Tap or drag onto any color · <button onPointerDown={(e) => e.stopPropagation()} onClick={() => onPick(null)}>Cancel</button></div>
      {at && <span className="droploupe" style={{ left: at.x, top: at.y - 56, background: at.c || 'transparent' }}>{at.c ? '' : '?'}</span>}
    </div>
  );
}

// Drop-in replacement for <input type="color">: sits invisibly over its swatch and opens the app's own picker.
export default function ColorInput({ value, onChange, 'aria-label': label, className }) {
  const btn = useRef(), [open, setOpen] = useState(null);
  const [startDrop, dropLayer] = useEyedropper();
  const cur = useRef(value); cur.current = value;
  const show = () => {
    const r = btn.current.getBoundingClientRect(), W = 300, H = 430;
    const left = Math.max(8, Math.min(innerWidth - W - 8, r.left + r.width / 2 - W / 2));
    const top = r.bottom + 8 + H < innerHeight ? r.bottom + 8 : Math.max(8, r.top - H - 8);
    setOpen({ left, top, start: value });
  };
  const close = () => { if (cur.current && cur.current !== open?.start) saveRecent(cur.current); setOpen(null); };
  const recent = open ? loadRecent() : [];
  return (
    <>
      <button type="button" ref={btn} className={'cinput' + (className ? ' ' + className : '')} aria-label={label || 'Pick a color'} onClick={(e) => { e.preventDefault(); e.stopPropagation(); show(); }} />
      {open && createPortal(
        <>
          <div className="cpop-bg" onPointerDown={close} />
          <div className="cpop cinpop" style={{ left: open.left, top: open.top }} role="dialog" aria-label={label || 'Pick a color'} onPointerDown={(e) => e.stopPropagation()}>
            <ColorPicker value={value && value.startsWith('#') ? value : '#c98a6a'} onChange={onChange} onDrop={() => { const back = open; setOpen(null); startDrop((c) => { onChange(c); saveRecent(c); setOpen(back); }); }} />
            {recent.length > 0 && <div className="cinrecent">{recent.map((c) => <button key={c} className={'sw' + (c === value ? ' on' : '')} style={{ background: c }} aria-label={'Recent ' + c} onClick={() => onChange(c)} />)}</div>}
            <div className="prow" style={{ marginTop: 10 }}>
              <button className="mini" onClick={() => { onChange(open.start); setOpen(null); }}>Cancel</button>
              <button className="btn primary" onClick={close}>Done</button>
            </div>
          </div>
        </>, document.body)}
      {dropLayer}
    </>
  );
}
