import { PiggyBank, type LucideIcon } from 'lucide-react'
import { getCategoryIcon } from '@/lib/category-icons'

/** Ícono de una meta. PiggyBank (el que traen por defecto) no está en el mapa de categorías. */
export function getGoalIcon(icon: string | null | undefined): LucideIcon {
  return !icon || icon === 'PiggyBank' ? PiggyBank : (getCategoryIcon(icon) as LucideIcon)
}
