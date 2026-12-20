// Ícono y color de cada cuenta: los mismos en la vista de la dueña y del arrendatario.
import { Home, Zap, Droplet, Building2, Flame, Trash2, type LucideIcon } from 'lucide-react'

export const KIND_STYLE: Record<string, { icon: LucideIcon; color: string }> = {
  rent:           { icon: Home,      color: '#4D93FF' },
  electricity:    { icon: Zap,       color: '#F5A524' },
  water:          { icon: Droplet,   color: '#22B8CF' },
  gastos_comunes: { icon: Building2, color: '#9B7BFF' },
  gas:            { icon: Flame,     color: '#F97362' },
  aseo:           { icon: Trash2,    color: '#1FBE8D' },
}
