// Placeholder chances for one ball. They set the points and add up to 1.
export const CHANCES = { 0: .35, 1: .34, 2: .07, 3: .006, 4: .12, 6: .064, W: .05 };
export const PICKS = Object.keys(CHANCES);
export const CLOSE_BEFORE = 5 * 60_000;
export const SLOT = /^[12]-([1-9]|1\d|20)-[1-6]$/;

export const startOf = (match) => Date.parse(`${String(match.dateTimeGMT).replace(/Z$/, '')}Z`);
export const isOpen = (match, now = Date.now()) =>
  match.group === 'upcoming' && match.matchType?.toLowerCase() === 't20' && now < startOf(match) - CLOSE_BEFORE;
