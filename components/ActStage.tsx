"use client";

import { bandPicture } from "@/lib/band-gradient";
import { showTimes } from "@/lib/calendar-view";
import { BandPicture } from "./BandPicture";
import { StageGlass } from "./StageGlass";

type Act = NonNullable<Parameters<typeof showTimes>[0]> & Parameters<typeof bandPicture>[0] & { act: string };

/** One act as its picture, with the hours and the name on glass. */
export function ActStage({ booking, note }: { booking: Act; note?: string }) {
  const times = showTimes(booking), picture = bandPicture(booking);
  return <div className="today-stage act-stage">
    <BandPicture booking={booking} />
    <StageGlass picture={picture} className="stage-when">{times?.start ? times.end ? `${times.start} to ${times.end}` : times.start : "Time to be agreed"}</StageGlass>
    <StageGlass picture={picture} className="stage-panel"><div><h3>{booking.act}</h3>{note && <p>{note}</p>}</div></StageGlass>
  </div>;
}
