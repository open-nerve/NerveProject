-- An emoji in a view's icon is its value alone, as in a project's (00062); the check is 00052's without the address.

-- +goose Up
ALTER TABLE issue_views DROP CONSTRAINT issue_views_logo_props_check;
UPDATE issue_views SET logo_props = logo_props #- '{emoji,url}' WHERE (logo_props -> 'emoji') ? 'url';
ALTER TABLE issue_views ADD CONSTRAINT issue_views_logo_props_check CHECK (CASE WHEN jsonb_typeof(logo_props) = 'object' THEN
            (logo_props - array['in_use', 'emoji', 'icon']) = '{}'::jsonb
        AND (NOT logo_props ? 'in_use' OR logo_props -> 'in_use' IN ('"emoji"'::jsonb, '"icon"'::jsonb))
        AND (NOT logo_props ? 'emoji' OR CASE WHEN jsonb_typeof(logo_props -> 'emoji') = 'object' THEN
                ((logo_props -> 'emoji') - array['value']) = '{}'::jsonb
            AND (NOT (logo_props -> 'emoji') ? 'value' OR jsonb_typeof(logo_props -> 'emoji' -> 'value') = 'string')
          ELSE false END)
        AND (NOT logo_props ? 'icon' OR CASE WHEN jsonb_typeof(logo_props -> 'icon') = 'object' THEN
                ((logo_props -> 'icon') - array['name', 'color', 'background_color']) = '{}'::jsonb
            AND (NOT (logo_props -> 'icon') ? 'name' OR jsonb_typeof(logo_props -> 'icon' -> 'name') = 'string')
            AND (NOT (logo_props -> 'icon') ? 'color' OR jsonb_typeof(logo_props -> 'icon' -> 'color') = 'string')
            AND (NOT (logo_props -> 'icon') ? 'background_color'
                 OR jsonb_typeof(logo_props -> 'icon' -> 'background_color') = 'string')
          ELSE false END)
      ELSE false END);

-- +goose Down
ALTER TABLE issue_views DROP CONSTRAINT issue_views_logo_props_check;
ALTER TABLE issue_views ADD CONSTRAINT issue_views_logo_props_check CHECK (CASE WHEN jsonb_typeof(logo_props) = 'object' THEN
            (logo_props - array['in_use', 'emoji', 'icon']) = '{}'::jsonb
        AND (NOT logo_props ? 'in_use' OR logo_props -> 'in_use' IN ('"emoji"'::jsonb, '"icon"'::jsonb))
        AND (NOT logo_props ? 'emoji' OR CASE WHEN jsonb_typeof(logo_props -> 'emoji') = 'object' THEN
                ((logo_props -> 'emoji') - array['value', 'url']) = '{}'::jsonb
            AND (NOT (logo_props -> 'emoji') ? 'value' OR jsonb_typeof(logo_props -> 'emoji' -> 'value') = 'string')
            AND (NOT (logo_props -> 'emoji') ? 'url' OR jsonb_typeof(logo_props -> 'emoji' -> 'url') = 'string')
          ELSE false END)
        AND (NOT logo_props ? 'icon' OR CASE WHEN jsonb_typeof(logo_props -> 'icon') = 'object' THEN
                ((logo_props -> 'icon') - array['name', 'color', 'background_color']) = '{}'::jsonb
            AND (NOT (logo_props -> 'icon') ? 'name' OR jsonb_typeof(logo_props -> 'icon' -> 'name') = 'string')
            AND (NOT (logo_props -> 'icon') ? 'color' OR jsonb_typeof(logo_props -> 'icon' -> 'color') = 'string')
            AND (NOT (logo_props -> 'icon') ? 'background_color'
                 OR jsonb_typeof(logo_props -> 'icon' -> 'background_color') = 'string')
          ELSE false END)
      ELSE false END);
