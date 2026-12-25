const { test, expect } = require("@playwright/test");
const { openApp, openProjectAsLearner } = require("./app");

/*
Drawing on a map as a student: what each change does to the map, that undo and
redo work, and what is saved. The map starts with two Landmarks, a Path, a Road
and a Hazard. arg can replace the map, the Task's tools, or make this device
View-only.
*/
const MAP = {
    shapes: [
        { id: 1, type: "rectangle", x: 300, y: 300, width: 120, height: 80, rotation: 0, fill: "#ffffff", name: "Hall", meaning: "Building" },
        { id: 2, type: "circle", x: 900, y: 300, width: 100, height: 100, rotation: 0, fill: "#ffffff", name: "Pond", meaning: "Water" }
    ],
    routes: [
        { id: 1, kind: "path", name: "Walk", colour: "#3f75a8", width: 6, points: [{ x: 100, y: 100 }, { x: 250, y: 100 }] },
        { id: 2, kind: "road", name: "Main Road", colour: "#777777", width: 20, points: [{ x: 100, y: 560 }, { x: 400, y: 560 }] }
    ],
    hazards: [{ id: 1, x: 700, y: 180, name: "Wet floor", note: "After rain" }],
    nextShapeId: 3, nextRouteId: 3, nextHazardId: 2
};

function setUp({ map, tools, viewOnly }) {
    window.saved = [];
    window.project = {
        submission_id: "map-1", task_id: "task-1", task_title: "School map", task_code: "MAP1",
        instructions: "", reference_path: null, status: "draft",
        allowed_tools: {
            move: true, shapes: true, freehand: true, path: true, road: true,
            colour: true, transform: true, layers: true, hazard: true, download: true, ...tools
        },
        updated_at: "2026-11-21T00:00:00Z", submitted_at: null,
        map_data: map,
        group_members: [{ student_name: "Ali" }]
    };
    Object.assign(window.fakeSupabase.rpc, {
        student_load_project: () => [window.project],
        claim_submission_edit_lock: () => [{ acquired: !viewOnly, holder_name: viewOnly ? "Siti" : null }],
        renew_submission_edit_lock: () => true,
        student_save_project_locked: args => {
            window.saved.push(JSON.parse(JSON.stringify(args)));
            return "draft";
        }
    });
}

async function open(page, arg = {}) {
    await page.setViewportSize({ width: 1500, height: 1000 });
    const errors = await openApp(page, setUp, { map: MAP, ...arg });
    await openProjectAsLearner(page, "map-1");
    return errors;
}

// The whole map as it would be saved, without waiting for a save.
const map = page => page.evaluate(() => {
    const { shapes, routes, hazards } = mapState.toSave();
    return JSON.parse(JSON.stringify({ shapes, routes, hazards }));
});
const undoButton = page => page.locator("#undoButton");
const redoButton = page => page.locator("#redoButton");
const status = page => page.locator("#statusBar");

// The newest map sent to the database.
async function lastSaved(page) {
    await expect.poll(() => page.evaluate(() => window.saved.length), { timeout: 5000 }).toBeGreaterThan(0);
    return page.evaluate(() => {
        const { p_map_data } = window.saved.at(-1);
        return { shapes: p_map_data.shapes, routes: p_map_data.routes, hazards: p_map_data.hazards };
    });
}

// Where a spot on the map is on the screen.
async function spot(page, x, y) {
    return page.evaluate(([x, y]) => {
        const box = canvas.getBoundingClientRect();
        return {
            x: box.left + x / CANVAS_WIDTH * box.width,
            y: box.top + y / CANVAS_HEIGHT * box.height
        };
    }, [x, y]);
}

async function click(page, x, y) {
    const at = await spot(page, x, y);
    await page.mouse.click(at.x, at.y);
}

async function drag(page, ...points) {
    const [from, ...rest] = points;
    let at = await spot(page, ...from);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (const point of rest) {
        at = await spot(page, ...point);
        await page.mouse.move(at.x, at.y, { steps: 5 });
    }
    await page.mouse.up();
}

/*
Checks one change: that it is one undo step, that undo and redo go back and
forth exactly, and that each is saved. Returns the map after the change.
*/
async function oneStep(page, change, { steps = 1 } = {}) {
    const before = await map(page);
    await change();
    const after = await map(page);
    expect(after).not.toEqual(before);
    expect(await lastSaved(page)).toEqual(after);

    for (let step = 0; step < steps; step += 1) {
        await expect(undoButton(page)).toBeEnabled();
        await undoButton(page).click();
    }
    await expect(status(page)).toHaveText("Undo complete.");
    expect(await map(page)).toEqual(before);
    await expect(undoButton(page)).toBeDisabled();
    await expect.poll(() => lastSaved(page), { timeout: 5000 }).toEqual(before);

    for (let step = 0; step < steps; step += 1) {
        await redoButton(page).click();
    }
    await expect(status(page)).toHaveText("Redo complete.");
    expect(await map(page)).toEqual(after);
    await expect(redoButton(page)).toBeDisabled();
    await expect.poll(() => lastSaved(page), { timeout: 5000 }).toEqual(after);
    return after;
}

const HALL = [330, 320];
const WALK = [170, 100];

// Presses a button in the selected item's ••• menu.
async function more(page, button) {
    if (await page.locator(button).isHidden()) {
        await page.click("#oe-enhance-context-more");
    }
    await page.click(button);
}

test.describe("changing a Landmark's colour", () => {
    test("from the swatches can be undone", async ({ page }) => {
        const errors = await open(page);
        await click(page, ...HALL);
        const after = await oneStep(page, async () => {
            await more(page, "#colourMenuButton");
            await page.locator("#colourSwatches [data-colour]").nth(2).click();
        });
        expect(after.shapes[0].fill).not.toBe("#ffffff");
        expect(errors).toEqual([]);
    });

    test("twice from the swatches is two undo steps", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        await oneStep(page, async () => {
            await more(page, "#colourMenuButton");
            await page.locator("#colourSwatches [data-colour]").nth(2).click();
            await page.locator("#colourSwatches [data-colour]").nth(4).click();
        }, { steps: 2 });
        const [first, second] = await page.locator("#colourSwatches [data-colour]").evaluateAll(
            buttons => [buttons[2], buttons[4]].map(button => button.dataset.colour.toLowerCase()));
        const fill = async () => (await map(page)).shapes[0].fill.toLowerCase();
        expect(await fill()).toBe(second);
        await undoButton(page).click();
        expect(await fill()).toBe(first);
    });
});

// Chooses a tool from the "+ Add" or Draw menu.
async function choose(page, tool) {
    if (["rectangle", "square", "circle", "oval", "hazard"].includes(tool)) {
        await page.click("#shapeMenuButton");
        await page.click(tool === "hazard" ? "#hazardTool" : `.shape-choice[data-shape-tool="${tool}"]`);
        return;
    }
    await page.click("#oe-enhance-draw-menu");
    await page.click({ freehand: "#freehandTool", path: "#pathMenuButton", road: "#roadMenuButton" }[tool]);
    if (tool !== "freehand") {
        await page.click(`#start${tool === "path" ? "Path" : "Road"}Button`);
    }
}

// Draws with a tool, up to where the student is asked for a name.
async function draw(page, tool) {
    await choose(page, tool);
    if (tool === "hazard") {
        await click(page, 1200, 400);
    } else if (tool === "freehand") {
        await drag(page, [1100, 350], [1250, 360], [1260, 450], [1110, 460], [1102, 352]);
    } else {
        await drag(page, [1100, 350], [1200, 400], [1300, 450]);
    }
    if (!["path", "road", "hazard"].includes(tool)) {
        await page.locator(".done-shape-button").click();
    }
}

const FORMS = {
    landmark: { box: "#objectNameInput", save: "#saveObjectDetailsButton", discard: "#discardObjectButton", modal: "#objectModal" },
    route: { box: "#routeNameInput", save: "#saveRouteDetailsButton", discard: "#discardRouteButton", modal: "#routeModal" },
    hazard: { box: "#hazardNameInput", save: "#saveHazardButton", discard: "#discardHazardButton", modal: "#hazardModal" }
};
const formFor = tool =>
    FORMS[tool === "hazard" ? "hazard" : ["path", "road"].includes(tool) ? "route" : "landmark"];
const listFor = tool =>
    tool === "hazard" ? "hazards" : ["path", "road"].includes(tool) ? "routes" : "shapes";

for (const tool of ["rectangle", "square", "circle", "oval", "freehand", "path", "road", "hazard"]) {
    test.describe(`drawing with the ${tool} tool`, () => {
        const form = formFor(tool);
        const list = listFor(tool);

        test("adds it once it is named", async ({ page }) => {
            const errors = await open(page);
            const after = await oneStep(page, async () => {
                await draw(page, tool);
                await page.click(form.save);
                await expect(page.locator(form.modal)).toBeVisible();
                await page.fill(form.box, " New place ");
                if (list === "shapes") {
                    await page.selectOption("#objectCategorySelect", "Other");
                }
                await page.click(form.save);
                await expect(page.locator(form.modal)).toBeHidden();
            });
            expect(after[list]).toHaveLength(MAP[list].length + 1);
            const added = after[list].at(-1);
            expect(added).toMatchObject({ id: MAP[list].length + 1, name: "New place" });
            expect(added.kind || added.type || "hazard").toBe(tool);
            if (list === "shapes") {
                expect(added.meaning).toBe("Other");
            }
            expect(errors).toEqual([]);
        });

        test("leaves no trace when it is discarded", async ({ page }) => {
            await open(page);
            const before = await map(page);
            await draw(page, tool);
            expect(await map(page), "an unnamed item is never saved").toEqual(before);
            await page.click(form.discard);
            await expect(page.locator(form.modal)).toBeHidden();
            expect(await map(page)).toEqual(before);
            await expect(undoButton(page)).toBeDisabled();
            await expect(page.locator(".done-shape-button")).toHaveCount(0);
        });
    });
}

test("an unnamed Landmark can be moved, resized and turned before it is named, all as one step", async ({ page }) => {
    await open(page);
    const after = await oneStep(page, async () => {
        await choose(page, "rectangle");
        await drag(page, [1100, 350], [1300, 450]);
        await drag(page, [1150, 400], [1050, 380]);
        await dragHandle(page, '.resize-handle[data-handle="br"]', 60, 40);
        await dragHandle(page, ".rotate-handle", 80, 60);
        await page.locator(".done-shape-button").click();
        await page.fill("#objectNameInput", "Canteen");
        await page.click("#saveObjectDetailsButton");
    });
    const added = after.shapes.at(-1);
    expect(added.x).toBeLessThan(1050);
    expect(added.width).toBeGreaterThan(220);
    expect(added.rotation).not.toBe(0);
});

test("only one unnamed Landmark can be drawn at a time", async ({ page }) => {
    await open(page);
    await choose(page, "rectangle");
    await drag(page, [1100, 350], [1300, 450]);
    await page.click("#oe-enhance-draw-menu");
    await expect(status(page)).toHaveText("Finish the current landmark first, then press ✓ Done.");
});

test("a shape or outline that is too small isn't added", async ({ page }) => {
    await open(page);
    await choose(page, "rectangle");
    await drag(page, [1100, 350], [1105, 355]);
    await expect(status(page)).toHaveText("That shape is too small. Try again.");
    await choose(page, "freehand");
    await drag(page, [1100, 350], [1105, 355]);
    await expect(status(page)).toHaveText("Draw a larger freehand outline.");
    expect((await map(page)).shapes).toEqual(MAP.shapes);
    await expect(undoButton(page)).toBeDisabled();
});

// Drags a handle by this much of the screen.
async function dragHandle(page, handle, dx, dy) {
    const box = await page.locator(handle).first().boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + dx, at.y + dy, { steps: 6 });
    await page.mouse.up();
}

const POND = [950, 330];
const ROAD = [250, 560];
const WET_FLOOR = [700, 180];
const FREEHAND = {
    id: 1, type: "freehand", rotation: 0, fill: "#ffffff", name: "Field", meaning: "Other",
    points: [{ x: 300, y: 300 }, { x: 420, y: 300 }, { x: 420, y: 380 }, { x: 300, y: 380 }]
};
const HAZARD_SPOT = page => page.locator('[data-hazard-id="1"]').first();

async function pickHazard(page) {
    await HAZARD_SPOT(page).click();
}

test.describe("moving", () => {
    const by = ([x, y]) => [x + 100, y + 50];

    test("a Landmark", async ({ page }) => {
        await open(page);
        const { shapes: [hall] } = await oneStep(page, () => drag(page, HALL, by(HALL)));
        expect(hall.x).toBeCloseTo(400, 0);
        expect(hall.y).toBeCloseTo(350, 0);
    });

    test("a freehand Landmark", async ({ page }) => {
        await open(page, { map: { ...MAP, shapes: [FREEHAND] } });
        const { shapes: [field] } = await oneStep(page, () => drag(page, HALL, by(HALL)));
        expect(field.points[2].x).toBeCloseTo(520, 0);
        expect(field.points[2].y).toBeCloseTo(430, 0);
    });

    test("a Landmark with the Adjust tool", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        await page.click("#transformTool");
        const { shapes: [hall] } = await oneStep(page, () => drag(page, HALL, by(HALL)));
        expect(hall.x).toBeCloseTo(400, 0);
    });

    test("a Route", async ({ page }) => {
        await open(page);
        const { routes: [walk] } = await oneStep(page, () => drag(page, WALK, by(WALK)));
        expect(walk.points[0].x).toBeCloseTo(200, 0);
        expect(walk.points[1].y).toBeCloseTo(150, 0);
    });

    test("a Hazard", async ({ page }) => {
        await open(page);
        const { hazards: [wet] } = await oneStep(page, () => drag(page, WET_FLOOR, by(WET_FLOOR)));
        expect(wet.x).toBeCloseTo(800, 0);
        expect(wet.y).toBeCloseTo(230, 0);
    });

    test("stops at the edge of the map", async ({ page }) => {
        await open(page);
        await drag(page, HALL, [2, 2]);
        const { shapes: [hall] } = await map(page);
        expect([hall.x, hall.y]).toEqual([0, 0]);
    });

    test("a click that doesn't move anything is no undo step", async ({ page }) => {
        await open(page);
        for (const place of [HALL, POND, WALK, ROAD, WET_FLOOR]) {
            await click(page, ...place);
        }
        await expect(undoButton(page)).toBeDisabled();
    });
});

test.describe("adjusting a Landmark", () => {
    const adjust = async page => {
        await click(page, ...HALL);
        await page.click("#transformTool");
    };

    test("by a corner", async ({ page }) => {
        await open(page);
        await adjust(page);
        const { shapes: [hall] } = await oneStep(page, () => dragHandle(page, '.resize-handle[data-handle="br"]', 80, 60));
        expect(hall.width).toBeGreaterThan(160);
        expect(hall.height).toBeGreaterThan(110);
        expect(hall.x).toBeCloseTo(300, 0);
    });

    test("by a side, which turns a circle into an oval", async ({ page }) => {
        await open(page);
        await click(page, ...POND);
        await page.click("#transformTool");
        const { shapes: [, pond] } = await oneStep(page, () => dragHandle(page, '.resize-handle[data-handle="right"]', 60, 0));
        expect(pond.type).toBe("oval");
        expect(pond.height).toBe(100);
    });

    test("that is freehand", async ({ page }) => {
        await open(page, { map: { ...MAP, shapes: [FREEHAND] } });
        await adjust(page);
        const { shapes: [field] } = await oneStep(page, () => dragHandle(page, '.resize-handle[data-handle="br"]', 80, 60));
        expect(field.points[2].x).toBeGreaterThan(460);
        expect(field.points[0].x).toBeCloseTo(300, 0);
    });

    test("by turning it", async ({ page }) => {
        await open(page);
        await adjust(page);
        const { shapes: [hall] } = await oneStep(page, () => dragHandle(page, ".rotate-handle", 80, 60));
        expect(Math.abs(hall.rotation)).toBeGreaterThan(20);
    });
});

test.describe("editing", () => {
    const edit = page => page.click("#editSelectedButton");

    test("a Landmark's name and category", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        const { shapes: [hall] } = await oneStep(page, async () => {
            await edit(page);
            await expect(page.locator("#editNameInput")).toHaveValue("Hall");
            await page.fill("#editNameInput", "Big Hall");
            await page.selectOption("#editCategorySelect", "Other");
            await page.click("#saveEditButton");
        });
        expect(hall).toMatchObject({ name: "Big Hall", meaning: "Other" });
    });

    test("a Route's name", async ({ page }) => {
        await open(page);
        await click(page, ...ROAD);
        const { routes: [, road] } = await oneStep(page, async () => {
            await edit(page);
            await page.fill("#editNameInput", "Side Road");
            await page.click("#saveEditButton");
        });
        expect(road).toMatchObject({ name: "Side Road", kind: "road" });
    });

    test("a Hazard's name and note", async ({ page }) => {
        await open(page);
        await pickHazard(page);
        const { hazards: [wet] } = await oneStep(page, async () => {
            await edit(page);
            await expect(page.locator("#hazardNoteInput")).toHaveValue("After rain");
            await page.fill("#hazardNameInput", "Broken step");
            await page.fill("#hazardNoteInput", "Trip");
            await page.click("#saveHazardButton");
        });
        expect(wet).toMatchObject({ id: 1, name: "Broken step", note: "Trip", x: 700, y: 180 });
    });

    test("can be cancelled", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        await edit(page);
        await page.fill("#editNameInput", "Big Hall");
        await page.click("#cancelEditButton");
        expect((await map(page)).shapes).toEqual(MAP.shapes);
        await expect(undoButton(page)).toBeDisabled();
    });

    test("a Landmark's colour with the full colour picker", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        const { shapes: [hall] } = await oneStep(page, async () => {
            await more(page, "#colourMenuButton");
            // The picker sends many colours while the student looks around it.
            await page.locator("#fillColour").evaluate(input => {
                for (const colour of ["#111111", "#222222", "#123456"]) {
                    input.value = colour;
                    input.dispatchEvent(new Event("input", { bubbles: true }));
                }
                input.dispatchEvent(new Event("change", { bubbles: true }));
            });
        });
        expect(hall.fill).toBe("#123456");
    });
});

test.describe("a Route", () => {
    const press = (page, selector) => async () => {
        await page.click("#oe-enhance-resize-route");
        await page.click(selector);
    };

    for (const [name, selector, check] of [
        ["bigger", '[data-route-scale="1.1"]', walk => expect(walk.points[1].x - walk.points[0].x).toBeCloseTo(165, 5)],
        ["smaller", '[data-route-scale="0.9"]', walk => expect(walk.points[1].x - walk.points[0].x).toBeCloseTo(135, 5)],
        ["thicker", '[data-route-width="1"]', walk => expect(walk.width).toBe(7)],
        ["thinner", '[data-route-width="-1"]', walk => expect(walk.width).toBe(5)]
    ]) {
        test(`can be made ${name}`, async ({ page }) => {
            await open(page);
            await click(page, ...WALK);
            const { routes: [walk] } = await oneStep(page, press(page, selector));
            check(walk);
        });
    }

    for (const [end, from, to, first, last] of [
        ["end", [250, 100], [400, 150], [100, 100], [400, 150]],
        ["start", [100, 100], [60, 200], [60, 200], [250, 100]]
    ]) {
        test(`can be extended from its ${end}`, async ({ page }) => {
            await open(page);
            await click(page, ...WALK);
            const { routes: [walk] } = await oneStep(page, async () => {
                await page.click("#oe-enhance-extend-route");
                await drag(page, from, to);
                await expect(status(page)).toHaveText("Path extended.");
            });
            expect(walk.points.length).toBeGreaterThan(3);
            expect(walk.points[0].x).toBeCloseTo(first[0], 0);
            expect(walk.points[0].y).toBeCloseTo(first[1], 0);
            expect(walk.points.at(-1).x).toBeCloseTo(last[0], 0);
            expect(walk.points.at(-1).y).toBeCloseTo(last[1], 0);
        });
    }

    test("goes back to the Select tool when extending is undone", async ({ page }) => {
        await open(page);
        await click(page, ...WALK);
        await page.click("#oe-enhance-extend-route");
        await drag(page, [250, 100], [400, 150]);
        await undoButton(page).click();
        await expect(page.locator("#selectTool")).toHaveClass(/active/);
        await drag(page, HALL, [430, 370]);
        const after = await map(page);
        expect(after.routes).toEqual(MAP.routes);
        expect(after.shapes[0].x).toBeCloseTo(400, 0);
    });

    test("is left alone when extending is cancelled", async ({ page }) => {
        await open(page);
        await click(page, ...WALK);
        await page.click("#oe-enhance-extend-route");
        await page.keyboard.press("Escape");
        await expect(status(page)).toHaveText("Route extension cancelled.");
        expect((await map(page)).routes).toEqual(MAP.routes);
        await expect(undoButton(page)).toBeDisabled();
    });
});

test.describe("copying and pasting", () => {
    for (const [name, place, list, original] of [
        ["a Landmark", HALL, "shapes", MAP.shapes[0]],
        ["a Route", WALK, "routes", MAP.routes[0]],
        ["a Hazard", null, "hazards", MAP.hazards[0]]
    ]) {
        test(name, async ({ page }) => {
            await open(page);
            await (place ? click(page, ...place) : pickHazard(page));
            const after = await oneStep(page, async () => {
                await page.keyboard.press("Control+c");
                await page.keyboard.press("Control+v");
            });
            expect(after[list]).toHaveLength(MAP[list].length + 1);
            const copy = after[list].at(-1);
            expect(copy).toMatchObject({ id: MAP[list].length + 1, name: original.name });
            expect(after[list][0]).toEqual(original);
            expect((copy.points?.[0] || copy).x).toBe((original.points?.[0] || original).x + 35);
        });
    }

    test("goes back to the Select tool", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        await page.click("#transformTool");
        await expect(page.locator(".rotate-handle")).toHaveCount(1);
        await page.keyboard.press("Control+c");
        await page.keyboard.press("Control+v");
        await expect(page.locator("#selectTool")).toHaveClass(/active/);
        await expect(page.locator(".rotate-handle")).toHaveCount(0);
    });

    test("twice puts the second copy further away", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        await oneStep(page, async () => {
            await page.keyboard.press("Control+c");
            await page.keyboard.press("Control+v");
            await page.keyboard.press("Control+v");
        }, { steps: 2 });
        expect((await map(page)).shapes.map(shape => shape.x)).toEqual([300, 900, 335, 370]);
    });
});

test.describe("a Landmark's layer", () => {
    test("can go to the front and the back", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        const ids = async () => (await map(page)).shapes.map(shape => shape.id);
        await oneStep(page, () => more(page, "#bringForwardToolbarButton"));
        expect(await ids()).toEqual([2, 1]);
        await more(page, "#sendBackwardToolbarButton");
        expect(await ids()).toEqual([1, 2]);
        await expect(page.locator("#sendBackwardToolbarButton")).toBeDisabled();
    });
});

test.describe("deleting", () => {
    for (const [name, place, list] of [
        ["a Landmark", HALL, "shapes"], ["a Route", WALK, "routes"], ["a Hazard", null, "hazards"]
    ]) {
        test(name, async ({ page }) => {
            await open(page);
            await (place ? click(page, ...place) : pickHazard(page));
            const after = await oneStep(page, () => more(page, "#deleteButton"));
            expect(after).toEqual({
                shapes: MAP.shapes, routes: MAP.routes, hazards: MAP.hazards,
                [list]: MAP[list].slice(1)
            });
        });
    }

    test("everything, with Clear Entire Map", async ({ page }) => {
        await open(page);
        await page.evaluate(() => { window.confirm = () => true; });
        const after = await oneStep(page, () => page.locator("#clearButton").evaluate(button => button.click()));
        expect(after).toEqual({ shapes: [], routes: [], hazards: [] });
    });

    test("nothing, if the student cancels Clear Entire Map", async ({ page }) => {
        await open(page);
        await page.evaluate(() => { window.confirm = () => false; });
        await page.locator("#clearButton").evaluate(button => button.click());
        expect((await map(page)).shapes).toEqual(MAP.shapes);
        await expect(undoButton(page)).toBeDisabled();
    });

    test("a new item's number follows the last one, and starts again after Clear Entire Map", async ({ page }) => {
        await open(page);
        await page.evaluate(() => { window.confirm = () => true; });
        const add = async () => {
            await draw(page, "hazard");
            await page.fill("#hazardNameInput", "Hole");
            await page.click("#saveHazardButton");
            return (await map(page)).hazards.at(-1).id;
        };
        await pickHazard(page);
        await more(page, "#deleteButton");
        expect(await add()).toBe(2);
        await page.locator("#clearButton").evaluate(button => button.click());
        expect(await add()).toBe(1);
    });
});

test.describe("undo and redo", () => {
    const nudge = (page, times) => page.evaluate(count => {
        const pointer = (type, x) => {
            const box = canvas.getBoundingClientRect();
            canvas.dispatchEvent(new PointerEvent(type, {
                bubbles: true, cancelable: true, pointerId: 1,
                clientX: box.left + x / CANVAS_WIDTH * box.width,
                clientY: box.top + 180 / CANVAS_HEIGHT * box.height
            }));
        };
        canvas.setPointerCapture = () => {};
        for (let step = 0; step < count; step += 1) {
            const mark = document.querySelector('[data-hazard-id="1"]');
            const box = canvas.getBoundingClientRect();
            const x = 700 + step * 5;
            mark.dispatchEvent(new PointerEvent("pointerdown", {
                bubbles: true, cancelable: true, pointerId: 1,
                clientX: box.left + x / CANVAS_WIDTH * box.width,
                clientY: box.top + 180 / CANVAS_HEIGHT * box.height
            }));
            pointer("pointermove", x + 5);
            pointer("pointerup", x + 5);
        }
    }, times);
    const at = async page => Math.round((await map(page)).hazards[0].x);

    test("go through several changes in order", async ({ page }) => {
        await open(page);
        await nudge(page, 3);
        expect(await at(page)).toBe(715);
        await undoButton(page).click();
        await undoButton(page).click();
        expect(await at(page)).toBe(705);
        await redoButton(page).click();
        expect(await at(page)).toBe(710);
    });

    test("a new change after an undo removes the redo steps", async ({ page }) => {
        await open(page);
        await drag(page, HALL, [430, 370]);
        await undoButton(page).click();
        await expect(redoButton(page)).toBeEnabled();
        await drag(page, WALK, [200, 130]);
        await expect(redoButton(page)).toBeDisabled();
    });

    test("only the last 60 steps are kept", async ({ page }) => {
        await open(page);
        await nudge(page, 62);
        expect(await at(page)).toBe(1010);
        for (let step = 0; step < 60; step += 1) {
            await undoButton(page).click();
        }
        await expect(undoButton(page)).toBeDisabled();
        expect(await at(page)).toBe(710);
    });

    test("undo in the middle of a drag ends the drag", async ({ page }) => {
        await open(page);
        await drag(page, WALK, [200, 130]);
        const at = await spot(page, ...HALL);
        await page.mouse.move(at.x, at.y);
        await page.mouse.down();
        await page.mouse.move(at.x + 60, at.y + 40, { steps: 5 });
        await undoButton(page).evaluate(button => button.click());
        await page.mouse.move(at.x + 120, at.y + 80, { steps: 5 });
        await page.mouse.up();
        expect(await map(page)).toEqual({ shapes: MAP.shapes, routes: MAP.routes, hazards: MAP.hazards });
        await expect(undoButton(page)).toBeDisabled();
    });

    test("undo puts back what was selected and the tool in use", async ({ page }) => {
        await open(page);
        await click(page, ...HALL);
        await more(page, "#deleteButton");
        await expect(page.locator("#oe-enhance-context-toolbar")).toBeHidden();
        await undoButton(page).click();
        await expect(page.locator("#oe-enhance-context-toolbar")).toBeVisible();
        await expect(page.locator("#selectTool")).toHaveClass(/active/);
    });

    test("opening a map clears them", async ({ page }) => {
        await open(page);
        await drag(page, HALL, [430, 370]);
        await undoButton(page).click();
        await drag(page, HALL, [430, 370]);
        await undoButton(page).click();
        await drag(page, WALK, [200, 130]);
        await undoButton(page).click();
        await expect(redoButton(page)).toBeEnabled();
        await drag(page, WALK, [200, 130]);
        await expect(undoButton(page)).toBeEnabled();
        await page.evaluate(() => loadStudentProject("map-1"));
        await expect(undoButton(page)).toBeDisabled();
        await expect(redoButton(page)).toBeDisabled();
        expect((await map(page)).shapes).toEqual(MAP.shapes);
    });

    test("a View-only device that receives a newer map can't undo", async ({ page }) => {
        await open(page);
        await drag(page, HALL, [430, 370]);
        await page.evaluate(async () => {
            handleLostEditLock("Siti is drawing.");
            window.project = {
                ...window.project, updated_at: "2026-11-22T00:00:00Z",
                map_data: { shapes: [], routes: [], hazards: [{ id: 9, x: 10, y: 10, name: "New" }] }
            };
            await followEditorMap();
        });
        expect(await map(page)).toEqual({ shapes: [], routes: [], hazards: [{ id: 9, x: 10, y: 10, name: "New" }] });
        await expect(undoButton(page)).toBeDisabled();
    });

    test("on a Follow-on map never change the copied Landmarks and Routes", async ({ page }) => {
        await open(page, { tools: { hazards_only: true } });
        const { shapes, routes } = await map(page);
        await drag(page, HALL, [430, 370]);
        await drag(page, WALK, [200, 130]);
        await expect(undoButton(page)).toBeDisabled();
        await drag(page, WET_FLOOR, [800, 230]);
        await undoButton(page).click();
        await redoButton(page).click();
        expect(await map(page)).toMatchObject({ shapes, routes });
        await expect(undoButton(page)).toBeEnabled();
    });
});

test("a View-only device can't change the map", async ({ page }) => {
    await open(page, { viewOnly: true });
    await drag(page, HALL, [430, 370]);
    await drag(page, WALK, [200, 130]);
    expect(await map(page)).toEqual({ shapes: MAP.shapes, routes: MAP.routes, hazards: MAP.hazards });
    expect(await page.evaluate(() => window.saved)).toEqual([]);
});

test("a map saved before Hazards and next numbers existed still opens", async ({ page }) => {
    const errors = await open(page, {
        map: { shapes: MAP.shapes, routes: [...MAP.routes, { id: 7, kind: "boundary", points: [{ x: 0, y: 0 }, { x: 9, y: 9 }] }] }
    });
    expect(await map(page)).toEqual({ shapes: MAP.shapes, routes: MAP.routes, hazards: [] });
    await draw(page, "rectangle");
    await page.fill("#objectNameInput", "Canteen");
    await page.click("#saveObjectDetailsButton");
    expect((await map(page)).shapes.at(-1).id).toBe(3);
    expect(errors).toEqual([]);
});
