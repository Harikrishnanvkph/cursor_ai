import type { Metadata, Viewport } from 'next'
import { GeistSans } from 'geist/font/sans'
import './globals.css'
import { AuthProvider } from '@/components/auth/AuthProvider'
import { Toaster } from '@/components/ui/sonner'
import ConsoleSilencer from '@/components/ConsoleSilencer'
import { ThemeProvider } from '@/components/theme-provider'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#ffffff',
}

export const metadata: Metadata = {
  title: 'AIChartor',
  description: 'Create interactive charts and infographics with natural language AI and our powerful Advanced Editor canvas.',
  metadataBase: new URL('https://aichartor.com'),
  icons: {
    icon: [
      { url: '/svg/aichartor-icon-top-rounded.svg', type: 'image/svg+xml' },
      { url: '/images/aichartor-icon-top-rounded.png', type: 'image/png' },
    ],
    apple: [
      { url: '/images/aichartor-icon-top-rounded.png', type: 'image/png' },
    ],
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className={`min-h-screen bg-background text-foreground antialiased font-sans ${GeistSans.className}`}>
        <ConsoleSilencer />
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <AuthProvider>
            {children}
          </AuthProvider>
          <Toaster position="top-center" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  )
}
