"use client";

import { useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from "react";
import { photoPosition, readBandPicture, type PhotoFocus } from "@/lib/band-gradient";

const longest = 2000, largest = 3_000_000;

/** Makes the picture smaller on the phone first, so it uploads quickly. The server draws it again anyway. */
async function readPicture(file: File) {
  let blob: Blob = file;
  try {
    const image = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, longest / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((made) => made ? resolve(made) : reject(Error()), "image/jpeg", 0.88));
  } catch {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw Error("This picture can’t be opened. Choose a JPG or PNG.");
  }
  if (blob.size > largest) throw Error("This picture is too large. Choose a smaller one.");
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Error("This picture can’t be read. Try again."));
    reader.readAsDataURL(blob);
  });
  return text.slice(text.indexOf(",") + 1);
}

export type PictureChange = { image: string | null } | { focus: PhotoFocus };

const middle = { x: 50, y: 50 };
const within = (value: number) => Math.min(100, Math.max(0, Math.round(value)));

/** Add, replace or remove a band's picture, and choose what stays in view. `picture` is what bandPicture() gives; `onSave` throws when it fails. */
export function BandPictureEditor({ picture, note, onSave }: { picture: string; note: string; onSave: (change: PictureChange) => Promise<void> }) {
  const { photo, focus } = readBandPicture(picture);
  const [moved, setMoved] = useState<PhotoFocus & { photo?: string }>();
  const point = moved && moved.photo === photo ? moved : focus ?? middle;
  const changed = point.x !== (focus ?? middle).x || point.y !== (focus ?? middle).y;
  const place = photoPosition(point);
  const address = "/api/band-picture/" + photo;
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function save(work: string, message: string, change: () => Promise<PictureChange>) {
    if (busy) return;
    setBusy(work);
    setError("");
    setDone("");
    try {
      await onSave(await change());
      setDone(message);
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setBusy("");
    }
  }
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void save("Uploading…", "Picture saved.", async () => ({ image: await readPicture(file) }));
  }

  function move(x: number, y: number) {
    setDone("");
    setMoved({ x: within(x), y: within(y), photo });
  }
  function moveTo(event: MouseEvent<HTMLElement>) {
    const box = event.currentTarget.closest(".picture-focus")!.getBoundingClientRect();
    move((event.clientX - box.left) / box.width * 100, (event.clientY - box.top) / box.height * 100);
  }
  function moveByKey(event: KeyboardEvent) {
    const step = event.shiftKey ? 10 : 2;
    const [x, y] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key] ?? [0, 0];
    if (!x && !y) return;
    event.preventDefault();
    move(point.x + x, point.y + y);
  }

  return (
    <div className="picture-editor">
      {photo && <>
        {/* A tap anywhere moves the point. Only the point itself can be dragged, so a swipe on the picture still scrolls the page. */}
        <div className="picture-focus" onClick={(event) => { if (event.detail && !busy) moveTo(event); }}>
          <img src={address} alt="The band’s picture" draggable={false} />
          <button type="button" disabled={Boolean(busy)} style={{ left: point.x + "%", top: point.y + "%" }}
            aria-label={`Point to keep in view: ${point.x}% from the left, ${point.y}% from the top. Move it with the arrow keys.`}
            onClick={(event) => event.stopPropagation()} onKeyDown={moveByKey}
            onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event); }} />
        </div>
      </>}
      <div className="picture-side">
        {photo && <>
          <p>Drag the point to what must stay in view, such as a face.</p>
          <ul className="picture-previews" aria-hidden="true">
            {["Booking", "Today", "Email"].map((name) => <li key={name}>
              {/* Until a point is chosen, emails show the part Stagebook found by itself. */}
              <i data-place={name} style={{ backgroundImage: `url("${address}${name === "Email" && !focus && !changed ? "-wide" : ""}")`, backgroundPosition: `${place.x}% ${place.y}%` }} />{name}</li>)}
          </ul>
          {changed && <div className="picture-actions">
            <button type="button" className="calm-primary" disabled={Boolean(busy)}
              onClick={() => void save("Saving…", "Position saved.", async () => ({ focus: { x: point.x, y: point.y } }))}>{busy || "Save position"}</button>
            <button type="button" className="desk-soft" disabled={Boolean(busy)} onClick={() => setMoved(undefined)}>Undo</button>
          </div>}
        </>}
        <p>{note}</p>
        <div className="picture-actions">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a picture" style={{ display: "none" }} onChange={choose} />
          <button type="button" className="desk-soft" disabled={Boolean(busy)} onClick={() => input.current?.click()}>{busy || (photo ? "Replace picture" : "Add a picture")}</button>
          {photo && <button type="button" className="desk-soft" disabled={Boolean(busy)}
            onClick={() => { if (confirm("Remove this picture? The page shows the gradient again.")) void save("Removing…", "Picture removed.", async () => ({ image: null })); }}>Remove</button>}
          {photo && <a className="desk-soft" href={address} download="band-picture.jpg">Download</a>}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <p role="status" className={done ? undefined : "sr-only"}>{done}</p>
      </div>
    </div>
  );
}
