# API reference

The API is defined in one place, `packages/protocol/`, so the docs and the code can't drift apart:

- [`PROTOCOL.md`](../../packages/protocol/PROTOCOL.md): the WebSocket messages and the rules around them (ordering, conflicts, renames)
- [`events.schema.json`](../../packages/protocol/events.schema.json): JSON Schema for every WebSocket message
- [`openapi.yaml`](../../packages/protocol/openapi.yaml): the HTTP endpoints

Paste `openapi.yaml` into any OpenAPI viewer (e.g. editor.swagger.io) for a browsable version.
