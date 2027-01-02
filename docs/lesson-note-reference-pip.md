# Note references and Picture-in-Picture Learning Mode

Approved from the design canvas: time chips (option B) for references, and floating notes (PiP 4).

## Note references

A paragraph added from the lesson shows a chip in front of it: the time for a video or audio, the page for a PDF.

- The chip jumps there. The text beside it stays ordinary, editable text.
- For YouTube, hovering or focusing the chip shows "Copy link" and "Open on YouTube" for that moment.
- The saved HTML is unchanged (`<p data-reference="…">`); the link is built from the video id and time stored there.
- Pressing Enter at the end or the start of a referenced line starts a plain paragraph.

## Picture-in-Picture Learning Mode

Opened from the Note tab. The note floats in a window at the bottom right of the lesson page, so that the video, the transcript and every tab stay usable.

- The window holds the note and nothing else: it is the same editor, with Save, Size and Dock back.
- Dragging its top edge, left edge or top left corner resizes it, down to 320 × 240 and up to the screen; the corner also takes arrow keys.
  Size steps through three set sizes. It opens at the first one.
- It stays while you change tabs or open the whiteboard. The video is where it always is.
- The Note tab says the note is floating, so that there is only one editor at a time.
- Text typed and not saved is shared by the tab and the window, and "Add to note" keeps it.
- It floats inside the lesson page, not over other apps.
