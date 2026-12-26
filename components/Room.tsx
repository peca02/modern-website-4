import { Line } from "@/components/Line";
import { Moment } from "@/components/Moment";
import type { RoomId } from "@/lib/beats";
import { roomTitles } from "@/lib/content";

/** One of the five rooms: its name while it is furnished, and its log line once the item it speaks of stands. */
export function Room({ id }: Readonly<{ id: RoomId }>) {
  return (
    <Moment id={id}>
      <div className="flex flex-col gap-3">
        <h3 data-text="course" className="type-title">{roomTitles[id]}</h3>
        <Line id={`${id}-log`} />
      </div>
    </Moment>
  );
}
