import type { Metadata } from 'next'
import './studio.css'

export const metadata: Metadata = {
  title: 'LP Auto Studio',
  description: 'ブランドサイトとランディングページの制作スタジオ。',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ja"><body>{children}</body></html>
}
