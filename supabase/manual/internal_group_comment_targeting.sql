-- Additive comment targeting. Apply after internal_group_comment_attachments.sql.
-- No historical message, comment, receipt, role or work row is rewritten.
BEGIN;
ALTER TABLE public.staff_chat_comments ADD COLUMN IF NOT EXISTS mentions uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.staff_chat_comments ADD COLUMN IF NOT EXISTS mandatory boolean NOT NULL DEFAULT false;
ALTER TABLE public.staff_chat_comments ADD COLUMN IF NOT EXISTS mandatory_mentions uuid[] NOT NULL DEFAULT '{}';

CREATE TABLE public.staff_chat_comment_receipts (
  comment_id uuid NOT NULL REFERENCES public.staff_chat_comments(id),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  PRIMARY KEY(comment_id,user_id)
);
GRANT ALL ON public.staff_chat_comment_receipts TO service_role;
REVOKE ALL ON public.staff_chat_comment_receipts FROM anon,authenticated;
ALTER TABLE public.staff_chat_comment_receipts ENABLE ROW LEVEL SECURITY;
-- All authenticated access is via caller-scoped RPCs, never direct table writes.
CREATE INDEX staff_chat_comment_receipts_pending ON public.staff_chat_comment_receipts(user_id,comment_id) WHERE read_at IS NULL;
CREATE TABLE public.staff_chat_comment_notifications (
  comment_id uuid NOT NULL REFERENCES public.staff_chat_comments(id),
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz,
  PRIMARY KEY(comment_id,user_id)
);
GRANT ALL ON public.staff_chat_comment_notifications TO service_role;
REVOKE ALL ON public.staff_chat_comment_notifications FROM anon,authenticated;
ALTER TABLE public.staff_chat_comment_notifications ENABLE ROW LEVEL SECURITY;
CREATE INDEX staff_chat_comment_notifications_unseen ON public.staff_chat_comment_notifications(user_id,comment_id) WHERE seen_at IS NULL;
CREATE TRIGGER chat_comment_receipt_changed AFTER UPDATE ON public.staff_chat_comment_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION public.staff_chat_signal();

CREATE OR REPLACE FUNCTION public.staff_chat_blocked(p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public AS $$
  SELECT private.has_role(p_user,'employee'::public.app_role) AND NOT private.is_admin(p_user) AND (
    EXISTS(SELECT 1 FROM public.staff_chat_receipts r JOIN public.staff_chat_messages m ON m.id=r.message_id
      WHERE r.user_id=p_user AND r.read_at IS NULL AND m.deleted_at IS NULL AND m.mandatory)
    OR EXISTS(SELECT 1 FROM public.staff_chat_comment_receipts r
      JOIN public.staff_chat_comments c ON c.id=r.comment_id JOIN public.staff_chat_messages m ON m.id=c.message_id
      WHERE r.user_id=p_user AND r.read_at IS NULL AND c.mandatory AND m.deleted_at IS NULL)
  )
$$;
REVOKE ALL ON FUNCTION public.staff_chat_blocked(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_chat_blocked(uuid) TO service_role;

CREATE FUNCTION public.staff_chat_comment_send_v2(p_message uuid,p_body text,p_attachments uuid[],
  p_mentions uuid[] DEFAULT '{}',p_everyone boolean DEFAULT false,p_mandatory boolean DEFAULT false,p_mandatory_mentions uuid[] DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); mid uuid; display_name text; atts uuid[]; ids uuid[]; required_ids uuid[]; found_count integer; admin boolean;
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF public.staff_chat_blocked(uid) THEN RAISE EXCEPTION 'أكد قراءة الرسائل الإجبارية أولًا'; END IF;
  admin:=private.is_admin(uid);
  IF (coalesce(p_mandatory,false) OR coalesce(p_everyone,false)
    OR coalesce(p_body,'') ~* '(^|\s)@everyone(\s|$)') AND NOT admin THEN RAISE EXCEPTION 'الإجباري والمنشن للجميع للأدمن فقط'; END IF;
  ids:=ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_mentions,'{}'::uuid[])) x);
  IF cardinality(ids)>100 OR EXISTS(SELECT 1 FROM unnest(ids) x
    WHERE x IS NULL OR NOT private.has_role(x,'employee'::public.app_role) OR private.is_admin(x)) THEN RAISE EXCEPTION 'موظف المنشن غير صالح'; END IF;
  IF coalesce(p_everyone,false) THEN
    SELECT coalesce(array_agg(DISTINCT user_id),'{}') INTO ids FROM public.user_roles WHERE role::text='employee' AND NOT private.is_admin(user_id);
  END IF;
  required_ids:=ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_mandatory_mentions,'{}'::uuid[])) x);
  IF cardinality(required_ids)>100 OR EXISTS(SELECT 1 FROM unnest(required_ids) x
    WHERE x IS NULL OR NOT private.has_role(x,'employee'::public.app_role) OR private.is_admin(x)) THEN RAISE EXCEPTION 'موظف القراءة الإجبارية غير صالح'; END IF;
  IF coalesce(p_mandatory,false) THEN
    IF cardinality(required_ids)=0 THEN RAISE EXCEPTION 'اختار موظفي القراءة الإجبارية'; END IF;
  ELSIF cardinality(required_ids)>0 THEN RAISE EXCEPTION 'منشن القراءة الإجبارية يتطلب تعليقًا إجباريًا'; END IF;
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
  INSERT INTO public.staff_chat_comments(message_id,sender_id,sender_name,body,mentions,mandatory,mandatory_mentions)
    VALUES(p_message,uid,coalesce(display_name,'عضو MG Pro'),btrim(coalesce(p_body,'')),ids,coalesce(p_mandatory,false),required_ids) RETURNING id INTO mid;
  UPDATE public.staff_chat_attachments SET comment_id=mid WHERE id=ANY(atts);
  INSERT INTO public.staff_chat_comment_notifications(comment_id,user_id) SELECT mid,x FROM unnest(ids) x WHERE x<>uid;
  IF coalesce(p_mandatory,false) THEN
    INSERT INTO public.staff_chat_comment_receipts(comment_id,user_id) SELECT mid,x FROM unnest(required_ids) x WHERE x<>uid;
  END IF;
  RETURN jsonb_build_object('id',mid);
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_comment_send_v2(uuid,text,uuid[],uuid[],boolean,boolean,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_comment_send_v2(uuid,text,uuid[],uuid[],boolean,boolean,uuid[]) TO authenticated;

CREATE FUNCTION public.staff_chat_comments_read_v2(p_message uuid,p_after timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL,p_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); result jsonb;
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.staff_chat_messages m WHERE m.id=p_message AND m.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.staff_chat_hidden h WHERE h.message_id=m.id AND h.user_id=uid))
    THEN RAISE EXCEPTION 'الرسالة غير متاحة للتعليقات'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.created_at,c.id),'[]') INTO result FROM (
    SELECT k.id,k.message_id,k.sender_id,k.sender_name,k.body,k.created_at,k.mentions,k.mandatory,k.mandatory_mentions,
      EXISTS(SELECT 1 FROM public.staff_chat_comment_receipts r WHERE r.comment_id=k.id AND r.user_id=uid AND r.read_at IS NULL)
        AND NOT private.is_admin(uid) AS requires_ack,
      EXISTS(SELECT 1 FROM public.staff_chat_comment_notifications n WHERE n.comment_id=k.id AND n.user_id=uid AND n.seen_at IS NULL) AS unseen,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'mime',a.mime,'size',a.size)),'[]')
        FROM public.staff_chat_attachments a WHERE a.comment_id=k.id AND a.ready) AS attachments
    FROM public.staff_chat_comments k WHERE k.message_id=p_message
      AND (p_id IS NULL OR k.id=p_id) AND (p_id IS NOT NULL OR p_after IS NULL OR (k.created_at,k.id)>(p_after,p_after_id))
    ORDER BY k.created_at,k.id LIMIT 51
  ) c;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_comments_read_v2(uuid,timestamptz,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_comments_read_v2(uuid,timestamptz,uuid,uuid) TO authenticated;

CREATE FUNCTION public.staff_chat_comment_ack(p_message uuid,p_comment uuid,p_ack boolean DEFAULT true) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid();
BEGIN
  IF uid IS NULL OR NOT private.is_staff(uid) THEN RAISE EXCEPTION 'غير مصرح'; END IF;
  PERFORM 1 FROM public.staff_chat_comments c JOIN public.staff_chat_messages m ON m.id=c.message_id
    WHERE c.id=p_comment AND m.id=p_message AND m.deleted_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM public.staff_chat_hidden h WHERE h.message_id=m.id AND h.user_id=uid) FOR UPDATE OF c;
  IF NOT FOUND THEN RAISE EXCEPTION 'التعليق غير متاح'; END IF;
  IF p_ack THEN
    UPDATE public.staff_chat_comment_receipts SET read_at=clock_timestamp() WHERE comment_id=p_comment AND user_id=uid AND read_at IS NULL;
  END IF;
  UPDATE public.staff_chat_comment_notifications SET seen_at=clock_timestamp() WHERE comment_id=p_comment AND user_id=uid AND seen_at IS NULL;
  RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_comment_ack(uuid,uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_comment_ack(uuid,uuid,boolean) TO authenticated;

-- Wrap, do not replace, the main group's status contract. Synthetic pending entries retain the parent message id.
CREATE FUNCTION public.staff_chat_status_v2() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); base jsonb; pending_comments jsonb; notices jsonb;
BEGIN
  base:=public.staff_chat_status();
  IF NOT coalesce((base->>'enabled')::boolean,false) THEN RETURN base; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',c.message_id,'comment_id',c.id,'sender_id',c.sender_id,'sender_name',c.sender_name,
    'body',c.body,'created_at',c.created_at,'mandatory',true,'deleted_at',NULL,'edited_at',NULL,'attachments','[]'::jsonb,
    'mentions',c.mentions,'mandatory_mentions',c.mandatory_mentions,'poll',NULL,'votes','[]'::jsonb) ORDER BY c.created_at,c.id),'[]') INTO pending_comments
  FROM public.staff_chat_comment_receipts r JOIN public.staff_chat_comments c ON c.id=r.comment_id
    JOIN public.staff_chat_messages m ON m.id=c.message_id
  WHERE r.user_id=uid AND r.read_at IS NULL AND c.mandatory AND m.deleted_at IS NULL AND NOT private.is_admin(uid);
  SELECT coalesce(jsonb_agg(jsonb_build_object('message_id',c.message_id,'comment_id',c.id,'body',left(c.body,160)) ORDER BY c.created_at,c.id),'[]') INTO notices
  FROM public.staff_chat_comment_notifications n JOIN public.staff_chat_comments c ON c.id=n.comment_id
    JOIN public.staff_chat_messages m ON m.id=c.message_id WHERE n.user_id=uid AND n.seen_at IS NULL AND m.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.staff_chat_hidden h WHERE h.message_id=m.id AND h.user_id=uid);
  RETURN base || jsonb_build_object('commentTargeting',true,'pending',coalesce(base->'pending','[]') || pending_comments,
    'notifications',coalesce(base->'notifications','[]') || notices);
END $$;
REVOKE ALL ON FUNCTION public.staff_chat_status_v2() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_chat_status_v2() TO authenticated;
COMMIT;