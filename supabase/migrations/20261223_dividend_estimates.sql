-- Dividendos estimados automáticos (dic 2026).
--
-- Racional abona los dividendos a la billetera USD y cada uno había que cargarlo
-- a mano ("Dividendo KO +5,73"). El cron ya baja precios de Tiingo, y esa misma
-- respuesta trae `divCash` (dividendo bruto por acción en la fecha ex), así que
-- se guarda y de ahí sale una ESTIMACIÓN: acciones que tenías antes de la fecha
-- ex × dividendo por acción × 0,85 (retención del 15% — calibrado contra los
-- dos pagos de KO de Cas: 1-oct y 15-dic, ambos a US$0,53 por acción).
--
-- La estimación se registra como un movimiento más de la billetera (kind =
-- 'dividend') pero marcado `estimated`. Cuando el usuario carga el dividendo real,
-- el cron borra la estimación; si lo edita, deja de ser estimación.

CREATE TABLE IF NOT EXISTS public.dividend_events (
  ticker           text        NOT NULL,
  ex_date          date        NOT NULL,
  amount_per_share numeric(14,6) NOT NULL CHECK (amount_per_share > 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticker, ex_date)
);

-- Dato público de mercado (igual que price_history): lectura para cualquier
-- usuario autenticado, escritura solo con service role (el cron).
ALTER TABLE public.dividend_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dividend_events_read ON public.dividend_events;
CREATE POLICY dividend_events_read ON public.dividend_events
  FOR SELECT TO authenticated USING (true);

ALTER TABLE public.usd_purchases
  ADD COLUMN IF NOT EXISTS estimated         boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dividend_ticker   text,
  ADD COLUMN IF NOT EXISTS dividend_ex_date  date;

-- Un dividendo estimado por usuario, ticker y fecha ex: el cron puede correr
-- cuantas veces quiera sin duplicar. Índice NO parcial a propósito: un upsert
-- con ON CONFLICT (columnas) no infiere un índice parcial. Los movimientos
-- normales dejan ticker y fecha en NULL y NULL nunca choca con NULL.
CREATE UNIQUE INDEX IF NOT EXISTS usd_purchases_dividend_estimate_uniq
  ON public.usd_purchases (user_id, dividend_ticker, dividend_ex_date);
