-- الجزء 19: القنوات الخمس بألوانها

begin;

-- القنوات بألوانها (كما في النموذج الحي)
insert into channels (name, color) values
  ('Impression',   '#3b82f6'),
  ('Sérigraphie',  '#f59e0b'),
  ('Objets pub',   '#10b981'),
  ('Grand format', '#8b5cf6'),
  ('Sous-traitance','#ef4444')
on conflict (name) do nothing;

commit;

-- sync:1797149920809
