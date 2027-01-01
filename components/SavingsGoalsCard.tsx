import Link from 'next/link'
import MiniGoal from '@/components/ahorro/MiniGoal'

// ── Metas en Inicio (ene 2027) ──────────────────────────────────────────────
// Cas: "que pudiera ver en alguna parte cómo va la meta para la mudanza".
// Avance, cuánto falta y cuánto aportar al mes, con "Aportar" ahí mismo.
// Crear, editar o borrar metas vive en Ahorro (SavingsGoalsManager); en cuentas
// sin el módulo Ahorro, en /presupuesto — por eso el destino llega por prop.

export interface GoalCardRow {
  id: string
  name: string
  target_amount: number
  /** Total de la meta: cuentas + depósitos (withGoalTotals). */
  current_amount: number
  target_date: string | null
  icon: string | null
  color: string
}

export default function SavingsGoalsCard({ goals, today, manageHref }: { goals: GoalCardRow[]; today: string; manageHref: string }) {
  if (goals.length === 0) return null

  return (
    <div className="card-flat p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-bold" style={{ color: 'var(--ink)' }}>Tus metas</h2>
        <Link href={manageHref} className="text-xs font-semibold inline-flex items-center min-h-[44px] -my-3 pl-3 hover:opacity-70 transition-opacity" style={{ color: 'var(--primary-text)' }}>Ver todo</Link>
      </div>

      <div className="space-y-5">
        {goals.map(g => <MiniGoal key={g.id} goal={g} today={today} />)}
      </div>
    </div>
  )
}
