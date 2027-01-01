-- Metas con depósitos (ene 2027): cada DAP puede pertenecer a UNA meta.
-- savings_goals.current_amount pasa a ser solo la parte que está en cuentas
-- (se anota a mano); el total de la meta = current_amount + valor de sus DAP.

ALTER TABLE public.term_deposits
  ADD COLUMN IF NOT EXISTS goal_id uuid REFERENCES public.savings_goals(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS term_deposits_goal_idx ON public.term_deposits(goal_id) WHERE goal_id IS NOT NULL;

-- Una renovación hereda la meta del ciclo anterior, y la meta tiene que ser del mismo usuario.
CREATE OR REPLACE FUNCTION public.term_deposit_goal_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.goal_id IS NULL AND NEW.renewed_from_id IS NOT NULL THEN
    SELECT goal_id INTO NEW.goal_id FROM term_deposits
      WHERE id = NEW.renewed_from_id AND user_id = NEW.user_id;
  END IF;
  IF NEW.goal_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM savings_goals WHERE id = NEW.goal_id AND user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'goal_not_found';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS term_deposit_goal_guard ON public.term_deposits;
CREATE TRIGGER term_deposit_goal_guard BEFORE INSERT OR UPDATE OF goal_id ON public.term_deposits
  FOR EACH ROW EXECUTE FUNCTION public.term_deposit_goal_guard();

-- Historial de la parte en cuentas: lo escribe un trigger, así no importa desde
-- qué pantalla se aporte. 'opening' = saldo inicial, no cuenta como aporte del mes.
CREATE TABLE IF NOT EXISTS public.savings_goal_movements (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id    uuid NOT NULL REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  amount     integer NOT NULL,
  kind       text NOT NULL DEFAULT 'change' CHECK (kind IN ('opening', 'change')),
  moved_on   date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Santiago')::date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS savings_goal_movements_goal_idx ON public.savings_goal_movements(goal_id, moved_on);
ALTER TABLE public.savings_goal_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users read their goal movements" ON public.savings_goal_movements;
CREATE POLICY "Users read their goal movements" ON public.savings_goal_movements
  FOR SELECT USING (auth.uid() = user_id);

INSERT INTO public.savings_goal_movements (user_id, goal_id, amount, kind, moved_on)
SELECT g.user_id, g.id, g.current_amount, 'opening', (g.created_at AT TIME ZONE 'America/Santiago')::date
FROM public.savings_goals g
WHERE g.current_amount > 0
  AND NOT EXISTS (SELECT 1 FROM public.savings_goal_movements m WHERE m.goal_id = g.id);

CREATE OR REPLACE FUNCTION public.log_savings_goal_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE delta integer := NEW.current_amount - CASE WHEN TG_OP = 'UPDATE' THEN OLD.current_amount ELSE 0 END;
BEGIN
  IF delta <> 0 THEN
    INSERT INTO savings_goal_movements (user_id, goal_id, amount, kind)
    VALUES (NEW.user_id, NEW.id, delta, CASE WHEN TG_OP = 'INSERT' THEN 'opening' ELSE 'change' END);
  END IF;
  RETURN NULL;
END $$;
REVOKE EXECUTE ON FUNCTION public.log_savings_goal_movement() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS log_savings_goal_movement ON public.savings_goals;
CREATE TRIGGER log_savings_goal_movement AFTER INSERT OR UPDATE OF current_amount ON public.savings_goals
  FOR EACH ROW EXECUTE FUNCTION public.log_savings_goal_movement();
