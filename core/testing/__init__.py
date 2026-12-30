"""Bookie testing utilities.

Provides predefined user *personas* that can be seeded into the database and
used to exercise the full application stack (auth, social, reading, follow) as
realistic multi-user scenarios.
"""

from .personas import (
    PERSONAS,
    Persona,
    PersonaClient,
    reset_database,
    seed_personas,
    seed_personas_sync,
    authenticate_persona,
    get_persona,
    run_persona_flow,
    run_persona_flow_sync,
    run_all_personas,
    run_all_personas_sync,
)

__all__ = [
    "PERSONAS",
    "Persona",
    "PersonaClient",
    "reset_database",
    "seed_personas",
    "seed_personas_sync",
    "authenticate_persona",
    "get_persona",
    "run_persona_flow",
    "run_persona_flow_sync",
    "run_all_personas",
    "run_all_personas_sync",
]
