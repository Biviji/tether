"""
Business logic, one package per feature. A module may use core/ and
infrastructure/, and other modules' services, but never api/: it doesn't know
whether a request came over HTTP, a WebSocket, a CLI or a test.
"""
