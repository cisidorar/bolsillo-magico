import type { ReactNode } from 'react'

export default function EmptyView({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="card text-center py-14 px-4 flex flex-col items-center">
      <span className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: 'var(--primary-soft)', color: 'var(--primary-text)' }}>{icon}</span>
      <p className="text-sm font-bold mt-3" style={{ color: 'var(--ink)' }}>{title}</p>
      <p className="text-xs mt-1" style={{ color: 'var(--ink-2)' }}>{text}</p>
    </div>
  )
}
