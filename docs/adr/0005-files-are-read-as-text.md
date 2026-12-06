# Files are read as text; no speech or document conversion

The Desktop App only extracts text from what the Learner brings in: PDF content and YouTube transcripts. Speech-to-text is dropped, and so is converting documents or web pages into PDFs. The existing code used Whisper, a LibreOffice-based converter (Gotenberg) and headless Chromium for this; leaving them out removes the largest native binaries that would otherwise have to be bundled and launched on every platform. PDF text is extracted with a library that runs inside the Desktop App.
