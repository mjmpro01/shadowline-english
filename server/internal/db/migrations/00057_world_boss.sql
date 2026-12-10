-- +goose Up
-- The week's boss: every learner takes it on together.

alter table duels drop constraint duels_kind_check;
alter table duels add constraint duels_kind_check check (kind in ('tower', 'pvp', 'boss'));

-- One a week: who it is, its shared health, the damage done to it so far.
create table world_bosses (
  week        date primary key,
  character   text not null,
  hp_max      int  not null check (hp_max > 0),
  damage      int  not null default 0,
  defeated_at timestamptz,
  settled_at  timestamptz
);

-- What each learner did to it.
create table world_boss_hits (
  week    date not null references world_bosses(week) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  damage  int  not null default 0,
  fights  int  not null default 0,
  last_at timestamptz not null default now(),
  primary key (week, user_id)
);
create index world_boss_hits_damage_idx on world_boss_hits (week, damage desc);

-- What each was paid once the week was over.
create table world_boss_awards (
  week    date not null,
  user_id uuid not null references users(id) on delete cascade,
  rank    int  not null,
  coins   int  not null,
  primary key (week, user_id)
);

-- +goose Down
drop table world_boss_awards;
drop table world_boss_hits;
drop table world_bosses;
delete from duels where kind = 'boss';
alter table duels drop constraint duels_kind_check;
alter table duels add constraint duels_kind_check check (kind in ('tower', 'pvp'));
