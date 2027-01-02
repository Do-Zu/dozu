# Note references and Picture-in-Picture Learning Mode

Approved from the design canvas: time chips (option B) for references, and the in-page layout (PiP 1).

## Note references

A paragraph added from the lesson shows a chip in front of it: the time for a video or audio, the page for a PDF.

- The chip jumps there. The text beside it stays ordinary, editable text.
- For YouTube, hovering or focusing the line shows "Copy link" and "Open on YouTube" for that moment.
  Screens without hover show them all the time.
- The saved HTML is unchanged (`<p data-reference="…">`); the link is built from the video id and time stored there.
- Pressing Enter at the end of a referenced line starts a plain paragraph.

## Picture-in-Picture Learning Mode

Opened from the Note tab, for YouTube and uploaded video.

- The notes take the whole width; on wide screens a list of the noted moments sits beside them.
- The video floats in the bottom right corner with Play/Pause, back 10 s, Size and Dock back.
- The player is restyled, never moved in the page: moving an iframe reloads it.
- Leaving the Note tab, Exit mode and Dock back all return to the normal layout.
