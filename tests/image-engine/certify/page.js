// Round BK: the certification harness (browser side), shared by round-bk-certify.spec.ts and scripts/certify.mjs. Loaded into the page with addScriptTag; sets window.CERT.
// It DRAWS and MEASURES; it never repairs anything. No model call: decks use a fake writer.
//  - tier 1 (no photos): every library layout, both variants, plain and inverted, with the layout's own typical text (samples.normal) and with every field filled to its maximum,
//    checked with the deck's phone checks (faithfulChecks: size, edges, words, overlap, flat contrast) and with the accent-fill measurement below;
//  - tier 2 (photos): every text-over-photo layout through the new-deck path (designLibraryDeck, then settlePhotoContrast) on the hard photos of Round BI, measured like Round BI.
// Accent-fill measurement: the accent elements are found in the DRAWN SVG: every non-text element (rect, circle, ellipse, path, polygon, polyline, line) whose fill or stroke is one of
// the slide's accent roles (its data palette: accent, fAccent, accent2, accent3 and their f- forms; not the text inks accentText / accentDisplay / onAccent), drawn at an effective
// opacity of 0.5 or more, larger than 120 px², and not a ground (under 40% of the slide). It is measured on the drawn PIXELS: the slide is rendered at 540 px twice, as drawn and
// with its accent elements taken out; the element's footprint is where the two differ inside its box, its colour the median of the drawn pixels there and what is behind it the
// median of the same pixels without it. An element with no footprint is invisible (its own colour under it, 1:1) or covered by something drawn over it (not measured). It needs 3:1
// (a non-text part); Round BW: a fill (or a stroke over 12 px) also passes when its colour shows on what is behind it (accentVisible, the hybrid brand-colour rule); a thin stroke needs 3:1. Text drawn on a FILLED one (an SVG text or tspan whose box centre is inside the element's box and that is drawn after it) needs 4.5:1 against its colour.
// (Two accent elements on top of each other are both read against what is under both.)
(() => {
  const STAND = (w, h) => { const W = Math.round(400 * (w >= h ? 1 : w / h)), H = Math.round(400 * (h >= w ? 1 : h / w)); return 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#C9D1DB"/><circle cx="${W * 0.7}" cy="${H * 0.3}" r="${Math.min(W, H) * 0.18}" fill="#9AA6B4"/></svg>`); };
  const FILL = 'and the small details that make a slow trip feel like home every single day on the road again'.split(' ');
  const lum = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return null; const n = parseInt(m[1], 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const lumRgb = (r, g, b) => { const c = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = a > b ? [a, b] : [b, a]; return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
  const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  let M = null;
  const C = (window.CERT = {});
  C.setup = async () => {
    if (M) return M;
    M = {
      DL: await import('/src/carousel/designLibrary.ts'), PR: await import('/src/carousel/presets.ts'), LY: await import('/src/carousel/layouts/index.ts'),
      IM: await import('/src/carousel/layouts/images.ts'), FC: await import('/src/reference/faithfulChecks.ts'), FA: await import('/src/reference/faithful.ts'),
      PC: await import('/src/carousel/photoContrast.ts'), PK: await import('/src/reference/pack.ts'), CV: await import('/src/carousel/colourVisibility.ts'),
    };
    const fonts = await import('/src/image-engine/fonts.ts'); await fonts.loadFonts();
    return M;
  };
  /** A style by id: a built-in preset, or an uploaded-file style given as its style spec (uploads.json). */
  C.styleOf = (id, uploads) => {
    const up = uploads && uploads[id];
    const pack = up ? M.PK.packFromStyle(up) : M.PR.presetPackFor(id, false, null);
    return M.DL.styleFromPack(pack).style;
  };
  /** Fields of a layout: 'typical' = its samples.normal; 'max' = every field (and list) filled to its maximum with words, cut back until the layout accepts it. */
  C.fieldsOf = (layout, len, v) => {
    const def = M.LY.layoutDef(layout);
    let f;
    if (len === 'typical') f = JSON.parse(JSON.stringify(def.samples.normal));
    else {
      const long = def.samples.long ?? def.samples.normal;
      const pad = (s, max) => { const w = String(s ?? '').split(/\s+/).filter(Boolean); let k = 0; while ((w.join(' ') + ' ' + FILL[k % FILL.length]).length <= max && k < 60) w.push(FILL[k++ % FILL.length]); return w.join(' ').slice(0, max).replace(/\s+\S*$/, (m) => ((w.join(' ').length > max) ? '' : m)).trim(); };
      f = {};
      for (const fd of def.fields) {
        if (/^image\d?$/.test(fd.name)) continue;
        const base = long[fd.name] ?? def.samples.normal[fd.name];
        if (fd.list) { const arr = Array.isArray(base) ? [...base] : []; while (arr.length < fd.list.max) arr.push(arr[arr.length % Math.max(1, arr.length)] ?? 'One more item'); f[fd.name] = arr.slice(0, fd.list.max).map((x) => (fd.max ? pad(x, fd.max) : x)); }
        else if (typeof base === 'string' || fd.required) f[fd.name] = fd.max ? pad(base ?? 'A line', fd.max) : base;
      }
      // the layout's own limits (words per field, lines): cut the named field by a word until it is accepted
      for (let t = 0; t < 80; t++) {
        const chk = M.LY.validateSlideContent(layout, f);
        if (chk.ok) break;
        const e = chk.errors[0] || '';
        const name = (/"(\w+)"/.exec(e) || [])[1];
        if (!name || f[name] === undefined) break;
        if (Array.isArray(f[name])) { const it = f[name].map((x) => String(x).split(' ')); const k = it.reduce((a, x, i) => (x.length > it[a].length ? i : a), 0); if (it[k].length > 2) it[k].pop(); else if (f[name].length > 1) it.splice(k, 1); else break; f[name] = it.map((x) => x.join(' ')); }
        else { const w = String(f[name]).split(' '); if (w.length <= 1) break; w.pop(); f[name] = w.join(' '); }
      }
    }
    // pictures: a flat stand-in in every picture slot of this variant (tier 1 has no photos)
    for (const s of M.IM.imageSlotsOf(layout, v)) f[s.field] = STAND(1200, 900);
    return f;
  };
  /** The accent-filled elements of a drawn slide and what is behind them (see the header). */
  C.accentFindings = async (svg, palette) => {
    const keys = Object.keys(palette).filter((k) => /accent/i.test(k) && !/text|display|^on|onaccent/i.test(k) && !/^p/.test(k));
    const accents = new Set(keys.map((k) => String(palette[k]).toUpperCase()).filter((h) => /^#[0-9A-F]{6}$/.test(h)));
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;left:0;top:0;width:1080px;height:1350px;visibility:hidden';
    host.innerHTML = svg.replace(/href="picture:[^"]*"/g, 'href=""');
    document.body.appendChild(host);
    const root = host.querySelector('svg');
    root.setAttribute('width', '1080'); root.setAttribute('height', '1350');
    const R0 = root.getBoundingClientRect();
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - R0.left, y: r.top - R0.top, w: r.width, h: r.height }; };
    const opOf = (el) => { let o = 1; for (let n = el; n && n !== root.parentNode; n = n.parentNode) { if (!n.getAttribute) continue; o *= parseFloat(n.getAttribute('opacity') ?? '1'); } return o; };
    const all = [...root.querySelectorAll('*')];
    const order = new Map(all.map((e, i) => [e, i]));
    // every filled shape drawn on the slide (for "what is right under this text": the topmost one whose box holds the text's centre)
    const solids = all.filter((el) => /^(rect|circle|ellipse|path|polygon)$/.test(el.tagName) && !el.closest('defs,clipPath,mask,pattern,linearGradient,radialGradient') && /^#[0-9A-F]{6}$/i.test(el.getAttribute('fill') || '') && opOf(el) * parseFloat(el.getAttribute('fill-opacity') ?? '1') >= 0.5).map((el) => ({ el, b: box(el) }));
    const topUnder = (x, y, before) => { let top = null; for (const s of solids) { if ((order.get(s.el) ?? 0) >= before) continue; if (x > s.b.x && x < s.b.x + s.b.w && y > s.b.y && y < s.b.y + s.b.h && (!top || (order.get(s.el) ?? 0) > (order.get(top) ?? 0))) top = s.el; } return top; };
    const items = [];
    for (const el of all) {
      if (!/^(rect|circle|ellipse|path|polygon|polyline|line)$/.test(el.tagName)) continue;
      if (el.closest('defs,clipPath,mask,pattern,linearGradient,radialGradient')) continue;
      const fill = (el.getAttribute('fill') || '').toUpperCase(), stroke = (el.getAttribute('stroke') || '').toUpperCase();
      const which = accents.has(fill) ? 'fill' : accents.has(stroke) && parseFloat(el.getAttribute('stroke-width') || '1') >= 2 ? 'stroke' : null;
      if (!which) continue;
      const op = opOf(el) * parseFloat(el.getAttribute(which === 'fill' ? 'fill-opacity' : 'stroke-opacity') ?? '1');
      if (op < 0.5) continue;
      const b = box(el);
      if (b.w * b.h < 120 || b.w * b.h > 0.4 * 1080 * 1350 || b.w < 2 || b.h < 2) continue;
      items.push({ el, which, hex: which === 'fill' ? fill : stroke, op, b });
    }
    // the text runs as drawn: a tspan with its own fill, or a text whose words all take its fill (a text with coloured tspans is read through them)
    const texts = [...root.querySelectorAll('text, tspan')].filter((t) => /^#[0-9A-F]{6}$/i.test(t.getAttribute('fill') || '') && (t.textContent || '').trim() && !(t.tagName === 'text' && t.querySelector('tspan[fill]'))).map((t) => { const b = box(t); return { t, b, hex: t.getAttribute('fill').toUpperCase(), s: (t.textContent || '').trim().slice(0, 30), under: topUnder(b.x + b.w / 2, b.y + b.h / 2, order.get(t.tagName === 'tspan' ? t.closest('text') : t) ?? 0) }; });
    // the same slide without its accent elements: what each one covers is read where the two drawings differ (its footprint)
    items.forEach((it, i) => it.el.setAttribute('data-cert', String(i)));
    const withSvg = new XMLSerializer().serializeToString(root);
    const bare = root.cloneNode(true);
    bare.querySelectorAll('[data-cert]').forEach((e) => e.remove());
    const withoutSvg = new XMLSerializer().serializeToString(bare);
    host.remove();
    if (!items.length) return [];
    // the drawn pixels (the pictures resolve through the page's resolver; tier 1 uses data stand-ins)
    const pixels = async (s) => { const bm = await createImageBitmap(await M.FA.svgToPng(s.replace(/href=""/g, ''), 540)); const cv = new OffscreenCanvas(bm.width, bm.height); const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0); return { d: g.getImageData(0, 0, bm.width, bm.height).data, w: bm.width, h: bm.height }; };
    const A = await pixels(svg === withSvg ? svg : svg), B = await pixels(withoutSvg);
    const k = A.w / 1080;
    const med = (arr) => { arr.sort((a, b) => lumRgb(...a) - lumRgb(...b)); return arr[Math.floor(arr.length / 2)]; };
    const out = [];
    for (const it of items) {
      const x0 = Math.max(0, Math.floor(it.b.x * k)), y0 = Math.max(0, Math.floor(it.b.y * k)), x1 = Math.min(A.w - 1, Math.ceil((it.b.x + it.b.w) * k)), y1 = Math.min(A.h - 1, Math.ceil((it.b.y + it.b.h) * k));
      const on = [], under = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const o = (y * A.w + x) * 4;
        if (Math.abs(A.d[o] - B.d[o]) + Math.abs(A.d[o + 1] - B.d[o + 1]) + Math.abs(A.d[o + 2] - B.d[o + 2]) < 24) continue;
        on.push([A.d[o], A.d[o + 1], A.d[o + 2]]); under.push([B.d[o], B.d[o + 1], B.d[o + 2]]);
      }
      // covered by something drawn over it, or the same colour as what is under it everywhere: nothing of it shows apart from its ground
      let e, behind;
      if (on.length >= 6) { e = med(on); behind = med(under); }
      else {
        // no footprint: invisible when what is under its box is its own colour; otherwise something drawn over it hides it (not measured)
        const box0 = []; for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const o = (y * A.w + x) * 4; box0.push([B.d[o], B.d[o + 1], B.d[o + 2]]); }
        if (!box0.length) continue;
        const u = med(box0);
        e = hexRgb(it.hex);
        if (ratio(lumRgb(...e), lumRgb(...u)) >= 1.25) continue;
        behind = u;
      }
      const eHex = toHex(...e);
      const r = ratio(lumRgb(...e), lumRgb(...behind));
      const tag = it.el.tagName, ar = it.b.w / it.b.h;
      // text on it: only on a FILLED element (text inside an outline sits on what is inside the outline)
      // (and only when this element is the topmost filled shape right under the text's centre: text on a card drawn over an accent shadow sits on the card)
      const onIt = it.which !== 'fill' ? [] : texts.filter((t) => t.under === it.el && t.b.w < it.b.w + 4);
      const kind = it.which === 'stroke' ? (tag === 'circle' || (ar > 0.8 && ar < 1.25 && it.b.w < 120) ? 'dot ring' : tag === 'line' || it.b.h <= 12 || it.b.w <= 12 ? 'rule' : 'outline') : tag === 'circle' || tag === 'ellipse' || (ar > 0.8 && ar < 1.25 && it.b.w < 120) ? 'dot' : it.b.h <= 16 || it.b.w <= 16 ? 'bar' : onIt.length && it.b.h >= 90 && ar > 2.2 ? 'button' : onIt.length ? 'marker/chip' : 'shape';
      // Round BW (the hybrid rule, approved): a FILL (or a stroke wider than 12 px, drawn as a band) passes at 3:1 or when its colour shows on what is behind it (Round J's rule: accentVisible);
      // a thin stroke (an outline, ring or rule of 12 px or less) still needs 3:1
      const band = it.which === 'fill' || Number(it.el.getAttribute('stroke-width') || 0) > 12;
      const shows = band && M.CV.accentVisible(eHex, toHex(...behind));
      out.push({ kind, el: tag, box: [Math.round(it.b.x), Math.round(it.b.y), Math.round(it.b.w), Math.round(it.b.h)], colour: eHex, behind: toHex(...behind), footprint: on.length, ratio: r, need: 3, shows, pass: r >= 3 || shows, text: onIt.map((t) => { const tr = ratio(lum(t.hex), lumRgb(...e)); return { s: t.s, ink: t.hex, ratio: tr, pass: tr >= 4.5 }; }) });
    }
    return out;
  };
  /** Tier 1 for one style: every layout x variants x inverts x lengths. Returns one row per drawing. */
  C.tier1 = async (styleId, opts = {}) => {
    await C.setup();
    const style = C.styleOf(styleId, opts.uploads);
    const layouts = opts.layouts ?? M.LY.LAYOUT_IDS;
    const rows = [];
    for (const layout of layouts) for (const v of opts.variants ?? [0, 1]) for (const inv of opts.inverts ?? [false, 'full']) for (const len of opts.lens ?? ['typical', 'max']) {
      const key = [styleId, layout, v, inv ? 'inverted' : 'plain', len].join('|');
      const fields = C.fieldsOf(layout, len, v);
      const sp = { layout, fields, accents: [] };
      let d;
      try { d = await M.DL.drawOne(sp, v, style, { handle: '@saycreator', index: 1, total: 7, cut: 'plain', invert: inv, density: 'normal' }); } catch (e) { rows.push({ key, drawn: false, why: 'threw: ' + String(e).slice(0, 120) }); continue; }
      if (!d.built) { rows.push({ key, drawn: false, why: (d.problems || []).join(' / ').slice(0, 200) }); continue; }
      const type = String(M.DL.scriptSlideOf(layout, fields).type ?? 'content');
      const checks = M.FC.faithfulChecks(d.built.layers, { canvas: { w: 1080, h: 1350 }, bg: d.built.fieldBg ?? style.palette.bg, k: 1, slideType: type, prose: /data-layout="prose"/.test(d.built.svg), svg: d.built.svg, devices: d.built.devices }).filter((q) => !q.pass && !q.warn).map((q) => q.id + ': ' + q.reason);
      const acc = await C.accentFindings(d.built.svg, d.built.palette);
      const bad = checks.length || acc.some((a) => !a.pass || a.text.some((t) => !t.pass));
      rows.push({ key, drawn: true, invertDrawn: !!d.invert === !!inv, checks, accent: acc, ...(opts.keepSvg === true || (opts.keepSvg === 'fail' && bad) ? { svg: d.built.svg } : {}) });
    }
    return rows;
  };
  // ----- tier 2 -----
  C.PHOTOS = () => {
    const mk = (id, w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); paint(g, w, h); return { id, w, h, url: c.toDataURL('image/jpeg', 0.92) }; };
    const P = [1600, 2400], SQ = [1600, 1600], L = [2400, 1600];
    return [
      mk('midgrey', ...P, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); }),
      mk('split', ...P, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w / 2, h); g.fillStyle = '#000000'; g.fillRect(w / 2, 0, w / 2, h); }),
      mk('checker', ...L, (g, w, h) => { const s = 12; for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = ((x / s + y / s) % 2) ? '#111111' : '#f2f2f2'; g.fillRect(x, y, s, s); } }),
      mk('brightspot', ...SQ, (g, w, h) => { g.fillStyle = '#f1efe9'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w * 0.16, h * 0.1, 0, w * 0.16, h * 0.1, w * 0.18); r.addColorStop(0, '#050505'); r.addColorStop(0.7, '#1a1a1a'); r.addColorStop(1, 'rgba(26,26,26,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }),
      mk('darkspot', ...P, (g, w, h) => { g.fillStyle = '#16181c'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w * 0.5, h * 0.12, 0, w * 0.5, h * 0.12, w * 0.16); r.addColorStop(0, '#ffffff'); r.addColorStop(0.7, '#fff4d8'); r.addColorStop(1, 'rgba(255,244,216,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }),
      mk('warm', ...P, (g, w, h) => { g.fillStyle = '#3b3530'; g.fillRect(0, 0, w, h); const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#f6d46a'); gr.addColorStop(0.5, '#f8c873'); gr.addColorStop(1, '#f3b65a'); g.fillStyle = gr; g.fillRect(0, 0, w, h * 0.34); g.fillStyle = '#e0873a'; g.fillRect(w * 0.45, h * 0.22, w * 0.1, h * 0.1); }),
    ];
  };
  C.PHOTO_LAYOUTS = ['photo-card', 'title-over-photo', 'photo-full-caption', 'photo-top-bleed', 'photo-cover', 'cover-art', 'split-half', 'art-side-text', 'headline-body-image'];
  /** Tier 2 for one style: a 3-slide deck (fake writer) per photo and text-over-photo layout; slide 2 measured after the deck's repairs, like Round BI. */
  C.tier2 = async (styleId, opts = {}) => {
    await C.setup();
    const photos = C.PHOTOS().filter((p) => !opts.photos || opts.photos.includes(p.id));
    const url = Object.fromEntries(photos.map((p) => [p.id, p.url]));
    M.FA.setPictureResolver(async (ref) => url[ref.slice('picture:'.length).split('#')[0]] ?? null);
    const pack = opts.uploads && opts.uploads[styleId] ? M.PK.packFromStyle(opts.uploads[styleId]) : M.PR.presetPackFor(styleId, false, null);
    const TEXT = 'Travelling slow\n\nLook up in Sintra. The palace walls are loud.\n\nSave this for your next trip.';
    const itemOf = (q) => (q.role === 'recurring' ? (/^\d+\s*\/\s*\d+$/.test(q.text) ? 'counter' : /^@/.test(q.text) ? 'handle' : /swipe/i.test(q.text) ? 'swipe' : 'chrome') : q.role === 'side-label' ? 'side label' : q.role);
    const rows = [];
    let calls = 0;
    const pairs = opts.cases ? opts.cases.map(([pid, l]) => [photos.find((x) => x.id === pid), l]) : photos.flatMap((p) => (opts.layouts ?? C.PHOTO_LAYOUTS).map((l) => [p, l]));
    for (const [p, layout] of pairs) {
      const fields = layout === 'title-over-photo' ? { headline: 'Look up in Sintra', sub: 'The palace walls are loud.' } : { headline: 'Look up in Sintra', body: 'The palace walls are loud.' };
      const plan = { title: 'Travelling slow', slides: [{ layout: 'statement', fields: { headline: 'Travelling slow' }, accents: [] }, { layout, fields, accents: [], picture: 1 }, { layout: 'statement-card', fields: { headline: 'Save this for your next trip.' }, accents: [] }] };
      const look = { pack, hasPhoto: true, images: [{ id: p.id, width: p.w, height: p.h, content: 'photo', label: 'stand-in photo' }], site: '' };
      const d = await M.DL.designLibraryDeck({ text: TEXT, slides: 3, tone: 'clear', format: 'carousel', keepEverySentence: true }, look, '@saycreator', { id: 'fake', write: async () => { calls++; return { text: JSON.stringify(plan), ms: 5 }; } }, new AbortController().signal);
      const L = d.designed.library;
      const b = d.designed.slides['1'] && d.designed.slides['1'].built;
      const drawnLayout = L.plan.specs[1].layout;
      const v = ((L.variants[1] ?? 1) - 1) % 2;
      const key = [styleId, p.id, layout, drawnLayout, v].join('|');
      if (!b) { rows.push({ key, drawn: false }); continue; }
      let roles = [];
      try { roles = (await M.PC.measurePhotoContrast(b)).roles.map((q) => ({ item: itemOf(q), text: q.text, ratio: q.ratio, need: q.threshold, pass: q.ratio >= q.threshold })); } catch (e) { roles = null; }
      const row = (L.photoContrast || []).find((x) => x.slide === 2);
      const report = M.PC.hasTextOverPicture({ layers: b.layers, svg: b.svg }) ? (await M.PC.measurePhotoContrast({ layers: b.layers, svg: b.svg })).roles.filter((q) => !q.pass).map((q) => q.text) : [];
      const bad = !roles || roles.some((q) => !q.pass);
      rows.push({ key, drawn: true, roles, rowPass: row ? row.pass : null, reportFlags: report, ...(opts.keepSvg === true || (opts.keepSvg === 'fail' && bad) ? { svg: b.svg } : {}) });
    }
    return { rows, calls };
  };
  /** Every failure of tier rows as stable names (no ratio in the name, so a small drift does not make a new name); the ratio is kept beside it. */
  C.failuresOf = (t1, t2) => {
    const f = [];
    for (const r of t1) {
      if (!r.drawn) { f.push({ name: r.key + '|not drawn', ratio: null, cause: 'not drawn', why: r.why }); continue; }
      for (const c of r.checks) f.push({ name: r.key + '|check ' + c.split(':')[0], ratio: null, cause: 'check ' + c.split(':')[0], why: c.slice(0, 160) });
      const seen = {};
      for (const a of r.accent) {
        const n = (seen[a.kind] = (seen[a.kind] ?? -1) + 1);
        if (!a.pass) f.push({ name: `${r.key}|accent ${a.kind}#${n}`, ratio: a.ratio, cause: `accent ${a.kind} under 3:1`, why: `${a.colour} on ${a.behind}` });
        for (const t of a.text) if (!t.pass) f.push({ name: `${r.key}|text on accent ${a.kind}#${n} "${t.s}"`, ratio: t.ratio, cause: 'text on accent under 4.5:1', why: `${t.ink} on ${a.colour}` });
      }
    }
    for (const r of t2 || []) {
      if (!r.drawn) { f.push({ name: r.key + '|photo not drawn', ratio: null, cause: 'photo slide not drawn' }); continue; }
      for (const q of r.roles || []) if (!q.pass) f.push({ name: `${r.key}|photo ${q.item} "${q.text}"`, ratio: q.ratio, cause: `photo ${q.item} under ${q.need}:1`, silent: !(r.reportFlags || []).includes(q.text) && r.rowPass !== false });
    }
    return f;
  };
})();
