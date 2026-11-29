# Windows desktop schedule edits (#53)

```mermaid
flowchart TD
  U[Local owner saves the calendar week] --> D[Normalize inclusive date bounds in the calendar timezone]
  D --> V[Validate the slots and verify personal topic ownership]
  V --> T[Replace the submitted days in one PostgreSQL transaction]
  T --> A[Return the committed save]
  R[Read any calendar range] --> P[Read saved days from PostgreSQL]
  P --> M[Combine saved days with recommendations for untouched days]
  M --> C[Render the calendar]
```

The week editor posts `updates.schedules` to `/api/schedule/batch/session`. A save replaces the days in the submitted inclusive date range. An omitted day becomes a saved empty day, and days outside the range keep their previous values. PostgreSQL serializes overlapping saves from the same owner. The last committed replacement wins on an overlapping day. A bad slot or inaccessible topic rejects the complete batch. The read path excludes slots whose topics have since been deleted or moved out of the owner's personal workspace.

The calendar reads `/api/schedule/generate` for its current date range. Desktop matches saved days by owner and calendar date, so a subset or overlapping range reads the same persisted edit. Reads go directly to PostgreSQL and recompute recommendations. There is no desktop schedule cache or expiry on saved edits. Changes to preferences and tracking data can affect recommendations on the next read.

The website still uses `schedule-personal:<userId>:<fromDate>:<toDate>` in Redis with a 30-minute TTL. Its existing generation path extends the end date for its exclusive range, and its write path uses the submitted end date. Desktop shares the calendar routes and request shape and uses consistent inclusive bounds.

The desktop calendar keeps each slot's item count, priority, and description when building editable events. Event IDs include the day so slots for the same topic on different days remain distinct. A successful week save updates the shared calendar state used by the day view.

Two supervised starts on a Windows development host verified the calendar's POST payload in the Asia/Ho_Chi_Minh timezone, including the last day of the week and saved empty days. Concurrent overlapping saves preserved their non-overlapping changes. The next read reflected a replacement immediately. A batch containing another owner's topic was rejected and left the previous data intact. The full week read back after the API and PostgreSQL restarted.

Express and desktop Next.js production builds passed. Changed API files passed ESLint. The two calendar files reported the same ESLint findings as their parent versions. Interactive calendar drag/save and a live website Redis regression run remain open.
