alter table private.public_demo_library
  drop constraint public_demo_library_slug_check,
  add constraint public_demo_library_slug_check check (slug in (
    'oral-hygiene','dry-mouth','dental-sealants','fluoride',
    'tooth-decay', 'gum-disease', 'diabetes', 'oral-cancer'
  ));
