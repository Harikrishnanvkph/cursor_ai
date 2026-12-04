/**
 * HTML Sanitizer Utility
 * 
 * Wraps DOMPurify to prevent XSS attacks in all dangerouslySetInnerHTML usages.
 * Particularly critical for the public /share/[id] page where untrusted
 * user/AI-generated HTML is rendered without authentication.
 */
import DOMPurify from 'dompurify';

function fallbackServerSanitize(markup: string): string {
  if (!markup || typeof markup !== 'string') return '';
  return markup
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<\/?(iframe|object|embed|use|meta|link|base)[^>]*>/gi, '')
    .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, '');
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
  if (typeof window === 'undefined') return fallbackServerSanitize(svg);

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
