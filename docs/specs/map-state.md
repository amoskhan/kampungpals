# Spec: the map file (Landmarks, Routes, Hazards and undo)

Status: approved and built · No database changes · Step 5 of [Safer changes](safer-changes.md) · Tracked in [issue #58](https://github.com/amoskhan/kampungpals/issues/58)

## Problem

This describes the app before the change. The Landmarks, Routes and Hazards on the open map, and the undo steps, were shared variables. The main script, the map tools and the App Tutorial all changed them directly. Each place had to remember to note the map as it was, change it, record an undo step, save and redraw. Forgetting one of these broke undo or saving without any error.

It had already happened once: choosing a colour from the swatches saved the colour but recorded no undo step, so it couldn't be undone.

No test covered undo or redo. Tests covered some drawing and saving, but not most ways of changing a map.

## Solution

One new file, `js/map-state.js`, owns the open map. Other scripts ask it to make changes and never change the lists themselves. It needs no page, so Node can test it directly, like Reference Fit. Teachers and students should notice no difference.

## What the file owns

- The Landmarks, Routes and Hazards, and the next number for each
- Which item is selected, and any Landmark or Route that is still unnamed
- The tool in use, because undo already puts it back
- The undo and redo steps, up to 60

It does not own the page, the canvas, the database, the pen ink and comments of a Review, or who may draw.

## What other code may ask it to do

| Ask | What happens |
|---|---|
| Open a map | Replaces everything and forgets the undo steps. Fills in anything an older saved map lacks. |
| Give the map to save | Returns a copy without unnamed items, in today's format. |
| Read the items | For drawing the map, the Legend and downloads. |
| Make one change | Runs the change, then records one undo step if anything is different. |
| Start, then finish or cancel, a longer change | For dragging, resizing and naming, which take several moves but are one undo step. |
| Undo or redo | Puts the earlier map back. |

After a change, undo or redo, it tells the app, which redraws and saves. The app listens in one place, so saving can't be forgotten.

## How other parts depend on it

- **Saving:** stays in the main script. It still waits 0.9 seconds after the last change, keeps a copy on the device, and saves online only from the Editor's device. The saved format does not change, so old maps and the database are unaffected.
- **Undo:** an undo or redo is saved like any other change. Opening a map clears the undo steps, as now.
- **Editor and View-only devices:** the main script still decides who may draw, before it asks for a change. When a View-only device receives the Editor's newer map, it opens it as a new map, as now.
- **Follow-on Tasks:** the main script still stops students from selecting or changing the copied Landmarks and Routes. The map file doesn't know what kind of Task it is.
- **App Tutorial:** uses the same file for its practice map, through the same requests. Saving stays off while it runs.
- **Teachers:** opening a map to mark, "Hand in for them" and "Download all" open and read maps the same way.

## Decisions

1. **The file doesn't check who may draw.** That stays in one place, in the main script, where it is already tested.
2. **Each undo step is a whole map, as now.** Recording only the differences would save memory, but there is no sign that it is needed and it is easier to get wrong.
3. **The saved format keeps its names**, such as `shapes` for Landmarks. Renaming them would mean converting students' saved maps.
4. **The lists and the items in them are frozen**, so other code can't change them by mistake. A test also looks for scripts that try to.
5. **The swatch colour bug is fixed first, in its own pull request**, so that moving the code changes nothing.

## Tests needed before any code moves

All in the browser, as a student would do it, and all passing on the old code. Each one checks the map, that undo and redo work, and what is saved.

- Adding, naming and cancelling each kind: fixed Landmark, freehand Landmark, Path, Road and Hazard
- Moving, resizing and rotating a Landmark; moving and extending a Route; moving a Hazard
- Renaming, recolouring, changing the width of a Route, copying and pasting, sending to front and back, deleting, and Clear Entire Map
- A new change after an undo removes the redo steps
- Only 60 undo steps are kept
- Opening another map clears the undo steps, and so does a View-only device receiving a newer map
- Undo on a Follow-on map never changes the copied Landmarks and Routes
- An unnamed Landmark or Route is never saved
- A map saved before Hazards existed still opens

## Build tickets

The steps, in order. To finish in one go, step 1 went in with the other small bug fixes, and steps 2 to 5 in one pull request.

1. **Undo for colour swatches.** Choosing a swatch can be undone. Comes with its own test.
2. **Tests for drawing and undo.** The list above. No app code changes.
3. **The map file: opening, saving and undo.** The new file holds the lists and undo steps, with Node tests, and the shared variables go. Other scripts still change the lists, but through the file. Blocked by 1 and 2.
4. **Every change goes through the map file.** Drawing, moving, editing, copying and deleting in the main script and the map tools. Blocked by 3.
5. **The App Tutorial uses the map file too.** After this, a test fails if any other script changes the lists directly. Blocked by 4.

With this, the "Finished means" list in [Safer changes](safer-changes.md) is complete.

## Out of scope

- Changes to what students can draw, or how undo behaves beyond ticket 1
- Moving the code that draws the map on the page
- Changes to the database or the saved format
