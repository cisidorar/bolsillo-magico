import type { SupabaseClient } from '@supabase/supabase-js'
import { goalDepositsValue, type GoalDeposit } from './goal-progress'

export const GOAL_DEPOSIT_COLS = 'id, bank, amount, interest_rate, start_date, maturity_date, renewed_from_id, withdrawn_at, goal_id, notes'

/** Valor hoy de los depósitos de una meta, para pantallas que solo cargan la meta. */
export async function fetchGoalDepositsValue(supabase: SupabaseClient, userId: string, goalId: string, today: string): Promise<number> {
  const { data } = await supabase.from('term_deposits').select(GOAL_DEPOSIT_COLS).eq('user_id', userId)
  return goalDepositsValue(goalId, (data ?? []) as GoalDeposit[], today)
}
