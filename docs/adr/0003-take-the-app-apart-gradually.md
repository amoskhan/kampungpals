---
status: accepted
---

# Take the app apart gradually, without a rewrite

Most of the app is one script of about 28,000 lines, and later scripts replace some of its functions as they load, so a change can break something far away. We move one area at a time into its own small, tested file and remove those replacements on the way. The app stays plain scripts with no build step. Much of it has no automated tests, and every merge goes straight to Teachers and students, so small steps that can each be tested and undone are safer than one large change.

## Considered Options

- **Rewrite the app**: rejected, because with so little tested, we could not tell what a rewrite had broken.
- **Move to React or TypeScript now**: rejected for the same reason. Either would also add a build step to a site that is published exactly as it is in the repo. This can be looked at again once the areas are separate and tested.
- **Leave it as it is**: rejected, because people and AI agents keep having to know about replacements they cannot see from the function they are editing.

## Consequences

- For a while the app is a mix of old and new arrangements.
- Tests for an area are written before its code moves, so each step is slower.
- Bugs found on the way are fixed separately, so an extraction never changes what the app does.
- The steps are in [the spec](../specs/safer-changes.md).
