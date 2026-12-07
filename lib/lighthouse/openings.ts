/**
 * The openings in the shaft's wall: the door at the top of the solid base and the windows, each through whole courses.
 * The stones of those courses are cut to them and the course above bridges them (tower.ts ringStones). Plan angles
 * are atan2(z, x) like the rest of the model (x east, z south). This file holds the openings as data and the line of
 * their jambs; it imports nothing of the tower, so the tower can cut its stones from it. The windows stand on the lee
 * side, toward which the swell runs (sea.ts swellBearing: plan angle about 10°), away from the section plane, and
 * where the stair passes them (interior.ts checks both).
 */

export type OpeningKind = "door" | "window";

export type Opening = {
  readonly kind: OpeningKind;
  /** Plan angle of its axis, radians. */
  readonly angle: number;
  /** The first course it passes through and how many courses: its sill is that course's bed, its head the last one's top. */
  readonly course: number;
  readonly courses: number;
  /** Half its width across the axis at the tower's face and at the bore, metres: a window's reveals splay inward. */
  readonly outside: number;
  readonly inside: number;
};

const degrees = Math.PI / 180;

/** The door: a passage of even width straight through the wall, wide enough to walk (and for The climb's camera). */
export const door: Opening = { kind: "door", angle: 320 * degrees, course: 13, courses: 3, outside: 0.45, inside: 0.45 };

/** A window: 0.5 m wide in the face, its reveals splayed to 0.9 m at the bore, two courses high. */
function windowAt(angle: number, course: number): Opening {
  return { kind: "window", angle: angle * degrees, course, courses: 2, outside: 0.25, inside: 0.45 };
}

/**
 * The windows, by storey (interior.ts storeys): those the stair passes at eye height (the entrance, the oil store, the
 * kitchen's south-east one and the sitting room), and those that light a room from the kept half, where the section
 * shows them.
 */
export const windows: readonly Opening[] = [
  windowAt(55, 16),
  windowAt(330, 22),
  windowAt(50, 30),
  windowAt(300, 36),
  windowAt(300, 43),
  windowAt(45, 45),
  windowAt(345, 50),
  windowAt(325, 58),
  windowAt(300, 64),
  windowAt(345, 64),
];

export const openings: readonly Opening[] = [door, ...windows];

/** Whether an opening passes through this course. */
export function opensCourse(opening: Opening, course: number): boolean {
  return course >= opening.course && course < opening.course + opening.courses;
}

/**
 * The plan angle at distance `radius` from the axis of one jamb of an opening (side +1 toward greater angles, −1 the
 * other), whose wall runs from the bore to the face at `face`. A jamb is a straight line in plan, from half the inside
 * width at the bore to half the outside width at the face, so every face of the opening is plane.
 */
export function jambAngle(opening: Opening, side: 1 | -1, radius: number, bore: number, face: number): number {
  // Half the width at distance s along the axis is a + b·s; the jamb's point at that distance lies at radius √(s² + w²).
  const b = (opening.outside - opening.inside) / (face - bore);
  const a = opening.inside - b * bore;
  const qa = 1 + b * b;
  const qb = 2 * a * b;
  const qc = a * a - radius * radius;
  const s = (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa);
  return opening.angle + side * Math.atan2(a + b * s, s);
}
