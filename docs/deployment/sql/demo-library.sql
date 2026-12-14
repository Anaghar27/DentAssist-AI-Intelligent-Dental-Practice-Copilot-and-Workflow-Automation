-- Candidate portfolio library for owner review and approval before applying to dentassist-demo.
-- Exact excerpts from the initialized public source revisions. No visitors can publish.
begin;
do $library$
declare
  article record;
  source_chunk uuid;
  body jsonb;
begin
  for article in select * from (values
    ('oral-hygiene', 'Brushing and cleaning between teeth',
      'Brushing with fluoride toothpaste twice a day is a basic part of oral hygiene.',
      'Cleaning between teeth daily removes buildup where a toothbrush may not reach.'),
    ('dry-mouth', 'Dry mouth and saliva',
      'Dry mouth, also known as xerostomia, occurs when there is too little saliva to keep the mouth moist.',
      'Saliva helps with swallowing and protects teeth against decay.'),
    ('dental-sealants', 'Dental sealants',
      'Dental sealants are thin coatings placed on the chewing surfaces of back teeth.',
      'They cover pits and grooves where food and bacteria can collect.'),
    ('fluoride', 'Fluoride and enamel',
      'Fluoride is a mineral that helps prevent tooth decay.',
      'It helps restore minerals to enamel during the early stages of decay.')
  ) v(topic, title, first_quote, second_quote)
  loop
    select c.id into strict source_chunk
    from public.knowledge_chunks c join public.knowledge_sources s on s.id = c.source_id
    where s.logical_key = article.topic and s.source_revision = 1 and s.is_active and s.audience = 'public'
      and s.embedding_space = 'mock-token-hash-v1' and c.embedding_model = s.embedding_space
      and strpos(c.content, article.first_quote) > 0 and strpos(c.content, article.second_quote) > 0;
    body := jsonb_build_object('title', article.title, 'summary', article.first_quote, 'sections', jsonb_build_array(
      jsonb_build_object('heading','Overview', 'paragraphs',jsonb_build_array(article.first_quote,article.second_quote),
        'citationRefs',jsonb_build_array(jsonb_build_object('chunkId',source_chunk,'quote',article.first_quote),
          jsonb_build_object('chunkId',source_chunk,'quote',article.second_quote)))));
    perform private.assert_education_content(body);
    insert into private.public_demo_library (slug,content) values (article.topic,body)
      on conflict (slug) do nothing;
    if not exists (select 1 from private.public_demo_library where slug = article.topic and content = body) then
      raise exception 'existing library snapshot is different';
    end if;
  end loop;
end;
$library$;
commit;
