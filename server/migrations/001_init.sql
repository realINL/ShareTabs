create table if not exists listings (
  site        text        not null check (site in ('avito', 'cian')),
  external_id text        not null check (char_length(external_id) between 1 and 64),
  url         text        not null check (url ~ '^https?://'),
  title       text                 check (title is null or char_length(title) <= 300),
  status      text        not null check (status in ('seen', 'interesting', 'contacted', 'rejected', 'bought')),
  comment     text                 check (comment is null or char_length(comment) <= 500),
  author      text        not null check (char_length(author) between 1 and 32),
  created_at  timestamptz not null default date_trunc('milliseconds', now()),
  updated_at  timestamptz not null default date_trunc('milliseconds', now()),
  primary key (site, external_id)
);

create index if not exists listings_updated_at_idx on listings (updated_at desc);
create index if not exists listings_status_idx on listings (status);
