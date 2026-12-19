-- Comprobantes del arrendatario, etapa 1 (docs/PLAN_COMPROBANTES_ARRIENDO.md).

-- 1. El bucket de documentos de propiedad no tenía límite de tamaño ni de tipo.
UPDATE storage.buckets
SET file_size_limit    = 8388608,  -- 8 MB
    allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']
WHERE id = 'property-docs';

-- 2. Faltaba la política UPDATE: la app sube con `upsert`, que la necesita para
--    reemplazar un documento existente.
DROP POLICY IF EXISTS "property_docs_update_own" ON storage.objects;
CREATE POLICY "property_docs_update_own" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'property-docs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  ) WITH CHECK (
    bucket_id = 'property-docs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. El cron que crea los cobros usa service_role, que no podía insertarlos.
GRANT SELECT ON public.properties, public.lease_contracts TO service_role;
GRANT SELECT, INSERT ON public.property_charges TO service_role;
