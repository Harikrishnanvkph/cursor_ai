import { Plugin } from 'chart.js';
import { getProxiedImageUrl } from '../utils/image-proxy-utils';
import { fetchCorsSafeDataUri, isInlineOrBlobUrl } from '../utils/cors-image-loader';

// Cache to prevent reloading images continuously during chart re-renders
const imageCache = new Map<string, HTMLImageElement>();

export const watermarkPlugin: Plugin = {
  id: 'watermark',
  afterDraw(chart: any, args: any, options: any) {
    if (!options) return;

    const { ctx, width, height, chartArea } = chart;
    const { position, opacity, size, color, imageUrl, style, spacingX, spacingY, angle } = options;
    const text = options.text || '';
    const spX = typeof spacingX === 'number' ? spacingX : 50;
    const spY = typeof spacingY === 'number' ? spacingY : 50;
    const rotAngle = typeof angle === 'number' ? angle : -30; // Default angle is -30 degrees
    const rotRadians = (rotAngle * Math.PI) / 180;

    // We need either text or an image URL to draw something
    if (!text && !imageUrl) return;

    ctx.save();
    
    // Default opacity is 30% if not specified or invalid
    ctx.globalAlpha = typeof opacity === 'number' ? opacity / 100 : 0.3;

    if (imageUrl) {
      let img = imageCache.get(imageUrl);
      if (!img) {
        const proxiedUrl = getProxiedImageUrl(imageUrl);
        img = new Image();
        if (!isInlineOrBlobUrl(proxiedUrl)) {
          img.crossOrigin = 'anonymous';
        }
        const safeRedraw = () => {
          if (!(chart as any).isDestroyed && chart.ctx && chart.canvas) {
            chart.draw();
          }
        };
        img.onload = () => {
          imageCache.set(imageUrl, img as HTMLImageElement);
          // Trigger a re-draw once the image is loaded
          safeRedraw();
        };
        img.onerror = () => {
          if (isInlineOrBlobUrl(imageUrl)) {
            console.warn(`[WatermarkPlugin] Failed to load image: ${imageUrl}`);
            return;
          }
          void fetchCorsSafeDataUri(imageUrl).then((dataUri) => {
            if (!dataUri) {
              console.warn(`[WatermarkPlugin] Failed CORS-safe image load: ${imageUrl}`);
              return;
            }
            const safeImg = new Image();
            safeImg.onload = () => {
              imageCache.set(imageUrl, safeImg);
              safeRedraw();
            };
            safeImg.onerror = () => {
              console.warn(`[WatermarkPlugin] Failed to decode fallback watermark image: ${imageUrl}`);
            };
            safeImg.src = dataUri;
          });
        };
        img.src = proxiedUrl;
        imageCache.set(imageUrl, img);
        ctx.restore();
        return; // Don't draw yet
      }

      // Ensure the image has actually loaded and has dimensions
      if (img.complete && img.naturalWidth > 0) {
        // Calculate size maintaining aspect ratio
        const imgWidth = size ? size * (img.naturalWidth / img.naturalHeight) : img.naturalWidth;
        const imgHeight = size || img.naturalHeight;

        if (style === 'tiled') {
          // Draw tiled pattern across the canvas
          ctx.translate(width / 2, height / 2);
          ctx.rotate(rotRadians);
          ctx.translate(-width, -height);

          const stepX = Math.max(10, imgWidth + spX);
          const stepY = Math.max(10, imgHeight + spY);
          for (let x = -width; x < width * 3; x += stepX) {
            for (let y = -height; y < height * 3; y += stepY) {
              ctx.drawImage(img, x, y, imgWidth, imgHeight);
            }
          }
        } else {
          // Draw single image at specified position
          let x = 0, y = 0;
          const padding = 10;
          switch (position) {
            case 'top-left':
              x = padding;
              y = padding;
              break;
            case 'top-right':
              x = width - imgWidth - padding;
              y = padding;
              break;
            case 'bottom-left':
              x = padding;
              y = height - imgHeight - padding;
              break;
            case 'center':
              x = (width - imgWidth) / 2;
              y = (height - imgHeight) / 2;
              break;
            case 'bottom-right':
            default:
              x = width - imgWidth - padding;
              y = height - imgHeight - padding;
              break;
          }
          ctx.translate(x + imgWidth / 2, y + imgHeight / 2);
          ctx.rotate(rotRadians);
          ctx.drawImage(img, -imgWidth / 2, -imgHeight / 2, imgWidth, imgHeight);
        }
      }
    } else if (text) {
      const fontSize = size || 24;
      ctx.fillStyle = color || '#cccccc';
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textBaseline = 'middle';

      if (style === 'tiled') {
        const textWidth = ctx.measureText(text).width;
        // Move origin to center, rotate, and draw a grid of text
        ctx.translate(width / 2, height / 2);
        ctx.rotate(rotRadians); 
        ctx.translate(-width, -height);
        
        const stepX = Math.max(10, textWidth + spX);
        const stepY = Math.max(10, fontSize + spY);
        for (let x = -width; x < width * 3; x += stepX) {
          for (let y = -height; y < height * 3; y += stepY) {
            ctx.fillText(text, x, y);
          }
        }
      } else {
        const padding = 20;
        let x = 0, y = 0;
        switch (position) {
          case 'top-left':
            x = padding;
            y = padding + fontSize / 2;
            ctx.textAlign = 'left';
            break;
          case 'top-right':
            x = width - padding;
            y = padding + fontSize / 2;
            ctx.textAlign = 'right';
            break;
          case 'bottom-left':
            x = padding;
            y = height - padding - fontSize / 2;
            ctx.textAlign = 'left';
            break;
          case 'center':
            x = width / 2;
            y = height / 2;
            ctx.textAlign = 'center';
            break;
          case 'bottom-right':
          default:
            x = width - padding;
            y = height - padding - fontSize / 2;
            ctx.textAlign = 'right';
            break;
        }
        ctx.translate(x, y);
        ctx.rotate(rotRadians);
        ctx.fillText(text, 0, 0);
      }
    }

    ctx.restore();
  }
};
