-- An emoji's code is stored in one spelling (the issue module's reactionCode): with the variation selector, 65039, where
-- the web's picker writes it. What the web stored is so already. A program may have left it out: its reactions, not
-- deleted, are written anew here, or they would be counted apart and could not be taken back. Of one account's two of
-- the same emoji on one thing, the first stays.

-- +goose Up
-- The migrator's connections are of nerve's pool, whose force_custom_plan plans the function's body again at each of its
-- calls, two for every reaction: some 135 seconds for a million of them, and 23 with one plan kept.
SET LOCAL plan_cache_mode = auto;
CREATE FUNCTION reaction_code(code text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    WITH points AS (
        SELECT point::int AS point, row_number() OVER w AS nth, lead(point::int) OVER w AS next, count(*) OVER () AS points
        FROM string_to_table(code, '-') WITH ORDINALITY AS part (point, place) WHERE point::int <> 65039 WINDOW w AS (ORDER BY place)
    ), written AS (
        SELECT string_agg(point || CASE WHEN point = ANY (ARRAY[ -- look like text without the selector
        35, 42, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 169, 174, 8252, 8265, 8482, 8505, 8596, 8597, 8598, 8599,
        8600, 8601, 8617, 8618, 9000, 9167, 9197, 9198, 9199, 9201, 9202, 9208, 9209, 9210, 9410, 9642, 9643, 9654,
        9664, 9723, 9724, 9728, 9729, 9730, 9731, 9732, 9742, 9745, 9752, 9757, 9760, 9762, 9763, 9766, 9770, 9774,
        9775, 9784, 9785, 9786, 9792, 9794, 9823, 9824, 9827, 9829, 9830, 9832, 9851, 9854, 9874, 9876, 9877, 9878,
        9879, 9881, 9883, 9884, 9888, 9895, 9904, 9905, 9928, 9935, 9937, 9939, 9961, 9968, 9969, 9972, 9975, 9976,
        9977, 9986, 9992, 9993, 9996, 9997, 9999, 10002, 10004, 10006, 10013, 10017, 10035, 10036, 10052, 10055,
        10083, 10084, 10145, 10548, 10549, 11013, 11014, 11015, 12336, 12349, 12951, 12953, 127344, 127345, 127358,
        127359, 127490, 127543, 127777, 127780, 127781, 127782, 127783, 127784, 127785, 127786, 127787, 127788,
        127798, 127869, 127894, 127895, 127897, 127898, 127899, 127902, 127903, 127947, 127948, 127949, 127950,
        127956, 127957, 127958, 127959, 127960, 127961, 127962, 127963, 127964, 127965, 127966, 127967, 127987,
        127989, 127991, 128063, 128065, 128253, 128329, 128330, 128367, 128368, 128371, 128372, 128373, 128374,
        128375, 128376, 128377, 128391, 128394, 128395, 128396, 128397, 128400, 128421, 128424, 128433, 128434,
        128444, 128450, 128451, 128452, 128465, 128466, 128467, 128476, 128477, 128478, 128481, 128483, 128488,
        128495, 128499, 128506, 128715, 128717, 128718, 128719, 128736, 128737, 128738, 128739, 128740, 128741,
        128745, 128752, 128755
            ]) AND (points = 1 OR next IS NULL OR next NOT BETWEEN 127995 AND 127999)
            OR points = 1 AND point = ANY (ARRAY[ -- look like an emoji all the same
        8986, 8987, 9193, 9194, 9195, 9196, 9200, 9203, 9725, 9726, 9748, 9749, 9800, 9801, 9802, 9803, 9804, 9805,
        9806, 9807, 9808, 9809, 9810, 9811, 9855, 9875, 9889, 9898, 9899, 9917, 9918, 9924, 9925, 9934, 9940, 9962,
        9970, 9971, 9973, 9978, 9981, 9989, 9994, 9995, 10024, 10060, 10062, 10067, 10068, 10069, 10071, 10133, 10134,
        10135, 10160, 10175, 11035, 11036, 11088, 11093, 126980, 127514, 127535, 127757, 127758, 127759, 127765,
        127772, 127864, 127891, 127911, 127916, 127917, 127918, 127938, 127940, 127942, 127946, 127968, 127981,
        128008, 128021, 128031, 128038, 128066, 128070, 128071, 128072, 128073, 128077, 128078, 128083, 128106,
        128125, 128163, 128176, 128179, 128187, 128191, 128203, 128218, 128223, 128228, 128229, 128230, 128234,
        128235, 128236, 128237, 128247, 128249, 128250, 128251, 128264, 128269, 128274, 128275, 128336, 128337,
        128338, 128339, 128340, 128341, 128342, 128343, 128344, 128345, 128346, 128347, 128348, 128349, 128350,
        128351, 128352, 128353, 128354, 128355, 128356, 128357, 128358, 128359, 128528, 128647, 128653, 128657,
        128660, 128664, 128685, 128690, 128697, 128698, 128700
            ]) THEN '-65039' ELSE '' END, '-' ORDER BY nth) AS code
        FROM points
    )
    SELECT CASE WHEN written.code ~ '^[0-9]{1,7}(-[0-9]{1,7}){0,15}$' AND length(written.code) <= 128 THEN written.code ELSE $1 END FROM written
$$;
UPDATE issue_reactions r SET deleted_at = now(), updated_at = now()
FROM (SELECT id, row_number() OVER (PARTITION BY issue_id, actor_id, reaction_code(reaction) ORDER BY created_at, id) AS nth
      FROM issue_reactions WHERE deleted_at IS NULL) given
WHERE given.id = r.id AND given.nth > 1;
UPDATE issue_reactions SET reaction = reaction_code(reaction) WHERE deleted_at IS NULL AND reaction <> reaction_code(reaction);
UPDATE comment_reactions r SET deleted_at = now(), updated_at = now()
FROM (SELECT id, row_number() OVER (PARTITION BY comment_id, actor_id, reaction_code(reaction) ORDER BY created_at, id) AS nth
      FROM comment_reactions WHERE deleted_at IS NULL) given
WHERE given.id = r.id AND given.nth > 1;
UPDATE comment_reactions SET reaction = reaction_code(reaction) WHERE deleted_at IS NULL AND reaction <> reaction_code(reaction);
DROP FUNCTION reaction_code(text);

-- +goose Down
SELECT 1; -- nothing tells which reactions were written otherwise
