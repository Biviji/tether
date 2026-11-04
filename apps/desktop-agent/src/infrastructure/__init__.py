"""
Adapters to the outside world: disk, file watching, network transport.

Nothing here knows about phones, sync or business rules. Modules depend on
these adapters, never the other way round, so any of them can be swapped
(e.g. OS file events instead of polling, a relay instead of LAN).
"""
