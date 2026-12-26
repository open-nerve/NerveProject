-- An emoji in a project's icon is its value alone. The stored shape also took the address of a custom emoji, which no
-- program ever set or showed; the check is 00010's without it.

-- +goose Up
ALTER TABLE projects DROP CONSTRAINT projects_logo_props_check;
UPDATE projects SET logo_props = logo_props #- '{emoji,url}' WHERE (logo_props -> 'emoji') ? 'url';
ALTER TABLE projects ADD CONSTRAINT projects_logo_props_check CHECK (CASE WHEN jsonb_typeof(logo_props) = 'object' THEN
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
ALTER TABLE projects DROP CONSTRAINT projects_logo_props_check;
ALTER TABLE projects ADD CONSTRAINT projects_logo_props_check CHECK (CASE WHEN jsonb_typeof(logo_props) = 'object' THEN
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
