-- Permit employees to upload order evidence before confirming the shift link.
-- Access remains restricted to the authenticated uploader and real P2P ledger rows.

DROP POLICY IF EXISTS p2p_order_images_insert ON public.work_p2p_order_images;
CREATE POLICY p2p_order_images_insert ON public.work_p2p_order_images FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.bybit_ledger b
      WHERE b.id = work_p2p_order_images.ledger_id
        AND b.kind IN ('p2p_buy', 'p2p_sell')
    )
    AND EXISTS (
      SELECT 1 FROM storage.objects o
      WHERE o.bucket_id = 'p2p-order-evidence'
        AND o.name = work_p2p_order_images.object_path
    )
  );

DROP POLICY IF EXISTS p2p_order_evidence_upload ON storage.objects;
CREATE POLICY p2p_order_evidence_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'p2p-order-evidence'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.bybit_ledger b
      WHERE b.id::text = (storage.foldername(name))[1]
        AND b.kind IN ('p2p_buy', 'p2p_sell')
    )
  );

DROP POLICY IF EXISTS p2p_order_evidence_read ON storage.objects;
CREATE POLICY p2p_order_evidence_read ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'p2p-order-evidence'
    AND (
      private.is_admin(auth.uid())
      OR (
        (storage.foldername(name))[2] = auth.uid()::text
        AND EXISTS (
          SELECT 1 FROM public.bybit_ledger b
          WHERE b.id::text = (storage.foldername(name))[1]
            AND b.kind IN ('p2p_buy', 'p2p_sell')
        )
      )
    )
  );

DROP POLICY IF EXISTS p2p_order_evidence_delete ON storage.objects;
CREATE POLICY p2p_order_evidence_delete ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'p2p-order-evidence'
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND EXISTS (
      SELECT 1 FROM public.bybit_ledger b
      WHERE b.id::text = (storage.foldername(name))[1]
        AND b.kind IN ('p2p_buy', 'p2p_sell')
    )
  );
