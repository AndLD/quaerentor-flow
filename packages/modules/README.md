# The backend modules

One folder per bounded context of [record 0002](../../docs/development-plan/cross-cutting/decisions/0002-architecture-of-the-service.md),
each with the layers `domain`, `application`, `infrastructure` and `interfaces`. A module's public entry is its `index.ts`; another module
or an app imports only that (`@quaerentor/modules/<module>`). The boundaries are held by `npm run check:boundaries`
([the rules](../../dependency-cruiser.service.cjs)).
