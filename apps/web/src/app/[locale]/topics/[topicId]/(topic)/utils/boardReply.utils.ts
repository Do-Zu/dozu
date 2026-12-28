/**
 * A board reply as the page shows it. The Local Service writes `[#part-id]` after the name of a part, to light it
 * (step 4); this step does not light parts, and a mark is never shown as text, so it is taken out here.
 * Everything else, the places such as `[12:24]` and `[general]`, is read by the chat's own reader.
 */
const PART_MARK = /\s?\[#[\w-]{1,40}\]/g;

export const stripPartMarks = (text: string): string => text.replace(PART_MARK, '');
