alter table co_publications add column change_field text not null default 'title' check(change_field in ('title','price'));
alter table co_publications add column currency text not null default '';
