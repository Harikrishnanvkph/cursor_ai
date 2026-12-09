/**
 * HTML Sanitizer Utility
 * 
 * Wraps DOMPurify to prevent XSS attacks in all dangerouslySetInnerHTML usages.
 * Particularly critical for the public /share/[id] page where untrusted
 * user/AI-generated HTML is rendered without authentication.
 */
import DOMPurify from 'dompurify';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);?/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n');
}

function fallbackServerSanitize(markup: string, isSvg = false): string {
  if (!markup || typeof markup !== 'string') return '';

  let prev: string;
  let current = markup.replace(/\0/g, '');
  const forbiddenTags = isSvg
    ? ['script', 'foreignObject', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button', 'meta', 'link', 'base', 'handler', 'discard', 'animate', 'animateTransform', 'animateMotion', 'set', 'use']
    : ['script', 'style', 'foreignObject', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button', 'meta', 'link', 'base', 'svg', 'math'];

  const pairedTagRx = new RegExp(
    `<\\s*(${forbiddenTags.join('|')})\\b[\\s\\S]*?>[\\s\\S]*?<\\s*\\/\\s*\\1\\s*>`,
    'gi'
  );
  const singleTagRx = new RegExp(
    `<\\s*\\/?\\s*(${forbiddenTags.join('|')})\\b[^>]*>`,
    'gi'
  );

  do {
    prev = current;
    current = current
      .replace(pairedTagRx, '')
      .replace(singleTagRx, '')
      .replace(/(^|[\s/])on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (_, sep) => (sep === '/' ? ' ' : sep))
      .replace(/\s+data-[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(
        /(\s*)\b(?:(?:xlink:)?href|src|action|formaction|poster)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
        (fullMatch, leadingWs, _quoted, dq, sq, bare) => {
          const rawVal = dq ?? sq ?? bare ?? '';
          const decoded = decodeHtmlEntities(rawVal).replace(/[\x00-\x20]/g, '').toLowerCase();
          if (/^(?:javascript|vbscript|data\s*:\s*(?:text\/html|image\/svg\+xml|application\/))/.test(decoded)) {
            return '';
          }
          return fullMatch;
        }
      )
      .replace(
        /(<\s*style\b[^>]*>)([\s\S]*?)(<\s*\/\s*style\s*>)/gi,
        (_, openTag, cssBody, closeTag) => {
          const safeCss = cssBody
            .replace(/@import[^;]*(?:;|$)/gi, '')
            .replace(/expression\s*\([^)]*\)/gi, '')
            .replace(/behavior\s*:[^;]*(?:;|$)/gi, '')
            .replace(/url\s*\(\s*['"]?\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^)]*\)/gi, 'none');
          return `${openTag}${safeCss}${closeTag}`;
        }
      );
  } while (current !== prev);

  return current;
}

/**
 * Sanitizes an HTML string, stripping dangerous tags/attributes while
 * preserving safe formatting elements used by templates, formats, and decorations.
 */
export function sanitizeHTML(html: string): string {
  if (!html || typeof html !== 'string') return '';
  if (typeof window === 'undefined') return fallbackServerSanitize(html);
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      'b', 'i', 'em', 'strong', 'u', 's', 'strike', 'p', 'br', 'span', 'div',
      'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
      'a', 'blockquote', 'code', 'pre', 'sub', 'sup', 'hr',
      'table', 'thead', 'tbody', 'tr', 'th', 'td',
      'img', 'figure', 'figcaption', 'small', 'mark', 'del', 'ins',
    ],
    ALLOWED_ATTR: [
      'href', 'target', 'rel', 'style', 'class', 'id',
      'src', 'alt', 'width', 'height',
      'colspan', 'rowspan',
    ],
    ALLOW_DATA_ATTR: false,
  });
}

const SVG_SANITIZE_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  FORBID_TAGS: ['script', 'foreignObject', 'use', 'iframe', 'object', 'embed'],
  ALLOW_DATA_ATTR: false,
}

/**
 * Sanitizes an SVG string (or inner SVG fragment) for safe inline rendering.
 * More permissive than sanitizeHTML since SVG elements are needed.
 */
export function sanitizeSVG(svg: string): string {
  if (!svg || typeof svg !== 'string') return '';
  if (typeof window === 'undefined') return fallbackServerSanitize(svg, true);

  const trimmed = svg.trim();
  const hasRootSvg = /^<svg[\s>]/i.test(trimmed);
  if (hasRootSvg) {
    return DOMPurify.sanitize(svg, SVG_SANITIZE_CONFIG);
  }

  // Wrap inner SVG fragments (e.g. Iconify `body`: `<path .../>`) so DOMPurify
  // parses them in the SVG namespace instead of stripping them as unknown HTML tags.
  const wrapped = DOMPurify.sanitize(
    `<svg xmlns="http://www.w3.org/2000/svg">${svg}</svg>`,
    SVG_SANITIZE_CONFIG
  );
  return wrapped.replace(/^<svg[^>]*>/i, '').replace(/<\/svg>$/i, '');
}

/** Escape arbitrary text for safe interpolation into HTML body/title/attributes. */
export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Serialize JSON safely for inline `<script>` embedding (`</script>` and JS line separators escaped). */
export function serializeForInlineScript(value: unknown, spaces?: number): string {
  return (JSON.stringify(value, null, spaces) ?? 'null')
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Prevent `<style>` tag breakout and dangerous CSS directives when embedding user CSS/style values. */
export function sanitizeCssText(css: unknown): string {
  if (typeof css !== 'string') return '';
  return css
    .replace(/<\s*\/?\s*style[^>]*>/gi, '')
    .replace(/[<>]/g, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/behavior\s*:[^;]*(?:;|$)/gi, '');
}
