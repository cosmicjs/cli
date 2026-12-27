---
'@cosmicjs/cli': minor
---

Let bucket keys create and edit Object Types, upload media, publish objects, and set object thumbnails. A login still uses the dashboard API. If a stored login is rejected after a project is claimed, content commands fall back to the bucket keys. An explicit COSMIC_TOKEN still fails instead of falling back.
