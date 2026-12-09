import type { DirectoryChange } from "./directory-model";

export type ControlQuery = { query: string; params: string[] };

export function directoryScope(actor = "", venue = ""): ControlQuery[] {
  return [
    { query: "SET LOCAL ROLE control_directory", params: [] },
    { query: "SELECT set_config('stagebook.actor',$1,true), set_config('stagebook.venue',$2,true)", params: [actor, venue] },
  ];
}

export const membershipsQuery: ControlQuery = {
  query: `SELECT v.id, v.name, m.role FROM stagebook_control.memberships m
    JOIN stagebook_control.venues v ON v.id = m.venue_id
    WHERE m.role IN ('admin','booker','finance') ORDER BY v.name, v.id`,
  params: [],
};

export const directoryQueries: ControlQuery[] = [
  { query: `SELECT id, name FROM stagebook_control.bands ORDER BY lower(name), id`, params: [] },
  { query: `SELECT m.id, m.display_name, m.instrument, m.note,
      COALESCE((SELECT json_agg(bm.band_id ORDER BY bm.band_id) FROM stagebook_control.band_members bm
        WHERE bm.venue_id = m.venue_id AND bm.musician_id = m.id), '[]'::json)::text
    FROM stagebook_control.musicians m ORDER BY lower(m.display_name), m.id`, params: [] },
];

export function directoryWriteQueries(venue: string, change: DirectoryChange): ControlQuery[] {
  if (change.kind === "band") return [{
    query: change.create
      ? `INSERT INTO stagebook_control.bands (venue_id,id,name) VALUES ($1,$2,$3) RETURNING id`
      : `UPDATE stagebook_control.bands SET name=$3 WHERE venue_id=$1 AND id=$2 RETURNING id`,
    params: [venue, change.id, change.name],
  }];
  return [
    { query: `WITH saved AS (${change.create
        ? `INSERT INTO stagebook_control.musicians (venue_id,id,display_name,instrument,note)
           VALUES ($1,$2,$3,$4,$5) RETURNING id`
        : `UPDATE stagebook_control.musicians SET display_name=$3, instrument=$4, note=$5 WHERE venue_id=$1 AND id=$2 RETURNING id`})
        SELECT set_config('stagebook.saved_musician', COALESCE((SELECT id::text FROM saved), ''), true)`,
      params: [venue, change.id, change.name, change.instrument, change.note] },
    // The profile write holds its row lock until these link updates commit.
    { query: `DELETE FROM stagebook_control.band_members WHERE venue_id=$1 AND musician_id=$2
        AND current_setting('stagebook.saved_musician',true) = musician_id::text
        AND NOT (band_id = ANY(ARRAY(SELECT jsonb_array_elements_text($3::jsonb)::uuid)))`,
      params: [venue, change.id, JSON.stringify(change.bandIds)] },
    { query: `INSERT INTO stagebook_control.band_members (venue_id,band_id,musician_id)
        SELECT m.venue_id, wanted.band_id::uuid, m.id FROM stagebook_control.musicians m
        CROSS JOIN jsonb_array_elements_text($3::jsonb) AS wanted(band_id)
        WHERE m.venue_id=$1 AND m.id=$2 AND current_setting('stagebook.saved_musician',true) = m.id::text
        ON CONFLICT DO NOTHING`,
      params: [venue, change.id, JSON.stringify(change.bandIds)] },
  ];
}
