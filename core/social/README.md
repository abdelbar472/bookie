# Social module

Social interactions for books: likes, ratings, reviews/replies and shelves.

This is now a module of the Bookiev2 monolith, not a standalone service.
Its HTTP adapter is `routers.py`, its public interface for other modules is
`services.py`, and its tables live in the shared database from `core/database.py`.

## Dependencies on other modules

- Authentication: `core.security.get_current_user_id` (in-process call to auth).
- Book existence / metadata and Recommendation events: `core/integrations.py`
  (optional external gRPC gateways, disabled by default).

See `core/README.md` for setup and the full endpoint list.
