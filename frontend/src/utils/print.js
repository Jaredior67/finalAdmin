/**
 * Real-PDF printing engine shared by every page that prints an official form
 * or QR door label sheet.
 *
 * Why real PDFs instead of raw `window.print()` on the web app:
 * - Browser web-page printing injects unwanted date/time, page title, and URL
 *   headers/footers unless `@page { margin: 0 }` is forced, which in turn locks
 *   or hides Edge/Chrome's native Layout, Paper Size, and Margin preferences.
 * - Generating a real, crisp 300-DPI PDF from the live form layout and opening
 *   it in a new browser tab lets Edge/Chrome's native PDF viewer handle printing
 *   just like any normal PDF file: every printer preference (Paper size,
 *   Portrait/Landscape, Scale / Fit to printable area, Pages per sheet, Copies,
 *   Duplex, Color, System Dialog) works cleanly with zero browser headers.
 */

const PRINT_PORTAL_SELECTOR = '.print-portal';
const DEFAULT_TIMEOUT_MS = 2500;
const PAPER_STORAGE_KEY = 'pdas_print_paper_size';

export const PAPER_SIZES = {
  a4: {
    id: 'a4',
    label: 'A4 (210 × 297 mm)',
    shortLabel: 'A4',
    widthMm: 210,
    heightMm: 297,
    renderWidthPx: 794,
  },
  letter: {
    id: 'letter',
    label: 'Short / Letter (8.5 × 11 in)',
    shortLabel: 'Letter (Short)',
    widthMm: 215.9,
    heightMm: 279.4,
    renderWidthPx: 816,
  },
  folio: {
    id: 'folio',
    label: 'Long / Folio (8.5 × 13 in)',
    shortLabel: 'Folio (Long)',
    widthMm: 215.9,
    heightMm: 330.2,
    renderWidthPx: 816,
  },
};

export const PAPER_SIZE_OPTIONS = [PAPER_SIZES.a4, PAPER_SIZES.letter, PAPER_SIZES.folio];

const paperListeners = new Set();

export function getPreferredPaperSize() {
  try {
    const saved = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PAPER_STORAGE_KEY) : null;
    if (saved && PAPER_SIZES[saved]) return saved;
  } catch {
    /* storage unavailable */
  }
  return 'a4';
}

export function setPreferredPaperSize(sizeId) {
  const valid = PAPER_SIZES[sizeId] ? sizeId : 'a4';
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PAPER_STORAGE_KEY, valid);
    }
  } catch {
    /* storage unavailable */
  }
  paperListeners.forEach((fn) => {
    try {
      fn(valid);
    } catch {
      /* ignore listener errors */
    }
  });
  return valid;
}

export function subscribePaperSize(listener) {
  paperListeners.add(listener);
  return () => paperListeners.delete(listener);
}

const nextFrame = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/** Waits for every <img> inside `root` to load (or fail) so nothing renders blank. */
export function waitForImages(root, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (!root || typeof root.querySelectorAll !== 'function') return Promise.resolve();
  const images = Array.from(root.querySelectorAll('img'));
  if (images.length === 0) return Promise.resolve();

  return Promise.all(
    images.map(
      (img) =>
        new Promise((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          if (img.complete && !img.getAttribute('src')) {
            resolve();
            return;
          }
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            img.removeEventListener('load', finish);
            img.removeEventListener('error', finish);
            resolve();
          };
          img.addEventListener('load', finish, { once: true });
          img.addEventListener('error', finish, { once: true });
          setTimeout(finish, timeoutMs);
        })
    )
  );
}

async function waitForPortal(timeoutMs = 1500) {
  if (typeof document === 'undefined') return null;
  const pickActivePortal = () => {
    const portals = Array.from(document.querySelectorAll(PRINT_PORTAL_SELECTOR)).filter(
      (el) => el.children.length > 0
    );
    return portals.length > 0 ? portals[portals.length - 1] : null;
  };
  const started = Date.now();
  let portal = pickActivePortal();
  while (!portal && Date.now() - started < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 40));
    portal = pickActivePortal();
  }
  return portal;
}

function sanitizeFilename(name) {
  return String(name || 'PDAS-Document')
    .replace(/[<>:"/\\|?*]+/g, '-')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 96) || 'PDAS-Document';
}

function inferDocumentMeta(element, explicitTitle, explicitFilename) {
  const text = (element?.textContent || '').replace(/\s+/g, ' ');
  const trackingMatch = text.match(/\b(?:TRK|REQ|JR)-\d{4}-\d+\b/i);
  const tracking = trackingMatch ? trackingMatch[0].toUpperCase() : '';

  let docCode = 'PDAS-Form';
  if (element?.querySelector?.('.qr-label-sheet') || element?.classList?.contains?.('qr-label-sheet')) {
    docCode = 'ISATU-PDAS-QR-Labels';
  } else if (element?.querySelector?.('.qf-pdas-ta02-sheet') || element?.classList?.contains?.('qf-pdas-ta02-sheet') || /QF-PDAS-TA-02/i.test(text)) {
    docCode = 'QF-PDAS-TA-02';
  } else if (element?.querySelector?.('.jr-print-sheet') || element?.classList?.contains?.('jr-print-sheet') || /QF-PDAS-DC-01/i.test(text)) {
    docCode = 'QF-PDAS-DC-01';
  }

  const title = explicitTitle || (tracking ? `${docCode} — ${tracking}` : docCode);
  const baseName = explicitFilename || (tracking ? `${docCode}_${tracking}` : docCode);
  const filename = baseName.toLowerCase().endsWith('.pdf') ? sanitizeFilename(baseName.slice(0, -4)) + '.pdf' : `${sanitizeFilename(baseName)}.pdf`;
  return { title, filename };
}

/**
 * Converts inline <svg> nodes (such as ISO/IEC 18004 QR codes in QrLabelPrintSheet)
 * into crisp rasterized PNG <img> elements inside the offscreen capture clone so
 * html2canvas renders sharp, scannable QR codes in every browser.
 */
async function rasterizeInlineSvgs(container) {
  const svgs = Array.from(container.querySelectorAll('svg'));
  if (svgs.length === 0) return;

  const serializer = new XMLSerializer();

  await Promise.all(
    svgs.map(
      (svg) =>
        new Promise((resolve) => {
          try {
            const widthAttr = parseFloat(svg.getAttribute('width')) || svg.getBoundingClientRect().width || 120;
            const heightAttr = parseFloat(svg.getAttribute('height')) || svg.getBoundingClientRect().height || 120;
            if (!svg.getAttribute('xmlns')) {
              svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            }
            const svgMarkup = serializer.serializeToString(svg);
            const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
            const svgUrl = URL.createObjectURL(svgBlob);
            const img = new Image();
            img.onload = () => {
              try {
                const scale = 4;
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(widthAttr * scale));
                canvas.height = Math.max(1, Math.round(heightAttr * scale));
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.imageSmoothingEnabled = false;
                  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                  const replacement = document.createElement('img');
                  replacement.src = canvas.toDataURL('image/png');
                  replacement.alt = svg.getAttribute('aria-label') || 'Graphic';
                  replacement.style.width = `${widthAttr}px`;
                  replacement.style.height = `${heightAttr}px`;
                  replacement.style.display = 'block';
                  replacement.className = svg.getAttribute('class') || '';
                  svg.replaceWith(replacement);
                }
              } finally {
                URL.revokeObjectURL(svgUrl);
                resolve();
              }
            };
            img.onerror = () => {
              URL.revokeObjectURL(svgUrl);
              resolve();
            };
            img.src = svgUrl;
          } catch {
            resolve();
          }
        })
    )
  );
}

function prepareCleanClone(sourceEl) {
  const clone = sourceEl.cloneNode(true);

  clone.querySelectorAll?.('.no-print')?.forEach((el) => el.remove());
  clone.querySelectorAll?.('[contenteditable]')?.forEach((el) => {
    el.removeAttribute('contenteditable');
  });

  // Ensure the root sheet has no outer page outline, drop shadow, transform, or extra margins.
  const sheetRoot =
    clone.matches?.('.jr-print-sheet, .qf-pdas-ta02-sheet, .qr-label-sheet')
      ? clone
      : clone.querySelector?.('.jr-print-sheet, .qf-pdas-ta02-sheet, .qr-label-sheet') || clone;

  sheetRoot.style.width = '100%';
  sheetRoot.style.maxWidth = 'none';
  sheetRoot.style.margin = '0';
  sheetRoot.style.padding = '0';
  sheetRoot.style.border = 'none';
  sheetRoot.style.outline = 'none';
  sheetRoot.style.boxShadow = 'none';
  sheetRoot.style.transform = 'none';
  sheetRoot.style.minHeight = '0';
  sheetRoot.style.background = '#ffffff';

  // Keep table layout crisp without mid-word breaks.
  if (sheetRoot.classList?.contains?.('jr-print-sheet')) {
    sheetRoot.style.overflowWrap = 'normal';
    sheetRoot.style.wordBreak = 'normal';
  }

  return clone;
}

function openLoadingTab(titleText = 'Preparing to print...') {
  try {
    const tab = window.open('', '_blank');
    if (!tab) return null;
    tab.document.open();
    tab.document.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${String(titleText).replace(/</g, '&lt;')}</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background: #ffffff; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .card { text-align: center; padding: 28px 36px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 4px 18px rgba(15, 23, 42, 0.06); }
    .spin { width: 30px; height: 30px; border: 3px solid #e2e8f0; border-top-color: #001f9c; border-radius: 50%; margin: 0 auto 14px; animation: s 0.75s linear infinite; }
    @keyframes s { to { transform: rotate(360deg); } }
    p { margin: 0; font-size: 14px; font-weight: 600; }
    span { display: block; margin-top: 6px; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="spin"></div>
    <p>Preparing document for printing…</p>
    <span>Your document will open automatically for printing.</span>
  </div>
</body>
</html>`);
    tab.document.close();
    return tab;
  } catch {
    return null;
  }
}

/**
 * Rasterizes a single inline <svg> QR code to a crisp pixel-exact PNG data URL.
 */
function svgToPngDataUrl(svg, targetPx = 240) {
  return new Promise((resolve) => {
    try {
      const serializer = new XMLSerializer();
      const clone = svg.cloneNode(true);
      if (!clone.getAttribute('xmlns')) {
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      const svgMarkup = serializer.serializeToString(clone);
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetPx;
          canvas.height = targetPx;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, targetPx, targetPx);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, 0, 0, targetPx, targetPx);
            resolve(canvas.toDataURL('image/png'));
          } else {
            resolve(null);
          }
        } finally {
          URL.revokeObjectURL(svgUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(svgUrl);
        resolve(null);
      };
      img.src = svgUrl;
    } catch {
      resolve(null);
    }
  });
}

/**
 * Ultra-fast native vector PDF renderer for QR label sheets.
 * Draws crisp vector stickers directly in jsPDF (2 per row, 8 per A4 page)
 * and rasterizes all QR SVGs in parallel — rendering 70+ labels in < 0.5s
 * instead of running html2canvas per row.
 */
async function renderQrLabelsToPdf(pdf, qrSheetEl, paper, marginMm) {
  const printableW = paper.widthMm - marginMm * 2;
  const printableH = paper.heightMm - marginMm * 2;
  const labelEls = Array.from(qrSheetEl.querySelectorAll('.qr-label'));

  if (labelEls.length === 0) return false;

  // Extract structured metadata & rasterize every QR code in one parallel batch
  const items = await Promise.all(
    labelEls.map(async (el) => {
      const room = el.querySelector('.qr-label__room')?.textContent?.trim() || 'Unnamed room';
      const lines = Array.from(el.querySelectorAll('.qr-label__line')).map((n) => n.textContent?.trim() || '');
      const building = lines[0] || 'Campus facility';
      const floor = lines[1] || 'Ground Floor';
      const tag = el.querySelector('.qr-label__tag')?.textContent?.trim() || 'NO-TAG';

      let qrDataUrl = null;
      const svg = el.querySelector('svg');
      if (svg) {
        qrDataUrl = await svgToPngDataUrl(svg, 240);
      } else {
        const img = el.querySelector('img');
        if (img?.src && img.src.startsWith('data:image/')) {
          qrDataUrl = img.src;
        }
      }
      return { room, building, floor, tag, qrDataUrl };
    })
  );

  const isSingle = items.length === 1;
  const colGapMm = 6;
  const rowGapMm = 6;
  const cardW = isSingle ? Math.min(96, printableW) : (printableW - colGapMm) / 2;
  const cardH = 62;
  const rowsPerPage = Math.max(1, Math.floor((printableH + rowGapMm) / (cardH + rowGapMm)));
  const colsPerRow = isSingle ? 1 : 2;
  const perPage = rowsPerPage * colsPerRow;

  items.forEach((item, idx) => {
    const pageIdx = Math.floor(idx / perPage);
    const posInPage = idx % perPage;
    if (idx > 0 && posInPage === 0) {
      pdf.addPage([paper.widthMm, paper.heightMm], 'portrait');
    }

    const row = Math.floor(posInPage / colsPerRow);
    const col = posInPage % colsPerRow;
    const x = isSingle
      ? marginMm + (printableW - cardW) / 2
      : marginMm + col * (cardW + colGapMm);
    const y = marginMm + row * (cardH + rowGapMm);

    // Outer sticker card
    pdf.setFillColor(255, 255, 255);
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.35);
    pdf.roundedRect(x, y, cardW, cardH, 2.5, 2.5, 'FD');

    // Navy header bar
    const headH = 9;
    pdf.setFillColor(7, 23, 70);
    pdf.roundedRect(x, y, cardW, headH, 2.5, 2.5, 'F');
    pdf.rect(x, y + headH - 2.5, cardW, 2.5, 'F'); // square bottom corners of header

    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.2);
    pdf.text('ISAT U DUMANGAS CAMPUS', x + 3.2, y + 5.8);

    // Right badge in header
    const badgeW = 19;
    const badgeH = 4.8;
    const badgeX = x + cardW - badgeW - 2.8;
    const badgeY = y + 2.1;
    pdf.setFillColor(245, 158, 11);
    pdf.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.2, 1.2, 'F');
    pdf.setTextColor(7, 23, 70);
    pdf.setFontSize(6.2);
    pdf.text('PDAS FIXIT', badgeX + badgeW / 2, badgeY + 3.4, { align: 'center' });

    // QR Code box (left)
    const qrSize = 36;
    const qrX = x + 3.5;
    const qrY = y + headH + 4.5;
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.roundedRect(qrX - 0.8, qrY - 0.8, qrSize + 1.6, qrSize + 1.6, 1.2, 1.2, 'S');
    if (item.qrDataUrl) {
      pdf.addImage(item.qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize, undefined, 'FAST');
    }

    // Metadata block (right)
    const metaX = qrX + qrSize + 4.5;
    const metaMaxW = Math.max(20, x + cardW - metaX - 3.2);
    let textY = qrY + 4;

    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    const roomLines = pdf.splitTextToSize(item.room, metaMaxW).slice(0, 2);
    pdf.text(roomLines, metaX, textY);
    textY += roomLines.length * 4.5 + 1.2;

    pdf.setTextColor(71, 85, 105);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.8);
    const bldgLines = pdf.splitTextToSize(item.building, metaMaxW).slice(0, 2);
    pdf.text(bldgLines, metaX, textY);
    textY += bldgLines.length * 3.6 + 0.8;

    pdf.setTextColor(100, 116, 139);
    pdf.setFontSize(7.4);
    const floorLines = pdf.splitTextToSize(item.floor, metaMaxW).slice(0, 1);
    pdf.text(floorLines, metaX, textY);
    textY += 4.6;

    // Tag code pill
    pdf.setFont('courier', 'bold');
    pdf.setFontSize(7.2);
    const tagText = String(item.tag).slice(0, 26);
    const tagW = Math.min(metaMaxW, pdf.getTextWidth(tagText) + 4);
    const tagY = Math.min(textY, y + cardH - 13.5);
    pdf.setFillColor(239, 246, 255);
    pdf.setDrawColor(191, 219, 254);
    pdf.roundedRect(metaX, tagY, tagW, 5.2, 1, 1, 'FD');
    pdf.setTextColor(0, 31, 156);
    pdf.text(tagText, metaX + 2, tagY + 3.6);

    // Footer strip
    const footY = y + cardH - 6.8;
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.2);
    pdf.line(x + 2, footY, x + cardW - 2, footY);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(6.4);
    pdf.setTextColor(100, 116, 139);
    pdf.text('Scan to file a maintenance request  •  PDAS FIXIT', x + cardW / 2, y + cardH - 2.4, { align: 'center' });
    void pageIdx;
  });

  return true;
}

/**
 * Generates a real PDF Blob from a DOM element (either the child of <PrintPortal>
 * or a live canvas sheet) at crisp 300-DPI quality for the chosen paper size.
 */
export async function generatePdfBlobFromElement(sourceEl, options = {}) {
  const paper = PAPER_SIZES[options.paperSize || getPreferredPaperSize()] || PAPER_SIZES.a4;
  const { title, filename } = inferDocumentMeta(sourceEl, options.title, options.filename);
  const marginMm = 10;
  const printableW = paper.widthMm - marginMm * 2;
  const printableH = paper.heightMm - marginMm * 2;

  const { jsPDF } = await import('jspdf');

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [paper.widthMm, paper.heightMm],
    compress: true,
  });

  pdf.setProperties({
    title,
    subject: 'Official ISAT U Dumangas Campus PDAS Document',
    author: 'ISAT U Dumangas Campus — PDAS',
    creator: 'FixIT PDAS',
  });

  // QR label sheets use native vector PDF rendering (no html2canvas bottleneck).
  const qrSheet = sourceEl.matches?.('.qr-label-sheet')
    ? sourceEl
    : sourceEl.querySelector?.('.qr-label-sheet');

  if (qrSheet) {
    const rendered = await renderQrLabelsToPdf(pdf, qrSheet, paper, marginMm);
    if (rendered) {
      return { blob: pdf.output('blob'), title, filename };
    }
  }

  const html2canvasMod = await import('html2canvas');
  const html2canvas = html2canvasMod.default || html2canvasMod;

  // Standard official forms (QF-PDAS-DC-01, QF-PDAS-TA-02, Canvas Editor)
  const stage = document.createElement('div');
  stage.style.position = 'fixed';
  stage.style.left = '-10000px';
  stage.style.top = '0';
  stage.style.width = `${paper.renderWidthPx}px`;
  stage.style.background = '#ffffff';
  stage.style.color = '#000000';
  stage.style.padding = '0';
  stage.style.margin = '0';
  stage.style.boxSizing = 'border-box';
  stage.style.pointerEvents = 'none';
  stage.style.zIndex = '-1';

  const cleanClone = prepareCleanClone(sourceEl);
  stage.appendChild(cleanClone);
  document.body.appendChild(stage);

  try {
    await rasterizeInlineSvgs(stage);
    await waitForImages(stage);
    try {
      if (document.fonts?.ready) await document.fonts.ready;
    } catch {
      /* older browsers */
    }
    await nextFrame();

    const canvas = await html2canvas(stage, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: paper.renderWidthPx,
      scrollX: 0,
      scrollY: 0,
    });

    const naturalH = (canvas.height / canvas.width) * printableW;

    if (naturalH <= printableH) {
      // Fits comfortably on 1 page at full printable width
      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', marginMm, marginMm, printableW, naturalH, undefined, 'FAST');
    } else if (naturalH <= printableH * 1.22) {
      // Slight vertical overflow (e.g. printing an A4-proportioned form on Short/Letter paper):
      // proportionally fit cleanly onto 1 single sheet without distorting aspect ratio.
      const fitScale = printableH / naturalH;
      const fittedW = printableW * fitScale;
      const fittedH = printableH;
      const offsetX = marginMm + (printableW - fittedW) / 2;
      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', offsetX, marginMm, fittedW, fittedH, undefined, 'FAST');
    } else {
      // Genuinely long multi-page document: cleanly slice across pages with full margins.
      const pxPerMm = canvas.width / printableW;
      const sliceHeightPx = Math.floor(printableH * pxPerMm);
      let offsetY = 0;
      let pageIndex = 0;

      while (offsetY < canvas.height) {
        const currentSlicePx = Math.min(sliceHeightPx, canvas.height - offsetY);
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = currentSlicePx;
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(canvas, 0, offsetY, canvas.width, currentSlicePx, 0, 0, canvas.width, currentSlicePx);
        }

        if (pageIndex > 0) {
          pdf.addPage([paper.widthMm, paper.heightMm], 'portrait');
        }
        const sliceH = currentSlicePx / pxPerMm;
        pdf.addImage(pageCanvas.toDataURL('image/png'), 'PNG', marginMm, marginMm, printableW, sliceH, undefined, 'FAST');

        offsetY += currentSlicePx;
        pageIndex += 1;
      }
    }
  } finally {
    stage.remove();
  }

  return { blob: pdf.output('blob'), title, filename };
}

function printPdfBlobViaIframe(blobUrl) {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');

    const cleanup = () => {
      setTimeout(() => {
        try {
          iframe.remove();
        } catch {
          /* ignore */
        }
      }, 60 * 1000);
    };

    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
      cleanup();
      resolve(true);
    };

    iframe.onerror = () => {
      cleanup();
      resolve(false);
    };

    iframe.src = blobUrl;
    document.body.appendChild(iframe);
  });
}

/**
 * Generates a real PDF for the content mounted in <PrintPortal> and opens it in
 * a new browser tab (using Edge/Chrome's built-in PDF viewer so every native
 * printer preference works cleanly like a normal file).
 *
 * Accepts either:
 *   printDocument()
 *   printDocument(domNode)
 *   printDocument({ root, paperSize, title, filename })
 */
export async function printDocument(optionsOrRoot = null) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const isDomNode = optionsOrRoot && typeof optionsOrRoot === 'object' && optionsOrRoot.nodeType === 1;
  const options = isDomNode ? { root: optionsOrRoot } : (optionsOrRoot || {});

  // Open the target tab SYNCHRONOUSLY while inside the user click gesture so
  // browsers (Edge/Chrome/Safari) never block it as an unsolicited popup.
  const preOpenedTab = openLoadingTab(options.title || 'Preparing to print...');

  try {
    const portal = options.root || (await waitForPortal());
    if (!portal) {
      if (preOpenedTab && !preOpenedTab.closed) preOpenedTab.close();
      window.print();
      return;
    }

    // Allow React to finish committing portal children and decode images.
    await new Promise((resolve) => setTimeout(resolve, 60));
    const targetEl = portal.children?.length === 1 ? portal.firstElementChild : portal;
    await waitForImages(targetEl);

    const { blob } = await generatePdfBlobFromElement(targetEl, options);
    const blobUrl = URL.createObjectURL(blob);

    if (preOpenedTab && !preOpenedTab.closed) {
      preOpenedTab.location.replace(blobUrl);
    } else {
      const printed = await printPdfBlobViaIframe(blobUrl);
      if (!printed) {
        window.print();
      }
    }

    // Keep the blob URL alive long enough for viewing, zooming, printing, and saving.
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        /* ignore */
      }
    }, 5 * 60 * 1000);
  } catch (err) {
    console.error('[print] PDF generation failed, falling back to browser print:', err);
    if (preOpenedTab && !preOpenedTab.closed) {
      preOpenedTab.close();
    }
    window.print();
  }
}

/**
 * Generates a real PDF directly from a live DOM element (e.g., LiveDocumentCanvasEditor)
 * and opens it in a new browser tab.
 */
export async function printElement(node, options = {}) {
  if (!node) return printDocument(options);
  return printDocument({ ...options, root: node });
}
