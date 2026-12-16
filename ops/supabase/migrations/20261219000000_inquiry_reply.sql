-- お問い合わせへの返信（管理画面で下書き→確認→info@ から送信）
alter table inquiries add column if not exists reply_draft text not null default '';
alter table inquiries add column if not exists reply_text text not null default '';
alter table inquiries add column if not exists replied_at timestamptz;
