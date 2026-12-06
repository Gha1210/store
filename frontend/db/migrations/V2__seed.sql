INSERT INTO categories (name, slug, sort_order) VALUES
  ('جاكيتات', 'jackets', 1),
  ('بلايز',   'blouses', 2),
  ('فساتين',  'dresses', 3),
  ('تريننغ',  'tracksuits', 4);

-- Placeholder values: change them from the admin settings later
INSERT INTO app_settings (`key`, value) VALUES
  ('delivery_fee', '0.00'),
  ('cliq_alias',   '');
