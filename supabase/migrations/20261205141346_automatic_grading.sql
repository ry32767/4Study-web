alter table public.attempts
  drop constraint attempts_grading_check,
  add constraint attempts_grading_check
    check (grading in ('self', 'school', 'ungraded', 'auto'));
