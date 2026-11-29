alter table listings
  add column if not exists url_key text generated always as (split_part(url, '?', 1)) stored;

create index if not exists listings_site_url_key_idx on listings (site, url_key);
