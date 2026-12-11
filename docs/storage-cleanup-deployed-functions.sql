-- Read-only snapshot of deployed functions, not a standalone migration.
-- Requires existing cleanup log/token tables and explicit grants.
CREATE OR REPLACE FUNCTION public.if_document_copy_auth(p_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$begin
update public.if_document_copy_cleanup_tokens set used_at=clock_timestamp() where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and expires_at>now() and used_at is null;return found;end$function$;

CREATE OR REPLACE FUNCTION public.if_document_copy_candidates()
 RETURNS TABLE(source_path text, target_path text, request_id uuid, bytes bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
with ev as(select request_id,captured_at,event_type,snapshot->>'status' st,lag(snapshot->>'status') over(partition by request_id order by captured_at,id) prev from public.insurer_request_events),
eligible as(select r.id from public.insurance_requests r join ev e on e.request_id=r.id and e.st='policy_available' and e.prev is not null and e.prev<>e.st and e.event_type='change' where r.status='policy_available' group by r.id having max(e.captured_at)<=now()-interval '48 hours')
select distinct s.name,t.name,e.id,(s.metadata->>'size')::bigint
from eligible e join public.uploaded_documents d on d.request_id=e.id join public.document_preparations p on p.storage_path=d.storage_path and p.request_id=e.id
join public.document_preparations sp on sp.storage_path=p.source_path and sp.request_id=e.id
join storage.objects s on s.bucket_id='insurance-documents' and s.name=p.source_path join storage.objects t on t.bucket_id=s.bucket_id and t.name=d.storage_path
where d.document_type in ('passport','kimlik_front','kimlik_back','payment_receipt','insurance_policy_year_1','insurance_policy_year_2') and (d.document_type not in ('insurance_policy_year_1','insurance_policy_year_2') or exists(select 1 from public.insurance_policies ip where ip.request_id=e.id and ip.storage_path=t.name)) and sp.state in ('prepared','deleting') and sp.expires_at<=now() and p.state='adopted' and p.expires_at<=now()
and s.name like 'pending/%' and t.name like e.id::text||'/%' and s.metadata->>'size' ~ '^[0-9]+$' and (s.metadata->>'size')::bigint between 1 and 10000000 and s.metadata->>'size'=t.metadata->>'size'
and coalesce(s.metadata->>'eTag',s.metadata->>'etag')=coalesce(t.metadata->>'eTag',t.metadata->>'etag')
and not exists(select 1 from public.uploaded_documents x where x.storage_path=s.name)
and not exists(select 1 from public.insurance_policies x where x.storage_path=s.name)
and not exists(select 1 from public.client_refunds x where x.proof_path=s.name)
and not exists(select 1 from public.cancelled_archive_files x where x.bucket_id='insurance-documents' and x.storage_path=s.name)
and not exists(select 1 from public.document_preparations x where x.source_path=s.name and x.storage_path<>t.name)
and not exists(select 1 from public.partner_request_drafts x where strpos(x.payload::text,s.name)>0)
and not exists(select 1 from public.partner_submission_operations x where strpos(x.payload::text,s.name)>0 or strpos(x.result::text,s.name)>0)
and not exists(select 1 from public.workflow_operations x where strpos(x.payload::text,s.name)>0 or strpos(x.result::text,s.name)>0)
and not exists(select 1 from public.notification_outbox x where strpos(x.payload::text,s.name)>0)
and not exists(select 1 from public.if_document_copy_cleanup_log l where l.storage_path=s.name)
$function$;

CREATE OR REPLACE FUNCTION public.if_document_copy_check(p_source text, p_target text, p_request uuid, p_bytes bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
select exists(select 1 from public.if_document_copy_candidates() c join public.document_preparations p on p.storage_path=c.source_path where c.source_path=p_source and c.target_path=p_target and c.request_id=p_request and c.bytes=p_bytes and p.state='deleting' and p.leased_at>now()-interval '5 minutes')
$function$;

CREATE OR REPLACE FUNCTION public.if_document_copy_claim()
 RETURNS TABLE(source_path text, target_path text, request_id uuid, bytes bigint)
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
with candidates as (select c.* from public.if_document_copy_candidates() c join public.document_preparations p on p.storage_path=c.source_path where p.state='prepared' and p.leased_at is null order by c.source_path limit 20 for update of p skip locked),
claimed as(update public.document_preparations p set state='deleting',leased_at=clock_timestamp() from candidates c where p.storage_path=c.source_path returning p.storage_path)
select c.* from candidates c join claimed x on x.storage_path=c.source_path
$function$;

CREATE OR REPLACE FUNCTION public.if_document_copy_dispatch()
 RETURNS bigint
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare token text:=gen_random_uuid()::text||gen_random_uuid()::text; rid bigint;
begin
if exists(select 1 from public.if_document_copy_cleanup_tokens where finished_at is null and expires_at>now()) then return null;end if;
if not exists(select 1 from public.if_document_copy_candidates() c join public.document_preparations p on p.storage_path=c.source_path where p.state='prepared' and p.leased_at is null) then return null;end if;
insert into public.if_document_copy_cleanup_tokens(token_hash,expires_at) values(encode(sha256(convert_to(token,'UTF8')),'hex'),now()+interval '5 minutes');
select net.http_post(url:='https://ozsvvvuoxberghwhcect.supabase.co/functions/v1/if-document-copy-cleanup',headers:=jsonb_build_object('Content-Type','application/json'),body:=jsonb_build_object('token',token),timeout_milliseconds:=120000) into rid;return rid;
end $function$;

CREATE OR REPLACE FUNCTION public.if_document_copy_finish(p_source text, p_request uuid, p_bytes bigint, p_removed boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
if p_source not like 'pending/%' or not exists(select 1 from public.document_preparations p where p.storage_path=p_source and p.request_id=p_request and p.state='deleting') then return false; end if;
if p_removed and exists(select 1 from storage.objects o where o.bucket_id='insurance-documents' and o.name=p_source) then return false; end if;
insert into public.if_document_copy_cleanup_log(storage_path,request_id,bytes,outcome) values(p_source,p_request,p_bytes,case when p_removed then 'removed' else 'blocked' end) on conflict do nothing;
update public.document_preparations set state=case when p_removed then 'deleted' else 'prepared' end,leased_at=null where storage_path=p_source and state='deleting';
return true;
end $function$;

CREATE OR REPLACE FUNCTION public.if_document_copy_result(p_token text, p_result jsonb)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$update public.if_document_copy_cleanup_tokens set finished_at=clock_timestamp(),result=p_result where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and used_at is not null and finished_at is null$function$;
