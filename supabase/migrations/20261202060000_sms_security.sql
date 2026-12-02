-- Service-only counters/challenges. Locks serialize concurrent attempts and budget reservations.
BEGIN;
CREATE TABLE IF NOT EXISTS public.sms_dispatches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text NOT NULL, code_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '15 minutes',
 attempts integer NOT NULL DEFAULT 0, consumed_at timestamptz, status text NOT NULL DEFAULT 'reserved'
 CHECK(status IN ('reserved','sent','failed'))
);
CREATE INDEX IF NOT EXISTS sms_dispatches_phone_created ON public.sms_dispatches(phone,created_at DESC);
CREATE TABLE IF NOT EXISTS public.auth_request_limits (
 bucket text PRIMARY KEY, started_at timestamptz NOT NULL DEFAULT now(), requests integer NOT NULL DEFAULT 1
);
ALTER TABLE public.sms_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_request_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sms_dispatches,public.auth_request_limits FROM anon,authenticated;
GRANT ALL ON public.sms_dispatches,public.auth_request_limits TO service_role;

CREATE OR REPLACE FUNCTION public.check_auth_request_limit(bucket_key text, max_requests integer, window_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer;
BEGIN
 IF length(bucket_key)>200 OR max_requests<1 OR window_seconds<1 THEN RETURN false; END IF;
 INSERT INTO public.auth_request_limits AS l(bucket,requests) VALUES(bucket_key,1)
 ON CONFLICT(bucket) DO UPDATE SET
 requests=CASE WHEN l.started_at<now()-make_interval(secs=>window_seconds) THEN 1 ELSE l.requests+1 END,
 started_at=CASE WHEN l.started_at<now()-make_interval(secs=>window_seconds) THEN now() ELSE l.started_at END
 RETURNING requests INTO n;
 RETURN n<=max_requests;
END $$;

CREATE OR REPLACE FUNCTION public.reserve_sms_dispatch(target_phone text, target_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rid uuid;
BEGIN
 IF target_phone !~ '^\+861[3-9][0-9]{9}$' OR target_hash !~ '^[a-f0-9]{64}$' THEN
  RETURN jsonb_build_object('ok',false,'error','手机号格式不正确');
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('closet-sms-budget',0));
 -- Keep potential charges on failed/ambiguous sends in the budget as well.
 IF EXISTS(SELECT 1 FROM public.sms_dispatches WHERE phone=target_phone AND created_at>now()-interval '60 seconds') THEN
  RETURN jsonb_build_object('ok',false,'error','请等待60秒后重新获取验证码');
 END IF;
 IF (SELECT count(*) FROM public.sms_dispatches WHERE phone=target_phone AND created_at>now()-interval '24 hours')>=5 THEN
  RETURN jsonb_build_object('ok',false,'error','此号码今日验证码次数已达上限，请使用密码登录');
 END IF;
 IF (SELECT count(*) FROM public.sms_dispatches WHERE created_at>now()-interval '1 hour')>=10
 OR (SELECT count(*) FROM public.sms_dispatches WHERE created_at>now()-interval '24 hours')>=30 THEN
  RETURN jsonb_build_object('ok',false,'error','短信服务今日或当前时段名额已用完，请稍后重试或使用密码登录');
 END IF;
 INSERT INTO public.sms_dispatches(phone,code_hash) VALUES(target_phone,target_hash) RETURNING id INTO rid;
 DELETE FROM public.sms_dispatches WHERE created_at<now()-interval '7 days';
 DELETE FROM public.auth_request_limits WHERE started_at<now()-interval '2 days';
 RETURN jsonb_build_object('ok',true,'id',rid);
END $$;

CREATE OR REPLACE FUNCTION public.consume_sms_challenge(target_phone text, target_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.sms_dispatches;
BEGIN
 SELECT * INTO r FROM public.sms_dispatches WHERE phone=target_phone ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'error','请先获取验证码'); END IF;
 IF r.status<>'sent' OR r.expires_at<=now() OR r.consumed_at IS NOT NULL THEN
  RETURN jsonb_build_object('ok',false,'error','验证码已失效，请重新获取');
 END IF;
 IF r.attempts>=5 THEN RETURN jsonb_build_object('ok',false,'error','验证码错误次数已达上限，请重新获取'); END IF;
 IF r.code_hash<>target_hash THEN
  UPDATE public.sms_dispatches SET attempts=attempts+1 WHERE id=r.id;
  IF r.attempts>=4 THEN
   -- Invalidate the native challenge too, so callers cannot bypass the wrapper
   -- by switching to GoTrue's public verification endpoint after five failures.
   -- An old challenge finishing its fifth failure must not revoke a newer
   -- resend that committed while this request waited for the user-row lock.
   WITH invalidated AS (
    UPDATE auth.users SET confirmation_token='' WHERE phone=ltrim(target_phone,'+')
     AND confirmation_sent_at<=r.created_at+interval '2 seconds' RETURNING id
   ) DELETE FROM auth.one_time_tokens WHERE token_type='confirmation_token' AND user_id IN(SELECT id FROM invalidated);
  END IF;
  RETURN jsonb_build_object('ok',false,'error',CASE WHEN r.attempts>=4 THEN '验证码错误次数已达上限，请重新获取' ELSE '验证码错误' END);
 END IF;
 UPDATE public.sms_dispatches SET consumed_at=now() WHERE id=r.id;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.check_auth_request_limit(text,integer,integer),public.reserve_sms_dispatch(text,text),public.consume_sms_challenge(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.check_auth_request_limit(text,integer,integer),public.reserve_sms_dispatch(text,text),public.consume_sms_challenge(text,text) TO service_role;
COMMIT;
