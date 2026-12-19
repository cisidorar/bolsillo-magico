-- Comprobantes del arrendatario, etapa 2 (docs/PLAN_COMPROBANTES_ARRIENDO.md).
-- Un comprobante es evidencia de un cobro. Puede haber varios por cobro (pago en
-- partes) y un mismo archivo puede servir a varios cobros. No se borran: un
-- comprobante rechazado queda con su motivo.

CREATE TABLE IF NOT EXISTS public.property_receipts (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id   uuid        NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  charge_id     uuid        NOT NULL REFERENCES public.property_charges(id) ON DELETE CASCADE,
  amount        integer     NOT NULL CHECK (amount > 0),
  paid_on       date        NOT NULL,
  file_path     text        NOT NULL,
  file_hash     text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  rejected_at   timestamptz,
  reject_reason text        CHECK (char_length(reject_reason) <= 300),
  CHECK ((rejected_at IS NULL) = (reject_reason IS NULL))
);
CREATE INDEX IF NOT EXISTS property_receipts_charge_idx ON public.property_receipts (charge_id);
CREATE INDEX IF NOT EXISTS property_receipts_property_idx ON public.property_receipts (user_id, property_id);

ALTER TABLE public.property_receipts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "property_receipts_select_own" ON public.property_receipts
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "property_receipts_insert_own" ON public.property_receipts
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND EXISTS (
      SELECT 1 FROM public.property_charges c
      WHERE c.id = charge_id AND c.user_id = auth.uid() AND c.property_id = property_receipts.property_id
    )
  );
CREATE POLICY "property_receipts_update_own" ON public.property_receipts
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE ON public.property_receipts TO authenticated;
GRANT SELECT, INSERT ON public.property_receipts TO service_role;

-- "Aún no me llega esta cuenta": cuándo lo avisó el arrendatario.
ALTER TABLE public.property_charges ADD COLUMN IF NOT EXISTS not_issued_at timestamptz;

-- En una cuenta (no el arriendo), recibir el comprobante es el estado final: el
-- cobro queda pagado, sin comparar montos (paid_amount NULL = completo). El
-- arriendo nunca se marca solo. Si la cuenta era estimada, toma el monto real.
CREATE OR REPLACE FUNCTION public.property_receipt_settles_bill()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  UPDATE public.property_charges
     SET paid_date   = NEW.paid_on,
         paid_amount = NULL,
         confirmed   = true,
         amount      = CASE WHEN is_estimate THEN NEW.amount ELSE amount END,
         is_estimate = false
   WHERE id = NEW.charge_id AND responsible = 'tenant' AND kind <> 'rent' AND paid_date IS NULL;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS property_receipt_settles_bill ON public.property_receipts;
CREATE TRIGGER property_receipt_settles_bill
  AFTER INSERT ON public.property_receipts
  FOR EACH ROW EXECUTE FUNCTION public.property_receipt_settles_bill();

GRANT SELECT, UPDATE ON public.property_charges TO service_role;
