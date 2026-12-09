import { Chart, ChartConfiguration } from 'chart.js';
import { getProxiedImageUrl } from './utils/image-proxy-utils';
import { fetchCorsSafeBlob, fetchCorsSafeDataUri, isInlineOrBlobUrl } from './utils/cors-image-loader';
import { clampExportScale } from './template-export/export-scale';

export interface BackgroundImageConfig {
  type: 'image';
  imageUrl: string;
  imageFit?: 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';
  opacity?: number;
  imageWhiteBase?: boolean;
  imageBaseColor?: string;
  blur?: number;
}

export interface BackgroundConfig {
  type: 'color' | 'gradient' | 'image' | 'transparent';
  color?: string;
  // Legacy gradient properties
  gradientStart?: string;
  gradientEnd?: string;
  // New gradient properties
  gradientType?: 'linear' | 'radial';
  gradientDirection?: 'to right' | 'to left' | 'to top' | 'to bottom' | '135deg';
  gradientColor1?: string;
  gradientColor2?: string;
  // Common properties
  opacity?: number;
  imageUrl?: string;
  imageFit?: 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';
  imageWhiteBase?: boolean;
  imageBaseColor?: string;
  blur?: number;
}

export interface ExportPluginOptions {
  /**
   * Background configuration for the exported image
   * @default { type: 'color', color: '#ffffff' }
   */
  background?: BackgroundConfig;

  /**
   * File name prefix for the exported image
   * @default 'chart'
   */
  fileNamePrefix?: string;

  /**
   * Exact file name for the exported image (including extension)
   */
  fileName?: string;

  /**
   * Image quality (0-1)
   * @default 1.0
   */
  quality?: number;

  /**
   * Export scale multiplier for high-DPI output.
   * Higher values produce sharper, larger images.
   * @default 2 (Standard)
   */
  exportScale?: number;

  /**
   * Export format ('png' or 'jpeg')
   * @default 'png'
   */
  format?: 'png' | 'jpeg';

  /**
   * Explicit export width in logical pixels.
   * If omitted, uses current chart logical width.
   */
  width?: number;

  /**
   * Explicit export height in logical pixels.
   * If omitted, uses current chart logical height.
   */
  height?: number;
}

/**
 * Plugin to handle chart export with background
 */
const exportPlugin = {
  id: 'exportWithBackground',

  /**
   * Default plugin options
   */
  defaults: {
    background: {
      type: 'color',
      color: '#ffffff',
      opacity: 1
    },
    fileNamePrefix: 'chart',
    quality: 1.0
  } as ExportPluginOptions,

  /**
   * Called when the chart is initialized
   */
  beforeInit(chart: Chart, _args: any, options: ExportPluginOptions) {
    // Merge defaults with provided options
    const pluginOptions = {
      ...this.defaults,
      ...options
    };

    // Add export method to chart instance
    chart.exportToImage = async (options?: Partial<ExportPluginOptions>) => {
      const exportOptions = { ...pluginOptions, ...options };
      const requestedScale = typeof exportOptions.exportScale === 'number' ? exportOptions.exportScale : 2;
      const canvas = chart.canvas;
      // High-DPI Chart Boost: Temporarily increase chart resolution for crystal-clear export
      const origDpr = chart.options.devicePixelRatio || window.devicePixelRatio || 1;
      const origWidth = chart.width;
      const origHeight = chart.height;
      const origStyleWidth = canvas.style.width;
      const origStyleHeight = canvas.style.height;

      // Target logical dimensions: prefer explicit options, fallback to existing chart dimensions
      const targetWidth = exportOptions.width || origWidth;
      const targetHeight = exportOptions.height || origHeight;
      const exportScale = clampExportScale(targetWidth, targetHeight, requestedScale);
      const shouldAdjustDpr = exportScale !== origDpr;

      try {
        if (shouldAdjustDpr) {
          chart.options.devicePixelRatio = exportScale;
          // MUST pass explicit (targetWidth, targetHeight) to prevent Chart.js
          // from re-measuring canvas.parentNode.getBoundingClientRect() which is shrunk by CSS scale/zoom
          chart.resize(targetWidth, targetHeight);
          chart.update('none');
          // Small delay to ensure high-DPI canvas buffer has painted
          await new Promise(resolve => setTimeout(resolve, 80));
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          console.error('Failed to get canvas context');
          return;
        }

        // Create a temporary canvas
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = canvas.width;
        tempCanvas.height = canvas.height;
        const tempCtx = tempCanvas.getContext('2d');

        if (!tempCtx) {
          console.error('Failed to create temporary canvas');
          return;
        }

        const background = exportOptions.background || { type: 'color', color: '#ffffff' };
        const opacity = (background.opacity ?? 100) / 100;

        // Draw background based on type
        if (background.type === 'color' && background.color) {
          console.log(background.imageWhiteBase)
          tempCtx.fillStyle = background.color;
          tempCtx.globalAlpha = opacity;
          tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
          tempCtx.globalAlpha = 1.0;
        }
        else if (background.type === 'gradient') {
          const gradientType = background.gradientType || 'linear';
          const color1 = background.gradientColor2 || background.gradientStart || '#000000';
          const color2 = background.gradientColor1 || background.gradientEnd || '#ffffff';
          const direction = background.gradientDirection || 'to bottom';

          console.log('Drawing gradient background:', {
            type: gradientType,
            direction,
            color1,
            color2,
            opacity
          });

          try {
            if (gradientType === 'radial') {
              // Radial gradient
              const gradient = tempCtx.createRadialGradient(
                tempCanvas.width / 2, // Center X
                tempCanvas.height / 2, // Center Y
                0, // Start radius
                tempCanvas.width / 2, // End X
                tempCanvas.height / 2, // End Y
                Math.max(tempCanvas.width, tempCanvas.height) // End radius
              );
              gradient.addColorStop(0, color2);
              gradient.addColorStop(1, color1);

              tempCtx.fillStyle = gradient;
            } else {
              // Linear gradient
              let x0 = 0, y0 = 0, x1 = 0, y1 = 0;

              // Set gradient direction based on the direction string
              // Note: The y-coordinates are inverted because canvas origin (0,0) is top-left
              switch (direction) {
                case 'to right':
                  x0 = 0; y0 = 0;
                  x1 = tempCanvas.width; y1 = 0;
                  break;
                case 'to left':
                  x0 = tempCanvas.width; y0 = 0;
                  x1 = 0; y1 = 0;
                  break;
                case 'to bottom':
                  // Top to Bottom
                  x0 = 0; y0 = 0;
                  x1 = 0; y1 = tempCanvas.height;
                  break;
                case 'to top':
                  // Bottom to Top
                  x0 = 0; y0 = tempCanvas.height;
                  x1 = 0; y1 = 0;
                  break;
                case '135deg':
                  x0 = 0; y0 = 0;
                  x1 = tempCanvas.width; y1 = tempCanvas.height;
                  break;
                default:
                  // Default to top to bottom
                  x0 = 0; y0 = 0;
                  x1 = 0; y1 = tempCanvas.height;
              }

              const gradient = tempCtx.createLinearGradient(x0, y0, x1, y1);
              // Swap the color stops to match the preview
              gradient.addColorStop(0, color2);
              gradient.addColorStop(1, color1);

              tempCtx.fillStyle = gradient;
            }

            tempCtx.globalAlpha = opacity;
            tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
            tempCtx.globalAlpha = 1.0;
            console.log('Gradient background drawn successfully');
          } catch (error) {
            console.error('Error drawing gradient background:', error);
            // Fallback to solid color
            tempCtx.fillStyle = '#ff0000';
            tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
          }
        }
        else if (background.type === 'image' && background.imageUrl) {
          console.log('Exporting with background image:', background);
          try {
            // Draw base color if enabled (JPEG always needs a solid base because it lacks alpha)
            if (background.imageWhiteBase !== false) {
              tempCtx.fillStyle = background.imageBaseColor || '#ffffff';
              tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
            } else if (exportOptions.format === 'jpeg') {
              tempCtx.fillStyle = '#ffffff';
              tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
            }

            // Load and draw the background image
            console.log('Loading background image from URL:', background.imageUrl);
            const proxiedBgUrl = getProxiedImageUrl(background.imageUrl!);
            let fallbackObjectUrl: string | null = null;
            try {
            await new Promise<void>((resolve, reject) => {
              const img = new Image();
              if (!isInlineOrBlobUrl(proxiedBgUrl)) {
                img.crossOrigin = 'anonymous';
              }

              img.onload = () => {
                console.log('Background image loaded successfully');
                const fit = background.imageFit || 'cover';
                let dx = 0, dy = 0, dWidth = tempCanvas.width, dHeight = tempCanvas.height;
                const canvasAspect = tempCanvas.width / tempCanvas.height;
                const imgAspect = img.width / img.height;

                if (fit === 'fill') {
                  // Use full canvas dimensions
                }
                else if (fit === 'contain') {
                  if (imgAspect > canvasAspect) {
                    dWidth = tempCanvas.width;
                    dHeight = dWidth / imgAspect;
                    dy = (tempCanvas.height - dHeight) / 2;
                  } else {
                    dHeight = tempCanvas.height;
                    dWidth = dHeight * imgAspect;
                    dx = (tempCanvas.width - dWidth) / 2;
                  }
                }
                else if (fit === 'cover') {
                  if (imgAspect > canvasAspect) {
                    dHeight = tempCanvas.height;
                    dWidth = dHeight * imgAspect;
                    dx = (tempCanvas.width - dWidth) / 2;
                  } else {
                    dWidth = tempCanvas.width;
                    dHeight = dWidth / imgAspect;
                    dy = (tempCanvas.height - dHeight) / 2;
                  }
                }

                console.log('Drawing image with dimensions:', { dx, dy, dWidth, dHeight, imgWidth: img.width, imgHeight: img.height });

                // Apply blur if specified
                if (background.blur) {
                  tempCtx.filter = `blur(${background.blur}px)`;
                }

                tempCtx.globalAlpha = opacity;
                tempCtx.drawImage(img, dx, dy, dWidth, dHeight);
                tempCtx.globalAlpha = 1.0;

                // Reset filter
                tempCtx.filter = 'none';

                console.log('Background image drawn successfully');
                resolve();
              };

              let retriedFallback = false;
              img.onerror = (error) => {
                if (!retriedFallback && !isInlineOrBlobUrl(background.imageUrl!)) {
                  retriedFallback = true;
                  void fetchCorsSafeBlob(background.imageUrl!).then((blob) => {
                    if (!blob) {
                      console.error('Error loading background image:', error);
                      reject(error);
                      return;
                    }
                    fallbackObjectUrl = URL.createObjectURL(blob);
                    img.removeAttribute('crossorigin');
                    img.src = fallbackObjectUrl;
                  }).catch((fetchErr) => {
                    console.error('Error loading background image:', fetchErr);
                    reject(fetchErr);
                  });
                  return;
                }
                console.error('Error loading background image:', error);
                reject(error);
              };

              img.src = proxiedBgUrl;
            });
            } finally {
              if (fallbackObjectUrl) {
                URL.revokeObjectURL(fallbackObjectUrl);
              }
            }
          } catch (error) {
            console.error('Error processing background image:', error);
            // Fallback to solid color if image fails to load
            console.log('Falling back to solid color background due to error');
            tempCtx.fillStyle = '#ff0000'; // Using red to make it obvious if fallback is used
            tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
          }
        }

        // Helper to composite a single decoration SVG layer (with image CORS inlining + foreignObject text) onto tempCtx
        const compositeDecorationSvg = async (decorationSvg: SVGSVGElement) => {
          // Clone the SVG to avoid modifying the live DOM
          const svgClone = decorationSvg.cloneNode(true) as SVGSVGElement;

          // Remove UI-only elements: selection handles, toolbars, drawing previews, 
          // grid, cursor tracker, marquee, and the anti-pixelation text anchor
          const uiSelectors = [
            '[data-export-ignore="true"]', // Toolbars
            '[data-selection]',        // Selection handles
            '[data-drawing-preview]',  // Drawing preview
            'line[stroke-dasharray]',  // Grid lines (dashed)
            '[data-cursor]',           // Cursor tracker
            '[data-marquee]',          // Marquee selection
          ];
          uiSelectors.forEach(selector => {
            svgClone.querySelectorAll(selector).forEach(el => el.remove());
          });

          // Remove the anti-pixelation text anchor (fontSize="1")
          svgClone.querySelectorAll('text[aria-hidden="true"]').forEach(el => el.remove());

          // Set explicit dimensions on the SVG for rendering
          svgClone.setAttribute('width', String(canvas.width));
          svgClone.setAttribute('height', String(canvas.height));
          svgClone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

          // Inline any computed styles needed for rendering
          // (SVG serialization doesn't carry CSS classes)
          const allElements = svgClone.querySelectorAll('*');
          allElements.forEach((el) => {
            // Ensure fill/stroke attributes are present since CSS won't carry over
            const htmlEl = el as HTMLElement;
            if (htmlEl.style) {
              const computed = getComputedStyle(el);
              // Only set if not already explicitly set
              if (!el.getAttribute('fill') && computed.fill) {
                el.setAttribute('fill', computed.fill);
              }
              if (!el.getAttribute('stroke') && computed.stroke && computed.stroke !== 'none') {
                el.setAttribute('stroke', computed.stroke);
              }
            }
          });



          interface TextDecoInfo {
            text: string;
            x: number; y: number;
            width: number; height: number;
            fontSize: number;
            fontFamily: string;
            fontWeight: string;
            fontStyle: string;
            textDecoration: string;
            letterSpacing?: string;
            textAlign: string;
            color: string;
            lineHeight: number;
            rotation: number;
            rotCx: number; rotCy: number;
          }

          const textDecos: TextDecoInfo[] = [];
          const svgReplacements: SVGElement[] = [];
          const liveForeignObjects = decorationSvg.querySelectorAll('foreignObject');

          liveForeignObjects.forEach((liveFo) => {
            const foX = parseFloat(liveFo.getAttribute('x') || '0');
            const foY = parseFloat(liveFo.getAttribute('y') || '0');
            const foW = parseFloat(liveFo.getAttribute('width') || '0');
            const foH = parseFloat(liveFo.getAttribute('height') || '0');

            const liveDiv = liveFo.querySelector('div');
            const liveSvg = liveDiv?.querySelector('svg') || liveFo.querySelector('svg');

            if (liveSvg) {
              const parentG = liveFo.closest('g');
              const parentTransform = parentG?.getAttribute('transform') || null;

              const nestedSvg = liveSvg.cloneNode(true) as SVGSVGElement;
              nestedSvg.setAttribute('x', String(foX));
              nestedSvg.setAttribute('y', String(foY));
              if (!nestedSvg.getAttribute('viewBox')) {
                const origW = nestedSvg.getAttribute('width') || String(foW);
                const origH = nestedSvg.getAttribute('height') || String(foH);
                nestedSvg.setAttribute('viewBox', `0 0 ${parseFloat(origW)} ${parseFloat(origH)}`);
              }
              nestedSvg.setAttribute('width', String(foW));
              nestedSvg.setAttribute('height', String(foH));
              nestedSvg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

              if (parentTransform) {
                const gWrap = document.createElementNS('http://www.w3.org/2000/svg', 'g');
                gWrap.setAttribute('transform', parentTransform);
                gWrap.appendChild(nestedSvg);
                svgReplacements.push(gWrap);
              } else {
                svgReplacements.push(nestedSvg);
              }
            } else if (liveDiv) {
              const textContent = (liveDiv as HTMLElement).innerText || liveDiv.textContent || '';
              if (textContent.trim()) {
                const computed = window.getComputedStyle(liveDiv);
                const fSize = parseFloat(computed.fontSize) || 14;
                const lhRaw = computed.lineHeight;
                const lh = lhRaw === 'normal' ? fSize * 1.4 : parseFloat(lhRaw);

                let rotation = 0, rotCx = 0, rotCy = 0;
                const parentG = liveFo.closest('g');
                const tAttr = parentG?.getAttribute('transform');
                if (tAttr) {
                  const m = tAttr.match(/rotate\(([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\)/);
                  if (m) { rotation = parseFloat(m[1]); rotCx = parseFloat(m[2]); rotCy = parseFloat(m[3]); }
                }

                textDecos.push({
                  text: textContent,
                  x: foX, y: foY, width: foW, height: foH,
                  fontSize: fSize,
                  fontFamily: computed.fontFamily || 'Arial, sans-serif',
                  fontWeight: computed.fontWeight || 'normal',
                  fontStyle: computed.fontStyle || 'normal',
                  textDecoration: computed.textDecorationLine || 'none',
                  letterSpacing: computed.letterSpacing && computed.letterSpacing !== 'normal' ? computed.letterSpacing : '0px',
                  textAlign: computed.textAlign || 'left',
                  color: computed.color || '#000000',
                  lineHeight: lh,
                  rotation, rotCx, rotCy,
                });
              }
            }
          });

          svgClone.querySelectorAll('foreignObject').forEach(fo => fo.remove());
          svgReplacements.forEach(el => svgClone.appendChild(el));

          // Convert all external/blob <image> & <feImage> hrefs to inline data URIs AFTER
          // appending foreignObject SVG replacements so nested SVGs cannot taint tempCanvas.
          const imageElements = svgClone.querySelectorAll('image, feImage');
          await Promise.all(Array.from(imageElements).map(async (imgEl) => {
            const href = imgEl.getAttribute('href') || imgEl.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
            if (href && !href.startsWith('data:') && !href.startsWith('#')) {
              const dataUri = await fetchCorsSafeDataUri(href);
              if (dataUri) {
                imgEl.setAttribute('href', dataUri);
                imgEl.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
              } else {
                console.warn('Failed to inline image for export, removing element:', href);
                imgEl.remove();
              }
            }
          }));

          const svgData = new XMLSerializer().serializeToString(svgClone);
          const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
          const svgUrl = URL.createObjectURL(svgBlob);

          await new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              tempCtx.drawImage(img, 0, 0, tempCanvas.width, tempCanvas.height);
              URL.revokeObjectURL(svgUrl);
              resolve();
            };
            img.onerror = () => {
              console.warn('Failed to render decoration SVG overlay for export');
              URL.revokeObjectURL(svgUrl);
              resolve();
            };
            img.src = svgUrl;
          });

          if (textDecos.length > 0) {
            const vb = decorationSvg.getAttribute('viewBox');
            let sx = 1, sy = 1;
            if (vb) {
              const parts = vb.split(/[\s,]+/).map(Number);
              if (parts.length === 4 && parts[2] && parts[3]) {
                sx = tempCanvas.width / parts[2];
                sy = tempCanvas.height / parts[3];
              }
            }

            const wrapTextLines = (
              ctx: CanvasRenderingContext2D,
              text: string,
              maxWidth: number
            ): string[] => {
              const result: string[] = [];
              const paragraphs = text.split('\n');

              for (const para of paragraphs) {
                if (!para) { result.push(''); continue; }
                if (ctx.measureText(para).width <= maxWidth) {
                  result.push(para);
                  continue;
                }

                const words = para.split(' ');
                let currentLine = '';

                for (let w = 0; w < words.length; w++) {
                  const word = words[w];
                  const candidate = currentLine ? `${currentLine} ${word}` : word;
                  if (ctx.measureText(candidate).width <= maxWidth) {
                    currentLine = candidate;
                    continue;
                  }

                  if (currentLine) {
                    result.push(currentLine);
                    currentLine = '';
                  }

                  // Single word fits on a fresh line
                  if (ctx.measureText(word).width <= maxWidth) {
                    currentLine = word;
                    continue;
                  }

                  // Word itself exceeds maxWidth: split word slice with binary search
                  let remainingWord = word;
                  while (remainingWord.length > 0) {
                    if (ctx.measureText(remainingWord).width <= maxWidth) {
                      currentLine = remainingWord;
                      break;
                    }
                    let lo = 1;
                    let hi = remainingWord.length;
                    while (lo < hi) {
                      const mid = (lo + hi + 1) >> 1;
                      if (ctx.measureText(remainingWord.slice(0, mid)).width <= maxWidth) {
                        lo = mid;
                      } else {
                        hi = mid - 1;
                      }
                    }
                    result.push(remainingWord.slice(0, lo));
                    remainingWord = remainingWord.slice(lo);
                  }
                }

                if (currentLine) {
                  result.push(currentLine);
                }
              }

              return result;
            };

            textDecos.forEach(td => {
              tempCtx.save();

              if (td.rotation) {
                const cx = td.rotCx * sx;
                const cy = td.rotCy * sy;
                tempCtx.translate(cx, cy);
                tempCtx.rotate((td.rotation * Math.PI) / 180);
                tempCtx.translate(-cx, -cy);
              }

              const scale = sx;
              const px = td.x * sx;
              const py = td.y * sy;
              const maxW = td.width * sx;
              const fSize = td.fontSize * scale;
              const lh = td.lineHeight * scale;

              tempCtx.font = `${td.fontStyle} ${td.fontWeight} ${fSize}px ${td.fontFamily}`;
              if (td.letterSpacing && td.letterSpacing !== '0px' && 'letterSpacing' in tempCtx) {
                const lsNum = parseFloat(td.letterSpacing);
                if (!isNaN(lsNum)) (tempCtx as any).letterSpacing = `${lsNum * scale}px`;
              }
              tempCtx.fillStyle = td.color;
              tempCtx.textBaseline = 'top';
              tempCtx.textAlign = 'left';

              tempCtx.beginPath();
              tempCtx.rect(px, py, maxW, td.height * sy);
              tempCtx.clip();

              const lines = wrapTextLines(tempCtx, td.text, maxW);

              const halfLeading = (lh - fSize) / 2;
              let currentY = py + halfLeading;
              const hasUnderline = td.textDecoration.includes('underline');
              const hasStrikethrough = td.textDecoration.includes('line-through');

              for (const line of lines) {
                if (!line && line !== '') continue;

                let drawX = px;
                if (td.textAlign === 'center') {
                  const lineW = tempCtx.measureText(line).width;
                  drawX = px + (maxW - lineW) / 2;
                } else if (td.textAlign === 'right') {
                  const lineW = tempCtx.measureText(line).width;
                  drawX = px + maxW - lineW;
                }

                if (line) {
                  tempCtx.fillText(line, drawX, currentY);

                  if (hasUnderline) {
                    const lineW = tempCtx.measureText(line).width;
                    const underlineY = currentY + fSize * 1.05;
                    tempCtx.save();
                    tempCtx.strokeStyle = td.color;
                    tempCtx.lineWidth = Math.max(1, fSize / 16);
                    tempCtx.beginPath();
                    tempCtx.moveTo(drawX, underlineY);
                    tempCtx.lineTo(drawX + lineW, underlineY);
                    tempCtx.stroke();
                    tempCtx.restore();
                  }

                  if (hasStrikethrough) {
                    const lineW = tempCtx.measureText(line).width;
                    const strikeY = currentY + fSize * 0.55;
                    tempCtx.save();
                    tempCtx.strokeStyle = td.color;
                    tempCtx.lineWidth = Math.max(1, fSize / 16);
                    tempCtx.beginPath();
                    tempCtx.moveTo(drawX, strikeY);
                    tempCtx.lineTo(drawX + lineW, strikeY);
                    tempCtx.stroke();
                    tempCtx.restore();
                  }
                }

                currentY += lh;
              }

              tempCtx.restore();
            });
          }
        };

        // Locate layered decoration SVGs in nearest ancestor
        const layerSvgs: Record<'behind-chart' | 'behind-labels' | 'behind-title' | 'front', SVGSVGElement | null> = {
          'behind-chart': null,
          'behind-labels': null,
          'behind-title': null,
          'front': null,
        };
        try {
          let ancestor: HTMLElement | null = canvas.parentElement;
          let foundLayered = false;
          for (let i = 0; i < 6 && ancestor && !foundLayered; i++) {
            const layered = ancestor.querySelectorAll('svg[data-deco-layer]');
            if (layered.length > 0) {
              layered.forEach((el) => {
                const layerName = el.getAttribute('data-deco-layer') as keyof typeof layerSvgs | null;
                if (layerName && layerName in layerSvgs) {
                  layerSvgs[layerName] = el as SVGSVGElement;
                }
              });
              foundLayered = true;
              break;
            }
            ancestor = ancestor.parentElement;
          }
          if (!foundLayered) {
            let fallbackAncestor: HTMLElement | null = canvas.parentElement;
            for (let i = 0; i < 6 && fallbackAncestor && !layerSvgs.front; i++) {
              layerSvgs.front = fallbackAncestor.querySelector('svg[viewBox]') as SVGSVGElement | null;
              fallbackAncestor = fallbackAncestor.parentElement;
            }
          }
        } catch (lookupErr) {
          console.warn('Could not locate decoration SVG layers:', lookupErr);
        }

        // Composite in exact visual order:
        // 1. behind-chart SVG -> 2. base chart canvas -> 3. behind-labels SVG -> 4. label overlay canvas
        // -> 5. behind-title SVG -> 6. title overlay canvas -> 7. front SVG
        try {
          if (layerSvgs['behind-chart']) {
            await compositeDecorationSvg(layerSvgs['behind-chart']);
          }
        } catch (decorationError) {
          console.warn('Could not composite behind-chart decorations:', decorationError);
        }

        // Draw the base chart on top of the background and behind-chart graphics
        tempCtx.drawImage(canvas, 0, 0);

        try {
          if (layerSvgs['behind-labels']) {
            await compositeDecorationSvg(layerSvgs['behind-labels']);
          }
        } catch (decorationError) {
          console.warn('Could not composite behind-labels decorations:', decorationError);
        }

        const labelOverlayCanvas = (chart as any).$labelOverlayCanvas as HTMLCanvasElement | null | undefined;
        if (labelOverlayCanvas && labelOverlayCanvas.width > 0 && labelOverlayCanvas.height > 0) {
          tempCtx.drawImage(labelOverlayCanvas, 0, 0, tempCanvas.width, tempCanvas.height);
        }

        try {
          if (layerSvgs['behind-title']) {
            await compositeDecorationSvg(layerSvgs['behind-title']);
          }
        } catch (decorationError) {
          console.warn('Could not composite behind-title decorations:', decorationError);
        }

        const titleOverlayCanvas = (chart as any).$titleOverlayCanvas as HTMLCanvasElement | null | undefined;
        if (titleOverlayCanvas && titleOverlayCanvas.width > 0 && titleOverlayCanvas.height > 0) {
          tempCtx.drawImage(titleOverlayCanvas, 0, 0, tempCanvas.width, tempCanvas.height);
        }

        try {
          if (layerSvgs['front']) {
            await compositeDecorationSvg(layerSvgs['front']);
          }
        } catch (decorationError) {
          console.warn('Could not composite front decorations:', decorationError);
        }

        // Create download link
        const isJpeg = exportOptions.format === 'jpeg';
        const mimeType = isJpeg ? 'image/jpeg' : 'image/png';
        const fileExt = isJpeg ? 'jpeg' : 'png';
        const url = tempCanvas.toDataURL(mimeType, exportOptions.quality);
        const link = document.createElement('a');
        const qualityTag = exportScale === 4 ? '4x-uhd' : exportScale === 3 ? '3x' : exportScale === 2 ? '2x' : '1x-normal';
        link.download = exportOptions.fileName || `${exportOptions.fileNamePrefix}-${qualityTag}-${Date.now()}.${fileExt}`;
        link.href = url;

        // Trigger download
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } catch (error) {
        console.error('Error exporting chart:', error);
      } finally {
        // Restore original chart DPR and dimensions unconditionally after export attempt
        if (shouldAdjustDpr) {
          chart.options.devicePixelRatio = origDpr;
          chart.resize(origWidth, origHeight);
          chart.update('none');
          if (origStyleWidth) {
            canvas.style.width = origStyleWidth;
          } else {
            canvas.style.removeProperty('width');
          }
          if (origStyleHeight) {
            canvas.style.height = origStyleHeight;
          } else {
            canvas.style.removeProperty('height');
          }
        }
      }
    };
  },

  /**
   * Clean up when the chart is destroyed
   */
  destroy(chart: Chart) {
    // Clean up any added properties
    if ('exportToImage' in chart) {
      delete (chart as any).exportToImage;
    }
  }
};

// Extend Chart type to include our new method
declare module 'chart.js' {
  interface Chart {
    exportToImage?: (options?: Partial<ExportPluginOptions>) => void;
  }
}

export default exportPlugin;
