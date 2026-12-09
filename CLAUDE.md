# Notes for Claude

## "Build Shot Line"

When the user says **"build shot line"** (or similar), rebuild the Shot Line app from the
saved full-source bundle at `docs/shotline-rebuild/ShotLine-full-source.md`.

- Read its "Instructions for Claude" section first, then recreate every file at the path in
  its `###` headings, byte-for-byte, keeping the folder layout shown in its tree.
- The bundle is ~95k tokens: read it in portions (offset/limit), not all at once.
- 4 binary images and the lockfile are not inlined (they were in a companion
  `ShotLine-source.zip`); the bundle's "Files not inlined" section explains how to regenerate them.
- Do not use this bundle unless the user asks to build Shot Line.
