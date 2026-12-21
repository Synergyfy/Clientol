"""Authentication package.

Import concrete modules directly, for example ``app.auth.provider`` or
``app.auth.dependencies``. Keeping this package initializer free of eager
imports avoids a circular import between identity services and auth
dependencies.
"""
