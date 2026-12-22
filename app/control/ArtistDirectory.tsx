"use client";

import { useState } from "react";
import { CalmDialog } from "@/components/CalmBookings";
import { initials } from "@/components/ControlForms";
import { StageArt } from "@/components/StageArt";
import type { Band, Directory, DirectoryChange, Musician, VenueMembership } from "./directory-model";

type Draft = ({ kind: "band" } & Band | { kind: "musician" } & Musician) & { create: boolean };

type Props = {
  directory: Directory;
  editable: boolean;
  venue: VenueMembership;
  query: string;
  onQuery: (value: string) => void;
  onSave: (change: DirectoryChange) => Promise<void>;
};

export default function ArtistDirectory({ directory, venue, editable, query, onQuery, onSave }: Props) {
  const { bands, musicians } = directory;
  const [mode, setMode] = useState<"Musicians" | "Bands">("Musicians");
  const [band, setBand] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const search = query.toLowerCase();
  const bandNames = (profile: Musician) => bands.filter(item => profile.bandIds.includes(item.id)).map(item => item.name);
  const filtered = musicians.filter(profile => (!band || profile.bandIds.includes(band)) &&
    [profile.name, profile.instrument, ...bandNames(profile)].join(" ").toLowerCase().includes(search));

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

  const shownBands = bands.filter(item => item.name.toLowerCase().includes(search));
  const add = () => open(mode === "Bands"
    ? { kind: "band", create: true, id: crypto.randomUUID(), name: "" }
    : { kind: "musician", create: true, id: crypto.randomUUID(), name: "", instrument: "", bandIds: band ? [band] : [], note: "" });

  return <>
    <div className="directory-tools">
      <div className="desk-segments" role="group" aria-label="Directory view">
        <button type="button" aria-pressed={mode === "Musicians"} onClick={() => { setMode("Musicians"); setBand(""); }}>Musicians<span>{musicians.length}</span></button>
        <button type="button" aria-pressed={mode === "Bands"} onClick={() => { setMode("Bands"); setBand(""); }}>Bands<span>{bands.length}</span></button>
      </div>
      <input type="search" className="search" aria-label="Search artists" placeholder="Search musicians or bands" value={query} onChange={(event) => onQuery(event.target.value)} />
    </div>
    {message && !draft && <p className="banner" role="status">{message}</p>}
    <div className="contract-split">
      <section className="contract-list people-list desk-card" aria-labelledby="directory-list">
        <header>
          <h2 id="directory-list">{mode} <span>{mode === "Bands" ? shownBands.length : filtered.length}</span></h2>
          {mode === "Musicians" && <label className="directory-filter">Band <select value={band} onChange={event => setBand(event.target.value)}>
            <option value="">All bands</option>{bands.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>}
        </header>
        {mode === "Bands" ? <ul>{shownBands.map(item => <li key={item.id} className="directory-band">
          <span className="person-mark" aria-hidden="true">{initials(item.name)}</span>
          <span className="row-what"><strong>{item.name}</strong><small>{musicians.filter(profile => profile.bandIds.includes(item.id)).length} members</small></span>
          <span className="directory-actions">
            <button type="button" className="desk-soft" onClick={() => { setBand(item.id); setMode("Musicians"); }}>View members</button>
            <button type="button" className="desk-soft" aria-haspopup="dialog" onClick={() => open({ ...item, kind: "band", create: false })}>{editable ? "Edit band" : "View band"}</button>
          </span>
        </li>)}</ul> : <ul>{filtered.map(profile => <li key={profile.id}>
          <button type="button" className="board-row" aria-haspopup="dialog" onClick={() => open({ ...profile, kind: "musician", create: false })}>
            <span className="person-mark" aria-hidden="true">{initials(profile.name)}</span>
            <span className="row-what"><strong>{profile.name}</strong><small>{bandNames(profile).join(", ") || "Independent"}</small></span>
            {profile.instrument ? <span className="desk-pill">{profile.instrument}</span> : <span />}
          </button>
        </li>)}</ul>}
        {mode === "Bands" ? !shownBands.length && <p className="today-none">{bands.length ? "No matching bands." : "No bands saved for this venue."}</p>
          : !filtered.length && <p className="today-none">No matching musicians.</p>}
      </section>
      <div className="contract-chosen">
        <article className="today-stage side-stage" aria-labelledby="directory-venue">
          <StageArt scene="people" />
          <p className="stage-when desk-glass">Fictional profiles only</p>
          <div className="stage-panel desk-glass">
            <div><h2 id="directory-venue">{venue.name}</h2><p>{musicians.length} musicians in {bands.length} bands</p></div>
            {editable && <div className="stage-actions"><button type="button" className="calm-primary" aria-haspopup="dialog" onClick={add}>{mode === "Bands" ? "Add demo band" : "Add demo musician"}</button></div>}
          </div>
        </article>
      </div>
    </div>
    {draft && <CalmDialog label={draft.kind === "band" ? "Demo band" : "Demo musician profile"} busy={pending} onClose={() => setDraft(null)}>
      <form className="desk-form directory-form" onSubmit={event => { event.preventDefault(); void save(draft); }}>
        <h2>{draft.kind === "band" ? "Demo band" : "Demo musician profile"}</h2>
        <div className="desk-fields">
          <label>Fictional name<input required maxLength={160} value={draft.name} readOnly={!editable || pending} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
          {draft.kind === "musician" && <>
            <label>Instrument<input maxLength={100} value={draft.instrument} readOnly={!editable || pending} onChange={event => setDraft({ ...draft, instrument: event.target.value })} /></label>
            <label className="desk-wide">Demo notes<input maxLength={1000} value={draft.note} readOnly={!editable || pending} onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
          </>}
        </div>
        {draft.kind === "musician" && bands.length > 0 && <fieldset><legend>Band memberships</legend>
          {bands.map(item => <label key={item.id}><input type="checkbox" disabled={!editable || pending} checked={draft.bandIds.includes(item.id)}
            onChange={event => setDraft({ ...draft, bandIds: event.target.checked ? [...draft.bandIds, item.id] : draft.bandIds.filter(id => id !== item.id) })} />{item.name}</label>)}
        </fieldset>}
        {editable && <button className="calm-primary" disabled={pending}>{pending ? "Saving…" : draft.kind === "band" ? "Save band" : "Save profile"}</button>}
        {message && <p role="alert" className="error">{message}</p>}
      </form>
    </CalmDialog>}
  </>;
}
