<!--
Thanks for the PR! Please fill in the sections below so reviewers can move
quickly. Delete sections that don't apply.
-->

## Summary

<!-- One or two sentences: what changed and why. -->

## Type of change

- [ ] Bug fix (non-breaking change which fixes an issue)
- [ ] New feature (non-breaking change which adds functionality)
- [ ] Breaking change (fix or feature that changes existing behaviour)
- [ ] Refactor / cleanup
- [ ] Docs / tooling only

## Checklist

- [ ] Tests added or updated for the change
- [ ] `cd backend && uv run pytest` passes locally
- [ ] `cd frontend && npm test` passes locally
- [ ] `cd frontend && npx tsc --noEmit` is clean
- [ ] Both `en.json` and `ru.json` updated if i18n keys touched
- [ ] Alembic migration added if schema changed (and existing data survives it)
- [ ] CHANGELOG.md entry added under `[Unreleased]` for user-visible changes

## Related issues

<!-- Closes #123, Refs #456 -->
