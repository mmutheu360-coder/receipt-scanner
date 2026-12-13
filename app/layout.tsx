import './globals.css'

export const metadata = {
  title: 'Receipt Scanner',
  description: 'Practice project',
}

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
