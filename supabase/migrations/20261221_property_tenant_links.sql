-- Comprobantes del arrendatario, etapa 3 (docs/PLAN_COMPROBANTES_ARRIENDO.md).
-- El enlace privado. La base NO guarda la clave: se deriva del id con un secreto
-- del servidor (lib/tenant-link.ts). Anular = marcar revoked_at; activar de nuevo
-- crea otro id, o sea otra clave.

CREATE TABLE IF NOT EXISTS public.property_tenant_links (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  property_id uuid        NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  lease_id    uuid        NOT NULL REFERENCES public.lease_contracts(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);
-- Un solo enlace vigente por propiedad.
CREATE UNIQUE INDEX IF NOT EXISTS property_tenant_links_active_idx
  ON public.property_tenant_links (property_id) WHERE revoked_at IS NULL;

ALTER TABLE public.property_tenant_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY "property_tenant_links_select_own" ON public.property_tenant_links
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "property_tenant_links_insert_own" ON public.property_tenant_links
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND EXISTS (
      SELECT 1 FROM public.lease_contracts l
      WHERE l.id = lease_id AND l.user_id = auth.uid() AND l.property_id = property_tenant_links.property_id
    )
  );
CREATE POLICY "property_tenant_links_update_own" ON public.property_tenant_links
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE ON public.property_tenant_links TO authenticated;
GRANT SELECT ON public.property_tenant_links TO service_role;

-- Por qué enlace llegó cada comprobante (para el límite diario).
ALTER TABLE public.property_receipts
  ADD COLUMN IF NOT EXISTS link_id uuid REFERENCES public.property_tenant_links(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS property_receipts_link_idx ON public.property_receipts (link_id, created_at);
