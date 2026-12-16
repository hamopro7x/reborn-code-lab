-- Additive, review-only: apply only after the owner approves. No old messages change.
BEGIN;
CREATE TABLE public.staff_chat_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.staff_chat_messages(id),
  sender_id uuid NOT NULL,
  sender_name text NOT NULL,
  body text NOT NULL CHECK(length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.staff_chat_comments TO service_role;
ALTER TABLE public.staff_chat_comments ENABLE ROW LEVEL SECURITY;
-- No direct browser access: caller-scoped RPC checks parent visibility every time.
CREATE INDEX staff_chat_comments_message_cursor ON public.staff_chat_comments(message_id,created_at,id);
CREATE INDEX staff_chat_comments_sender ON public.staff_chat_comments(sender_id);

CREATE FUNCTION public.staff_chat_comments_read(p_message uuid,p_after timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); result jsonb;
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.staff_chat_messages m WHERE m.id=p_message AND m.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.staff_chat_hidden h WHERE h.message_id=m.id AND h.user_id=uid))
    THEN RAISE EXCEPTION 'الرسالة غير متاحة للتعليقات'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.created_at,c.id),'[]') INTO result FROM (
    SELECT id,message_id,sender_id,sender_name,body,created_at FROM public.staff_chat_comments
    WHERE message_id=p_message AND (p_after IS NULL OR (created_at,id)>(p_after,p_after_id))
    ORDER BY created_at,id LIMIT 51
  ) c;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_comments_read(uuid,timestamptz,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_comments_read(uuid,timestamptz,uuid) TO authenticated;

CREATE FUNCTION public.staff_chat_comment_send(p_message uuid,p_body text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); grp public.staff_chat_group; mid uuid; display_name text;
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  SELECT * INTO grp FROM public.staff_chat_group WHERE id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الجروب غير مهيأ'; END IF;
  IF NOT grp.is_open AND NOT private.is_admin(uid) THEN RAISE EXCEPTION 'الجروب مغلق للإرسال'; END IF;
  IF public.staff_chat_blocked(uid) THEN RAISE EXCEPTION 'أكد قراءة الرسائل الإجبارية أولًا'; END IF;
  PERFORM 1 FROM public.staff_chat_messages m WHERE m.id=p_message AND m.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.staff_chat_hidden h WHERE h.message_id=m.id AND h.user_id=uid) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الرسالة غير متاحة للتعليقات'; END IF;
  IF p_body IS NULL OR length(btrim(p_body)) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'التعليق مطلوب وبحد أقصى 2000 حرف'; END IF;
  SELECT coalesce(nullif(full_name,''),'عضو MG Pro') INTO display_name FROM public.profiles WHERE id=uid;
  INSERT INTO public.staff_chat_comments(message_id,sender_id,sender_name,body)
    VALUES(p_message,uid,coalesce(display_name,'عضو MG Pro'),btrim(p_body)) RETURNING id INTO mid;
  RETURN jsonb_build_object('id',mid);
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_comment_send(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_comment_send(uuid,text) TO authenticated;
CREATE TRIGGER chat_comment_changed AFTER INSERT ON public.staff_chat_comments
  FOR EACH STATEMENT EXECUTE FUNCTION public.staff_chat_signal();
COMMIT;