import { getProxiedImageUrl, requiresProxy } from "./image-proxy-utils";
import { findFontByInput } from "@/lib/typography-registry";

/**
 * Fetches an image URL and converts it to a Base64 Data URI.
 * This is essential for HTML exports so that images are bundled within the standalone file
 * and don't rely on external requests (which might fail due to CORS or be blocked).
 */
export async function fetchImageAsBase64(url: string): Promise<string> {
    if (!url) return '';
    if (url.startsWith('data:image/')) return url; // Already base64

    try {
        // If it's a restricted URL, we must fetch from our proxy rather than directly
        const fetchUrl = requiresProxy(url) ? getProxiedImageUrl(url) : url;

        // Fetch the image as a blob
        const response = await fetch(fetchUrl);
        if (!response.ok) {
            console.warn(`[Base64Convert] Failed to fetch image ${fetchUrl}: ${response.status}`);
            return url; // Fallback to original URL
        }

        const blob = await response.blob();

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                if (typeof reader.result === 'string') {
                    resolve(reader.result);
                } else {
                    resolve(url); // Fallback
                }
            };
            reader.onerror = () => {
                console.warn(`[Base64Convert] FileReader failed for ${fetchUrl}`);
                resolve(url); // Fallback
            };
            reader.readAsDataURL(blob);
        });
    } catch (error) {
        console.warn(`[Base64Convert] Exception fetching image ${url}:`, error);
        return url; // Fallback to original URL if fetching fails (e.g., CORS block on a direct non-proxied image)
    }
}

/**
 * Scans a chart dataset and configuration object to find all image URLs 
 * (pointImages) and replaces them with Base64 Data URIs.
 * Returns cloned objects to avoid mutating the live chart state.
 */
export async function embedImagesAsBase64(
    chartData: any,
    chartConfig: any,
    updateStatusCallback?: (status: string) => void
): Promise<{ chartData: any, chartConfig: any }> {
    // Deep clone to avoid mutating the original state
    const newChartData = JSON.parse(JSON.stringify(chartData));
    const newChartConfig = JSON.parse(JSON.stringify(chartConfig));

    // Deduplicate image fetches across pointImages, background image, and watermark
    const cache = new Map<string, Promise<string>>();
    const fetchDeduped = (url: string): Promise<string> => {
        let p = cache.get(url);
        if (!p) {
            p = fetchImageAsBase64(url);
            cache.set(url, p);
        }
        return p;
    };

    const tasks: Promise<void>[] = [];

    // 1. Process Dataset Point Images
    if (newChartData?.datasets && Array.isArray(newChartData.datasets)) {
        for (let dsIndex = 0; dsIndex < newChartData.datasets.length; dsIndex++) {
            const dataset = newChartData.datasets[dsIndex];
            if (dataset.pointImages && Array.isArray(dataset.pointImages)) {
                for (let i = 0; i < dataset.pointImages.length; i++) {
                    const url = dataset.pointImages[i];
                    if (url && typeof url === 'string' && !url.startsWith('data:image/')) {
                        tasks.push(
                            fetchDeduped(url).then((resolved) => {
                                dataset.pointImages[i] = resolved;
                            })
                        );
                    }
                }
            }
        }
    }

    // 3. Process Generic Background Image (if any standard chart plugin uses it)
    const bgUrl = newChartConfig?.plugins?.customCanvasBackgroundColor?.image;
    if (bgUrl && typeof bgUrl === 'string' && !bgUrl.startsWith('data:image/')) {
        tasks.push(
            fetchDeduped(bgUrl).then((resolved) => {
                newChartConfig.plugins.customCanvasBackgroundColor.image = resolved;
            })
        );
    }

    // 4. Process Watermark Image
    const wmUrl = newChartConfig?.watermark?.imageUrl;
    if (wmUrl && typeof wmUrl === 'string' && !wmUrl.startsWith('data:image/')) {
        tasks.push(
            fetchDeduped(wmUrl).then((resolved) => {
                newChartConfig.watermark.imageUrl = resolved;
            })
        );
    }

    if (tasks.length > 0) {
        updateStatusCallback?.(`Embedding ${cache.size} unique image(s)...`);
        await Promise.all(tasks);
    }

    updateStatusCallback?.('Finished embedding images.');
    return { chartData: newChartData, chartConfig: newChartConfig };
}

/**
 * Scans an HTML string for <img> tags and converts their src attributes to Base64 Data URIs.
 */
export async function embedImagesInHtmlString(htmlString: string): Promise<string> {
    if (!htmlString) return htmlString;

    const imgTagRegex = /(<img\b[^>]*\bsrc=)(["'])([^"']+)\2/gi;
    const uniqueUrls = new Set<string>();
    let match;

    while ((match = imgTagRegex.exec(htmlString)) !== null) {
        const url = match[3];
        if (url && typeof url === 'string' && !url.startsWith('data:image/')) {
            uniqueUrls.add(url);
        }
    }

    if (uniqueUrls.size === 0) return htmlString;

    const urlMap = new Map<string, string>();
    await Promise.all(
        Array.from(uniqueUrls).map(async (url) => {
            const base64 = await fetchImageAsBase64(url);
            if (base64 && base64 !== url) {
                urlMap.set(url, base64);
            }
        })
    );

    if (urlMap.size === 0) return htmlString;

    return htmlString.replace(
        /(<img\b[^>]*\bsrc=)(["'])([^"']+)\2/gi,
        (full, prefix, quote, url) => {
            const resolved = urlMap.get(url);
            return resolved ? `${prefix}${quote}${resolved}${quote}` : full;
        }
    );
}

const SYSTEM_FONTS = new Set([
    'arial', 'helvetica', 'sans-serif', 'serif', 'monospace', 'cursive', 'fantasy',
    'system-ui', '-apple-system', 'blinkmacsystemfont', 'segoe ui',
    'times new roman', 'georgia', 'courier new', 'trebuchet ms', 'verdana', 'tahoma'
]);

/**
 * Scans HTML string to extract font families declared in inline styles.
 */
export function extractFontFamiliesFromHtml(html: string): string[] {
    if (!html) return [];
    const fonts: string[] = [];
    const regex = /font-family:\s*([^;"]+)/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
        if (match[1]) {
            fonts.push(match[1].trim());
        }
    }
    return fonts;
}

/**
 * Generates Google Fonts stylesheet links for any custom fonts used in templates or text areas.
 */
export function generateGoogleFontLinks(fontFamilies: (string | undefined)[]): string {
    const fontsToLoad = new Map<string, number[]>();

    for (const family of fontFamilies) {
        if (!family) continue;
        const registryFont = findFontByInput(family);
        if (registryFont) {
            if (registryFont.isGoogleFont && registryFont.googleFontName) {
                const weights = registryFont.weights || [400, 500, 600, 700];
                fontsToLoad.set(registryFont.googleFontName, weights);
            }
        } else {
            // Fallback for custom or unlisted font
            const primaryFont = family.split(',')[0].replace(/['"]/g, '').trim();
            if (primaryFont && !SYSTEM_FONTS.has(primaryFont.toLowerCase())) {
                fontsToLoad.set(primaryFont, [400, 700]);
            }
        }
    }

    if (fontsToLoad.size === 0) return '';

    const fontQuery = Array.from(fontsToLoad.entries())
        .map(([fontName, weights]) => {
            const encoded = encodeURIComponent(fontName).replace(/%20/g, '+');
            const weightsStr = weights.join(';');
            return `family=${encoded}:wght@${weightsStr}`;
        })
        .join('&');

    return `<link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?${fontQuery}&display=swap" rel="stylesheet">`;
}

