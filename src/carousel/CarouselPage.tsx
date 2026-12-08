// Images > Make a carousel. Topic to an editable, exportable carousel (or quote cards), with the real image engine in the browser.
// No keys and no network calls: the script is written by Claude in any chat and pasted here (or loaded from the example).
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { composeStyled, type StyledSlide } from '../image-engine/styles/compose';
import { useDocumentTitle } from '../useDocumentTitle';
import { validateScript, validateScriptText, exampleScript, formatOf, scriptPrompt, SLIDE_RANGE, type Format, type ScriptResult } from './script';
import { DEFAULT_OPTIONS, chosenTone, patches } from './doc';
import { MakeIt, runDesign, runGenerate, useWriters, type GenState } from './MakeIt';
import { DeckFlags, DesignedCard } from './DesignedCard';
import { NewStyleFlow } from './NewStyleFlow';
import { defaultTextMode, scriptFromBlocks, slideBlocks } from './pasted';
import { libraryDeckFromScript, scriptText } from './libraryFromScript';
import type { CarouselScript } from '../image-engine/carousel/types';
import { clearPageState } from './resetState';
import { DetectedStyleBox } from './DetectedStyle';
import { DRAW_VERSION, drawOne, flavourNotes, legacySvgRoute, redrawLibraryDeck, scriptSlideOf, slideProblems, styleFromPack, templateRoute } from './designLibrary';
import { addPhotoSlides, SLIDES_MAX, slideCountLine } from './photoSlides';
import { coverKeyOf, styleIdOf, flavourPass } from './flavour';
import { canSplitLayout, splitSpec } from './splitSlide';
import { arrangeLabel, arrangeOrder, minSlides, newIndexOf, recordEdit, remapKeys, removeBlockedLine, reorder, sentencesLine, type ArrangeOp } from './slideEdit';
import { presetKey, presetPackFor, presetThumbSvg, setCurrentScheme } from './presets';
import { libraryPackFor, savedUploadPack, uploadedPackFor } from './stylePacks';
import { ColoursRow } from './ColoursRow';
import { BrandEditor, type BrandDraft } from './BrandEditor';
import { deleteBrand as deleteStoredBrand, loadBrands, setActiveBrand, upsertBrand, type BrandStore, type SavedBrand } from './brandStore';
import { effectiveScheme, sameColours, schemeOfBrand, type ColourScheme } from './colourSchemes';
import { svgToPng } from '../reference/faithful';
import { cardSlides, previewDeck, PREVIEW_COUNT } from './stylePreview';
import { choiceOf, pickPicture } from './picturePick';
import { SlidePicker } from './SlidePicker';
import { flavourLine, listNumbersIn, plainProblem, plainWords } from './plainWords';
import { purposeLabel } from './layoutPurpose';
import { drawGalleryTile, galleryModel, leftOutOf, redrawLibrarySlide, rewriteSlideText, scriptWithSlide, type PickChoice } from './designLibraryPick';
import { flat as flatWords } from './layoutMap';
import { LayoutGallery } from './LayoutGallery';
import { profileWebsite } from './profileSite';
import { ImagesField } from './ImagesField';
import { UnusedPictures, type SlotChoice } from './UnusedPictures';
import { prepareForSlots } from './imagePrep';
import { imageSlotsOf, imagesNeeded, makeRef, parseRef, withCrop } from './layouts/images';
import { dropMissing, picturesUnusedLine, picturesUnusedOf, unusedPictures, usedIds, withoutImages } from './imagePlace';
import type { Fields, LayoutId } from './layouts';
import type { SlotChange, SlotView } from './PictureSlots';
import { setActiveReference as setActiveRef } from '../reference/active';
import { saveOverrides } from '../reference/overrides';
import { templates as savedTemplates, updateTemplatePack } from '../reference/templates';
import type { StyleOverrides, StylePack } from '../reference/pack';
import { chooseRoute, withStyleId, designFailureMessage, inspirationImages, lastRequestBytes, redesignSlide, type Designed } from './designed';
import { pickStyle } from './pickStyle';
import { type WriteRequest } from './writerPrompt';
import { downloadBlob, exportAllAsZip, slideFileName, zipFileName } from './export';
import { carouselStyles, composeDoc, getStyles, pickShuffleSalt, renderer, styleByName, type Rendered } from './render';
import { MatchPanel } from '../reference/MatchPanel';
import { ACTIVE_STYLE, activeReference, clearActiveReference, useActiveReference } from '../reference/active';
import { cancelJob } from '../live/jobs';
import { sizeOf as sizeOfPic, urlOf as urlOfPic } from './photoLibrary';
import { contentOr } from './pictureKind';
import { sourceNotOnSlidesOf, visibleTextOf, visibleTextsOf } from './sourceCheck';
import { cutSentencesOf, restoreLine } from './sentenceRestore';
import { ensureTemplatesLoaded, isUserStyle, targetWarning, useTemplatesVersion } from '../reference/templates';
import { platformOf, platformWarning } from './platform';
import { PhotosStrip } from './PhotosStrip';
import { CutoutEditor, type CutoutSaved } from './CutoutEditor';
import { cutoutPicture, useCutoutIds } from './cutoutAction';
import { listCutouts, putCutout, type CutoutRecord } from '../image-engine/cutout/cutoutStore';
import type { AddFiles } from './PhotoControls';
import { PictureError, addPicture, currentStorageProblem, hydrate, removePicture, storageRoomNote, syncPictureCrops, useLibraryVersion, workBlobOf, type PictureMeta } from './photoLibrary';
import { DESCRIBE_WAIT_MS, describeOn, describePictures, setDescribeOn } from './pictureCaptions';
import { drawnSize } from './letterbox';
import { TALL_SHOT_REFUSAL, isTallShot, tallShotTooSmall } from './photoShape';
import { SlideCard, type EditTab, type SlideView } from './SlideCard';
import { SlotOverlay } from './PictureSlots';
import { IMAGE_LAYOUT_IDS } from './layouts/images';
import type { TextDelta } from './TextTab';
import { PreviewStage } from './Studio';
import { packFor, packFromStyle, distinctCheck } from '../reference/pack';
import { packPicture } from '../reference/packRender';
import { ImageRequestsPanel } from '../images/ImageRequestsPanel';
import { requestFromText, useImagesVersion } from '../images/store';
import { saveTemplate, styleNameFor as packStyleName } from '../reference/templates';
import { blankStyle as packBlank } from '../reference/blank';
import { PASTE_KEY, readStore, useProject, writeStore } from './useProject';
import { onCancel, startJob, type JobHandle } from '../live/jobs';
import { ReportPanel } from '../reference/ReportPanel';
import { NewStyleBox } from './QuickStart';
import { setFillOverrides } from './layouts/fillSlide';
import type { SlideFill } from './layouts/build';
import type { ReaderControl, ReaderState } from '../reference/ReferenceStylePage';

const ReferenceStylePage = lazy(() => import('../reference/ReferenceStylePage'));
import '../styles/carousel.css';

const DEFAULT_STYLE = 'editorial-collage';
/** The four steps of the page. The Edit slides view is not a step: it opens from step 4. */
const STEPS = [
  { n: 1 as const, name: 'Content' },
  { n: 2 as const, name: 'Format' },
  { n: 3 as const, name: 'Style' },
  { n: 4 as const, name: 'Slides' },
];
/** Designed slides come only from "New style" and "Redesign this slide", never from Make carousel. */
const noDesign = (): Designed | undefined => undefined;

// ---------- style picker with a small preview of each style ----------

const PREVIEW_CACHE_KEY = 'creator.stylePreviews.v1';
const readPreviewCache = (): Record<string, string> => {
  try {
    return JSON.parse(sessionStorage.getItem(PREVIEW_CACHE_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};
const keepPreview = async (k: string, blob: Blob) => {
  try {
    const url: string = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
    sessionStorage.setItem(PREVIEW_CACHE_KEY, JSON.stringify({ ...readPreviewCache(), [k]: url }));
  } catch {
    /* not kept: the card is drawn again next time */
  }
};

/** The Preview panel of a built-in style: seven sample slides in that style (cover, step, checklist, big stat, myth and fact, quote, closing), drawn as a deck by the layout library. No model call. */
function StylePreviewPanel({ name, title, onUse, onClose }: { name: string; title: string; onUse: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [slides, setSlides] = useState<(string | null)[]>(() => Array(PREVIEW_COUNT).fill(null));
  const [cur, setCur] = useState(0);
  // which slide is at the left edge of the strip (the "1 of 7" counter)
  const onScroll = (e: React.UIEvent<HTMLOListElement>) => {
    const strip = e.currentTarget;
    const left = strip.getBoundingClientRect().left;
    let best = 0;
    let d = Infinity;
    Array.from(strip.children).forEach((c, i) => {
      const x = Math.abs((c as HTMLElement).getBoundingClientRect().left - left);
      if (x < d) { d = x; best = i; }
    });
    if (strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2) best = PREVIEW_COUNT - 1;
    setCur(best);
  };
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    let live = true;
    (async () => {
      const cached = Array.from({ length: PREVIEW_COUNT }, (_, i) => readPreviewCache()[`panel:${name}:${i}:${DRAW_VERSION}`] ?? null);
      if (cached.every(Boolean)) return setSlides(cached);
      try {
        const deck = await previewDeck(name);
        let next = 0;
        // four slides at a time; one that fails shows "No preview" for that slide only
        const worker = async () => {
          while (live && next < PREVIEW_COUNT) {
            const i = next++;
            let url = 'none';
            try {
              const svg = deck[i]?.svg;
              if (svg) {
                const blob = await svgToPng(svg, 300);
                url = URL.createObjectURL(blob);
                void keepPreview(`panel:${name}:${i}:${DRAW_VERSION}`, blob);
              }
            } catch { /* this slide only */ }
            if (live) setSlides((a) => a.map((x, k) => (k === i ? url : x)));
          }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
      } catch {
        if (live) setSlides(Array(PREVIEW_COUNT).fill('none'));
      }
    })();
    return () => { live = false; };
  }, [name]);
  return (
    <dialog ref={ref} className="cr-dialog cr-style-preview" aria-label={`Preview of the ${title} style`} data-testid="style-preview" onClose={onClose}>
      <div className="cr-sp-head">
        <h2 className="h3">{title}</h2>
        <span className="small muted" data-testid="style-preview-count" aria-live="polite">{cur + 1} of {PREVIEW_COUNT}</span>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => ref.current?.close()}>Close</button>
      </div>
      <ol className="cr-sp-strip" aria-label="Sample slides in this style" onScroll={onScroll}>
        {slides.map((u, i) => (
          <li key={i} data-testid={`style-preview-slide-${i + 1}`}>
            {u && u !== 'none' ? <img src={u} alt={`Sample slide ${i + 1} in the ${title} style`} /> : <span className="small muted" role="status">{u === 'none' ? 'No preview' : 'Drawing…'}</span>}
          </li>
        ))}
      </ol>
      <div className="row-actions">
        <button type="button" className="btn btn-dark" onClick={() => { onUse(); ref.current?.close(); }}>Use this style</button>
      </div>
    </dialog>
  );
}

function StylePicker({ format, value, auto, onAuto, onPick, onNewStyle, newStyleOpen, rebuildOnly, showIds }: { /** The style ids (dark-quiet, style-1 ...) show only with Developer tools on. */ showIds?: boolean; format: Format; value: string; auto: boolean; onAuto: () => void; onPick: (name: string, title: string) => void; onNewStyle?: () => void; newStyleOpen?: boolean; rebuildOnly?: boolean }) {
  useTemplatesVersion();
  // Mine first, then the built-in ones.
  const styles = [...carouselStyles()].sort((a, b) => Number(isUserStyle(b.spec.name)) - Number(isUserStyle(a.spec.name)));
  const { problems } = getStyles();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [packNote, setPackNote] = useState('');
  /** A pack with a different composition for each slide type, from a stored style's colours and fonts (no model call). The style stays. */
  const rebuild = async (st: (typeof styles)[number]) => {
    // A style made from a reference never gets the standard compositions: it has to be drawn by the model ("Make the rest of the set").
    if (isUserStyle(st.spec.name)) return setPackNote(`${st.spec.title} was made from your references: use “Make the rest of the set” to draw its pack. The standard compositions are only for built-in styles.`);
    const pack = packFromStyle(st.spec);
    const check = distinctCheck(pack);
    const blob = await packPicture(pack, 'cover', { type: 'cover', kicker: 'Example', headline: 'A headline that makes people stop', sub: 'A line under it' }, 270);
    const preview = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(blob); });
    const name = `${st.spec.title} pack`;
    await saveTemplate({ name, target: 'carousel', spec: { ...packBlank(), name: packStyleName(name), title: name }, preview, pack });
    setPackNote(`Saved “${name}” (Mine): ${Object.keys(pack.designs).length} designs${check.ok ? ', each with its own composition' : `, but ${check.alike.length} pair(s) look alike`}. The ${st.spec.title} style is unchanged.`);
  };
  // The cards draw when they come into view (a card that is far off screen waits), four at a time; one that fails shows "No preview" and does not stop the rest.
  // The first card always draws (as the old eager drawing did, even when the Style step is not open): it also warms the drawing code before the first deck is made.
  const [seen, setSeen] = useState<Set<string>>(() => new Set(styles.slice(0, 1).map((x) => x.spec.name)));
  const [previewing, setPreviewing] = useState<string | null>(null);
  const previewsRef = useRef(previews);
  previewsRef.current = previews;
  const stylesRef = useRef(styles);
  stylesRef.current = styles;
  const io = useRef<IntersectionObserver | null>(null);
  const watch = (el: HTMLElement | null, name: string) => {
    if (!el) return;
    el.dataset.style = name;
    if (typeof IntersectionObserver === 'undefined') return void setSeen((cur) => (cur.has(name) ? cur : new Set(cur).add(name)));
    if (!io.current) io.current = new IntersectionObserver((es) => {
      const add = es.filter((e) => e.isIntersecting).map((e) => (e.target as HTMLElement).dataset.style!).filter(Boolean);
      if (add.length) setSeen((cur) => { const n = new Set(cur); add.forEach((x) => n.add(x)); return n; });
    }, { rootMargin: '400px' });
    io.current.observe(el);
  };
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  const started = useRef(new Set<string>());
  const alive = useRef(true);
  const drawRef = useRef<(st: (typeof styles)[number]) => Promise<void>>(async () => undefined);
  useEffect(() => { alive.current = true; return () => { alive.current = false; io.current?.disconnect(); }; }, []);
  const pump = () => {
    while (running.current < 4 && queue.current.length) {
      const nm = queue.current.shift();
      const st = stylesRef.current.find((x) => x.spec.name === nm);
      if (!st) continue;
      running.current++;
      void drawRef.current(st).catch(() => undefined).finally(() => { running.current--; pump(); });
    }
  };
  {
    const f = formatOf(format);
    const live = alive.current;
     const drawCard = async (st: (typeof styles)[number]) => {
       const key = `${format}:${st.spec.name}`;
       if (previewsRef.current[key]) return;
       // A built-in style's card picture is kept in this browser (by drawing version), so the next visit shows every card at once.
       const ck = !isUserStyle(st.spec.name) && !packFor(st.spec.name) ? `${key}:${DRAW_VERSION}` : null;
       const kept = ck ? readPreviewCache()[ck] : undefined;
       if (kept) {
         if (live) setPreviews((p) => ({ ...p, [key]: kept }));
         return;
       }
       try {
         let blob: Blob | null = null;
         // A pack is previewed with its own cover design, not the plain style under it.
         const pk = packFor(st.spec.name);
         if (pk) blob = await packPicture(pk, 'cover', { type: 'cover', kicker: 'Example', headline: 'A headline that makes people stop', sub: 'And a line that makes them read on' }, 216);
         // A built-in preset is previewed by the layout library (the route the deck is drawn with), not by the old templates.
         if (!blob && format !== 'quote') {
           try {
             const svg = await presetThumbSvg(st.spec.name);
             if (svg) blob = await svgToPng(svg, 216);
           } catch { /* fall back to the old preview */ }
         }
         if (!blob) {
           const sample =
             format === 'quote'
               ? { id: 'preview', brand: { handle: '@yourname' }, slides: [{ type: 'quote' as const, quote: 'Clear beats clever, every single time.', by: 'An editor', highlight: 'Clear' }] }
               : { id: 'preview', brand: { handle: '@yourname' }, slides: [{ type: 'cover' as const, kicker: 'Example', headline: 'A headline that makes people stop', sub: 'And a line that makes them swipe.', highlight: 'stop' }] };
           const slide = composeStyled(sample, st, { width: f.width, height: f.height, chrome: format === 'quote' ? 'none' : undefined }, true)[0];
           blob = await renderer.preview(slide.plan, 0.2);
         }
         if (!live) return;
         const url = URL.createObjectURL(blob);
         setPreviews((p) => ({ ...p, [key]: url }));
         if (ck) void keepPreview(ck, blob);
       } catch {
         if (live) setPreviews((p) => ({ ...p, [key]: 'none' }));
       }
       // the two small slides, in the layouts this style likes (built-in carousel styles only)
       if (format !== 'quote' && ck) {
         try {
           const cached = [0, 1].map((k) => readPreviewCache()[`${key}:s${k}:${DRAW_VERSION}`]);
           if (cached.every(Boolean)) {
             if (live) setPreviews((p) => ({ ...p, [`${key}:s0`]: cached[0], [`${key}:s1`]: cached[1] }));
             return;
           }
           const svgs = await cardSlides(st.spec.name);
           for (const [k, svg] of svgs.entries()) {
             if (!svg) continue;
             const blob = await svgToPng(svg, 140);
             if (!live) return;
             setPreviews((p) => ({ ...p, [`${key}:s${k}`]: URL.createObjectURL(blob) }));
             void keepPreview(`${key}:s${k}:${DRAW_VERSION}`, blob);
           }
         } catch { /* the small slides are an extra: the cover still shows */ }
       }
     };
  
    drawRef.current = drawCard;
  }
  useEffect(() => {
    if (rebuildOnly) return;
    for (const st of styles) {
      const key = `${format}:${st.spec.name}`;
      if (seen.has(st.spec.name) && !started.current.has(key)) {
        started.current.add(key);
        queue.current.push(st.spec.name);
      }
    }
    pump();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen, format, styles]);
  if (rebuildOnly)
    return (
      <>
        <ul className="cr-rebuild" aria-label="Rebuild as pack">
          {styles.filter((st) => !isUserStyle(st.spec.name)).map((st) => (
            <li key={st.spec.name}>
              <button type="button" className="btn btn-outline btn-sm" aria-label={'Rebuild the ' + st.spec.title + ' style as a pack'} onClick={() => void rebuild(st)}>Rebuild {st.spec.title} as pack</button>
            </li>
          ))}
        </ul>
        {packNote && <p className="small" role="status" data-testid="pack-note">{packNote}</p>}
      </>
    );
  return (
    <>
      <ul className="grid cr-styles" aria-label="Styles">
        <li>
          <button type="button" className="card start-opt cr-style cr-auto" aria-pressed={auto} onClick={onAuto}>
            <span className={`cr-style-pic cr-auto-pic r${format === 'quote' ? '1-1' : '4-5'}`} aria-hidden="true">
              <svg viewBox="0 0 48 48" width="44" height="44" fill="currentColor"><path d="M24 4l4.2 11.8L40 20l-11.8 4.2L24 36l-4.2-11.8L8 20l11.8-4.2z" /><path d="M38 30l1.8 5.2L45 37l-5.2 1.8L38 44l-1.8-5.2L31 37l5.2-1.8z" opacity=".7" /></svg>
            </span>
            <strong>Pick for me</strong>
            <span className="small muted">Pick for me chooses a style that suits your text and tone. Or choose one yourself.</span>
          </button>
        </li>
        {styles.map((st) => {
          const img = previews[`${format}:${st.spec.name}`];
          return (
            <li key={st.spec.name} ref={(el) => watch(el, st.spec.name)}>
              <button type="button" className="card start-opt cr-style" aria-pressed={!auto && value === st.spec.name} onClick={() => onPick(st.spec.name, st.spec.title)}>
                <span className={`cr-style-pic r${format === 'quote' ? '1-1' : '4-5'}`}>{img && img !== 'none' ? <img src={img} alt={`Preview of the ${st.spec.title} style`} /> : <span className="small muted" role="status">{img === 'none' ? 'No preview' : 'Drawing…'}</span>}</span>
                {format !== 'quote' && !isUserStyle(st.spec.name) && !packFor(st.spec.name) && (
                  <span className="cr-style-smalls" aria-hidden="true">
                    {[0, 1].map((k) => {
                      const u = previews[`${format}:${st.spec.name}:s${k}`];
                      return <span key={k} className="cr-style-small">{u && u !== 'none' ? <img src={u} alt="" /> : null}</span>;
                    })}
                  </span>
                )}
                <strong>{st.spec.title}</strong>
                <span className="small muted">{isUserStyle(st.spec.name) ? 'Made from your references' : showIds ? st.spec.name : ''}</span>
                {isUserStyle(st.spec.name) && <span className="chip chip-tag">Mine</span>}
                {packFor(st.spec.name)?.basic && <span className="chip chip-tag">Basic</span>}
                {auto && value === st.spec.name && <span className="chip chip-tag">In use</span>}
                {st.warnings.some((w) => /phone-size checker needs at least 32 px/.test(w)) && <span className="chip chip-warn">Some text is below phone size</span>}
              </button>
              {format !== 'quote' && !isUserStyle(st.spec.name) && !packFor(st.spec.name) && (
                <button type="button" className="btn btn-outline btn-sm cr-preview-btn" aria-label="Preview" title={`Preview the ${st.spec.title} style`} onClick={() => setPreviewing(st.spec.name)}>Preview</button>
              )}
            </li>
          );
        })}
        {onNewStyle && (
          <li className="cr-new-li">
            <button type="button" className="card start-opt cr-style cr-new" aria-expanded={!!newStyleOpen} onClick={onNewStyle}>
              <span className="cr-new-plus" aria-hidden="true">+</span>
              <span className="cr-new-text">
                <strong>New style</strong>
                <span className="small muted">Make your own look from a reference picture or a description. The cost is shown before anything runs.</span>
              </span>
            </button>
          </li>
        )}
      </ul>
      {previewing && <StylePreviewPanel name={previewing} title={styleByName(previewing)?.spec.title ?? previewing} onUse={() => onPick(previewing, styleByName(previewing)?.spec.title ?? previewing)} onClose={() => setPreviewing(null)} />}
      {packNote && <p className="small" role="status" data-testid="pack-note">{packNote}</p>}
      {problems.length > 0 && (
        <div className="notice notice-warn" role="status">
          <strong>{problems.length} style folder{problems.length > 1 ? 's were' : ' was'} not loaded</strong>
          <span>{problems.map((p) => `${p.folder}: ${p.messages[0]}`).join(' ')}</span>
        </div>
      )}
    </>
  );
}

// ---------- full-size viewer ----------

function FullSize({ items, at, onClose, onMove }: { items: { url: string; alt: string }[]; at: number | null; onClose: () => void; onMove: (i: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (at !== null && !d.open) d.showModal();
    if (at === null && d.open) d.close();
  }, [at]);
  const item = at !== null ? items[at] : undefined;
  return (
    <dialog
      ref={ref}
      className="cr-dialog"
      aria-label="Slide at full size"
      onClose={onClose}
      onKeyDown={(e) => {
        if (at === null) return;
        if (e.key === 'ArrowRight' && at < items.length - 1) onMove(at + 1);
        if (e.key === 'ArrowLeft' && at > 0) onMove(at - 1);
      }}
    >
      <div className="cr-dialog-bar">
        <span className="small" role="status">{at !== null ? `Slide ${at + 1} of ${items.length}` : ''}</span>
        <button type="button" className="btn btn-outline btn-sm" disabled={at === null || at === 0} onClick={() => at !== null && onMove(at - 1)}>Previous</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={at === null || at >= items.length - 1} onClick={() => at !== null && onMove(at + 1)}>Next</button>
        <button type="button" className="btn btn-dark btn-sm" onClick={onClose}><Icon name="close" size={16} /> Close</button>
      </div>
      {item && <img src={item.url} alt={item.alt} className="cr-dialog-img" />}
    </dialog>
  );
}

// ---------- the page ----------

/** Round I: what a phone-size check means for a person (the slide-level warning names the slide and says this). */
const LINT_PLAIN: Record<string, string> = {
  overlap: 'two lines of text may touch',
  size: 'some text is small',
  edges: 'some text is close to the edge',
  margins: 'some text is close to the edge',
  contrast: 'some words are hard to read',
  words: 'there are a lot of words',
  fit: 'some text may not fit',
  orphan: 'a single word sits alone on a line',
  'photo-contrast': 'some words on the photo are hard to read',
  'text-on-photo': 'some words run onto a photo',
  'centred-in-box': 'some words are not centred in their box',
};

export default function CarouselPage() {
  useDocumentTitle('Make a carousel');
  const proj = useProject(styleByName(DEFAULT_STYLE) ? DEFAULT_STYLE : getStyles().styles[0]?.spec.name ?? DEFAULT_STYLE);
  const { project, apply, undo, redo, setTopic, setOptions, setPhotos, startOver } = proj;
  const { doc, past, future } = project;
  const options = { ...DEFAULT_OPTIONS, ...doc.options };
  const style = styleByName(doc.style);
  const pictures = doc.photos ?? [];
  // the writer and the picker are told only the pictures' metadata (id and pixel size), never the pixels
  // what the code knows about each picture: its size and whether it is a screenshot or a photo (metadata only, never pixels)
  // (Round N: a photo with letterbox bars is placed and drawn at the size of its picture without them, unless the person keeps the full picture)
  const photoInfos = pictures.filter((p) => p.kind === 'photo').map((p) => ({ id: p.id, ...drawnSize({ ...p, content: contentOr(p.content) }), content: contentOr(p.content), ...(p.label?.trim() ? { label: p.label.trim() } : {}) }));
  // the drawing knows which pictures are drawn without their bars (a change draws those pictures again)
  useEffect(() => syncPictureCrops(pictures.map((p) => ({ ...p, content: contentOr(p.content) }))), [pictures]);
  // Round U: what the person chose for "Fill the slide" per photo (a photo kept with its letterbox bars is never cut: it counts as off)
  const fillOverridesOf = (metas: typeof pictures): [string, 'on' | 'off'][] => metas.filter((p) => p.kind === 'photo').flatMap((p): [string, 'on' | 'off'][] => (p.crop && p.fullPicture ? [[p.id, 'off']] : p.fill ? [[p.id, p.fill]] : []));
  useEffect(() => { setFillOverrides(fillOverridesOf(pictures)); }, [pictures]);
  // Round U: for each photo on a full-bleed slide where filling is a question, what was drawn (the first such slide in the deck)
  const fillInfo: Record<string, SlideFill> = {};
  for (const k of Object.keys(doc.designed?.slides ?? {}).sort((a, b) => Number(a) - Number(b))) for (const f of doc.designed?.slides?.[k]?.built?.fills ?? []) if (!fillInfo[f.picture]) fillInfo[f.picture] = f;
  // (a deck whose pictures are all screenshots still has pictures: picture layouts are allowed; only the person's-own-photo layout is refused, see slideProblems)
  const hasPhotoLook = pictures.length > 0;
  const libVersion = useLibraryVersion();
  const tplVersion = useTemplatesVersion();
  const refVersion = useActiveReference().version;
  const [tplLoaded, setTplLoaded] = useState(false);
  useEffect(() => {
    void ensureTemplatesLoaded().then(() => setTplLoaded(true));
  }, []);
  // The quick panel drives the reference reader (which sits in the Advanced fold): its numbers, and the style it saved.
  const readerControl = useRef<ReaderControl | null>(null);
  /** A style the quick read just saved is the selected one: the Advanced reader panel does not switch the page back to the in-memory "Reference" entry. */
  const justSaved = useRef(false);
  const [readerState, setReaderState] = useState<ReaderState | null>(null);
  const [quickSaved, setQuickSaved] = useState('');
  const onQuickSaved = (s: { name: string; title: string }) => {
    setOptions({ autoStyle: false });
    apply(patches.style(s.name, s.title));
    setQuickSaved(s.title);
    justSaved.current = true;
    setNewStyleOpen(false);
    setNotice('Saved the style ' + s.title + ' and selected it.');
  };
  // An old project can name a style that no longer exists (a deleted template, a reference that was only in memory): it opens with the default style and a note.
  useEffect(() => {
    if (!tplLoaded || !doc.style || styleByName(doc.style)) return;
    const def = styleByName(DEFAULT_STYLE) ? DEFAULT_STYLE : getStyles().styles[0]?.spec.name;
    if (!def || def === doc.style) return;
    apply(patches.style(def, styleByName(def)?.spec.title ?? def));
    setNotice('The style this project used is no longer available, so it opens with the default style (' + (styleByName(def)?.spec.title ?? def) + '). Pick another style under Advanced if you like.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tplLoaded, tplVersion, doc.style]);
  const hasPhotoStyle = !!style?.spec.photo;
  const [lowRoom, setLowRoom] = useState('');
  // Round AE: "Describe my pictures automatically" (dev only: the describer runs Claude Code on this computer)
  const [describe, setDescribe] = useState(() => describeOn());
  // After a refresh the pictures come back out of the browser's storage.
  useEffect(() => {
    void hydrate(pictures);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A deck stored by older drawing code (the pen ring, the cards, the buttons were drawn differently) is drawn again from its stored plan when it is opened: no model call, one undo step.
  const redrawnKey = useRef('');
  useEffect(() => {
    const lib = doc.designed?.library;
    const d0 = doc.designed;
    if (!tplLoaded || !lib?.plan || !d0 || (lib.drawVersion ?? 0) >= DRAW_VERSION) return;
    const key = `${lib.plan.title}|${lib.redraws ?? 0}|${lib.source ?? ''}`;
    if (redrawnKey.current === key) return;
    redrawnKey.current = key;
    const src = lib.source ?? 'reference';
    const pack = libraryPackFor(src === 'reference' ? ACTIVE_STYLE : src);
    if (!pack) return;
    void redrawLibraryDeck(lib, { pack, hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() }, options.handle.trim() || doc.script?.brand.handle || '')
      .then((out) => {
        apply(patches.setDesigned({ ...d0, slides: out.slides, layouts: out.layouts, library: out.library }, 'Redraw with the current drawing code'));
        setNotice('This deck was drawn by an older version of the drawing code, so it was drawn again from its stored plan (no model call). Undo brings the old drawing back.');
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tplLoaded, doc.designed]);

  // pasted text (kept across refreshes) and its live check
  const [pasted, setPasted] = useState(() => readStore(PASTE_KEY) ?? '');
  const [check, setCheck] = useState<ScriptResult | null>(null);
  const [notice, setNotice] = useState('');
  const [newStyleOpen, setNewStyleOpen] = useState(false);
  const [copied, setCopied] = useState('');
  const [showPrompt, setShowPrompt] = useState(false);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const [gen, setGen] = useState<GenState>({ phase: 'idle' });
  /** The Live view's record of a generation: writing, checking, then drawing the slides. */
  const genJob = useRef<JobHandle | null>(null);
  const providers = useWriters();
  const provider = providers?.[0] ?? null;
  const abort = useRef<AbortController | null>(null);
  /** Round AN: the picture descriptions still running (each with the pictures it describes): "Make carousel" waits for them, so the writer gets the pictures' names. */
  const describing = useRef(new Map<Promise<Record<string, string>>, string[]>());
  /** Round AN: the pictures as the latest render has them (a name typed or a caption filled while "Make carousel" waits is seen). */
  const photoInfosRef = useRef(photoInfos);
  photoInfosRef.current = photoInfos;
  const busy = gen.phase === 'writing' || gen.phase === 'retrying' || gen.phase === 'drawing';

  useEffect(() => {
    writeStore(PASTE_KEY, pasted || null);
    if (!pasted.trim()) return setCheck(null);
    const t = window.setTimeout(() => setCheck(validateScriptText(pasted, doc.format)), 350);
    return () => window.clearTimeout(t);
  }, [pasted, doc.format]);

  const prompt = useMemo(() => scriptPrompt(doc.topic, doc.format), [doc.topic, doc.format]);

  /** "Use this script": the pasted (or example) script is drawn by the layout library like a written deck, with ZERO model calls. A script the library cannot show falls back to the older templates. */
  const useScript = (text: string) => {
    const r = validateScriptText(text, doc.format);
    setCheck(r);
    if (!r.script) return false;
    void applyScript(r.script, r.warnings.length);
    return true;
  };
  const applyScript = async (script: CarouselScript, warnings: number, fromText = false) => {
    const unit = doc.format === 'quote' ? 'quote card' : 'slide';
    const handle = options.handle.trim() || script.brand.handle;
    const withHandle = { ...script, brand: { ...script.brand, handle } };
    let why = '';
    // the same choices as a written deck: a built-in preset or a reference style goes to the library; "Pick for me" chooses by the tone and the words of the script
    // Round CB: a saved copy of an uploaded style is drawn like the uploaded style on the page (its saved pack, the page's colours)
    const savedUp = savedUploadPack(doc.style) ? uploadedPackFor(doc.style) : null;
    const refPack = doc.style === ACTIVE_STYLE ? uploadedPackFor(ACTIVE_STYLE) : savedUp;
    const presetsOnly = carouselStyles().filter((x) => !isUserStyle(x.spec.name));
    const pickPre = options.autoStyle && doc.style !== ACTIVE_STYLE && !savedUp && !templateRoute() && presetsOnly.length ? pickStyle({ text: scriptText(script), tone: chosenTone(options), slideTypes: script.slides.map((x) => x.type), styles: presetsOnly, writerSuggestion: null }) : null;
    const presetName = doc.style === ACTIVE_STYLE ? null : pickPre?.name ?? doc.style;
    const presetPack = presetName ? presetPackFor(presetName) : null;
    const plan = chooseRoute({ style: pickPre ? presetName! : doc.style, activeStyle: ACTIVE_STYLE, pack: refPack, mode: doc.style === ACTIVE_STYLE || savedUp ? options.mode : undefined, presetPack, format: doc.format, saved: !!savedUp });
    if (plan.route === 'designed') {
      const presetUsed = !refPack && presetPack ? presetName : null;
      const look = { pack: refPack ?? (presetUsed ? presetPack : null), brief: '', hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() };
      try {
        const out = await libraryDeckFromScript(withHandle, look, handle); // the script's own handle is drawn as written (the @yourname placeholder never is)
        if (out.ok) {
          const designedOut = out.designed.library ? { ...out.designed, library: { ...out.designed.library, source: presetUsed ?? (savedUp ? doc.style : 'reference') } } : out.designed;
          const gp = patches.generate(out.script, presetUsed, fromText ? GEN_LABEL : 'Use your script');
          const done = apply({ ...gp, ops: [...gp.ops, { path: ['designed'], value: designedOut }, { path: ['route'], value: { route: 'designed', reason: (fromText ? 'Your slide text (one block per slide) was drawn by the layout library from its own words: 0 model calls.' : 'Your script was drawn by the layout library from its own words: 0 model calls.') } }] });
          if (done.ok) {
            if (fromText) return setGen({ phase: 'drawing', ms: 0, attempts: 1, message: 'Drawing slide 1 of ' + script.slides.length + '…', extra: ' Your slide text was used as it is: no model was called.' });
            setPasted('');
            setCheck(null);
            setOptions({ autoStyle: false });
            goStep(4);
            setGen({ phase: 'drawing', ms: 0, attempts: 1, message: `Drawing slide 1 of ${script.slides.length}…` });
            setNotice(`Script loaded: ${script.slides.length} ${unit}${script.slides.length === 1 ? '' : 's'}, 0 model calls${warnings ? `, with ${warnings} suggestion${warnings > 1 ? 's' : ''} to review` : ''}. Edit any slide in Edit slides.`);
            return;
          }
          why = done.reasons[0] ?? 'the deck could not be stored';
        } else why = out.reason;
      } catch (e) {
        why = (e as Error).message;
      }
    } else why = plan.reason;
    // the older template route (the reason is kept in the project's route note; the person sees no developer wording)
    const done = apply(patches.useScript(withHandle));
    if (!done.ok) return;
    if (why) apply({ label: 'Record the route of the pasted script', ops: [{ path: ['route'], value: { route: 'pack', reason: 'Your script was drawn with the older templates: ' + why.slice(0, 300) } }] });
    setPasted('');
    setCheck(null);
    setOptions({ autoStyle: false });
    goStep(4);
    setNotice(`Script loaded: ${script.slides.length} ${unit}${script.slides.length === 1 ? '' : 's'}, 0 model calls${warnings ? `, with ${warnings} suggestion${warnings > 1 ? 's' : ''} to review` : ''}. Edit any slide in Edit slides.`);
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied('Prompt copied. Paste it into a Claude chat, then paste Claude’s answer below.');
    } catch {
      setShowPrompt(true);
      setCopied('Your browser blocked copying. The prompt is shown below: select it and copy it.');
    }
  };

  // ---------- compose and draw ----------
  const [views, setViews] = useState<Record<number, SlideView>>({});
  const [sel, setSel] = useState(0);
  const [slides, setSlides] = useState<StyledSlide[]>([]);
  const [margin, setMargin] = useState(80);
  const urls = useRef(new Map<Blob, string>());
  const imagesVersion = useImagesVersion();
  const token = useRef(0);
  const urlFor = (b: Blob) => {
    let u = urls.current.get(b);
    if (!u) urls.current.set(b, (u = URL.createObjectURL(b)));
    return u;
  };
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  useEffect(() => {
    const mine = ++token.current;
    let composed: ReturnType<typeof composeDoc>;
    try {
      composed = composeDoc(doc);
      setError('');
    } catch (e) {
      setError((e as Error).message);
      setSlides([]);
      return;
    }
    setSlides(composed.slides);
    setMargin(composed.margin);
    composed.slides.forEach((s, i) => {
      renderer
        .render(s, composed.margin)
        .then((r: Rendered) => token.current === mine && setViews((v) => ({ ...v, [i]: { status: 'ready', rendered: r, url: urlFor(r.png) } })))
        .catch((e: Error) => token.current === mine && setViews((v) => ({ ...v, [i]: { ...v[i], status: 'error', error: `This slide could not be drawn: ${e.message}` } })));
    });
    // Slides that are being redrawn keep their old picture until the new one is ready.
    setViews((v) => Object.fromEntries(Object.entries(v).filter(([k]) => Number(k) < composed.slides.length).map(([k, x]) => [k, { ...x, status: 'drawing' as const }])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.script, doc.designed, doc.style, doc.format, doc.choices, doc.photos, doc.imageRequests, imagesVersion, libVersion, tplVersion, refVersion]);

  /** Adds files to the project's pictures. Unusable files are reported in plain words and skipped; the rest are added. */
  /** Remove background: the cutout is made by the cutout provider, the original and the cutout are kept in IndexedDB, and the cutout is added as an object. */
  const makeCutout = async (id: string): Promise<string> => {
    const msg = await cutoutPicture(id, async (file) => {
      const res = await addFiles([file], 'object');
      const first = res.added[0] as unknown;
      return { id: typeof first === 'string' ? first : (first as { id?: string } | undefined)?.id, messages: res.messages };
    });
    cutouts.refresh();
    return msg;
  };
  const cutouts = useCutoutIds();
  const [editing, setEditing] = useState<CutoutRecord | null>(null);
  const editCutout = async (pictureId: string) => {
    const rec = (await listCutouts()).find((r) => r.pictureId === pictureId);
    if (rec) setEditing(rec);
  };
  const saveEdited = async (r: CutoutSaved) => {
    const res = await addFiles([new File([r.cutout], `${r.record.name}-edited.png`, { type: 'image/png' })], 'object');
    const first = res.added[0] as unknown;
    const id = typeof first === 'string' ? first : (first as { id?: string } | undefined)?.id;
    if (id) await putCutout({ ...r.record, pictureId: id });
    cutouts.refresh();
    setEditing(null);
  };
  const addFiles: AddFiles = async (files, kind) => {
    const added: PictureMeta[] = [];
    const messages: string[] = [];
    for (const f of files) {
      try {
        const r = await addPicture(f, kind);
        added.push(r.meta);
        messages.push(...r.notes);
      } catch (e) {
        messages.push(e instanceof PictureError ? e.message : `"${f.name}" could not be added: ${(e as Error).message}`);
      }
    }
    if (added.length) setPhotos((before) => [...before, ...added]);
    // Round AE: the new photos with an empty name box are described ONCE, together; a caption fills a box only while it is still empty (a typed name always wins). Not awaited: adding
    // does not wait for it, and a failure says nothing.
    const toDescribe = added.filter((m) => m.kind === 'photo' && !m.label?.trim());
    if (import.meta.env.DEV && describe && toDescribe.length) {
      const blobs = toDescribe.map((m) => ({ id: m.id, blob: workBlobOf(m.id) })).filter((x): x is { id: string; blob: Blob } => !!x.blob);
      const running = describePictures(blobs);
      // Round AN: kept while it runs, so "Make carousel" can wait for it
      describing.current.set(running, blobs.map((b) => b.id));
      void running.then((caps) => {
        if (Object.keys(caps).length) setPhotos((before) => before.map((p) => (caps[p.id] && !p.label?.trim() ? { ...p, label: caps[p.id], labelAuto: true } : p)));
      }).finally(() => describing.current.delete(running));
    }
    const prob = currentStorageProblem();
    if (prob) messages.push(prob);
    setLowRoom(await storageRoomNote());
    return { added, messages };
  };
  const usedOn = (id: string) => slides.filter((s) => s.plan.meta?.photoSlots?.some((p) => p.photo === id)).length + Object.values(doc.choices).filter((c) => c.object?.id === id).length;
  /** Puts a picture one place earlier or later (the order is the order the code tries the pictures in when it places them). */
  /** The chip on a picture: switch it between "Screenshot" and "Photo" (what the code does with it follows). */
  const setLabel = (id: string, label: string) => setPhotos((before) => before.map((p) => (p.id === id ? { ...p, label: label.slice(0, 40), labelAuto: undefined } : p)));
  const setContent = (id: string, content: 'screenshot' | 'photo') => setPhotos((before) => before.map((p) => (p.id === id ? { ...p, content, contentSwitched: true } : p)));
  /** Round N: "Keep the full picture" (letterbox bars kept) or not: the slides that show the picture are drawn again at its new shape (one undo step, no model call). */
  const setFullPicture = async (id: string, full: boolean) => {
    const nextMetas = pictures.map((p) => (p.id === id ? { ...p, fullPicture: full || undefined } : p));
    setPhotos(() => nextMetas);
    syncPictureCrops(nextMetas.map((p) => ({ ...p, content: contentOr(p.content) })));
    setFillOverrides(fillOverridesOf(nextMetas));
    const lib = doc.designed?.library;
    const d0 = doc.designed;
    const meta = nextMetas.find((p) => p.id === id);
    if (!lib?.plan || !d0 || !meta) return;
    const size = drawnSize({ ...meta, content: contentOr(meta.content) });
    let touched = false;
    const specs = lib.plan.specs.map((sp) => {
      const fields = Object.fromEntries(Object.entries(sp.fields).map(([k, v]) => { const r = parseRef(v); if (!r || r.id !== id) return [k, v]; touched = true; return [k, makeRef({ id, w: size.width, h: size.height, fx: r.fx, fy: r.fy, z: r.z, ...(r.photo ? { photo: true } : {}) })]; }));
      return { ...sp, fields } as typeof sp;
    });
    if (!touched) return;
    const pack = libraryPackFor(doc.style) ?? activeReference()?.pack ?? null;
    const images = photoInfos.map((p) => (p.id === id ? { ...p, ...size } : p));
    const out = await redrawLibraryDeck({ ...lib, plan: { ...lib.plan, specs } }, { pack, hasPhoto: hasPhotoLook, images, site: profileWebsite() }, options.handle.trim() || doc.script?.brand.handle || '');
    apply(patches.setDesigned({ ...d0, slides: out.slides, layouts: out.layouts, library: out.library }, full ? 'Keep the full picture' : meta.crop?.tone === 'grey' ? 'Crop off the dark grey bars' : 'Crop off the black bars'));
  };
  /** Round U: "Fill the slide" on or off for a photo: the slides are drawn again (the picture references do not change; one undo step, no model call). */
  const setFill = async (id: string, on: boolean) => {
    const nextMetas = pictures.map((p) => (p.id === id ? { ...p, fill: on ? ('on' as const) : ('off' as const) } : p));
    setPhotos(() => nextMetas);
    setFillOverrides(fillOverridesOf(nextMetas));
    const lib = doc.designed?.library;
    const d0 = doc.designed;
    if (!lib?.plan || !d0) return;
    const pack = libraryPackFor(doc.style) ?? activeReference()?.pack ?? null;
    const out = await redrawLibraryDeck(lib, { pack, hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() }, options.handle.trim() || doc.script?.brand.handle || '');
    apply(patches.setDesigned({ ...d0, slides: out.slides, layouts: out.layouts, library: out.library }, on ? 'Fill the slide' : 'Show the whole photo'));
  };
  const moveImage = (id: string, dir: -1 | 1) =>
    setPhotos((before) => {
      const photos = before.filter((p) => p.kind === 'photo');
      const k = photos.findIndex((p) => p.id === id);
      const other = photos[k + dir];
      if (k < 0 || !other) return before;
      const a = before.findIndex((p) => p.id === id);
      const b = before.findIndex((p) => p.id === other.id);
      const next = [...before];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    });
  /** A removed picture leaves the library slides that used it: they are drawn again in their text-only form (one undo step, no model call). */
  const dropPictureFromDeck = async (id: string) => {
    const lib = doc.designed?.library;
    const d0 = doc.designed;
    if (!lib?.plan || !d0) return;
    const next = dropMissing(lib.plan.specs, (pid) => pid !== id);
    if (next.every((s, k) => s === lib.plan!.specs[k])) return;
    const pack = libraryPackFor(doc.style) ?? activeReference()?.pack ?? null;
    const out = await redrawLibraryDeck({ ...lib, plan: { ...lib.plan, specs: next } }, { pack, hasPhoto: pictures.length > 1, images: photoInfos.filter((p) => p.id !== id), site: profileWebsite() }, options.handle.trim() || doc.script?.brand.handle || '');
    apply(patches.setDesigned({ ...d0, slides: out.slides, layouts: out.layouts, library: out.library }, 'Remove a picture from its slides'));
    setNotice('A picture was removed: the slides that used it are drawn in their text-only form.');
  };
  const removePictureEverywhere = async (id: string) => {
    await dropPictureFromDeck(id);
    const n = usedOn(id);
    if (n > 0 && !window.confirm(`This picture is on ${n} slide${n === 1 ? '' : 's'}. Remove it anyway? Those slides go back to filling their photo from your list.`)) return;
    const ops = Object.entries(doc.choices).flatMap(([k, c]) => [...(c.photo?.id === id ? [{ path: ['choices', k, 'photo', 'id'] as (string | number)[], value: undefined }] : []), ...(c.object?.id === id ? [{ path: ['choices', k, 'object'] as (string | number)[], value: undefined }] : [])]);
    if (ops.length) apply({ label: 'Remove a picture from its slides', ops });
    await removePicture(id);
    setPhotos((before) => before.filter((p) => p.id !== id));
  };

  const deck = doc.script?.title ?? 'carousel';
  const ready = slides.length > 0 && slides.every((_, i) => views[i]?.rendered && views[i].status === 'ready');
  const failing = slides.filter((_, i) => views[i]?.rendered?.lint.some((l) => !l.pass)).length;
  // a warning is not a failure: a slide with only warnings still passes the phone-size check
  const onlyWords = (i: number) => (views[i]?.rendered?.lint ?? []).filter((l) => !l.pass).every((l) => l.id === 'words');
  const failingWords = slides.filter((_, i) => views[i]?.rendered?.lint.some((l) => !l.pass) && onlyWords(i)).length;
  const have = failing === 1 ? 'has' : 'have';
  const failingText = failingWords === failing ? `${failing} of ${slides.length} slides ${have} too many words.` : failingWords ? `${failing} of ${slides.length} slides ${have} something to fix at phone size (${failingWords} of them only because of too many words).` : `${failing} of ${slides.length} slides ${have} something to fix at phone size.`;
  // Round I: which slide and what, in plain words (the slide name selects that slide in the strip)
  // Round M: the sentences of the text that are on no slide, from the slides as they are now (recomputed after every edit, style or colour switch: no call)
  // Round O: the slides the person picked for the writer's call that made this deck (null for a pasted script)
  const slidesAsked = doc.designed?.library?.slidesRequested ?? null;
  const notOnSlides = useMemo(() => (doc.topic?.trim() && slides.length ? sourceNotOnSlidesOf(doc.topic, slides.map((s) => visibleTextOf((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? []))) : { count: 0, total: 0, percentOfSentences: 0, sentences: [] as string[], emojis: [] as { emoji: string; after: string }[] }), [doc.topic, slides]);
  const failingDetail = slides.flatMap((_, i) => { const why = [...new Set((views[i]?.rendered?.lint ?? []).filter((l) => !l.pass).map((l) => LINT_PLAIN[l.id] ?? 'something may not read well'))]; return why.length ? [{ i, why }] : []; });
  const warned = slides.filter((_, i) => { const lint = views[i]?.rendered?.lint ?? []; return lint.every((l) => l.pass) && lint.some((l) => l.warn); }).length;

  const downloadOne = async (i: number) => {
    const r = await renderer.render(slides[i], margin);
    downloadBlob(r.png, slideFileName(deck, i));
    setNotice(`Downloaded ${slideFileName(deck, i)}.`);
  };
  const downloadAll = useCallback(async () => {
    setExporting(`Preparing ${slides.length} slides…`);
    try {
      const blobs: Blob[] = [];
      for (const s of slides) blobs.push((await renderer.render(s, margin)).png);
      const zip = await exportAllAsZip(deck, blobs);
      downloadBlob(zip, zipFileName(deck));
      setNotice(`Downloaded ${zipFileName(deck)} with ${blobs.length} PNG files.`);
    } catch (e) {
      setError(`Could not make the zip: ${(e as Error).message}`);
    } finally {
      setExporting('');
    }
  }, [slides, margin, deck]);

  // Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z, but never while typing in a field (the field has its own undo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const pickFormat = (f: Format) => {
    if (f === doc.format) return;
    const clear = !!doc.script && validateScript(doc.script, f).errors.length > 0;
    apply(patches.format(f, clear));
    setNotice(clear ? 'Changed the format. The script was for the other format, so it was cleared: Undo brings it back.' : '');
  };

  const GEN_LABEL = 'Generate from your text';
  const generate = async (override?: unknown) => {
    if (busy) return;
    setPhotoMsg(null);
    // "Use quick templates instead" after a failed Designed run: this one time the templates fill the slides.
    const quickAfter = typeof (override as { quickAfterFail?: unknown } | undefined)?.quickAfterFail === 'string' ? (override as { quickAfterFail: string }).quickAfterFail : null;
    // A chosen style that is missing or broken is an error, never a reason to generate: the picker stays and no model is called.
    if (!options.autoStyle && !styleByName(doc.style)) return setGen({ phase: 'error', message: 'The chosen style "' + doc.style + '" is missing or broken. Pick another style below. Nothing was generated and no model was called.' });
    // Ready-made slide text (one block per slide) becomes the slides as it is: no writer call at all.
    // (the person chose "Use my paragraphs as slides", or the text has slide markers and they kept that default; otherwise the writer makes the slides)
    const blocks = doc.format !== 'carousel' || (options.textMode ?? defaultTextMode(doc.topic)) === 'paragraphs' ? slideBlocks(doc.topic) : null;
    if (blocks) {
      const built = scriptFromBlocks(blocks, doc.format, options.handle.trim());
      if (!built.script) return setGen({ phase: 'error', message: 'Your slide text could not be used as slides.', problems: built.errors });
      setNotice('');
      return applyScript(built.script, 0, true);
    }
    if (!provider) return;
    const ctl = new AbortController();
    abort.current = ctl;
    const [lo, hi] = SLIDE_RANGE[doc.format];
    const req: WriteRequest = {
      text: doc.topic,
      // A chosen platform sets a ceiling; the count asked for is capped to it (the chip says so).
      slides: Math.min(hi, Math.max(lo, options.slides), doc.format === 'carousel' ? platformOf(options.platform)?.max ?? hi : hi),
      // Round O: the person's "Keep every sentence of my text" switch (on unless they turned it off)
      keepEverySentence: options.keepEverySentence !== false,
      // Round Q: the platform's limit (if one is chosen) bounds the extra slides too
      ...(doc.format === 'carousel' && platformOf(options.platform) ? { slidesMax: platformOf(options.platform)!.max } : {}),
      tone: options.tone,
      format: doc.format,
      styleChoice: options.autoStyle ? 'auto' : doc.style,
      styles: carouselStyles().map((x) => ({ name: x.spec.name, title: x.spec.title, description: x.spec.description })),
    };
    setGen({ phase: 'writing' });
    setNotice('');
    // Round AN: picture descriptions still running are waited for (at most DESCRIBE_WAIT_MS), so the writer is told the pictures' names and can match them to the slides.
    // A description that fails or comes too late leaves those pictures without a name: they are placed by their shape, as before, and a note says so. Cancel stops the wait.
    let captions: Record<string, string> = {};
    let unnamed: 'late' | 'failed' | null = null;
    if (describing.current.size) {
      const runs = [...describing.current.entries()];
      const ids = runs.flatMap(([, v]) => v);
      setGen({ phase: 'writing', message: 'Describing your pictures…' });
      const got = await new Promise<Record<string, string> | 'timeout' | 'cancelled'>((res) => {
        const t = window.setTimeout(() => res('timeout'), DESCRIBE_WAIT_MS);
        const stop = () => { window.clearTimeout(t); res('cancelled'); };
        ctl.signal.addEventListener('abort', stop, { once: true });
        void Promise.all(runs.map(([p]) => p)).then((all) => { window.clearTimeout(t); ctl.signal.removeEventListener('abort', stop); res(Object.assign({}, ...all) as Record<string, string>); });
      });
      if (got === 'cancelled') {
        abort.current = null;
        return setGen({ phase: 'idle', message: 'Cancelled. Your text is kept.' });
      }
      if (got !== 'timeout') captions = got;
      const named = (id: string) => !!captions[id] || !!photoInfosRef.current.find((p) => p.id === id)?.label;
      if (ids.some((id) => !named(id))) unnamed = got === 'timeout' ? 'late' : 'failed';
      setGen({ phase: 'writing' });
    }
    // the pictures with their names: the latest render's, and the captions that arrived while waiting (a name the person typed always wins)
    const pictureInfos = photoInfosRef.current.map((p) => (p.label || !captions[p.id] ? p : { ...p, label: captions[p.id] }));
    const jobTitle = `Carousel from ${doc.topic.trim().split(/\s+/).filter(Boolean).length} words of text, ${req.slides} slides asked`;
    const job = startJob('one-shot-carousel', jobTitle, [{ id: 'write', label: 'Ask the writer for the script' }, { id: 'apply', label: 'Check the script and pick a style' }, { id: 'draw', label: 'Draw the slides' }]);
    genJob.current = job;
    onCancel(job.id, () => ctl.abort());
    job.begin('write');
    job.waiting('the writer');
    // With a reference style active, Designed mode is the default: ONE design call writes the story and designs every slide from the style brief and the inspiration
    // pictures (the same call the test harness makes). The template fill (pack route) is the fallback when Designed fails, and what Quick chooses.
    // Round CB: a saved copy of an uploaded style takes the same route as the uploaded style on the page (its saved pack has all the layout library needs; no reference picture is sent)
    const savedUp = savedUploadPack(doc.style) ? uploadedPackFor(doc.style) : null;
    const refPack = doc.style === ACTIVE_STYLE ? uploadedPackFor(ACTIVE_STYLE) : savedUp;
    // A built-in preset is drawn by the layout library. "Pick for me" chooses the preset BEFORE the call (from the tone and the words of the text: the slide types are not known yet).
    const presetsOnly = carouselStyles().filter((x) => !isUserStyle(x.spec.name));
    const pickPre = options.autoStyle && doc.style !== ACTIVE_STYLE && !savedUp && !templateRoute() && !quickAfter && presetsOnly.length ? pickStyle({ text: doc.topic, tone: chosenTone(options), slideTypes: [], styles: presetsOnly, writerSuggestion: null }) : null;
    const presetName = doc.style === ACTIVE_STYLE ? null : pickPre?.name ?? doc.style;
    const presetPack = presetName ? presetPackFor(presetName) : null;
    const plan = chooseRoute({ style: pickPre ? presetName! : doc.style, activeStyle: ACTIVE_STYLE, pack: refPack, mode: quickAfter ? 'quick' : doc.style === ACTIVE_STYLE || savedUp ? options.mode : undefined, presetPack, format: doc.format, saved: !!savedUp });
    const presetUsed = plan.route === 'designed' && !refPack && presetPack ? presetName : null;
    const look = { pack: refPack ?? (presetUsed ? presetPack : null), brief: '', hasPhoto: hasPhotoLook, images: pictureInfos, site: profileWebsite() };
    let routeNote: { route: 'designed' | 'pack'; reason: string; error?: string; requestBytes?: ReturnType<typeof lastRequestBytes> & object } = quickAfter ? { route: 'pack', reason: 'Quick templates were chosen after Designed mode failed: ' + quickAfter.slice(0, 200) } : plan;
    let designedOut: Designed | undefined = noDesign();
    let r: Awaited<ReturnType<typeof runGenerate>>;
    if (plan.route === 'designed') {
      const d = await runDesign(req, look, options.handle.trim(), provider, ctl.signal, (phase) => setGen({ phase }));
      if (d.ok) {
        r = { ok: true, result: d.result };
        designedOut = d.designed.library ? { ...d.designed, library: { ...d.designed.library, source: presetUsed ?? (savedUp ? doc.style : 'reference') } } : d.designed;
        routeNote = { route: 'designed', reason: plan.reason + ' ' + d.designed.calls + ' model call' + (d.designed.calls === 1 ? '' : 's') + ', ' + inspirationImages(look).length + ' inspiration picture' + (inspirationImages(look).length === 1 ? '' : 's') + ', style brief ' + (refPack?.brief ? 'from the reference read' : 'derived from the pack') + '.' };
      } else if (d.state.message?.startsWith('Cancelled')) {
        r = d;
      } else {
        // Designed failed: no silent template fill. The person sees the real reason and picks Retry or the quick templates; nothing is replaced.
        const reason = d.state.message ?? 'no message';
        const sent = lastRequestBytes();
        job.waiting(null);
        job.fail('write', reason);
        job.finish('failed', reason);
        genJob.current = null;
        abort.current = null;
        apply({ label: 'Record why Designed mode failed', ops: [{ path: ['route'], value: { route: 'designed', reason: 'Designed mode failed: ' + reason.slice(0, 300), error: reason, ...(sent ? { requestBytes: sent } : {}) } }] });
        return setGen({ phase: 'error', message: designFailureMessage(reason, sent), designFailed: reason, problems: d.state.problems });
      }
    } else r = await runGenerate(req, provider, ctl.signal, (phase) => setGen({ phase }));
    job.waiting(null);
    abort.current = null;
    if (!r.ok) {
      job.fail('write', r.state.message ?? 'the writer did not answer');
      job.finish(r.state.message?.startsWith('Cancelled') ? 'cancelled' : 'failed', r.state.message);
      genJob.current = null;
      return setGen(r.state);
    }
    job.end('write', r.result.attempts === 2 ? 'needed a second try' : undefined);
    job.begin('apply');
    const { result } = r;
    const known = carouselStyles().map((x) => x.spec.name);
    // "Pick for me": scored from the tone, the words of the text and the slide types; the writer's own suggestion counts one point.
    const pick = options.autoStyle ? pickStyle({ text: doc.topic, tone: chosenTone(options), slideTypes: result.script.slides.map((x) => x.type), styles: carouselStyles(), writerSuggestion: result.style && known.includes(result.style) ? result.style : null }) : null;
    // A designed deck keeps the reference style it was designed from; "Pick for me" only applies to the template route.
    const style = routeNote.route === 'designed' ? presetUsed : pick ? pick.name : null;
    const withHandle = { ...result.script, brand: { ...result.script.brand, handle: options.handle.trim() || result.script.brand.handle } };
    const gp = patches.generate(withHandle, style, GEN_LABEL);
    const done = apply({ ...gp, ops: [...gp.ops, { path: ['designed'], value: designedOut }, { path: ['route'], value: { ...routeNote, reason: withStyleId(routeNote.reason, designedOut?.library?.source ?? style) } }] });
    if (!done.ok) {
      job.fail('apply', done.reasons[0]);
      job.finish('failed', done.reasons[0]);
      genJob.current = null;
      return setGen({ phase: 'error', message: 'The script could not be used: ' + done.reasons[0] + ' Your text is kept.' });
    }
    job.end('apply', pick ? `style: ${pick.name}` : undefined);
    {
      const sw = designedOut?.library?.flavour?.swaps ?? [];
      // Round AN: pictures that got no name in time were placed by their shape: said in plain words
      const lateNote = unnamed === 'late' ? `Some pictures were placed by their shape: their descriptions did not arrive within ${DESCRIBE_WAIT_MS / 1000} seconds. You can name them and make the carousel again.` : unnamed === 'failed' ? 'Some pictures were placed by their shape: they could not be described. You can name them and make the carousel again.' : '';
      const notes = [sw.length ? flavourLine(sw.map((w) => w.slide), styleByName(presetUsed ?? '')?.spec.title) : '', lateNote].filter(Boolean).join(' ');
      if (notes) setNotice(notes);
    }
    job.begin('draw');
    setGen({ phase: 'drawing', note: result.note, ms: result.ms, attempts: result.attempts, provider: result.provider, warnings: result.warnings, message: `Drawing slide 1 of ${result.script.slides.length}…`, styleWhy: (presetUsed ? pickPre : pick)?.why, extra: designedOut ? ` Designed mode: ${Object.keys(designedOut.slides).length} slides designed, ${Object.keys(designedOut.fallbacks).length} fell back, ${designedOut.calls} model call${designedOut.calls === 1 ? '' : 's'}.` : '' });
  };
  const [resetKey, setResetKey] = useState(0);
  /** The detected-style toggles: the choice is kept with the style (apart from the read cache) and the deck is drawn again from its stored plan, no model call. */
  const handleOverrides = async (ov: StyleOverrides | null) => {
    // The style in use: a built-in preset (kept under "preset:<name>", never in the reference cache) or the active reference.
    const presetBase = presetPackFor(doc.style, false);
    const savedBase = presetBase ? null : savedUploadPack(doc.style);
    let pack: StylePack;
    if (presetBase) {
      saveOverrides(presetKey(doc.style), ov);
      pack = { ...presetBase, overrides: ov ?? undefined };
    } else if (savedBase) {
      // Round CB: a saved uploaded style keeps the choice in its own saved pack
      pack = { ...savedBase, overrides: ov ?? undefined };
      if (pack.readKey) saveOverrides(pack.readKey, ov);
      const t = savedTemplates().find((x) => x.spec.name === doc.style);
      if (t) await updateTemplatePack(t.id, pack as never).catch(() => undefined);
    } else {
      const a = activeReference();
      if (!a?.pack) return;
      pack = { ...a.pack, overrides: ov ?? undefined };
      setActiveRef({ ...a, pack });
      if (pack.readKey) saveOverrides(pack.readKey, ov);
      const t = pack.readKey ? savedTemplates().find((x) => x.pack && (x.pack as { readKey?: string }).readKey === pack.readKey) : null;
      if (t) await updateTemplatePack(t.id, pack as never).catch(() => undefined);
    }
    const lib = doc.designed?.library;
    if (lib?.plan && doc.designed && (lib.source ?? 'reference') !== (presetBase || savedBase ? doc.style : 'reference')) {
      setNotice('Saved with this style. The slides on the page were drawn from another style, so it applies the next time you make a carousel.');
    } else if (lib?.plan && doc.designed) {
      const out = await redrawLibraryDeck(lib, { pack, hasPhoto: hasPhotoLook, site: profileWebsite() }, options.handle.trim());
      apply(patches.setDesigned({ ...doc.designed, slides: out.slides, layouts: out.layouts, library: out.library }, 'Change the style details'));
      setNotice('Style devices changed: the slides were drawn again from the same plan, no model call.');
    } else setNotice('Saved with this style: it applies the next time you make a carousel.');
  };
  // ----- the layout picker and Rewrite text (library decks): the code draws; only Rewrite text calls the model -----
  const pickLook = { hasPhoto: hasPhotoLook, images: photoInfos };
  const pickHandle = () => options.handle.trim() || doc.script?.brand.handle || '';
  const pickModel = (i: number) => {
    const lib = doc.designed?.library;
    return lib?.plan ? galleryModel(lib, pickLook, pickHandle(), i) : null;
  };
  const pickDraw = (i: number) => (layout: Parameters<typeof drawGalleryTile>[4], variant: 0 | 1) => {
    const lib = doc.designed?.library;
    return lib?.plan ? drawGalleryTile(lib, pickLook, pickHandle(), i, layout, variant) : Promise.resolve(null);
  };
  /** Puts a redrawn slide into the deck as ONE undo step (the script form of the slide too when its layout or text changed). */
  const docRef = useRef(doc);
  docRef.current = doc;
  // Round H: the colours the slides are drawn with. A brand that still exists gives its current colours, a deleted one the copy kept in the document; none: the style's own colours.
  const [brandStore, setBrandStore] = useState<BrandStore>(() => loadBrands());
  const [brandEditor, setBrandEditor] = useState<{ brand: SavedBrand | null; opener: HTMLElement | null } | null>(null);
  const scheme = effectiveScheme(doc.scheme, brandStore.brands);
  setCurrentScheme(scheme);
  const putSlide = (i: number, r: Extract<Awaited<ReturnType<typeof redrawLibrarySlide>>, { ok: true }>, label: string, extraCalls = 0, usage?: { input: number; output: number }): string | null => {
    const doc = docRef.current; // the latest deck (a text edit can follow another before the page has redrawn)
    const d0 = doc.designed;
    if (!d0 || !doc.script) return 'There is no deck to change.';
    const sc = scriptWithSlide(doc.script, i, r.scriptSlide, doc.format);
    const same = JSON.stringify(doc.script.slides[i]) === JSON.stringify(sc.ok ? sc.script.slides[i] : null);
    if (!sc.ok) return 'The new slide could not be used as a script slide: ' + sc.reasons[0];
    const d = { ...d0, slides: { ...d0.slides, [String(i)]: r.slide }, layouts: { ...(d0.layouts ?? {}), [String(i)]: r.layout }, library: r.library, calls: d0.calls + extraCalls, ...(usage ? { tokens: { input: (d0.tokens?.input ?? 0) + usage.input, output: (d0.tokens?.output ?? 0) + usage.output } } : {}) };
    apply(patches.setSlideDesign(i, same ? doc.script.slides[i] : sc.script.slides[i], d, label));
    return null;
  };
  const pickChoose = async (i: number, c: PickChoice): Promise<string> => {
    const lib = doc.designed?.library;
    if (!lib?.plan) return 'This deck has no stored plan to draw from.';
    const r = await redrawLibrarySlide(lib, pickLook, pickHandle(), i, c);
    // Round AL part 1: the layout's plain name, never its id
    if (!r.ok) return plainWords(`Could not change slide ${i + 1}: ${plainProblem(r.reasons[0])} The slide is unchanged.`);
    const bad = putSlide(i, r, c.layout ? `Change slide ${i + 1} to ${purposeLabel(r.layout)}` : `Change the look of slide ${i + 1}`);
    return bad ? plainWords(bad) : `Slide ${i + 1} ${c.layout ? 'is now ' + purposeLabel(r.layout) : 'was changed'}: no model call. Undo brings the old one back.`;
  };
  /** The picture slots of a library slide (a project picture is in them): where each is on the slide. */
  const pictureSlotsOf = (i: number): SlotView[] | undefined => {
    const lib = doc.designed?.library;
    const spec = lib?.plan?.specs[i];
    const built = doc.designed?.slides?.[String(i)]?.built;
    if (!lib || !spec || !built?.images?.length) return undefined;
    const variant = (((lib.variants[i] ?? 1) - 1) % 2) as 0 | 1;
    const defs = imageSlotsOf(spec.layout, variant).filter((s) => parseRef(spec.fields[s.field]));
    const out = defs.flatMap((s, k) => (built.images![k] ? [{ field: s.field, n: k + 1, ref: spec.fields[s.field] as string, box: { x: built.images![k].x, y: built.images![k].y, w: built.images![k].w, h: built.images![k].h } }] : []));
    return out.length ? out : undefined;
  };
  const usedElsewhereOf = (i: number): Set<string> => new Set((doc.designed?.library?.plan?.specs ?? []).flatMap((s, k) => (k === i ? [] : usedIds(s.fields))));
  /** Replace, remove, move or zoom a picture of one slide: that slide's layout is drawn again from its plan (no model call, one undo step). */
  const slotChange = async (i: number, field: string, change0: SlotChange): Promise<string> => {
    const lib = doc.designed?.library;
    const spec = lib?.plan?.specs[i];
    if (!lib?.plan || !spec) return 'This deck has no stored plan to draw from.';
    let change = change0;
    let added: PictureMeta | undefined;
    if (change.file) {
      const prep = await prepareForSlots(change.file);
      if ('message' in prep) return prep.message;
      const res = await addFiles([prep.file], 'photo');
      added = res.added[0];
      if (!added) return res.messages.join(' ') || 'The file could not be added.';
      change = { picture: added.id };
    }
    let fields = { ...spec.fields } as Fields;
    const layout = spec.layout;
    if (change.remove) {
      delete fields[field];
      // fewer pictures than the layout needs: the slide goes back to the layout's text-only form
      if (usedIds(fields).length < imagesNeeded(layout)) fields = withoutImages(fields);
    } else if (change.picture) {
      const meta = added ?? pictures.find((p) => p.id === change.picture);
      if (!meta) return 'That picture is not in the project.';
      fields[field] = makeRef({ id: meta.id, w: meta.width, h: meta.height, ...(meta.content === 'photo' ? { photo: true } : {}) });
    } else fields[field] = withCrop(String(fields[field] ?? ''), change);
    const r = await redrawLibrarySlide(lib, pickLook, pickHandle(), i, { fields });
    if (!r.ok) return `Could not redraw slide ${i + 1}: ${r.reasons[0]} The slide is unchanged.`;
    const bad = putSlide(i, r, change.remove ? `Remove a picture from slide ${i + 1}` : change.picture ? `Change a picture on slide ${i + 1}` : `Move or zoom a picture on slide ${i + 1}`);
    return bad ?? 'Done: this slide was drawn again in code, no model call. Undo brings the old one back.';
  };
  /** The pictures no slide of the deck uses, and every picture slot of the deck (where one of them can be dropped). */
  const unusedList: PictureMeta[] = (() => {
    const specs = doc.designed?.library?.plan?.specs;
    if (!specs) return [];
    const free = new Set(unusedPictures(specs, photoInfos).map((p) => p.id));
    return pictures.filter((p) => p.kind === 'photo' && free.has(p.id));
  })();
  const unusedLine = doc.designed?.library?.plan ? picturesUnusedLine(picturesUnusedOf(doc.designed.library.plan.specs, pictures)) : null;
  // Round R: the slide-count line, and the room for photo slides (the platform's cap, or the app's maximum)
  const photoSlideCount = doc.designed?.library?.plan?.specs.filter((s) => s.photoSlide).length ?? 0;
  // Round AW: the sentences the writer cut short: put back by the code (the slide that shows each now), still cut short on a slide (the code tried and the whole sentence did not fit, or
  // a deck made before Round AW, where nothing tried); measured on the slides as drawn, so an edit or a style switch is read again with no call
  const keepAsked = doc.designed?.library?.keepEverySentence !== false;
  const slideTexts = slides.map((s) => visibleTextsOf((s as unknown as { plan?: { layers?: unknown[] } }).plan?.layers ?? []));
  const cutNow = doc.topic?.trim() && slides.length ? cutSentencesOf(doc.topic, slideTexts.map((ts) => ts.map((text, n) => ({ key: String(n), text })))) : [];
  const restoreRows = doc.designed?.library?.sentenceRestore ?? [];
  const keptCut = new Set(restoreRows.filter((r) => r.result === 'kept').map((r) => r.sentence));
  const cutList = cutNow.map((c) => ({ slide: c.slide + 1, tried: keptCut.has(c.sentence) }));
  const backList = restoreRows.filter((r) => r.result !== 'kept' && !notOnSlides.sentences.includes(r.sentence)).map((r) => { const k = slideTexts.findIndex((ts) => sourceNotOnSlidesOf(r.sentence, [ts.join(' ')]).count === 0); return { slide: k >= 0 ? k + 1 : r.slide, moved: r.result === 'moved' }; });
  const restoredLine = keepAsked && doc.topic?.trim() ? restoreLine(backList, cutList) : null;
  const countLine = doc.designed?.library?.manualEdits?.removed.length ? null : slideCountLine({ asked: slidesAsked, total: slides.length, photo: photoSlideCount, keep: keepAsked, missing: notOnSlides.count, cutShort: cutList.filter((c) => !c.tried).length });
  const slideMax = Math.min(SLIDE_RANGE[doc.format][1], SLIDES_MAX, doc.format === 'carousel' && platformOf(options.platform) ? platformOf(options.platform)!.max : Infinity);
  const photoRoom = doc.designed?.library?.plan ? slideMax - doc.designed.library.plan.specs.length : 0;
  const unusedPhotos = doc.designed?.library?.plan ? unusedPictures(doc.designed.library.plan.specs, photoInfos).filter((p) => p.content !== 'screenshot').length : 0;
  /** Round R: "Add as photo slide": the unused photos go on photo slides (photoSlides.ts) just before the closing slide, as many as there is room for. No model call; Undo takes it back. */
  const addPhotoSlidesNow = async (): Promise<void> => {
    const d = docRef.current;
    const lib = d.designed?.library;
    if (!d.script || !d.designed || !lib?.plan) return;
    const src = lib.source ?? 'reference';
    const pack = libraryPackFor(src === 'reference' ? ACTIVE_STYLE : src);
    if (!pack) return setPhotoMsg('The style of this deck is not available, so no slide can be added.');
    setAddingPhotos(true);
    try {
      const look = { pack, hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() };
      const style = styleFromPack(pack).style;
      const ps = await addPhotoSlides(lib.plan.specs, photoInfos, photoRoom, style, async (sp, i, deck) => {
        const dr = await drawOne(sp, 0, style, { handle: pickHandle(), index: i, total: deck.length, cut: 'plain', invert: false, density: 'normal' });
        return dr.built && !dr.problems.length ? dr.built.images ?? [] : null;
      }, { beforeClosing: true });
      if (!ps.added.length) return setPhotoMsg('None of these pictures can fill a photo slide (each must show large without cutting more than a quarter of it).');
      const at = (k: number) => ps.specs.indexOf(lib.plan!.specs[k]);
      const slides = ps.specs.map((s) => { const k = lib.plan!.specs.indexOf(s); return k >= 0 ? d.script!.slides[k] : (scriptSlideOf(s.layout, s.fields) as unknown as (typeof d.script.slides)[number]); });
      const checked = validateScriptText(JSON.stringify({ ...d.script, slides }), d.format);
      if (!checked.script) return setPhotoMsg('The photo slides could not be added: ' + (checked.errors[0]?.message ?? 'unknown problem'));
      const script = { ...checked.script, brand: { ...checked.script.brand, handle: d.script.brand.handle } };
      const out = await redrawLibraryDeck({ ...lib, plan: { ...lib.plan, specs: ps.specs } }, look, pickHandle());
      const choices: typeof d.choices = {};
      for (const [k, v] of Object.entries(d.choices)) choices[String(at(Number(k)))] = v;
      const done = apply({ label: `Add ${ps.added.length} photo slide${ps.added.length === 1 ? '' : 's'}`, ops: [{ path: ['script'], value: script }, { path: ['choices'], value: choices }, { path: ['designed'], value: { ...d.designed, slides: out.slides, layouts: out.layouts, fallbacks: {}, library: out.library } }] });
      if (!done.ok) return setPhotoMsg(done.reasons[0]);
      setPhotoMsg(`Added ${ps.added.length} photo slide${ps.added.length === 1 ? '' : 's'} before the closing slide (${ps.added.map((a) => a.names.join(' and ')).join('; ')}). Undo takes it back.`);
    } finally {
      setAddingPhotos(false);
    }
  };
  /** For each picture, the slides (1-based) that show it now. */
  const pictureUsage: Record<string, number[]> = (() => {
    const out: Record<string, number[]> = {};
    (doc.designed?.library?.plan?.specs ?? []).forEach((sp, i) => usedIds(sp.fields).forEach((id) => { const a = (out[id] ??= []); if (!a.includes(i + 1)) a.push(i + 1); }));
    return out;
  })();
  const slotChoices: SlotChoice[] = (() => {
    const lib = doc.designed?.library;
    if (!lib?.plan) return [];
    return lib.plan.specs.flatMap((spec, i) => imageSlotsOf(spec.layout, (((lib.variants[i] ?? 1) - 1) % 2) as 0 | 1).map((s, k) => ({ slide: i, field: s.field, label: `Slide ${i + 1}, picture ${k + 1}${parseRef(spec.fields[s.field]) ? ' (replaces the picture there)' : ''}` })));
  })();
  /**
   * The picture picker of a slide (Auto / None / a picture): drawn again in the browser, no model call. The person's pick is pinned on the slide (a restyle, a text edit and the passes keep it);
   * a slide whose layout cannot take the picture is moved to one that can with every word kept.
   */
  const pickSlidePicture = async (i: number, choice: string): Promise<string | { msg: string; offer: string }> => {
    const lib = docRef.current.designed?.library;
    const spec = lib?.plan?.specs[i];
    if (!lib?.plan || !spec) return 'This deck has no stored plan to draw from.';
    const r = pickPicture(spec, i, choice, photoInfos, pickLook);
    if (!r.ok) return r.offer ? { msg: plainWords(r.why), offer: r.offer } : plainWords(r.why);
    if (choice === 'auto' && spec.pin?.picture === undefined) return r.note;
    const redraw = await redrawLibrarySlide(lib, pickLook, pickHandle(), i, { layout: r.spec.layout as LayoutId, fields: r.spec.fields, accents: r.spec.accents, pin: { picture: r.spec.pin?.picture, auto: r.spec.pin?.auto } });
    if (!redraw.ok) return plainWords(`Could not redraw slide ${i + 1}: ${redraw.reasons[0]} The slide is unchanged.`);
    // Round N: a tall screenshot the layout draws under 22% of the slide's width is refused (measured on the slide as drawn); the slide is unchanged
    const picked = photoInfos.find((p) => p.id === choice);
    if (picked && isTallShot(picked) && tallShotTooSmall(redraw.slide.built?.images, picked.id)) return TALL_SHOT_REFUSAL;
    const bad = putSlide(i, redraw, choice === 'auto' ? `Slide ${i + 1}: picture on Auto` : choice === 'none' ? `Slide ${i + 1}: no picture` : `Slide ${i + 1}: pick a picture`);
    return bad ? plainWords(bad) : r.note;
  };
  const pickRewrite = async (i: number, words: string): Promise<string> => {
    const lib = doc.designed?.library;
    if (!lib?.plan) return 'This deck has no stored plan to draw from.';
    if (!provider) return 'No writer is connected, so the text cannot be rewritten.';
    try {
      const r = await rewriteSlideText(lib, pickLook, pickHandle(), i, doc.topic, words, provider, new AbortController().signal);
      if (!r.ok) return `Could not rewrite slide ${i + 1}: ${r.reasons[0]} The text is kept (${r.calls} call${r.calls === 1 ? '' : 's'}).`;
      const bad = putSlide(i, r.slide, `Rewrite the text of slide ${i + 1}`, r.calls, r.tokens);
      return bad ?? `Rewrote the text of slide ${i + 1} (${r.calls} model call${r.calls === 1 ? '' : 's'}), same layout. Undo brings the old text back.`;
    } catch (e) {
      return `Could not rewrite slide ${i + 1}: ${(e as Error).message}`;
    }
  };
  /** Text tab: one change to a slide's text (or its highlighted words). Changes run one after the other, each on the latest plan; the slide is drawn again from the plan (no model call) and Undo takes the change back. */
  const textQueue = useRef<Promise<unknown>>(Promise.resolve());
  const textCommit = (i: number) => (delta: TextDelta): Promise<string> => {
    const job = textQueue.current.then(async () => {
      const lib = docRef.current.designed?.library;
      const spec = lib?.plan?.specs[i];
      if (!lib?.plan || !spec) return 'This deck has no stored plan to draw from.';
      const fields = { ...spec.fields } as Fields;
      for (const [k, v] of Object.entries(delta.fields ?? {})) {
        if (v === null) delete fields[k];
        else fields[k] = v as never;
      }
      const r = await redrawLibrarySlide(lib, pickLook, pickHandle(), i, { fields, ...(delta.accents ? { accents: delta.accents } : {}) });
      if (!r.ok) return plainWords(`Could not redraw slide ${i + 1}: ${plainProblem(r.reasons[0])} The slide is unchanged.`);
      const bad = putSlide(i, r, `Edit the text of slide ${i + 1}`);
      await new Promise((res) => setTimeout(res, 80)); // let the page take the new deck before the next change reads it
      return bad ?? '';
    });
    textQueue.current = job.catch(() => undefined);
    return job;
  };
  /**
   * Step 3, a deck already exists and another style is picked: the WHOLE deck is drawn again in the new style from its stored plan. Text, pictures, crops and the layouts the person chose
   * stay; a layout the new style avoids is moved by the style's flavour swap inside its meaning (a code rule, the same one a new deck gets). No model call; one undo step.
   */
  const switchStyle = async (name: string, title: string) => {
    setOptions({ autoStyle: false });
    const d = docRef.current;
    const lib = d.designed?.library;
    // Round CB: an uploaded style (the one on the page or a saved copy) starts with its own colours; a saved copy is drawn like the upload
    const upload = name === ACTIVE_STYLE || !!savedUploadPack(name);
    const clearScheme = upload && d.scheme ? [{ path: ['scheme'], value: undefined }] : [];
    const pack = upload ? uploadedPackFor(name, null) : presetPackFor(name);
    if (!d.script || !d.designed || !lib?.plan || !pack || name === d.style) {
      const p = patches.style(name, title);
      return void apply(clearScheme.length && name !== d.style ? { ...p, ops: [...p.ops, ...clearScheme] } : p);
    }
    try {
      const look = { pack, hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() };
      const style = styleFromPack(pack).style;
      const fp = pack.look?.flavour ? flavourPass(lib.plan.specs, style, look, pack.name.replace(/ pack$/, ''), coverKeyOf(lib.plan.title, lib.plan.specs, styleIdOf(pack)), { ends: !(lib.manualEdits?.removed.length || lib.manualEdits?.moved.length) }) : { specs: lib.plan.specs, swaps: [], kept: [] };
      const out = await redrawLibraryDeck({ ...lib, plan: { ...lib.plan, specs: fp.specs } }, look, pickHandle());
      // a slide whose layout changed gets the script form of its new layout (the words are the same ones)
      let script = d.script;
      for (const [i, spec] of out.library.plan!.specs.entries()) {
        if (spec.layout === lib.plan.specs[i]?.layout) continue;
        const sc = scriptWithSlide(script, i, scriptSlideOf(spec.layout, spec.fields), d.format);
        if (sc.ok) script = sc.script;
      }
      // Round 16: what the report says about the deck is rebuilt from the CURRENT style: the notes (flavour swaps of the new style, the picture moves, the redraw's own adjustments) and the route reason never name the old style
      const notes = [...(lib.pictureSwaps ?? []).map((w) => `Pictures: slide ${w.slide} ${w.from} -> ${w.to} (${w.why})`), ...flavourNotes(fp.swaps), ...out.library.codeAdjustments];
      const route = chooseRoute({ style: name, activeStyle: ACTIVE_STYLE, pack: upload ? pack : null, presetPack: upload ? null : pack, format: d.format, saved: upload && name !== ACTIVE_STYLE });
      const designedOut = { ...d.designed, notes, slides: out.slides, layouts: out.layouts, library: { ...out.library, source: name === ACTIVE_STYLE ? 'reference' : name, ...(fp.swaps.length || fp.kept.length ? { flavour: { swaps: fp.swaps, kept: fp.kept } } : { flavour: undefined }) } };
      const done = apply({ label: `Change style to ${title}`, ops: [{ path: ['style'], value: name }, ...clearScheme, { path: ['designed'], value: designedOut }, { path: ['route'], value: { route: route.route, reason: route.reason + ' The deck was drawn again from its stored plan in this style: no model call.' } }, ...(script !== d.script ? [{ path: ['script'], value: script }] : [])] });
      if (done.ok) setNotice('Style changed. Slides redrawn, no model call.');
      else setNotice(plainWords(done.reasons[0]));
    } catch (e) {
      setNotice('The style could not be changed: ' + (e as Error).message);
    }
  };
  /**
   * Round H: another colour scheme (a brand, a ready-made combination, or the style's own colours). The whole deck is drawn again from its stored plan with the new colours: the words, the pictures and
   * the layout of every slide stay (the style's flavour is not run again). No model call; the scheme and the new drawing are one undo step.
   */
  const chooseScheme = async (next: ColourScheme | null, label: string): Promise<void> => {
    const d = docRef.current;
    const lib = d.designed?.library;
    const schemeOp = { path: ['scheme'], value: next ?? undefined };
    const pack = libraryPackFor(d.style, true, next);
    if (!d.script || !d.designed || !lib?.plan || !pack) {
      apply({ label, ops: [schemeOp] });
      return;
    }
    try {
      const out = await redrawLibraryDeck(lib, { pack, hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() }, pickHandle());
      const designedOut = { ...d.designed, slides: out.slides, layouts: out.layouts, library: { ...out.library, source: lib.source } };
      const done = apply({ label, ops: [schemeOp, { path: ['designed'], value: designedOut }] });
      if (done.ok) setNotice(next ? `Colours changed to ${next.name || 'your colours'}. Slides redrawn, no model call.` : 'Back to the style’s own colours. Slides redrawn, no model call.');
      else setNotice(plainWords(done.reasons[0]));
    } catch (e) {
      setNotice('The colours could not be changed: ' + (e as Error).message);
    }
  };
  /** A pick in the Colours row. A brand pick also becomes the brand new carousels start with. */
  const pickScheme = (next: ColourScheme | null) => {
    if (next?.kind === 'brand') setBrandStore(setActiveBrand(next.id));
    else if (!next) setBrandStore(setActiveBrand(null));
    void chooseScheme(next, next ? `Use the colours ${next.name}` : 'Use the style’s own colours');
  };
  const saveBrand = async (draft: BrandDraft) => {
    const r = upsertBrand(draft);
    if (!r.saved) setNotice('Your brand could not be saved on this device. It is used for this carousel only.');
    await chooseScheme(schemeOfBrand(r.brand), `Use the colours of ${r.brand.name}`);
    setBrandStore(r.store);
  };
  const removeBrand = (id: string) => setBrandStore(deleteStoredBrand(id).store);
  // a brand edited elsewhere (another tab): the carousel that uses it is drawn again with the brand's current colours
  const brandSynced = useRef('');
  useEffect(() => {
    const s = doc.scheme;
    if (!s || s.kind !== 'brand' || !doc.designed?.library?.plan) return;
    const b = brandStore.brands.find((x) => x.id === s.id);
    if (!b || !b.colours.length || sameColours(b.colours, s.colours)) return;
    const k = `${b.id}:${b.colours.join()}`;
    if (brandSynced.current === k) return;
    brandSynced.current = k;
    void chooseScheme(schemeOfBrand(b), `Update the colours of ${b.name}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.scheme, brandStore, tplLoaded]);
  /**
   * "Split into two slides": a slide whose text is too long becomes two, cut at the sentence end nearest the middle (every word kept, in order; the second slide has no headline).
   * The deck is drawn again from its plan by code (no model call) and the whole thing is ONE undo step: the plan, the script and the per-slide choices move together.
   */
  const splitSlideAt = async (i: number): Promise<string> => {
    const d = docRef.current;
    const lib = d.designed?.library;
    const spec = lib?.plan?.specs[i];
    if (!d.script || !d.designed || !lib?.plan || !spec) return 'This deck has no stored plan to draw from.';
    const src = lib.source ?? 'reference';
    const pack = libraryPackFor(src === 'reference' ? ACTIVE_STYLE : src);
    if (!pack) return 'The style of this deck is not available, so the slide cannot be split.';
    const look = { pack, hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() };
    const [, hi] = SLIDE_RANGE[d.format];
    if (lib.plan.specs.length + 1 > hi) return `A ${d.format === 'quote' ? 'quote set' : 'carousel'} can have at most ${hi} slides, so this slide cannot be split.`;
    const sp = splitSpec(spec, (s) => slideProblems(s, look).length === 0);
    if (!sp.ok) return sp.reason;
    const specs = [...lib.plan.specs.slice(0, i), sp.a, sp.b, ...lib.plan.specs.slice(i + 1)];
    const old = d.script.slides[i] as unknown as Record<string, unknown>;
    const tags = Array.isArray(old?.element_tags) ? { element_tags: old.element_tags } : {};
    const slides = [...d.script.slides.slice(0, i), { ...scriptSlideOf(sp.a.layout, sp.a.fields), ...tags }, { ...scriptSlideOf(sp.b.layout, sp.b.fields), ...tags }, ...d.script.slides.slice(i + 1)];
    const checked = validateScriptText(JSON.stringify({ ...d.script, slides }), d.format);
    if (!checked.script) return 'The two slides could not be used as a script: ' + (checked.errors[0]?.message ?? 'unknown problem');
    const script = { ...checked.script, brand: { ...checked.script.brand, handle: d.script.brand.handle } };
    const ins = <T,>(a: T[] | undefined, v: T): T[] | undefined => (a ? [...a.slice(0, i + 1), v, ...a.slice(i + 1)] : a);
    const lib2 = { ...lib, plan: { ...lib.plan, specs }, ...(lib.ownMarks ? { ownMarks: ins(lib.ownMarks, null) } : {}) };
    try {
      const out = await redrawLibraryDeck(lib2, look, pickHandle());
      // the per-slide choices (pictures, swaps ...) of the slides after the split move up by one; the split slide's own choices stay with the first half
      const choices: typeof d.choices = {};
      for (const [k, v] of Object.entries(d.choices)) choices[String(Number(k) > i ? Number(k) + 1 : Number(k))] = v;
      const designedOut = { ...d.designed, slides: out.slides, layouts: out.layouts, fallbacks: {}, library: { ...out.library, ...(lib.ownMarks ? { ownMarks: lib2.ownMarks } : {}) } };
      const done = apply({ label: `Split slide ${i + 1} into two`, ops: [{ path: ['script'], value: script }, { path: ['choices'], value: choices }, { path: ['designed'], value: designedOut }] });
      if (!done.ok) return done.reasons[0];
      // the line in step 4 says the new number of slides (this does not leave the Edit view)
      setGen((g) => (g.phase === 'done' && g.message ? { ...g, message: g.message.replace(/Your \d+ (slides|cards)/, `Your ${script.slides.length} $1`) } : g));
      return `Split slide ${i + 1} into two slides (${i + 1} and ${i + 2}). Every word is kept. Undo takes it back.`;
    } catch (e) {
      return 'The slide could not be split: ' + (e as Error).message;
    }
  };
  /**
   * Round S: "Remove slide", "Move up", "Move down" in Edit slides. The person's own choice: the slide goes or swaps with its neighbour, every other slide keeps its layout, variant pin, fields,
   * accents and pictures, and the deck is drawn again from its plan by code (no model call): the page numbers, the cut and variant rotation and the grounds follow the new positions. The
   * build rules (no picture layout twice in a row, the cap, the closing last) are not applied again. ONE undo step (the project's own undo): the plan, the script and the per-slide choices move together.
   */
  const arrangeSlide = async (i: number, op: ArrangeOp): Promise<string> => {
    const d = docRef.current;
    const lib = d.designed?.library;
    if (!d.script || !d.designed || !lib?.plan || !lib.plan.specs[i]) return 'This deck has no stored plan to draw from.';
    const order = arrangeOrder(lib.plan.specs.length, i, op, minSlides(d.format));
    if (typeof order === 'string') return order;
    const src = lib.source ?? 'reference';
    const pack = libraryPackFor(src === 'reference' ? ACTIVE_STYLE : src);
    if (!pack) return 'The style of this deck is not available, so the slides cannot be changed.';
    const look = { pack, hasPhoto: hasPhotoLook, images: photoInfos, site: profileWebsite() };
    const checked = validateScriptText(JSON.stringify({ ...d.script, slides: reorder(d.script.slides, order) }), d.format);
    if (!checked.script) return 'The slides could not be used as a script: ' + (checked.errors[0]?.message ?? 'unknown problem');
    const script = { ...checked.script, brand: { ...checked.script.brand, handle: d.script.brand.handle } };
    // a removal: the sentences of the text that were on a slide before and are on none after (the notice says the person removed that slide)
    let gone: string[] = [];
    if (op.kind === 'remove' && d.topic?.trim()) {
      const texts = lib.plan.specs.map((_, k) => visibleTextOf((d.designed!.slides[String(k)]?.built?.layers ?? []) as never));
      const before = new Set(sourceNotOnSlidesOf(d.topic, texts).sentences);
      gone = sourceNotOnSlidesOf(d.topic, texts.filter((_, k) => k !== i)).sentences.filter((x) => !before.has(x));
    }
    const manualEdits = recordEdit(lib.manualEdits, i, op, lib.plan.specs[i].layout, gone);
    const lib2 = { ...lib, plan: { ...lib.plan, specs: reorder(lib.plan.specs, order) }, ...(lib.ownMarks ? { ownMarks: reorder(lib.ownMarks, order) } : {}), manualEdits };
    try {
      const out = await redrawLibraryDeck(lib2, look, pickHandle());
      const choices = remapKeys(d.choices, order);
      const requests = d.imageRequests?.flatMap((r) => { const k = newIndexOf(order, r.slide); return k < 0 ? [] : [{ ...r, slide: k }]; });
      const designedOut = { ...d.designed, slides: out.slides, layouts: out.layouts, fallbacks: {}, library: { ...out.library, manualEdits, ...(lib2.ownMarks ? { ownMarks: lib2.ownMarks } : {}) } };
      const label = arrangeLabel(i, op);
      const done = apply({ label, ops: [{ path: ['script'], value: script }, { path: ['choices'], value: choices }, { path: ['designed'], value: designedOut }, ...(requests ? [{ path: ['imageRequests'], value: requests }] : [])] });
      if (!done.ok) return done.reasons[0];
      setGen((g) => (g.phase === 'done' && g.message ? { ...g, message: g.message.replace(/Your \d+ (slides|cards)/, `Your ${script.slides.length} $1`) } : g));
      setSel(op.kind === 'remove' ? Math.min(i, script.slides.length - 1) : i + op.by);
      const msg = op.kind === 'remove' ? `Removed slide ${i + 1}. The deck has ${script.slides.length} slides now.` : `Moved slide ${i + 1} ${op.by < 0 ? 'up' : 'down'}: it is slide ${i + 1 + op.by} now.`;
      setArrange({ label, msg });
      return msg;
    } catch (e) {
      return 'The slides could not be changed: ' + (e as Error).message;
    }
  };
  /** Pictures tab, a slide with no picture slot: the slide moves to the first picture layout that fits what it says (the layout gallery's own rule), and one unused picture goes in. No model call. */
  const addPictureTo = async (i: number): Promise<string> => {
    const lib = docRef.current.designed?.library;
    if (!lib?.plan) return 'This deck has no stored plan to draw from.';
    const model = pickModel(i);
    // (Round AM part 3: never a layout that leaves out any of the slide's words, optional ones included: the next one that keeps them all; the Layout tab offers the others, after its question)
    const tries = (model?.entries ?? []).filter((e) => e.enabled && !e.current && !e.near && !e.drops && (IMAGE_LAYOUT_IDS as readonly string[]).includes(e.layout));
    for (const e of tries) {
      const r = await redrawLibrarySlide(lib, pickLook, pickHandle(), i, { layout: e.layout });
      if (!r.ok || usedIds(r.spec.fields).length === 0) continue;
      // (Round AM part 3: and the slide as drawn shows every word it had; a layout that would not is passed over)
      const had = flatWords(lib.plan.specs[i].fields);
      const shows = flatWords(r.spec.fields);
      if (had.some((t) => !shows.some((u) => u === t || u.includes(t)))) continue;
      const bad = putSlide(i, r, `Add a picture to slide ${i + 1}`);
      return bad ?? `Added a picture to slide ${i + 1}: it is now ${purposeLabel(r.layout)}. Undo takes it back.`;
    }
    return 'No picture layout fits what this slide says without losing words. Pick a layout in the Layout tab.';
  };
  /** Reset page: cancels what is running, then the page is as after a fresh load. Saved templates and Mine styles are not touched. */
  const resetPage = async () => {
    if (!window.confirm('Start over? This clears the reference, the text and the slides on this page. Your saved styles stay.')) return;
    abort.current?.abort();
    genJob.current?.finish('cancelled', 'Cancelled by Reset page.');
    genJob.current = null;
    readerControl.current?.cancel();
    cancelJob();
    clearActiveReference(true);
    pictures.forEach((p) => void removePicture(p.id));
    startOver(styleByName(DEFAULT_STYLE) ? DEFAULT_STYLE : getStyles().styles[0]?.spec.name ?? DEFAULT_STYLE);
    setPasted('');
    setCheck(null);
    setGen({ phase: 'idle' });
    setError('');
    setNotice('');
    setQuickSaved('');
    setReaderState(null);
    setNewStyleOpen(false);
    goStep(1);
    setScriptMode('write');
    setOpen(null);
    setSel(0);
    setResetKey((k) => k + 1);
    // Cancelled jobs write their last line a moment later: wait for that, then clear the Live view and the job record.
    await new Promise((r) => setTimeout(r, 400));
    await clearPageState();
    setNotice('');
  };
  const cancel = () => {
    if (gen.phase === 'drawing') {
      if (past[past.length - 1]?.label === GEN_LABEL) undo();
      genJob.current?.finish('cancelled', 'Cancelled while drawing.');
      genJob.current = null;
      setGen({ phase: 'idle', message: 'Cancelled. Your text is kept and the previous slides are back.' });
      return;
    }
    abort.current?.abort();
  };

  // Progress while the slides are drawn, then the summary line.
  const drawnCount = slides.filter((_, i) => views[i]?.rendered && views[i].status === 'ready').length;
  useEffect(() => {
    if (gen.phase !== 'drawing' || slides.length === 0) return;
    if (drawnCount >= slides.length) {
      if (genJob.current) {
        genJob.current.end('draw', `${slides.length} slides`);
        // Round O: the job line says what was asked and what was made
        const asked = doc.designed?.library?.slidesRequested;
        if (asked) genJob.current.retitle(`Carousel from ${doc.topic.trim().split(/\s+/).filter(Boolean).length} words of text, ${asked} slides asked, ${slides.length} made`);
        genJob.current.plan();
        genJob.current.finish('done');
        genJob.current = null;
      }
      const note = gen.note ? ` Note from the writer: ${gen.note}` : '';
      const retry = gen.attempts === 2 ? ' It needed a second try.' : '';
      const why = gen.styleWhy ? ` Style: ${gen.styleWhy}` : '';
      const unit = doc.format === 'quote' ? 'cards' : 'slides';
      // Plain words for the person; the writing time, the style reason and the designed-mode numbers show only with Developer tools.
      const message = devTools ? `Done: ${slides.length} ${unit} in ${((gen.ms ?? 0) / 1000).toFixed(0)} s of writing.${retry}${why}${note}${gen.extra ?? ''} Edit anything below.` : `Your ${slides.length} ${unit} are ready.${retry}${note}`;
      setGen((g) => ({ ...g, phase: 'done', message }));
    } else setGen((g) => (g.phase === 'drawing' ? { ...g, message: `Drawing slide ${drawnCount + 1} of ${slides.length}…` } : g));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawnCount, slides.length, gen.phase]);

  const lastLabel = past[past.length - 1]?.label;
  const nextLabel = future[0]?.label;
  const openItems = slides.map((s, i) => ({ url: views[i]?.url ?? '', alt: `${deck}, slide ${i + 1}: ${s.type}` }));
  const hasWork = !!doc.script;

  // ----- the steps -----
  const [step, setStep] = useState<1 | 2 | 3 | 4>(() => (doc.script ? 4 : 1));
  const [editView, setEditView] = useState(false);
  const [scriptMode, setScriptMode] = useState<'write' | 'own'>(() => (readStore(PASTE_KEY) ? 'own' : 'write'));
  const [devTools, setDevTools] = useState(() => {
    try {
      return localStorage.getItem('creator.devtools') === '1';
    } catch {
      return false;
    }
  });
  // The Live view chip is for developers: it is kept as a screen-reader-only status unless Developer tools is on.
  useEffect(() => {
    document.body.dataset.devtools = devTools ? '1' : '';
    return () => { delete document.body.dataset.devtools; };
  }, [devTools]);
  const toggleDev = (b: boolean) => {
    setDevTools(b);
    try {
      localStorage.setItem('creator.devtools', b ? '1' : '0');
    } catch {
      /* not remembered */
    }
  };
  const goStep = (n: 1 | 2 | 3 | 4) => {
    setEditView(false);
    setStep(n);
  };
  // A generation that starts drawing takes the person to their slides.
  useEffect(() => {
    if (gen.phase === 'drawing') goStep(4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gen.phase]);
  const editOn = editView && !!doc.script && slides.length > 0;
  const previewSlots = hasWork ? pictureSlotsOf(Math.min(sel, Math.max(0, slides.length - 1))) : undefined;
  const [editTab, setEditTab] = useState<EditTab | null>(null);
  const [slotOpen, setSlotOpen] = useState<string | null>(null);
  // Round R: the "Add as photo slide" button: busy, and what it did
  const [addingPhotos, setAddingPhotos] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  /** Round S: the last remove or move (its undo label and what it did): the status line with its Undo shows while that is the last step. */
  const [arrange, setArrange] = useState<{ label: string; msg: string } | null>(null);
  useEffect(() => setSlotOpen(null), [sel]);
  const picturesState: 'none' | 'free' | 'used' = pictures.filter((p) => p.kind === 'photo').length === 0 ? 'none' : unusedList.length > 0 ? 'free' : 'used';
  const si = Math.min(sel, Math.max(0, slides.length - 1));

  /** The card of one slide: its picture with the picture slots, the layout gallery and the older editors. Shown only in the Edit slides view. */
  const slideCardFor = (i: number) => {
    const s = slides[i];
    if (!s || !style || !doc.script) return null;
    return (
      <SlideCard
        key={i}
        index={i}
        count={slides.length}
        slide={s}
        script={doc.script.slides[i]}
        swaps={doc.choices[String(i)]?.swaps}
        view={views[i]}
        apply={apply}
        onShuffle={() => {
          const salt = pickShuffleSalt(doc, i);
          if (salt === null) return false;
          apply(patches.shuffle(i, salt));
          return true;
        }}
        tab={editTab ?? (doc.designed?.library?.plan ? 'layout' : 'text')}
        onTab={setEditTab}
        openSlot={slotOpen}
        onOpenSlot={setSlotOpen}
        picturesState={picturesState}
        onArrange={doc.designed?.library?.plan?.specs[i] ? (op) => arrangeSlide(i, op) : undefined}
        removeBlocked={slides.length <= minSlides(doc.format) ? removeBlockedLine(minSlides(doc.format)) : undefined}
        onSplit={doc.designed?.library?.plan?.specs[i] && canSplitLayout(doc.designed.library.plan.specs[i].layout) ? () => splitSlideAt(i) : undefined}
        ownNote={(() => {
          const lib = doc.designed?.library;
          const mark = lib?.ownMarks?.[i];
          if (mark === 'kept' && !doc.designed?.slides?.[String(i)]?.built) return { kind: 'warn' as const, text: "The text of this slide is longer than any layout can show, so it is drawn with the style's own template. Your words are all kept. Shorten the text to use a library layout." };
          if (mark === 'simple' && lib?.plan?.specs[i]?.layout === 'prose') return { kind: 'info' as const, text: 'This slide uses a simple layout because the text is long.' };
          return undefined;
        })()}
        onAddPicture={doc.designed?.library?.plan ? () => addPictureTo(i) : undefined}
        layoutName={doc.designed?.library?.plan?.specs[i] ? purposeLabel(doc.designed.library.plan.specs[i].layout) : undefined}
        leftOut={(() => {
          // Round AM part 3: the words a layout switch left out stay with the slide (through text edits); one click switches back to the layout that shows them
          const spec = doc.designed?.library?.plan?.specs[i];
          const lines = spec ? leftOutOf(spec) : [];
          return lines.length && spec?.left ? { lines, numbers: listNumbersIn(spec.left.fields), onBringBack: () => pickChoose(i, { layout: spec.left!.layout as LayoutId, reuse: true }) } : undefined;
        })()}
        devTools={devTools}
        onDownload={() => downloadOne(i)}
        deckLabel={deck}
        photo={doc.choices[String(i)]?.photo}
        object={doc.choices[String(i)]?.object}
        pictures={pictures}
        palette={style.spec.palettes[s.palette]}
        hasPhotoStyle={hasPhotoStyle}
        addFiles={addFiles}
        onRedesign={legacySvgRoute() && !doc.designed?.library?.plan && doc.script && provider ? async (words) => {
          const look = { pack: packFor(doc.style), brief: options.brief || 'the look of the "' + (style?.spec.title ?? doc.style) + '" style' };
          try {
            const r = await redesignSlide(doc.script!, i, doc.designed, look, words, provider, new AbortController().signal);
            if (!r.ok) return `Could not redesign slide ${i + 1}: ${r.reasons[0] ?? 'the design could not be used'} The current look is kept (${r.calls} calls).`;
            const d = doc.designed ?? { slides: {}, fallbacks: {}, notes: [], calls: 0, ms: 0 };
            const { [String(i)]: _gone, ...fallbacks } = d.fallbacks;
            apply(patches.setDesigned({ ...d, slides: { ...d.slides, [String(i)]: { pack: r.pack, ...(r.recurring?.length ? { recurring: r.recurring } : {}) } }, fallbacks, calls: d.calls + r.calls }, `Redesign slide ${i + 1}`));
            return `Redesigned slide ${i + 1} (${r.calls} model call${r.calls === 1 ? '' : 's'}). Undo brings the old design back.`;
          } catch (e) {
            return `Could not redesign slide ${i + 1}: ${(e as Error).message}`;
          }
        } : undefined}
        pictureSlots={pictureSlotsOf(i)}
        onSlotChange={(field, change) => slotChange(i, field, change)}
        picturesUsedElsewhere={usedElsewhereOf(i)}
        layoutTab={doc.designed?.library?.plan ? <LayoutGallery index={i} model={pickModel(i)} draw={pickDraw(i)} onChoose={(c) => pickChoose(i, c)} onRewrite={(w) => pickRewrite(i, w)} /> : undefined}
        rewriteBox={doc.designed?.library?.plan ? <LayoutGallery section="rewrite" index={i} model={pickModel(i)} draw={pickDraw(i)} onChoose={(c) => pickChoose(i, c)} onRewrite={(w) => pickRewrite(i, w)} /> : undefined}
        libraryText={doc.designed?.library?.plan?.specs[i] ? { layout: doc.designed.library.plan.specs[i].layout, fields: doc.designed.library.plan.specs[i].fields, accents: doc.designed.library.plan.specs[i].accents, unmarked: doc.designed.library.plan.specs[i].accents.length > 0 && !((doc.designed.slides?.[String(i)]?.built?.layers ?? []) as { kind?: string; highlight?: unknown; runs?: unknown[] }[]).some((l) => l.kind === 'text' && (l.highlight || (l.runs && l.runs.length))) } : undefined}
        onTextCommit={textCommit(i)}
        pickerBox={doc.designed?.library?.plan ? <SlidePicker index={i} pictures={pictures} current={choiceOf(doc.designed.library.plan.specs[i] ?? {})} shown={usedIds(doc.designed.library.plan.specs[i]?.fields ?? {})[0]} usage={pictureUsage} onPick={(c) => pickSlidePicture(i, c)} /> : undefined}
        unusedBox={unusedList.length > 0 ? <UnusedPictures unused={unusedList} slots={slotChoices} onPut={(id, slide, field) => slotChange(slide, field, { picture: id })} /> : undefined}
        fineTuneBox={<DetectedStyleBox pack={presetPackFor(doc.style)} onChange={(ov) => void handleOverrides(ov)} hasDeck={!!doc.designed?.library?.plan} />}
        onImageText={(text) => {
          const r = requestFromText(text, i, packFor(doc.style)?.palette ?? {});
          if (!r) return 'Say what the picture should show.';
          apply(patches.setImageRequests([...(doc.imageRequests ?? []), r], `Add a picture request on slide ${i + 1}`));
          return `Added a picture request for slide ${i + 1}. Generate it under "Pictures for the image slots".`;
        }}
      />
    );
  };

  /** "I already have a script": the prompt for Claude, the paste box with its live check, and the example. */
  const scriptBox = (
    <div className="create-form cr-script-own">
      <p className="small muted">Copy a prompt for Claude, paste it in any Claude chat, then paste the JSON it returns here. Or try the example script.</p>
      <div className="row-actions">
        <button type="button" className="btn btn-dark btn-lg" onClick={copyPrompt}>Copy prompt for Claude</button>
        <button type="button" className="btn btn-outline btn-lg" onClick={() => useScript(exampleScript(doc.format))}>Try an example script</button>
      </div>
      <p className="small" role="status" aria-live="polite">{copied}</p>
      <details open={showPrompt} onToggle={(e) => setShowPrompt((e.target as HTMLDetailsElement).open)}>
        <summary className="small">Show the prompt</summary>
        <textarea className="cr-prompt" readOnly rows={10} value={prompt} aria-label="The prompt to paste into Claude" onFocus={(e) => e.currentTarget.select()} />
      </details>
      <label className="field">
        <span className="field-label">Paste the script Claude wrote (JSON)</span>
        <textarea className="cr-paste" rows={8} value={pasted} onChange={(e) => setPasted(e.target.value)} spellCheck={false} placeholder='{ "title": "…", "slides": [ … ] }' aria-describedby="cr-check" />
      </label>
      <div id="cr-check" aria-live="polite">
        {check && check.errors.length > 0 && (
          <div className="notice notice-error" role="alert">
            <strong>{check.errors.length} problem{check.errors.length > 1 ? 's' : ''} to fix before this script can be used</strong>
            <ul className="cr-issues">
              {check.errors.map((e, i) => (
                <li key={i}>
                  {e.message} {e.path && <span className="muted">(in the JSON: <code>{e.path}</code>)</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {check && check.errors.length === 0 && (
          <div className="notice notice-ok" role="status">
            <strong>This script looks good: {check.script?.slides.length} {doc.format === 'quote' ? 'cards' : 'slides'}</strong>
            {doc.format === 'carousel' && check.script && platformWarning(check.script.slides.length, options.platform) && <p className="small cr-problem">{platformWarning(check.script.slides.length, options.platform)}</p>}
            {check.warnings.length > 0 && (
              <ul className="cr-issues">
                {check.warnings.map((w, i) => (
                  <li key={i}>
                    {w.message} <span className="muted">(<code>{w.path}</code>)</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <div className="row-actions">
        <button type="button" className="btn btn-dark btn-lg" disabled={!check || check.errors.length > 0} onClick={() => useScript(pasted)}>Use this script</button>
      </div>
    </div>
  );

  /** Props the three input steps share. */
  const makeProps = {
    doc,
    options,
    setTopic,
    setOptions: (o: Partial<typeof options>) => setOptions(o),
    onFormat: (f: Format) => {
      pickFormat(f);
      const [lo, hi] = SLIDE_RANGE[f];
      setOptions({ slides: f === 'quote' ? 3 : 7 > hi ? hi : 7 < lo ? lo : 7 });
    },
    onHandle: (h: string) => {
      setOptions({ handle: h });
      if (doc.script) apply(patches.handle(h.trim() || '@yourname'));
    },
    busy,
    gen,
    onGenerate: () => void generate(),
    onUseQuick: () => void generate({ quickAfterFail: gen.designFailed ?? 'Designed mode failed' }),
    devTools,
    onCancel: cancel,
    provider,
    providers,
  };
  const newStyleBox = (
    <NewStyleBox key={resetKey} open={newStyleOpen} onClose={() => setNewStyleOpen(false)} control={readerControl} state={readerState} saved={quickSaved} description={
      <NewStyleFlow
        key={resetKey}
        text={doc.topic}
        tone={options.tone}
        slides={options.slides}
        handle={options.handle.trim()}
        provider={provider}
        only="description"
        onClose={() => setNewStyleOpen(false)}
        onCreated={(r) => {
          setOptions({ autoStyle: false });
          if (r.script) {
            const gp = patches.generate({ ...r.script, brand: { ...r.script.brand, handle: options.handle.trim() || r.script.brand.handle } }, r.name, 'New style: ' + r.title);
            apply({ ...gp, ops: [...gp.ops, { path: ['designed'], value: undefined }] });
          } else apply(patches.style(r.name, r.title));
          setNewStyleOpen(false);
          setNotice('Made the style ' + r.title + ' and selected it.');
        }}
      />
    } />
  );

  return (
    <div className="page page-tight cr-studio" data-step={editOn ? 'edit' : step}>
      <header className="page-header">
        <div className="page-header-text">
          <p className="small"><Link to="/images">← Back to Images</Link></p>
          <h1 className="page-title">Make a carousel</h1>
          <div className="row-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => void resetPage()}>Reset page</button></div>
          <p className="lead">Paste your text, pick a style, press Make carousel, then edit anything. The slides are drawn in your browser from the style, with no design call; your text goes to the writer only when you press the button.</p>
        </div>
      </header>
      <p className="visually-hidden" role="status" aria-live="polite">{notice}</p>

      <div className="cr-grid">
        <aside className={`cr-preview${hasWork ? ' has-work' : ''}`} aria-label="Preview">
          <section aria-labelledby="cr-slides-h" className="cr-slides-sec">
        <div className="cr-toolbar">
          <h2 id="cr-slides-h" className="h3">{`Your ${doc.format === 'quote' ? 'cards' : 'slides'}`}</h2>
          <div className="row-actions cr-toolbar-row" role="toolbar" aria-label="Project actions">
            <button type="button" className="btn btn-outline btn-sm cr-quiet" onClick={undo} disabled={past.length === 0} title={`Ctrl+Z (when no text field is focused)${lastLabel ? `. Undoes: ${lastLabel}` : ''}`} aria-label={`Undo${lastLabel ? `: ${lastLabel}` : ''}`}>
              Undo
            </button>
            <button type="button" className="btn btn-outline btn-sm cr-quiet" onClick={redo} disabled={future.length === 0} title={`Shift+Ctrl+Z${nextLabel ? `. Redoes: ${nextLabel}` : ''}`} aria-label={`Redo${nextLabel ? `: ${nextLabel}` : ''}`}>
              Redo
            </button>
            <details className="cr-more">
              <summary className="btn btn-outline btn-sm cr-quiet">More</summary>
            <div className="cr-more-menu">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={!hasWork && !doc.topic}
              onClick={() => {
                if (window.confirm('Start over? This removes the script, every edit and your pictures from this browser.')) {
                  // The same clean-up as Reset page: the reference with its pack and report, the pictures, the caches and the pasted text all go. Saved styles stay.
                  abort.current?.abort();
                  readerControl.current?.cancel();
                  clearActiveReference(true);
                  pictures.forEach((p) => void removePicture(p.id));
                  startOver(doc.style === ACTIVE_STYLE ? (styleByName(DEFAULT_STYLE) ? DEFAULT_STYLE : getStyles().styles[0]?.spec.name ?? DEFAULT_STYLE) : doc.style);
                  setPasted('');
                  setGen({ phase: 'idle' });
                  setResetKey((k) => k + 1);
                  void clearPageState().then(() => setNotice('Started over: the reference, pictures and caches are cleared. Your saved styles stay.'));
                }
              }}
            >
              Start over
            </button>
            </div>
            </details>
          </div>
        </div>
        <p className="small muted" role="status" aria-live="polite">
          {exporting || (proj.saveFailed ? 'This browser would not save the project. Download your slides before you leave.' : proj.saved && !/[.!?]$/.test(proj.saved) ? proj.saved + '.' : proj.saved)}
          {hasWork && ready && !exporting && failing === 0 && ` ${warned === 0 ? 'All slides pass the phone-size check.' : `${slides.length - warned} slide${slides.length - warned === 1 ? '' : 's'} pass, ${warned} ${warned === 1 ? 'has' : 'have'} a warning.`}`}
          {hasWork && ready && !exporting && failing > 0 && (
            <span className="cr-problem" data-testid="phone-warning"> {failingText}{' '}
              {failingDetail.slice(0, 3).map((d) => (
                <span key={d.i}><button type="button" className="cr-slidelink" onClick={() => setSel(d.i)} data-testid={`phone-warning-slide-${d.i + 1}`}>Slide {d.i + 1}</button>: {d.why.join(' and ')} at phone size.{' '}</span>
              ))}
              {failingDetail.length > 3 && `${failingDetail.length - 3} more slides are marked in the strip.`}
            </span>
          )}
        </p>
        {hasWork && countLine && (
          // Round O: the deck has more slides than the person picked (the writer's answer is kept whole: never a slide removed); a plain line, not a warning. Round Q: it never contradicts the
          // sentences notice. Round R: photo slides that filled the slides the text did not need are said so (photoSlides.slideCountLine)
          <p className="small cr-info" data-testid="slide-count-line">{countLine}</p>
        )}
        {hasWork && restoredLine && (
          // Round AW: what became of the sentences the writer cut short (sentenceRestore.restoreLine), in plain words
          <p className="small cr-info" data-testid="restore-line">{restoredLine}</p>
        )}
        {hasWork && (notOnSlides.count > 0 || notOnSlides.emojis.length > 0) && (
          // Round M: sentences of the person's text that are on no slide (measured, never changed); no notice when every sentence is on a slide. Round O: a neutral note, not the red of a phone warning.
          // Round R: an emoji of the text that no slide shows is listed too (the word check reads letters only), with the words it followed
          <div className="small cr-not-on-slides" data-testid="not-on-slides">
            {notOnSlides.count > 0 && <p className="cr-info" data-testid="sentences-line">{sentencesLine(notOnSlides.count, notOnSlides.total, notOnSlides.sentences, doc.designed?.library?.manualEdits)}</p>}
            {notOnSlides.emojis.length > 0 && <p className="cr-info" data-testid="emoji-not-on-slides">{notOnSlides.emojis.length === 1 ? '1 emoji' : `${notOnSlides.emojis.length} emoji`} from your text {notOnSlides.emojis.length === 1 ? 'is' : 'are'} not on any slide.</p>}
            <details>
              <summary>Show them</summary>
              <ul data-testid="not-on-slides-list">
                {notOnSlides.sentences.map((s, k) => <li key={k}>{s}</li>)}
                {notOnSlides.emojis.map((e, k) => <li key={'e' + k}>{e.emoji}{e.after ? ` (after “${e.after}”)` : ''}</li>)}
              </ul>
            </details>
          </div>
        )}
        {hasWork && ready && !!doc.designed?.library?.plan && unusedLine && (
          // Round Q: the pictures the person added that no slide uses, by their names (recomputed from the deck: a pick, a restyle or a text edit changes it with no call); the picker places them
          <div className="cr-unused-pictures">
            <p className="small cr-info" data-testid="pictures-unused">{unusedLine}</p>
            {/* Round R: the unused photos go on photo slides before the closing, while there is room under the slide maximum (the platform's cap, or 10); no model call */}
            {photoRoom > 0 && unusedPhotos > 0 && (
              <button type="button" className="btn btn-outline cr-add-photo" data-testid="add-photo-slides" disabled={addingPhotos} onClick={() => void addPhotoSlidesNow()}>{addingPhotos ? 'Adding…' : 'Add as photo slide'}</button>
            )}
          </div>
        )}
        {hasWork && photoMsg && <p className="small muted" role="status" data-testid="add-photo-slides-msg">{photoMsg}</p>}
        {hasWork && arrange && lastLabel === arrange.label && (
          // Round S: the last remove or move, with a one-step Undo (the project's own undo) until the next edit
          <div className="cr-arrange-status" role="status" data-testid="arrange-status">
            <span className="small">{arrange.msg}</span>
            <button type="button" className="btn btn-outline cr-arrange-btn" data-testid="arrange-undo" aria-label={`Undo: ${arrange.label}`} onClick={undo}>Undo</button>
          </div>
        )}

            <PreviewStage overlay={previewSlots && previewSlots.length ? <SlotOverlay index={si} slots={previewSlots} open={slotOpen} onOpen={(field) => { setSlotOpen(field); if (field) { setEditTab('pictures'); setStep(4); setEditView(true); } }} onChange={(field, change) => slotChange(si, field, change)} /> : undefined} count={hasWork ? slides.length : 0} items={slides.map((_, i) => views[i] ?? { status: 'drawing' })} selected={sel} onSelect={setSel} onOpen={setOpen} />
            {hasWork && style && (
              <div className="cr-edit-open">
                <button type="button" className="btn btn-dark btn-lg" aria-pressed={editOn} onClick={() => { setStep(4); setEditView(true); }} data-testid="edit-slides">Edit slides</button>
              </div>
            )}
          </section>
        </aside>
        <div className="cr-controls">
      {error && (
        <div className="notice notice-error" role="alert">
          <strong>Something went wrong</strong>
          <span>{error}</span>
        </div>
      )}
      {notice && <p className="small" role="status">{notice}</p>}

      {/* Four steps (Your content, Format, Style, Your slides) and, from step 4, the Edit slides view. Every step stays mounted (hidden), so nothing is lost when you go back. */}
      <nav className="cr-wiz" aria-label="Steps">
        <ol className="cr-wiz-steps">
          {STEPS.map((s) => (
            <li key={s.n}>
              <button type="button" className="cr-wiz-step" aria-current={!editOn && step === s.n ? 'step' : undefined} disabled={s.n === 4 && !hasWork} onClick={() => goStep(s.n)}>
                <span className="cr-wiz-n" aria-hidden="true">{s.n}</span>
                <span className="cr-wiz-name">{s.name}</span>
              </button>
            </li>
          ))}
        </ol>
        {editOn && <p className="small muted cr-wiz-edit">Editing slides. <button type="button" className="cr-linkbtn" onClick={() => setEditView(false)}>Done</button> returns to step 4.</p>}
      </nav>

      <div hidden={editOn} className="cr-wiz-body">
        <div hidden={step !== 1} data-step="1">
          <MakeIt part="content" {...makeProps} images={<ImagesField pictures={pictures} addFiles={addFiles} onRemove={(id) => void removePictureEverywhere(id)} onMove={moveImage} onContent={setContent} onLabel={setLabel} onFullPicture={(id, full) => void setFullPicture(id, full)} fillInfo={fillInfo} onFill={(id, on) => void setFill(id, on)} describe={describe} onDescribe={import.meta.env.DEV ? (on) => { setDescribe(on); setDescribeOn(on); } : undefined} disabled={busy} />} scriptBox={scriptBox} scriptMode={scriptMode} onScriptMode={setScriptMode} />
          <div className="row-actions cr-wiz-nav"><button type="button" className="btn btn-dark btn-lg" onClick={() => goStep(2)}>Next: Format</button></div>
        </div>
        <div hidden={step !== 2} data-step="2">
          <MakeIt part="format" {...makeProps} />
          <div className="row-actions cr-wiz-nav">
            <button type="button" className="btn btn-outline btn-lg" onClick={() => goStep(1)}>Back</button>
            <button type="button" className="btn btn-dark btn-lg" onClick={() => goStep(3)}>Next: Style</button>
          </div>
        </div>
        <div hidden={step !== 3} data-step="3">
          <MakeIt part="style" {...makeProps} styles={<>
            <ColoursRow scheme={scheme} brands={brandStore.brands} disabled={!!doc.style && !libraryPackFor(doc.style, false, null)} onChoose={pickScheme} onAdd={(el) => setBrandEditor({ brand: null, opener: el })} onEdit={(b, el) => setBrandEditor({ brand: b, opener: el })} />
            <StylePicker showIds={devTools} key={resetKey} format={doc.format} value={doc.style} auto={options.autoStyle} onAuto={() => setOptions({ autoStyle: true })} onPick={(name, title) => void switchStyle(name, title)} onNewStyle={() => setNewStyleOpen((v) => !v)} newStyleOpen={newStyleOpen} />
            {targetWarning(doc.style, 'carousel') && <p className="small cr-warn" role="status">{targetWarning(doc.style, 'carousel')}</p>}
          </>} referenceBox={newStyleBox} styleReady={options.autoStyle || !!styleByName(doc.style)} />
          <div className="row-actions cr-wiz-nav">
            <button type="button" className="btn btn-outline btn-lg" onClick={() => goStep(2)}>Back</button>
            {hasWork && <button type="button" className="btn btn-outline btn-lg" onClick={() => goStep(4)}>Go to your slides</button>}
          </div>
        </div>
        <div hidden={step !== 4} data-step="4">
          <section className="card ws-card cr-step-card" aria-labelledby="cr-s4-h" data-testid="step-slides">
            <h2 id="cr-s4-h" className="h3">Your slides</h2>
            {!hasWork && (
              <div className="card empty">
                <strong>No slides yet</strong>
                <span className="muted">Write your text in step 1, pick a format and a style, then press the make button in step 3.</span>
              </div>
            )}
            {hasWork && (
              <>
                <p className="small" role="status" aria-live="polite" data-testid="progress-done">{gen.phase === 'drawing' || gen.phase === 'done' ? gen.message : ''}</p>
                <DeckFlags doc={doc} />
                <div className="row-actions" role="group" aria-label="Download">
                  <button type="button" className="btn btn-dark" onClick={downloadAll} disabled={!ready || !!exporting}>
                    <Icon name="upload" size={14} /> Download all (zip)
                  </button>
                  <button type="button" className="btn btn-outline" onClick={() => void downloadOne(Math.min(sel, slides.length - 1))} disabled={!ready || !!exporting}>
                    <Icon name="upload" size={14} /> Download slide {Math.min(sel, slides.length - 1) + 1} (PNG)
                  </button>
                </div>
                <p className="small muted">Pick a slide in the strip to see it large. Press "Edit slides" under the strip to change a layout, a picture or the style details.</p>
              </>
            )}
          </section>
          <div className="row-actions cr-wiz-nav"><button type="button" className="btn btn-outline btn-lg" onClick={() => goStep(3)}>Back</button></div>
        </div>
      </div>

      {editOn && style && (
        <section className="card ws-card cr-step-card cr-edit-view" aria-labelledby="cr-edit-h" data-testid="edit-view">
          <div className="cr-edit-bar">
            {/* A phone (480 px or less): a small live copy of the slide stays at the top while you edit, and follows every redraw */}
            {views[si]?.url && <img className="cr-edit-mini" src={views[si].url} alt="" aria-hidden="true" data-testid="edit-mini" />}
            <h2 id="cr-edit-h" className="h3">Edit slide {si + 1} of {slides.length}</h2>
            <button type="button" className="btn btn-dark" onClick={() => setEditView(false)}>Done</button>
          </div>
          <p className="small muted">Pick a slide in the strip to edit it. Undo and Redo are above the preview.</p>
          <ol className="cr-list" aria-label={`Slide ${si + 1} of ${slides.length}`}>
            {slideCardFor(si)}
          </ol>
        </section>
      )}

      {/* Developer tools: always mounted (the New style box reads the reference reader), shown only when the toggle is on. */}
      <section className="card ws-card cr-dev" hidden={!devTools} aria-label="Developer tools" data-testid="dev-tools">
        <h2 className="h3">Developer tools</h2>
        <h3 className="h4">Recreate and Match mode (from a reference)</h3>
        <MatchPanel skipReader target="carousel" title={doc.script?.title} photo={doc.photos?.[0] && urlOfPic(doc.photos[0].id) && sizeOfPic(doc.photos[0].id) ? { url: urlOfPic(doc.photos[0].id)!, name: doc.photos[0].name, ...sizeOfPic(doc.photos[0].id)! } : null} current={doc.style} onUse={() => { if (justSaved.current) return; /* a style just saved and selected is not replaced by the in-memory reference it came from, whatever route read it */ setOptions({ autoStyle: false }); const p = patches.style(ACTIVE_STYLE, 'Reference'); /* Round CB: a new upload starts with its own colours */ apply(doc.scheme && doc.style !== ACTIVE_STYLE ? { ...p, ops: [...p.ops, { path: ['scheme'], value: undefined }] } : p); }} onRemove={() => setOptions({ autoStyle: true })} />
        <details className="tn-more" aria-label="Reference reader">
          <summary className="small">Reference reader (match mode: the full reader that the New style box uses)</summary>
          <Suspense fallback={<p className="small muted" role="status">Loading…</p>}>
            <ReferenceStylePage key={resetKey} embedded target="carousel" title={doc.script?.title} controlRef={readerControl} onState={(st) => { if (st.busy) justSaved.current = false; setReaderState(st); }} onStyleSaved={onQuickSaved} />
          </Suspense>
        </details>
        <p className="small"><Link to="/images/styles">Open the Styles page</Link> (your saved styles and templates).</p>
        <ReportPanel doc={doc} />
        <h3 className="h4">Rebuild a built-in style as a pack (no model call)</h3>
        <StylePicker key={resetKey} rebuildOnly format={doc.format} value={doc.style} auto={options.autoStyle} onAuto={() => undefined} onPick={() => undefined} />
        <h3 className="h4">Designed slides, pictures and photos</h3>
        <DesignedCard doc={doc} />
        <ImageRequestsPanel doc={doc} apply={apply} />
        <PhotosStrip pictures={pictures} supported={hasPhotoStyle} styleTitle={style?.spec.title ?? 'This style'} addFiles={addFiles} onRemove={(id) => void removePictureEverywhere(id)} onCutout={makeCutout} editableCutouts={cutouts.ids} onEditCutout={(id) => void editCutout(id)} usedOn={usedOn} storageProblem={currentStorageProblem()} lowRoom={lowRoom} />
        {editing && <CutoutEditor record={editing} onSave={(r) => void saveEdited(r)} onClose={() => setEditing(null)} />}
      </section>
      <label className="cr-dev-toggle small muted">
        <input type="checkbox" checked={devTools} onChange={(e) => toggleDev(e.target.checked)} /> Developer tools
      </label>
        </div>
      </div>

      <FullSize items={openItems} at={open} onClose={() => setOpen(null)} onMove={setOpen} />
      {brandEditor && <BrandEditor key={brandEditor.brand?.id ?? 'new'} doc={doc} styleName={doc.style} brand={brandEditor.brand} others={brandStore.brands} onSave={(b) => void saveBrand(b)} onDelete={removeBrand} onClose={() => setBrandEditor(null)} />}
    </div>
  );
}
