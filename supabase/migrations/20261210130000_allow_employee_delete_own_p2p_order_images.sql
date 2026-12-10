-- Allow an authenticated employee to permanently delete only their own P2P evidence rows.
-- Storage object deletion remains separately constrained by p2p_order_evidence_delete.
DROP POLICY IF EXISTS p2p_order_images_delete ON public.work_p2p_order_images;
CREATE POLICY p2p_order_images_delete
ON public.work_p2p_order_images
FOR DELETE
TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND private.is_p2p_ledger(ledger_id)
);
