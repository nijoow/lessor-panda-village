-- Stop if more decorations have arrived since the removal was approved.
do $$
begin
  lock table public.wind_chime_leaves in access exclusive mode nowait;
  if exists (select 1 from public.wind_chime_leaves offset 1) then
    raise exception 'Decoration count changed. Review before retiring the chime table.';
  end if;
  drop table public.wind_chime_leaves restrict;
end
$$;
