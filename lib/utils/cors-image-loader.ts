import { getProxiedImageUrl } from "./image-proxy-utils"

/**
 * Returns true if the URL is an inline data URI or blob object URL that does
 * not make a network request and does not taint canvases on its own origin.
 */
export function isInlineOrBlobUrl(url: string): boolean {
  return url.startsWith("data:") || url.startsWith("blob:")
}

function isSameOriginUrl(url: string): boolean {
  if (typeof window === "undefined") return url.startsWith("/")
  try {
    return new URL(url, window.location.href).origin === window.location.origin
  } catch {
    return false
  }
}

function isUsableImageBlob(blob: Blob): boolean {
  if (!blob || blob.size === 0) return false
  if (!blob.type) return true
  const lowerType = blob.type.toLowerCase()
  return lowerType.startsWith("image/") || lowerType === "application/octet-stream"
}

/**
 * Fetches an image cleanly with CORS validation (`cache: 'reload'` to bypass
 * poisoned non-CORS browser cache entries), falling back to forced `/api/proxy/image`
 * or direct CORS upstream (`mode: 'cors'`). Never returns an opaque response.
 */
export async function fetchCorsSafeBlob(imageUrl: string): Promise<Blob | null> {
  if (!imageUrl || typeof imageUrl !== "string") return null

  if (isInlineOrBlobUrl(imageUrl)) {
    try {
      const response = await fetch(imageUrl)
      if (!response.ok) return null
      const blob = await response.blob()
      return isUsableImageBlob(blob) ? blob : null
    } catch {
      return null
    }
  }

  const proxiedUrl = getProxiedImageUrl(imageUrl)
  const candidates: string[] = [proxiedUrl]
  const forcedProxyUrl = getProxiedImageUrl(imageUrl, { forceProxy: true })
  if (forcedProxyUrl && forcedProxyUrl !== proxiedUrl) {
    candidates.push(forcedProxyUrl)
  }
  if (proxiedUrl !== imageUrl && (imageUrl.startsWith("http://") || imageUrl.startsWith("https://"))) {
    candidates.push(imageUrl)
  }

  for (const candidate of candidates) {
    try {
      const sameOrigin = isSameOriginUrl(candidate)
      const response = await fetch(candidate, {
        mode: sameOrigin ? "same-origin" : "cors",
        cache: "reload",
      })
      if (!response.ok) continue
      const blob = await response.blob()
      if (isUsableImageBlob(blob)) {
        return blob
      }
    } catch {
      // Try next candidate
    }
  }

  return null
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result)
      } else {
        reject(new Error("Failed to read image blob as data URI"))
      }
    }
    reader.onerror = () => reject(reader.error || new Error("FileReader failed"))
    reader.readAsDataURL(blob)
  })
}

/**
 * Fetches an image via CORS-safe pipeline and converts it to a `data:` URI.
 * Safe for `<svg><image>` serialization and persistent in-memory image caches.
 */
export async function fetchCorsSafeDataUri(imageUrl: string): Promise<string | null> {
  if (!imageUrl || typeof imageUrl !== "string") return null
  if (imageUrl.startsWith("data:")) return imageUrl

  const blob = await fetchCorsSafeBlob(imageUrl)
  if (!blob) return null

  try {
    return await blobToDataUri(blob)
  } catch {
    return null
  }
}
