"use client"
import React, { createContext, useContext, useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from 'react'
import { authApi, setActiveSessionRefreshPromise, type AuthUser } from '@/lib/auth-client'
import { useRouter, usePathname } from 'next/navigation'
import { toast } from 'sonner'

type SignInOptions = {
  redirectTo?: string
  adminOnly?: boolean
}

type AuthContextValue = {
  user: AuthUser | null
  loading: boolean
  sessionVerified: boolean
  /** True when protected data queries may safely fire without racing an expired JWT refresh */
  sessionReady: boolean
  signIn: (email: string, password: string, options?: SignInOptions) => Promise<boolean>
  signUp: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ wasNewUser: boolean; requiresEmailConfirmation?: boolean }>
  sendOtp: (email: string, mode: 'signin' | 'signup', fullName?: string) => Promise<boolean>
  verifyOtp: (email: string, token: string, options?: SignInOptions) => Promise<{ ok: boolean; error?: string }>
  signOut: (redirectTo?: string) => Promise<void>
  signInWithGoogle: () => void
  signInWithGitHub: () => void
  refresh: () => Promise<void>
  upgradeToPro: () => Promise<boolean>
  downgradeToFree: () => Promise<boolean>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

// Align UI hint cookie with the 30-day refresh_token lifetime
const AUTH_HINT_COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60
// Supabase access JWTs expire after 60 minutes; consider cached JWT sessions fresh for 45 minutes
const JWT_CACHE_FRESH_WINDOW_MS = 45 * 60 * 1000

const PUBLIC_SKIP_ME_PATHS = new Set([
  '/',
  '/pricing',
  '/about',
  '/docs',
  '/documentation',
  '/privacy',
  '/terms',
])

function isPublicSkipAuthPath(pathname: string | null): boolean {
  if (!pathname) return false
  return PUBLIC_SKIP_ME_PATHS.has(pathname) || pathname.startsWith('/share/')
}

const setAuthCookie = (isAuthenticated: boolean) => {
  if (typeof document !== 'undefined') {
    const secureAttr = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : ''
    if (isAuthenticated) {
      document.cookie = `is_authenticated=true; path=/; max-age=${AUTH_HINT_COOKIE_MAX_AGE_SEC}; SameSite=Lax${secureAttr}`
    } else {
      document.cookie = `is_authenticated=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${secureAttr}`
    }
  }
}

// Synchronously read the "was signed in" hint (client cookie + cached profile) so the very first
// client paint can already show the signed-in UI instead of waiting for the /auth/me round-trip.
function readCachedSession(): { user: AuthUser; isFresh: boolean } | null {
  try {
    const hasCookie = document.cookie.includes('is_authenticated=true')
    const cachedUser = localStorage.getItem('cached_auth_user')
    if (hasCookie && cachedUser) {
      const parsed = JSON.parse(cachedUser) as AuthUser
      // OAuth opaque sessions last 15 days without 1h JWT rotation; Supabase JWTs expire after 1h.
      const isOAuth = parsed.provider === 'google' || parsed.provider === 'github'
      const verifiedAt = Number(localStorage.getItem('cached_auth_verified_at') || '0')
      const isFresh = isOAuth || (verifiedAt > 0 && Date.now() - verifiedAt < JWT_CACHE_FRESH_WINDOW_MS)
      // Security: Never trust client-cached is_admin claim optimistically.
      // Wait for server authApi.me() to confirm before granting any admin status.
      return {
        user: { ...parsed, is_admin: false },
        isFresh,
      }
    }
  } catch {}
  return null
}

// Persist every successful authentication the same way, wherever it came from (me / sign-in / otp).
function persistSession(user: AuthUser) {
  if (typeof window !== 'undefined') {
    try {
      if (user.id) localStorage.setItem('user-id', user.id)
      localStorage.setItem('cached_auth_user', JSON.stringify(user))
      localStorage.setItem('cached_auth_verified_at', String(Date.now()))
    } catch {}
  }
  setAuthCookie(true)
}

function clearPersistedSession() {
  setAuthCookie(false)
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem('cached_auth_user')
      localStorage.removeItem('cached_auth_verified_at')
      localStorage.removeItem('user-id')
    } catch {}
  }
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

// Back-off between retries when /auth/me fails for a transient reason (timeout, 5xx, cold start)
const ME_RETRY_DELAYS_MS = [600, 1800]

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()

  // Must start as null/true so server HTML and the first client render match (no hydration mismatch).
  // The cached session is applied in a layout effect below, i.e. after hydration but BEFORE first paint.
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [sessionVerified, setSessionVerified] = useState(false)
  const [cachedSessionFresh, setCachedSessionFresh] = useState(false)
  const [initialCheckSettled, setInitialCheckSettled] = useState(false)

  // Bumped by every explicit auth action (sign-in / sign-out / guest). A /auth/me request that was
  // started before the bump is stale and must not overwrite the newer state.
  const authEpochRef = useRef(0)
  // Track whether we have performed at least one server /auth/me verification in this tab lifecycle
  const hasCheckedServerRef = useRef(false)
  // Share one in-flight verification between mount, auth:refresh events, the OAuth success page, etc.
  const inFlightRefreshRef = useRef<{ promise: Promise<void>; epoch: number } | null>(null)
  // Resolves the pre-mount stale-JWT barrier armed in useLayoutEffect once the first /auth/me settles
  const initialBarrierResolveRef = useRef<(() => void) | null>(null)

  const releaseInitialBarrier = useCallback(() => {
    if (initialBarrierResolveRef.current) {
      initialBarrierResolveRef.current()
      initialBarrierResolveRef.current = null
    }
    setActiveSessionRefreshPromise(null)
  }, [])

  const runRefresh = useCallback(async () => {
    const epoch = authEpochRef.current
    const isStale = () => epoch !== authEpochRef.current

    try {
      let res = await authApi.me()

      // Transient failure (network error, timeout, 5xx/429 - NOT an explicit 401): retry with back-off
      // instead of leaving a perfectly valid session looking signed-out until the next page load.
      for (const delay of ME_RETRY_DELAYS_MS) {
        if (!res.isNetworkError) break
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break
        await sleep(delay)
        if (isStale()) return
        res = await authApi.me()
      }

      if (isStale()) return

      // Still failing after retries: DO NOT wipe the user session. Keep the optimistic session.
      if (res.isNetworkError) {
        console.warn('⚠️ Transient network/server error checking session — preserving active session.')
        return
      }

      // User verified successfully
      if (res.user) {
        setUser(res.user)
        setSessionVerified(true)
        persistSession(res.user)
        return
      }

      // Explicit authentication failure (HTTP 401 confirmed)
      if (res.isAuthError) {
        setUser(null)
        setSessionVerified(true)
        clearPersistedSession()
      }
    } catch (error: any) {
      console.warn('Unexpected error during refresh (preserving active session):', error)
    } finally {
      releaseInitialBarrier()
      if (!isStale()) {
        setLoading(false)
        setInitialCheckSettled(true)
      }
    }
  }, [releaseInitialBarrier])

  const refresh = useCallback((): Promise<void> => {
    const current = inFlightRefreshRef.current
    // Reuse the running request unless an explicit auth action (sign-in/out) happened since it started:
    // in that case its answer is already obsolete and we need a fresh one.
    if (current && current.epoch === authEpochRef.current) return current.promise

    const entry = { epoch: authEpochRef.current, promise: undefined as unknown as Promise<void> }
    entry.promise = runRefresh().finally(() => {
      if (inFlightRefreshRef.current === entry) inFlightRefreshRef.current = null
    })
    inFlightRefreshRef.current = entry
    return entry.promise
  }, [runRefresh])

  // Apply the cached session before the browser paints so a returning user never sees a
  // "Sign in / Try for free" flash while /auth/me is still in flight.
  useLayoutEffect(() => {
    const cached = readCachedSession()
    if (cached) {
      setUser(cached.user)
      setCachedSessionFresh(cached.isFresh)
      setLoading(false)
      // If the cached JWT session is >= 45m old, arm the refresh barrier BEFORE any child
      // component useEffect runs so all protected dataService requests wait for /auth/me to
      // rotate the access_token cookie first.
      if (!cached.isFresh) {
        const barrier = new Promise<void>((resolve) => {
          initialBarrierResolveRef.current = resolve
        })
        setActiveSessionRefreshPromise(barrier)
      }
    }
  }, [])

  useEffect(() => {
    if (hasCheckedServerRef.current) return

    const hasAuthHint =
      typeof document !== 'undefined' &&
      (document.cookie.includes('is_authenticated=true') || Boolean(localStorage.getItem('cached_auth_user')))

    // Skip guaranteed-401 GET /auth/me for anonymous visitors on public/share pages so viral shares
    // and marketing home-page traffic never hammer /auth/me or delay the navbar Sign-In CTA.
    // Navigating later to /signin, /signup, /auth/*, or any protected route triggers refresh() below.
    if (!hasAuthHint && isPublicSkipAuthPath(pathname)) {
      releaseInitialBarrier()
      setLoading(false)
      setInitialCheckSettled(true)
      return
    }

    if (!hasAuthHint) {
      setLoading(true)
    }
    hasCheckedServerRef.current = true
    refresh()
  }, [pathname, refresh, releaseInitialBarrier])

  useEffect(() => {
    // Quota-changing actions (create/delete chart, AI generation) fire `auth:refresh` in bursts;
    // coalesce them so we don't run the (multi-query) /auth/me endpoint several times in a row.
    let timer: ReturnType<typeof setTimeout> | null = null
    const handleAuthRefresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        refresh()
      }, 400)
    }
    window.addEventListener('auth:refresh', handleAuthRefresh)
    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener('auth:refresh', handleAuthRefresh)
    }
  }, [refresh])

  // Cross-tab synchronization: keep login/logout in sync across open tabs
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      const isLogoutEvent =
        (e.key === 'cached_auth_user' && !e.newValue) ||
        (e.key === null && !localStorage.getItem('cached_auth_user'))

      if (e.key === 'cached_auth_user' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as AuthUser
          setUser((prev) => {
            // Preserve already server-verified is_admin for the same user so activity in another
            // tab doesn't strip is_admin and kick an admin out of open /admin/* tabs.
            const preservedAdmin = prev && prev.id === parsed.id ? Boolean(prev.is_admin) : false
            return {
              ...parsed,
              is_admin: preservedAdmin,
            }
          })
        } catch {}
      } else if (isLogoutEvent) {
        authEpochRef.current++
        setUser(null)
        setSessionVerified(false)
        setCachedSessionFresh(false)
        setAuthCookie(false)

        import('@/lib/data-service')
          .then(({ dataService }) => dataService.clearCache())
          .catch(() => {})

        const currentPath = window.location.pathname
        const isAdminSignin = currentPath.startsWith('/admin/signin')
        const protectedPaths = ['/board', '/aichat', '/editor', '/admin']
        const isProtected = !isAdminSignin && protectedPaths.some(p => currentPath.startsWith(p))
        if (isProtected) {
          window.location.replace(currentPath.startsWith('/admin') ? '/admin/signin' : '/signin')
        }
      }
    }
    window.addEventListener('storage', handleStorageChange)
    return () => {
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [])

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      const protectedPaths = ['/board', '/aichat', '/editor', '/admin']
      const isProtected = protectedPaths.some(p => window.location.pathname.startsWith(p))
      
      if (isProtected) {
        const hasCookie = document.cookie.includes('is_authenticated=true')
        // Force a page reload if restored from back-forward cache after logging out
        if (event.persisted && !hasCookie) {
          window.location.reload()
        }
      }
    }

    window.addEventListener('pageshow', handlePageShow)
    return () => {
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string, options?: SignInOptions): Promise<boolean> => {
    try {
      const res = await authApi.signIn({ email, password, adminOnly: options?.adminOnly })

      // Check if this is a network failure response
      if (!res) {
        // Check if it's a network error vs server error
        if (typeof window !== 'undefined' && !navigator.onLine) {
          toast.error('No internet connection. Please check your network and try again.')
        } else {
          toast.error('Server is currently unavailable. Please try again later.')
        }
        return false
      }

      if (options?.adminOnly && !res.user?.is_admin) {
        // Defense-in-depth: ensure no non-admin cookies linger if server didn't reject earlier
        await authApi.signOut().catch(() => {})
        toast.error('This account does not have admin privileges.')
        return false
      }

      // A sign-in supersedes any /auth/me request still in flight from before it (e.g. the mount-time
      // check that returned 401 because the user had not signed in yet) - otherwise that late 401
      // would wipe the brand-new session.
      authEpochRef.current++
      releaseInitialBarrier()
      setUser(res.user)
      setSessionVerified(true)

      // Persist user id + cached profile + auth cookie hint (so the next page load renders signed-in at once)
      persistSession(res.user)

      // Handle redirect after successful sign-in
      // Use full browser navigation (window.location.replace) rather than router.replace so Next.js's
      // client Router Cache doesn't retain stale pre-login middleware 307 redirects for prefetched
      // protected routes (/aichat, /editor, /board, /admin).
      if (typeof window !== 'undefined') {
        if (options?.adminOnly) {
          sessionStorage.removeItem('redirectAfterSignIn')
          const adminTarget = options.redirectTo && options.redirectTo.startsWith('/') && !options.redirectTo.startsWith('//')
            ? options.redirectTo
            : '/admin'
          window.location.replace(adminTarget)
          return true
        }

        const rawRedirect = options?.redirectTo || sessionStorage.getItem('redirectAfterSignIn')
        const redirectPath =
          rawRedirect &&
          rawRedirect.startsWith('/') &&
          !rawRedirect.startsWith('//') &&
          !rawRedirect.startsWith('/signin') &&
          !rawRedirect.startsWith('/signup')
            ? rawRedirect
            : '/board'

        sessionStorage.removeItem('redirectAfterSignIn')
        window.location.replace(redirectPath)
      }

      return true // Success
    } catch (e: any) {

      const m = String(e?.message || '').toLowerCase()

      // Handle other errors (not network failures)
      if (m.includes('request timed out')) {
        toast.error('Request timed out. Please try again.')
      } else if (m.includes('admin privileges')) {
        toast.error('This account does not have admin privileges.')
      } else if (m.includes('email not confirmed')) {
        toast.error('Please verify your email address before signing in. Check your inbox or spam folder.')
      } else if (m.includes('invalid email or password') || m.includes('invalid login')) {
        toast.error('Incorrect email or password. Please try again.')
      } else if (m.includes('invalid email format')) {
        toast.error('Invalid or unregistered email address')
      } else if (m.includes('password is required')) {
        toast.error('Password is required')
      } else if (m.includes('email is required')) {
        toast.error('Email is required')
      } else if (m.includes('too many') || m.includes('rate limit')) {
        toast.error('Too many attempts. Please wait and try again.')
      } else if (m.includes('request failed')) {
        toast.error('Authentication service is temporarily unavailable. Please try again.')
      } else {
        console.log('🔍 No specific error match found, showing generic error')
        toast.error('Failed to sign in')
      }
      // Don't re-throw the error - handle it gracefully
      console.error('Sign in error:', e)

      return false // Failure
    }
  }, [router])

  const signUp = useCallback(async (
    email: string,
    password: string,
    fullName?: string
  ): Promise<{ wasNewUser: boolean; requiresEmailConfirmation?: boolean }> => {
    try {
      const res = await authApi.signUp({ email, password, fullName })

      // Check if this is a network failure response
      if (!res) {
        // Check if it's a network error vs server error
        if (typeof window !== 'undefined' && !navigator.onLine) {
          toast.error('No internet connection. Please check your network and try again.')
        } else {
          toast.error('Server is currently unavailable. Please try again later.')
        }
        return { wasNewUser: false, requiresEmailConfirmation: false }
      }

      if (res.wasNewUser && res.requiresEmailConfirmation) {
        toast.info('Verification email sent. Please confirm to sign in.')
      } else if (!res.wasNewUser) {
        toast.error('Email is already registered. Try signing in instead.')
      } else if (res.wasNewUser && !res.requiresEmailConfirmation) {
        authEpochRef.current++
        await refresh()
      }

      // User ID will be stored in refresh() method
      return { wasNewUser: Boolean(res.wasNewUser), requiresEmailConfirmation: res.requiresEmailConfirmation }
    } catch (e: any) {
      const m = String(e?.message || '')

      // Handle other errors (not network failures)
      if (m.toLowerCase().includes('request timed out')) {
        toast.error('Request timed out. Please try again.')
      } else if (m.toLowerCase().includes('already')) {
        toast.error('Email is already registered. Try signing in instead.')
      } else if (m.toLowerCase().includes('password')) {
        toast.error('Password does not meet requirements')
      } else if (m.toLowerCase().includes('full name')) {
        toast.error('Full name is required')
      } else if (m.toLowerCase().includes('email')) {
        toast.error('Please enter a valid email address')
      } else if (m.toLowerCase().includes('request failed')) {
        toast.error('Authentication service is temporarily unavailable. Please try again.')
      } else {
        toast.error('Failed to sign up')
      }
      // Don't re-throw the error - handle it gracefully
      console.error('Sign up error:', e)

      // Return a default value when there's an error
      return { wasNewUser: false, requiresEmailConfirmation: false }
    }
  }, [refresh])

  const sendOtp = useCallback(async (email: string, mode: 'signin' | 'signup', fullName?: string): Promise<boolean> => {
    try {
      const res = await authApi.sendOtp({ email, mode, fullName })
      if (!res) {
        if (typeof window !== 'undefined' && !navigator.onLine) {
          toast.error('No internet connection. Please check your network and try again.')
        } else {
          toast.error('Server is currently unavailable. Please try again later.')
        }
        return false
      }
      return true
    } catch (e: any) {
      toast.error(e?.message || 'Failed to send verification code')
      return false
    }
  }, [])

  const verifyOtp = useCallback(async (email: string, token: string, options?: SignInOptions): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authApi.verifyOtp({ email, token })
      if (!res) {
        const msg =
          typeof window !== 'undefined' && !navigator.onLine
            ? 'No internet connection. Please check your network and try again.'
            : 'Server is currently unavailable. Please try again later.'
        return { ok: false, error: msg }
      }

      authEpochRef.current++
      releaseInitialBarrier()
      setUser(res.user)
      setSessionVerified(true)
      persistSession(res.user)

      if (typeof window !== 'undefined') {
        const rawRedirect = options?.redirectTo || sessionStorage.getItem('redirectAfterSignIn')
        const redirectPath =
          rawRedirect &&
          rawRedirect.startsWith('/') &&
          !rawRedirect.startsWith('//') &&
          !rawRedirect.startsWith('/signin') &&
          !rawRedirect.startsWith('/signup')
            ? rawRedirect
            : '/board'
        sessionStorage.removeItem('redirectAfterSignIn')
        // Full navigation clears any stale pre-login Next.js Client Router Cache redirects
        // (e.g., /aichat or /editor prefetched while logged out -> 307 /signin?redirect=...)
        window.location.replace(redirectPath)
      }
      return { ok: true }
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Invalid or expired verification code' }
    }
  }, [router])

  const signOut = useCallback(async (redirectTo?: string) => {
    setLoading(true)

    // 1) Invalidate everything local FIRST and synchronously. From this instant the UI, the
    //    middleware cookie hint and any in-flight /auth/me are already "signed out" - the user no longer
    //    has to wait on the network for that to take effect.
    const userId = typeof window !== 'undefined' ? (localStorage.getItem('user-id') || user?.id || null) : null
    authEpochRef.current++ // a /auth/me started before now must not resurrect the session
    releaseInitialBarrier()
    setUser(null)
    setSessionVerified(true)
    const isOAuthUser = user?.provider === 'google' || user?.provider === 'github'
    clearPersistedSession()
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('auth_user')
      sessionStorage.removeItem('redirectAfterSignIn')
      if (isOAuthUser) {
        sessionStorage.setItem('logged_out_from_oauth', 'true')
      }
    }

    // 2) Revoke the server session (httpOnly cookies can only be cleared by the server) and evict the
    //    user's local/IndexedDB data IN PARALLEL. These used to run one after another, with the server
    //    round-trip (2 DB/Supabase calls) blocking the cleanup and the redirect.
    const revokeOnServer = async () => {
      const withTimeout = <T,>(p: Promise<T>, ms: number) =>
        Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))])
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await withTimeout(authApi.signOut(), 4000)
          if (res) return true
        } catch {}
        // One quick retry: if the cookie is not cleared, the /signin page would find the user still
        // signed in and bounce them straight back.
        await sleep(300)
      }
      return false
    }

    const evictLocalData = async () => {
      try {
        const { dataService } = await import('@/lib/data-service')
        dataService.clearCache()
      } catch {}
      if (!userId) return
      try {
        const { clearAllUserSessionData } = await import('@/lib/storage-utils')
        // Synchronous localStorage cleanup happens immediately inside; the IndexedDB part can hang
        // indefinitely (e.g. an open blocked by another tab), so never let it hold up the redirect.
        await Promise.race([clearAllUserSessionData(userId), sleep(2500)])
      } catch (err) {
        console.warn('Failed to clear user storage:', err)
      }
    }

    const [serverResult] = await Promise.allSettled([revokeOnServer(), evictLocalData()])
    if (serverResult.status !== 'fulfilled' || !serverResult.value) {
      console.warn('Server unavailable during sign out, but user cleared locally')
    }

    // Full navigation (not router) to reset the in-memory heap and every store
    if (typeof window !== 'undefined') {
      const target =
        redirectTo || (window.location.pathname.startsWith('/admin') ? '/admin/signin' : '/signin')
      window.location.replace(target)
      return
    }
    setLoading(false)
  }, [user?.id])

  const signInWithGoogle = useCallback(async () => {
    try {
      setLoading(true)
      const url = await authApi.googleUrl()

      if (!url) {
        if (typeof window !== 'undefined' && !navigator.onLine) {
          toast.error('No internet connection. Please check your network and try again.')
        } else {
          toast.error('Server is currently unavailable. Please try again later.')
        }
        setLoading(false)
        return
      }

      // Same tab Google OAuth redirect (push to preserve /signin in history)
      if (typeof window !== 'undefined') {
        window.location.href = url
      }
    } catch (error: any) {
      console.error('Failed to get Google OAuth URL:', error)
      setLoading(false)
      toast.error('Failed to start Google sign-in.')
    }
  }, [])

  const signInWithGitHub = useCallback(async () => {
    try {
      setLoading(true)
      const url = await authApi.githubUrl()

      if (!url) {
        if (typeof window !== 'undefined' && !navigator.onLine) {
          toast.error('No internet connection. Please check your network and try again.')
        } else {
          toast.error('Server is currently unavailable. Please try again later.')
        }
        setLoading(false)
        return
      }

      if (typeof window !== 'undefined') {
        window.location.href = url
      }
    } catch (error: any) {
      console.error('Failed to get GitHub OAuth URL:', error)
      setLoading(false)
      toast.error('Failed to start GitHub sign-in.')
    }
  }, [])

  const upgradeToPro = useCallback(async () => {
    setLoading(true)
    try {
      const res = await authApi.upgradeToPro()
      if (res && res.success) {
        toast.success("Successfully upgraded to Pro! You now have 50 monthly AI credits and 30 cloud saves.")
        await refresh()
        return true
      }
      toast.error(res?.message || "Failed to upgrade subscription")
      return false
    } catch (err: any) {
      toast.error(err.message || "Failed to upgrade subscription")
      return false
    } finally {
      setLoading(false)
    }
  }, [refresh])

  const downgradeToFree = useCallback(async () => {
    setLoading(true)
    try {
      const res = await authApi.downgradeToFree()
      if (res && res.success) {
        toast.info("Subscription set to Free plan.")
        // Warn if user now has more charts than the Free plan allows
        if (res.subscription?.over_limit_charts) {
          toast.warning(
            `You have ${res.subscription.over_limit_charts} more chart(s) than your Free plan allows (max 10). ` +
            `Your existing charts are safe, but you won't be able to save new ones until you delete some.`,
            { duration: 8000 }
          )
        }
        await refresh()
        return true
      }
      return false
    } catch (err: any) {
      toast.error(err.message || "Failed to change subscription")
      return false
    } finally {
      setLoading(false)
    }
  }, [refresh])

  const sessionReady = sessionVerified || cachedSessionFresh || initialCheckSettled

  const authContextValue = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      sessionVerified,
      sessionReady,
      signIn,
      signUp,
      sendOtp,
      verifyOtp,
      signOut,
      signInWithGoogle,
      signInWithGitHub,
      refresh,
      upgradeToPro,
      downgradeToFree,
    }),
    [
      user,
      loading,
      sessionVerified,
      sessionReady,
      signIn,
      signUp,
      sendOtp,
      verifyOtp,
      signOut,
      signInWithGoogle,
      signInWithGitHub,
      refresh,
      upgradeToPro,
      downgradeToFree,
    ]
  )

  return (
    <AuthContext.Provider value={authContextValue}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}


