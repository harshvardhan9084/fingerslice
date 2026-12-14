/**
 * Font detection via text-width probing (classic technique).
 *
 * Renders a probe string in a candidate font with monospace/serif/sans-serif
 * fallbacks; a width difference from the fallback means the OS exposes that
 * font to this browser. The RESULT is scored as a set (Jaccard), never an
 * exact match, because installed-font sets drift (TRD Section 7) and differ
 * across browsers (browser-bundled fonts, TRD Section 3).
 */

const BASE_FONTS = ["monospace", "serif", "sans-serif"] as const;

const PROBE = "mmmmmmmmmmlli WwwiI1l Oo0 \u00c9\u00e9\u00fc";

// Common system fonts across Windows / macOS / Linux + widely bundled fonts.
const CANDIDATES = [
  "Arial",
  "Arial Black",
  "Calibri",
  "Cambria",
  "Candara",
  "Comic Sans MS",
  "Consolas",
  "Constantia",
  "Corbel",
  "Courier New",
  "Ebrima",
  "Franklin Gothic Medium",
  "Gabriola",
  "Georgia",
  "Impact",
  "Lucida Console",
  "Lucida Sans Unicode",
  "Malgun Gothic",
  "Microsoft Sans Serif",
  "MS Gothic",
  "MS PGothic",
  "MS UI Gothic",
  "MV Boli",
  "Myanmar Text",
  "Nirmala UI",
  "Palatino Linotype",
  "Segoe Print",
  "Segoe Script",
  "Segoe UI",
  "SimSun",
  "Sitka",
  "Sylfaen",
  "Symbol",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
  "Webdings",
  "Wingdings",
  "Yu Gothic",
  // macOS
  "American Typewriter",
  "Andale Mono",
  "Apple Chancery",
  "AppleGothic",
  "Avenir",
  "Avenir Next",
  "Baskerville",
  "Big Caslon",
  "Chalkboard",
  "Chalkduster",
  "Cochin",
  "Copperplate",
  "Didot",
  "Futura",
  "Geneva",
  "Helvetica",
  "Helvetica Neue",
  "Hiragino Mincho ProN",
  "Hoefler Text",
  "Menlo",
  "Monaco",
  "Optima",
  "Osaka",
  "SF Pro Text",
  "Zapfino",
  // Linux / common
  "Cantarell",
  "DejaVu Sans",
  "DejaVu Serif",
  "FreeMono",
  "FreeSans",
  "FreeSerif",
  "Liberation Mono",
  "Liberation Sans",
  "Liberation Serif",
  "Nimbus Mono",
  "Nimbus Roman",
  "Nimbus Sans",
  "Noto Sans",
  "Noto Serif",
  "Open Sans",
  "Roboto",
  "Ubuntu",
];

function measure(ctx: CanvasRenderingContext2D, font: string): number {
  ctx.font = `72px ${quoteIfNeeded(font)}, monospace`;
  return ctx.measureText(PROBE).width;
}

function quoteIfNeeded(font: string): string {
  return /[^a-zA-Z0-9-]/.test(font) ? `"${font.replace(/"/g, "")}"` : font;
}

export async function collectFonts(): Promise<string[] | null> {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Baseline widths with pure fallback stacks.
    const base: Record<string, number> = {};
    for (const b of BASE_FONTS) {
      ctx.font = `72px ${b}`;
      base[b] = ctx.measureText(PROBE).width;
    }

    const detected: string[] = [];
    for (const font of CANDIDATES) {
      let hits = 0;
      for (const b of BASE_FONTS) {
        const w = measure(ctx, font);
        if (Math.abs(w - base[b]) > 0.5) hits++;
      }
      // Diverges from at least two of the three fallbacks => font is real.
      if (hits >= 2) detected.push(font);
    }
    return detected;
  } catch {
    return null;
  }
}
