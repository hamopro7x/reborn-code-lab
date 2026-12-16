-- Additive: pictures, videos, files and voice notes on message comments. No old rows change.
BEGIN;
ALTER TABLE public.staff_chat_attachments ADD COLUMN comment_id uuid REFERENCES public.staff_chat_comments(id);
CREATE INDEX chat_attachments_comment ON public.staff_chat_attachments(comment_id);
-- One parent only: a file belongs to a group message or to a comment, never both.
ALTER TABLE public.staff_chat_attachments ADD CONSTRAINT staff_chat_attachments_single_parent CHECK(message_id IS NULL OR comment_id IS NULL);
-- A comment may now be attachments only; the send RPC requires text or a file.
ALTER TABLE public.staff_chat_comments DROP CONSTRAINT staff_chat_comments_body_check;
ALTER TABLE public.staff_chat_comments ADD CONSTRAINT staff_chat_comments_body_check CHECK(length(body)<=2000);

-- Comments stay open while the group is closed, so their uploads get their own reservation.
CREATE FUNCTION public.staff_chat_comment_reserve(p_name text,p_mime text,p_size integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); aid uuid:=gen_random_uuid();
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF public.staff_chat_blocked(uid) THEN RAISE EXCEPTION 'أكد قراءة الرسائل الإجبارية أولًا'; END IF;
  IF p_size IS NULL OR p_size NOT BETWEEN 1 AND 26214400 OR p_name IS NULL OR length(p_name) NOT BETWEEN 1 AND 240
    OR p_mime IS NULL OR p_mime NOT IN ('application/octet-stream','image/jpeg','image/png','image/gif','image/webp','video/mp4','video/webm','video/quicktime',
    'audio/webm','audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/mp4','audio/x-m4a','application/pdf','text/plain','text/csv',
    'application/zip','application/x-zip-compressed','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.openxmlformats-officedocument.presentationml.presentation')
    THEN RAISE EXCEPTION 'ملف غير صالح'; END IF;
  INSERT INTO public.staff_chat_attachments(id,uploader_id,path,name,mime,size)
    VALUES(aid,uid,'staff-chat/'||uid::text||'/'||aid::text,p_name,p_mime,p_size);
  RETURN jsonb_build_object('id',aid,'path','staff-chat/'||uid::text||'/'||aid::text);
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_comment_reserve(text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_comment_reserve(text,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_chat_comments_read(p_message uuid,p_after timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); result jsonb;
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.staff_chat_messages m WHERE m.id=p_message AND m.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.staff_chat_hidden h WHERE h.message_id=m.id AND h.user_id=uid))
    THEN RAISE EXCEPTION 'الرسالة غير متاحة للتعليقات'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.created_at,c.id),'[]') INTO result FROM (
    SELECT k.id,k.message_id,k.sender_id,k.sender_name,k.body,k.created_at,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'mime',a.mime,'size',a.size)),'[]')
        FROM public.staff_chat_attachments a WHERE a.comment_id=k.id AND a.ready) AS attachments
    FROM public.staff_chat_comments k
    WHERE k.message_id=p_message AND (p_after IS NULL OR (k.created_at,k.id)>(p_after,p_after_id))
    ORDER BY k.created_at,k.id LIMIT 51
  ) c;
  RETURN result;
END $$;

DROP FUNCTION public.staff_chat_comment_send(uuid,text);
CREATE FUNCTION public.staff_chat_comment_send(p_message uuid,p_body text,p_attachments uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); mid uuid; display_name text; atts uuid[]; found_count integer;
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  -- Comments stay open even while the group is closed for sending (owner decision).
  IF public.staff_chat_blocked(uid) THEN RAISE EXCEPTION 'أكد قراءة الرسائل الإجبارية أولًا'; END IF;
  PERFORM 1 FROM public.staff_chat_messages m WHERE m.id=p_message AND m.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.staff_chat_hidden h WHERE h.message_id=m.id AND h.user_id=uid) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الرسالة غير متاحة للتعليقات'; END IF;
  atts:=ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_attachments,'{}'::uuid[])) x WHERE x IS NOT NULL);
  IF cardinality(atts)>10 THEN RAISE EXCEPTION 'الحد الأقصى 10 مرفقات'; END IF;
  IF length(coalesce(p_body,''))>2000 OR (btrim(coalesce(p_body,''))='' AND cardinality(atts)=0)
    THEN RAISE EXCEPTION 'التعليق مطلوب وبحد أقصى 2000 حرف'; END IF;
  SELECT count(*) INTO found_count FROM (SELECT 1 FROM public.staff_chat_attachments a
    WHERE a.id=ANY(atts) AND a.uploader_id=uid AND a.ready AND a.message_id IS NULL AND a.comment_id IS NULL FOR UPDATE) locked;
  IF found_count<>cardinality(atts) THEN RAISE EXCEPTION 'مرفق غير صالح'; END IF;
  SELECT coalesce(nullif(full_name,''),'عضو MG Pro') INTO display_name FROM public.profiles WHERE id=uid;
  INSERT INTO public.staff_chat_comments(message_id,sender_id,sender_name,body)
    VALUES(p_message,uid,coalesce(display_name,'عضو MG Pro'),btrim(coalesce(p_body,''))) RETURNING id INTO mid;
  UPDATE public.staff_chat_attachments SET comment_id=mid WHERE id=ANY(atts);
  RETURN jsonb_build_object('id',mid);
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_comment_send(uuid,text,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_comment_send(uuid,text,uuid[]) TO authenticated;
COMMIT;
