-- Comprobantes que no se pudieron leer (lib/receipt-check.ts). Se reciben, pero
-- no marcan la cuenta como pagada: la dueña los revisa.

ALTER TABLE public.property_receipts
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.property_receipt_settles_bill()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.needs_review THEN RETURN NEW; END IF;
  UPDATE public.property_charges
     SET paid_date   = NEW.paid_on,
         paid_amount = NULL,
         confirmed   = true,
         amount      = CASE WHEN is_estimate THEN NEW.amount ELSE amount END,
         is_estimate = false
   WHERE id = NEW.charge_id AND responsible = 'tenant' AND kind <> 'rent' AND paid_date IS NULL;
  RETURN NEW;
END $$;
