const { test, expect } = require("@playwright/test");
const { openApp } = require("./app");

/*
The App Tutorial's steps, done as a student would. Each step notices for itself
that it is done and moves on.
*/
async function start(page) {
    await page.setViewportSize({ width: 1500, height: 1100 });
    const errors = await openApp(page, () => {});
    await page.click("#oe-tutorial-entry");
    await expect(page.locator("#taskTitle")).toHaveText("App Tutorial Practice Map");
    return errors;
}

const onStep = (page, title) =>
    expect(page.locator(".oe-tutorial-panel h2")).toHaveText(title, { timeout: 5000 });

// Moves the guide out of the way, since it can cover the map.
const clearView = page =>
    page.addStyleTag({ content: ".oe-tutorial-panel { pointer-events: none !important; }" });

async function drag(page, ...points) {
    const box = await page.locator("#drawingCanvas").boundingBox();
    const at = ([x, y]) => [box.x + x * box.width, box.y + y * box.height];
    await page.mouse.move(...at(points[0]));
    await page.mouse.down();
    for (const point of points.slice(1)) {
        await page.mouse.move(...at(point), { steps: 8 });
    }
    await page.mouse.up();
}

const centre = async (page, selector) => {
    const box = await page.locator(selector).first().boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
};

async function dragItem(page, selector, dx, dy) {
    const [x, y] = await centre(page, selector);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 8 });
    await page.mouse.up();
}

async function name(page, box, save, text) {
    await page.fill(box, text);
    await page.click(save);
}

// Opens a menu if the button in it can't be seen, then presses the button.
async function press(page, menu, button) {
    if (await page.locator(button).isHidden()) {
        await page.click(menu);
    }
    await page.click(button);
}

const legend = page => page.locator("#legendList");

test("every drawing step can be done, from the first Landmark to a Hazard", async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page);
    await clearView(page);
    const more = button => press(page, "#oe-enhance-context-more", button);
    const draw = button => press(page, "#oe-enhance-draw-menu", button);

    await onStep(page, "Add a rectangle landmark");
    await press(page, "#shapeMenuButton", '.shape-choice[data-shape-tool="rectangle"]');
    await onStep(page, "Draw the landmark");
    await drag(page, [0.3, 0.3], [0.45, 0.5]);
    await onStep(page, "Finish and label it");
    await page.locator(".done-shape-button").click();
    await name(page, "#objectNameInput", "#saveObjectDetailsButton", "Library");

    const first = '.map-shape[data-shape-id="1"]';
    await onStep(page, "Select the landmark");
    await page.mouse.click(...await centre(page, first));
    await onStep(page, "Move it");
    await dragItem(page, first, 90, 20);
    await onStep(page, "Edit its label");
    await page.click("#editSelectedButton");
    await name(page, "#editNameInput", "#saveEditButton", "Big Library");
    await onStep(page, "Resize it");
    await page.click("#transformTool");
    await dragItem(page, ".resize-handle.handle-br", 60, 50);
    await onStep(page, "Rotate it");
    await dragItem(page, ".rotate-handle", 70, 50);
    await onStep(page, "Change colour");
    await more("#colourMenuButton");
    await page.locator("#colourSwatches [data-colour]").nth(4).click();
    await onStep(page, "Copy it");
    await page.click("#oe-enhance-copy");
    await onStep(page, "Paste the copy");
    await page.click("#oe-enhance-paste");
    await onStep(page, "Send it behind");
    await more("#sendBackwardToolbarButton");
    await onStep(page, "Bring it to the front");
    await more("#bringForwardToolbarButton");
    await onStep(page, "Delete the copy");
    await more("#deleteButton");
    await onStep(page, "Undo");
    await page.click("#undoButton");
    await expect(page.locator(".map-shape")).toHaveCount(2);
    await onStep(page, "Redo");
    await page.click("#redoButton");
    await expect(page.locator(".map-shape")).toHaveCount(1);

    await onStep(page, "Choose Freehand Landmark");
    await draw("#freehandTool");
    await onStep(page, "Draw an irregular outline");
    await drag(page, [0.7, 0.2], [0.85, 0.22], [0.86, 0.4], [0.71, 0.42], [0.7, 0.21]);
    await onStep(page, "Finish and label it");
    await page.locator(".done-shape-button").click();
    await name(page, "#objectNameInput", "#saveObjectDetailsButton", "Field");

    await onStep(page, "Open Path settings");
    await draw("#pathMenuButton");
    await onStep(page, "Start the path");
    await page.click("#startPathButton");
    await onStep(page, "Draw and label the path");
    await drag(page, [0.2, 0.75], [0.4, 0.7]);
    await name(page, "#routeNameInput", "#saveRouteDetailsButton", "Short Cut");
    await onStep(page, "Select the path");
    await drag(page, [0.3, 0.725]);
    await onStep(page, "Extend the path");
    await page.click("#oe-enhance-extend-route");
    await drag(page, [0.4, 0.7], [0.5, 0.6]);
    await onStep(page, "Resize the whole path");
    await page.click("#oe-enhance-resize-route");
    await page.click('[data-route-scale="1.1"]');
    await onStep(page, "Change path thickness");
    await press(page, "#oe-enhance-resize-route", '[data-route-width="1"]');
    await onStep(page, "Open Road settings");
    await draw("#roadMenuButton");
    await onStep(page, "Start the road");
    await page.click("#startRoadButton");
    await onStep(page, "Draw and label the road");
    await drag(page, [0.55, 0.85], [0.8, 0.8]);
    await name(page, "#routeNameInput", "#saveRouteDetailsButton", "School Road");

    await onStep(page, "Choose Hazard");
    await press(page, "#shapeMenuButton", "#hazardTool");
    await onStep(page, "Place the hazard");
    await drag(page, [0.6, 0.6]);
    await onStep(page, "Explain the hazard");
    await name(page, "#hazardNameInput", "#saveHazardButton", "Loose tile");
    await onStep(page, "Use the Reference Map");

    for (const text of ["Big Library", "Field", "Short Cut", "School Road", "Loose tile"]) {
        await expect(legend(page)).toContainText(text);
    }
    await expect(legend(page)).not.toContainText("Hall");
    expect(errors).toEqual([]);
});

test("skipped sections fill in what later steps need", async ({ page }) => {
    const errors = await start(page);
    await clearView(page);
    const skip = page.locator(".oe-tutorial-skip");
    const skipTo = async title => {
        await skip.evaluate(button => button.click());
        await onStep(page, title);
    };

    // A drawing left unfinished is thrown away.
    await press(page, "#shapeMenuButton", '.shape-choice[data-shape-tool="circle"]');
    await drag(page, [0.7, 0.2], [0.8, 0.4]);
    await expect(page.locator(".done-shape-button")).toHaveCount(1);

    await skipTo("Select the landmark");
    await expect(page.locator(".done-shape-button")).toHaveCount(0);
    await expect(page.locator(".map-shape")).toHaveCount(1);
    await expect(legend(page)).toContainText("Hall");

    await skipTo("Choose Freehand Landmark");
    await skipTo("Open Path settings");
    await skipTo("Choose Hazard");
    await skipTo("Use the Reference Map");
    for (const text of ["Hall", "Walkway", "Wet Floor"]) {
        await expect(legend(page)).toContainText(text);
    }
    await expect(page.locator(".map-shape")).toHaveCount(1);

    // Going back keeps the examples, without making more.
    await page.locator(".oe-tutorial-back").evaluate(button => button.click());
    await onStep(page, "Choose Hazard");
    await skipTo("Use the Reference Map");
    await expect(page.locator(".map-shape")).toHaveCount(1);
    expect(errors).toEqual([]);
});

test("starts with an empty map, even after another map was open", async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 1100 });
    await openApp(page, () => {});
    await page.evaluate(() => loadMapData({
        shapes: [{ id: 1, type: "rectangle", x: 300, y: 300, width: 120, height: 80, rotation: 0, fill: "#ffffff", name: "Old Hall" }]
    }));
    await page.click("#oe-tutorial-entry");
    await expect(page.locator("#taskTitle")).toHaveText("App Tutorial Practice Map");
    await expect(page.locator(".map-shape")).toHaveCount(0);
    await expect(legend(page)).not.toContainText("Old Hall");
});
