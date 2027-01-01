-- Undo of 20270102010000_follow_up_reminders.sql. Only settings and keys are lost. The two extensions stay: something else may use them by then.
select cron.unschedule('crm-follow-up-reminders');
delete from vault.secrets where name like 'crm\_resend\_%';
drop function public.test_reminder(), public.set_reminders(boolean, time, text), public.send_follow_up_reminders(timestamptz), public.reminder_mail(uuid, text, text), public.reminder_text(text);
drop table public.reminder_sends, public.reminder_settings;
