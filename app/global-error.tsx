"use client"

import { useEffect, useState, useMemo } from "react"

const SUPPORT_EMAIL = "support@aichartor.com"

interface GlobalErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

function isChunkLoadError(error: Error): boolean {
  return !!(
    error.name === "ChunkLoadError" ||
    error.message?.includes("ChunkLoadError") ||
    error.message?.includes("Loading chunk") ||
    error.message?.includes("Failed to fetch dynamically imported module") ||
    error.stack?.includes("__webpack_require__")
  )
}

/**
 * Root-level Error Boundary fallback. Uses self-contained inline styles so it
 * stays visually aligned with AIChartor's Slate + Indigo studio palette even if
 * global stylesheets fail to load.
 */
export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const [isAutoRefreshing, setIsAutoRefreshing] = useState(false)
  const [copiedEmail, setCopiedEmail] = useState(false)
  const [pageUrl, setPageUrl] = useState("")
  const isChunkError = isChunkLoadError(error)

  useEffect(() => {
    if (typeof window !== "undefined") {
      setPageUrl(window.location.href)
    }
    console.error("Global application error:", error)

    if (isChunkError) {
      const lastRefreshKey = "chunk_error_last_refresh"
      const lastRefresh = sessionStorage.getItem(lastRefreshKey)
      const now = Date.now()

      if (!lastRefresh || now - parseInt(lastRefresh, 10) > 10000) {
        setIsAutoRefreshing(true)
        sessionStorage.setItem(lastRefreshKey, now.toString())
        setTimeout(() => {
          window.location.reload()
        }, 1500)
      }
    }
  }, [error, isChunkError])

  const mailtoHref = useMemo(() => {
    const subject = `Bug Report: Critical Application Error (${error.name || "Error"})`
    const body = [
      "Hi AIChartor Support Team,",
      "",
      "I encountered a critical error while using AIChartor:",
      `Page URL: ${pageUrl || "(unknown)"}`,
      `Error: ${error.name || "Error"}: ${error.message || "(no message)"}`,
      error.digest ? `Error ID: ${error.digest}` : null,
      "",
      "Steps before this happened:",
      "- ",
    ]
      .filter((line): line is string => line !== null)
      .join("\n")

    return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`
  }, [pageUrl, error.name, error.message, error.digest])

  const handleCopyEmail = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return
    void navigator.clipboard.writeText(SUPPORT_EMAIL)
    setCopiedEmail(true)
    setTimeout(() => setCopiedEmail(false), 2000)
  }

  if (isChunkError && isAutoRefreshing) {
    return (
      <html lang="en">
        <body
          style={{
            margin: 0,
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#ffffff",
            fontFamily:
              "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          }}
        >
          <div style={{ textAlign: "center", padding: "2rem" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                border: "3px solid #e2e8f0",
                borderTopColor: "#4f46e5",
                borderRadius: "50%",
                animation: "spin 0.9s linear infinite",
                margin: "0 auto 1rem",
              }}
            />
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
            <h2
              style={{
                fontSize: "1.125rem",
                fontWeight: 600,
                color: "#0f172a",
                margin: "0 0 0.35rem",
              }}
            >
              Updating Application...
            </h2>
            <p style={{ color: "#64748b", fontSize: "0.875rem", margin: 0 }}>
              Refreshing resources so everything loads cleanly.
            </p>
          </div>
        </body>
      </html>
    )
  }

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f8fafc",
          backgroundImage:
            "linear-gradient(rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.08) 1px, transparent 1px)",
          backgroundSize: "60px 60px",
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          color: "#0f172a",
          padding: "1.5rem",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            maxWidth: "32rem",
            width: "100%",
            backgroundColor: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: "1rem",
            boxShadow: "0 10px 30px rgba(15, 23, 42, 0.06)",
            padding: "2rem",
            boxSizing: "border-box",
          }}
        >
          <div style={{ textAlign: "center", marginBottom: "1.5rem" }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
                padding: "0.25rem 0.75rem",
                borderRadius: "9999px",
                backgroundColor: isChunkError ? "#fffbeb" : "#fff1f2",
                border: isChunkError ? "1px solid #fde68a" : "1px solid #fecdd3",
                color: isChunkError ? "#b45309" : "#be123c",
                fontSize: "0.75rem",
                fontWeight: 600,
                marginBottom: "1rem",
              }}
            >
              <span
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "50%",
                  backgroundColor: isChunkError ? "#f59e0b" : "#f43f5e",
                }}
              />
              {isChunkError ? "Update Required" : "Unexpected Error"}
            </div>

            <h1
              style={{
                fontSize: "1.5rem",
                fontWeight: 600,
                letterSpacing: "-0.02em",
                color: "#0f172a",
                margin: "0 0 0.5rem",
              }}
            >
              {isChunkError ? "A quick refresh is needed" : "Something went wrong"}
            </h1>
            <p
              style={{
                color: "#64748b",
                fontSize: "0.875rem",
                lineHeight: 1.5,
                margin: 0,
              }}
            >
              {isChunkError
                ? "A newer version of AIChartor is ready. Refreshing will reload updated application files."
                : "AIChartor encountered an unexpected error. Try reloading, or email our support team if this keeps happening."}
            </p>
          </div>

          <div
            style={{
              display: "flex",
              gap: "0.75rem",
              flexWrap: "wrap",
              justifyContent: "center",
              marginBottom: "1.25rem",
            }}
          >
            <button
              type="button"
              onClick={() => (isChunkError ? window.location.reload() : reset())}
              style={{
                padding: "0.625rem 1.25rem",
                background:
                  "linear-gradient(90deg, #2563eb 0%, #4f46e5 55%, #4338ca 100%)",
                color: "#ffffff",
                border: "none",
                borderRadius: "9999px",
                fontSize: "0.875rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {isChunkError ? "Refresh Page" : "Try Again"}
            </button>

            <button
              type="button"
              onClick={() => (window.location.href = "/")}
              style={{
                padding: "0.625rem 1.25rem",
                backgroundColor: "#ffffff",
                color: "#334155",
                border: "1px solid #e2e8f0",
                borderRadius: "9999px",
                fontSize: "0.875rem",
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              Go Home
            </button>
          </div>

          {/* Support Mail Box */}
          <div
            style={{
              backgroundColor: "#f8fafc",
              border: "1px solid #e2e8f0",
              borderRadius: "0.75rem",
              padding: "0.875rem 1rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.625rem",
            }}
          >
            <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "#0f172a" }}>
              Need help? Contact Support
            </div>
            <p
              style={{
                fontSize: "0.75rem",
                color: "#64748b",
                margin: 0,
                lineHeight: 1.45,
              }}
            >
              Write to{" "}
              <a
                href={mailtoHref}
                style={{ color: "#4f46e5", fontWeight: 600, textDecoration: "none" }}
              >
                {SUPPORT_EMAIL}
              </a>{" "}
              with what happened and we&apos;ll help resolve it promptly.
            </p>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <a
                href={mailtoHref}
                style={{
                  padding: "0.45rem 0.875rem",
                  backgroundColor: "#4f46e5",
                  color: "#ffffff",
                  borderRadius: "0.5rem",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                  textDecoration: "none",
                }}
              >
                Email Support
              </a>
              <button
                type="button"
                onClick={handleCopyEmail}
                style={{
                  padding: "0.45rem 0.75rem",
                  backgroundColor: "#ffffff",
                  color: "#334155",
                  border: "1px solid #e2e8f0",
                  borderRadius: "0.5rem",
                  fontSize: "0.75rem",
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                {copiedEmail ? "Email Copied" : "Copy Support Email"}
              </button>
            </div>
          </div>

          {(error.digest || process.env.NODE_ENV === "development") && (
            <details
              style={{
                marginTop: "1.25rem",
                paddingTop: "1rem",
                borderTop: "1px solid #f1f5f9",
              }}
            >
              <summary
                style={{
                  cursor: "pointer",
                  fontSize: "0.75rem",
                  color: "#64748b",
                  fontWeight: 500,
                }}
              >
                Technical Details{error.digest ? ` (ID: ${error.digest})` : ""}
              </summary>
              <div
                style={{
                  marginTop: "0.5rem",
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  padding: "0.75rem",
                  borderRadius: "0.5rem",
                  fontSize: "0.75rem",
                  fontFamily: "monospace",
                  overflow: "auto",
                  maxHeight: "11rem",
                }}
              >
                <div style={{ color: "#dc2626", fontWeight: 600, marginBottom: "0.25rem" }}>
                  {error.name}: {error.message}
                </div>
                {process.env.NODE_ENV === "development" && error.stack && (
                  <pre style={{ whiteSpace: "pre-wrap", color: "#475569", margin: 0 }}>
                    {error.stack}
                  </pre>
                )}
              </div>
            </details>
          )}
        </div>
      </body>
    </html>
  )
}
