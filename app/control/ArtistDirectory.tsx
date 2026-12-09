"use client";

import { useState } from "react";
import type { Band, Directory, DirectoryChange, Musician } from "./directory-model";
import styles from "./control.module.css";

type Booking = { id: string; act: string; date: string };
type Draft = ({ kind: "band" } & Band | { kind: "musician" } & Musician) & { create: boolean };

type Props = {
  bookings: Booking[];
  directory: Directory;
  editable: boolean;
  query: string;
  onBooking: (id: string) => void;
  onSave: (change: DirectoryChange) => Promise<void>;
};

export default function ArtistDirectory({ bookings, directory, editable, query, onBooking, onSave }: Props) {
  const { bands, musicians } = directory;
  const [mode, setMode] = useState<"Musicians" | "Bands">("Musicians");
  const [band, setBand] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const search = query.toLowerCase();
  const bandNames = (profile: Musician) => bands.filter(item => profile.bandIds.includes(item.id)).map(item => item.name);
  const related = (names: string[]) => bookings.filter(booking => names.includes(booking.act));
  const filtered = musicians.filter(profile => (!band || profile.bandIds.includes(band)) &&
    [profile.name, profile.instrument, ...bandNames(profile)].join(" ").toLowerCase().includes(search));
  const history = draft ? related(draft.kind === "band" ? [draft.name] : bandNames(draft)) : [];
  const availableActs = [...new Set(bookings.map(booking => booking.act))].filter(name => !bands.some(item => item.name === name));

  function open(record: Draft) {
    setMessage("");
    setDraft(record);
  }
  async function save(change: Draft) {
    if (!editable || pending) return;
    setPending(true);
    setMessage("");
    try {
      await onSave(change);
      setDraft(null);
      setMessage(change.kind === "band" ? "Band saved." : "Musician saved.");
    } catch (issue) {
      setMessage(issue instanceof Error ? issue.message : "Could not save this record.");
    } finally { setPending(false); }
  }

  return <article className={styles.directory}>
    <div className={styles.listHead}>
      <h2>Artist directory</h2>
      <div className={styles.segments} aria-label="Directory view">
        <button aria-pressed={mode === "Musicians"} onClick={() => { setMode("Musicians"); setBand(""); }}>Musicians ({musicians.length})</button>
        <button aria-pressed={mode === "Bands"} onClick={() => { setMode("Bands"); setBand(""); }}>Bands ({bands.length})</button>
      </div>
      {editable && <button className={styles.primary} onClick={() => open(mode === "Bands"
        ? { kind: "band", create: true, id: crypto.randomUUID(), name: "" }
        : { kind: "musician", create: true, id: crypto.randomUUID(), name: "", instrument: "", bandIds: band ? [band] : [], note: "" })}>
        {mode === "Bands" ? "+ Demo band" : "+ Demo musician"}
      </button>}
    </div>
    <p>Fictional profiles only. Related bookings show band history.</p>
    {message && !draft && <p role="status">{message}</p>}
    {mode === "Bands" ? <div className={styles.board}>
      {bands.filter(item => item.name.toLowerCase().includes(search)).map(item => <article key={item.id}>
        <h3>{item.name}</h3><p>{musicians.filter(profile => profile.bandIds.includes(item.id)).length} members · {related([item.name]).length} bookings</p>
        <button onClick={() => { setBand(item.id); setMode("Musicians"); }}>View members</button>
        <button onClick={() => open({ ...item, kind: "band", create: false })}>{editable ? "Edit band" : "View band"}</button>
      </article>)}
      {!bands.length && <p>No bands saved for this venue.</p>}
    </div> : <>
      <label className={styles.toolbar}>Band filter <select value={band} onChange={event => setBand(event.target.value)}>
        <option value="">All bands</option>{bands.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <div className={styles.tableWrap}><table>
        <thead><tr><th>Musician</th><th>Instrument</th><th>Band memberships</th><th>Related bookings</th></tr></thead>
        <tbody>{filtered.map(profile => <tr key={profile.id}>
          <td><button className={styles.act} onClick={() => open({ ...profile, kind: "musician", create: false })}>{profile.name}</button></td>
          <td>{profile.instrument}</td><td>{bandNames(profile).join(", ") || "Independent"}</td><td>{related(bandNames(profile)).length}</td>
        </tr>)}</tbody>
      </table>{!filtered.length && <p>No matching musicians.</p>}</div>
    </>}
    {draft && <div className={styles.overlay}><form className={styles.drawer} onSubmit={event => { event.preventDefault(); void save(draft); }}>
      <header><h2>{draft.kind === "band" ? "Demo band" : "Demo musician profile"}</h2><button type="button" disabled={pending} onClick={() => setDraft(null)}>Close</button></header>
      <label>Fictional name<input required maxLength={160} value={draft.name} readOnly={!editable || pending} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
      {draft.kind === "band" && draft.create && availableActs.length > 0 && <label>Use a demo booking act
        <select disabled={pending} value={availableActs.includes(draft.name) ? draft.name : ""} onChange={event => setDraft({ ...draft, name: event.target.value })}>
          <option value="">Choose an act</option>{availableActs.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>}
      {draft.kind === "musician" && <>
        <label>Instrument<input maxLength={100} value={draft.instrument} readOnly={!editable || pending} onChange={event => setDraft({ ...draft, instrument: event.target.value })} /></label>
        <h3>Band memberships</h3>
        {bands.map(item => <label key={item.id}><input type="checkbox" disabled={!editable || pending} checked={draft.bandIds.includes(item.id)}
          onChange={event => setDraft({ ...draft, bandIds: event.target.checked ? [...draft.bandIds, item.id] : draft.bandIds.filter(id => id !== item.id) })} />{item.name}</label>)}
        <label>Demo notes<input maxLength={1000} value={draft.note} readOnly={!editable || pending} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
      </>}
      {editable && <button className={styles.primary} disabled={pending}>{pending ? "Saving…" : draft.kind === "band" ? "Save band" : "Save profile"}</button>}
      {message && <p role="alert">{message}</p>}
      <h3>Related band bookings</h3>
      {history.map(booking => <button type="button" key={booking.id} disabled={pending} onClick={() => { setDraft(null); onBooking(booking.id); }}>{booking.date} · {booking.act}</button>)}
    </form></div>}
  </article>;
}
