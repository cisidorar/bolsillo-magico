-- Correos al arrendatario, etapa 4 (docs/PLAN_COMPROBANTES_ARRIENDO.md).
-- Nada se envía hasta que la dueña manda la bienvenida (emails_enabled_at).
-- El arrendatario puede apagar los recordatorios desde su página
-- (reminders_off_at); las confirmaciones de lo que envió se mantienen.

ALTER TABLE public.property_tenant_links
  ADD COLUMN IF NOT EXISTS emails_enabled_at timestamptz,
  ADD COLUMN IF NOT EXISTS reminders_off_at  timestamptz;

-- El servidor (service role) registra ambas fechas y nada más de la tabla.
GRANT UPDATE (emails_enabled_at, reminders_off_at) ON public.property_tenant_links TO service_role;

-- Cada correo se anota antes de enviarse, para no repetirlo.
GRANT SELECT, INSERT, DELETE ON public.notification_log TO service_role;
