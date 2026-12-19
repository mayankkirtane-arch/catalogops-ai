-- Opt-in only. Keep the previous formatting-only output for an owner rollback.
create table if not exists co_shopify_outputs (
  monitor_id text primary key references co_feed_outputs(monitor_id) on delete cascade,
  connection_id text not null references co_provider_connections(id) on delete cascade,
  authorized_by text not null,
  sync_at integer,
  original_csv text check(length(cast(original_csv as blob))<=524288)
);
create index if not exists co_shopify_outputs_connection on co_shopify_outputs(connection_id);

-- Disconnecting must not silently downgrade a shared output to formatting only.
create trigger if not exists co_shopify_disconnect before delete on co_provider_connections
when old.provider='shopify'
begin
  delete from co_feed_outputs where monitor_id in
    (select monitor_id from co_shopify_outputs where connection_id=old.id);
end;

-- Discard cached files and invalidate an in-flight check after a changed or failed sync.
create trigger if not exists co_shopify_output_changed after update of csv,last_error,summary on co_provider_connections
when new.provider='shopify' and (old.csv is not new.csv or new.last_error is not null or old.summary is not new.summary)
begin
  update co_feed_outputs set csv=null,checked_at=null,detail='Shopify changed or sync failed. Run a fresh check.',
    generation=lower(hex(randomblob(16))) where monitor_id in
    (select monitor_id from co_shopify_outputs where connection_id=new.id);
  update co_shopify_outputs set original_csv=null,sync_at=null where connection_id=new.id;
end;
