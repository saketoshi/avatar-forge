// Shortlist animals that fit a person. Code only narrows the field; an AI (or the person) makes the choice.
// Values of the animals are hypotheses: see research/animal/species.json.
import { readFileSync } from 'node:fs';

export const TABLE = JSON.parse(readFileSync(new URL('../research/animal/species.json', import.meta.url), 'utf8'));
export const AXES = Object.keys(TABLE.axes);

const TENDENCY = { high: 2, somewhat_high: 1, mixed: 0, somewhat_low: -1, low: -2 };

// Which facets speak to which axis, and in which direction.
const FACETS = {
  warm: { E1: 1, A3: 1, A6: 1, A1: 1, E2: 0.5, N2: -1 },
  lively: { E4: 1, E2: 1, E6: 1, E1: 0.5, N5: 0.5 },
  bold: { E3: 1, E5: 1, N4: -1, N1: -1, A4: -1, A5: -0.5 },
  orderly: { C2: 1, C6: 1, C3: 1, C4: 0.5, C5: 1, N5: -1 },
  curious: { O5: 1, O4: 1, O2: 0.5, O1: 0.5, O6: 0.5 },
};

/** Facet tendencies -> axis values. An axis with no evidence is null, never 0. */
export function personVector(facets) {
  const known = new Map();
  for (const f of facets) {
    if (!(f.tendency in TENDENCY)) continue; // "unknown" is missing information
    known.set(f.id, [...(known.get(f.id) ?? []), TENDENCY[f.tendency]]);
  }
  return Object.fromEntries(AXES.map((axis) => {
    let sum = 0, weight = 0;
    for (const [id, w] of Object.entries(FACETS[axis])) {
      const values = known.get(id);
      if (!values) continue;
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      sum += mean * w; weight += Math.abs(w);
    }
    return [axis, weight ? sum / weight : null];
  }));
}

export function facetsOf(input) {
  if (Array.isArray(input.facets)) return input.facets; // personality-insight profile
  return (input.traits ?? []).flatMap((t) => t.facets ?? []); // seed
}

/** Animals ordered from the closest. `from` lists the axes that were compared. */
export function shortlist(input, count = 6) {
  const person = personVector(facetsOf(input));
  const from = AXES.filter((a) => person[a] !== null);
  if (from.length < 2) return { person, from, animals: [], note: 'too little is known about this person to compare' };
  const animals = TABLE.species.map((s) => {
    const gaps = from.map((a) => person[a] - s.v[AXES.indexOf(a)]);
    return { ...s, distance: Math.sqrt(gaps.reduce((t, g) => t + g * g, 0) / gaps.length) };
  }).sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  return { person, from, animals: animals.slice(0, count) };
}
