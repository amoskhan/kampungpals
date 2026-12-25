"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createMapState, MAX_UNDO_STEPS } = require("../js/map-state.js");

const SAVED = {
    shapes: [{ id: 1, name: "Hall", x: 10 }, { id: 4, name: "Pond", x: 20 }],
    routes: [{ id: 2, kind: "path", points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] }],
    hazards: [{ id: 1, name: "Wet floor", x: 5, y: 6 }]
};

function openMap(data = SAVED) {
    let changes = 0;
    const map = createMapState({ onChange: () => { changes += 1; } });
    map.open(data);
    return { map, changes: () => changes };
}
const names = map => map.shapes.map(shape => shape.name);

test("opens a map saved by an older version of the app", () => {
    const { map, changes } = openMap({
        shapes: SAVED.shapes,
        routes: [...SAVED.routes, { id: 9, kind: "boundary", points: [] }]
    });
    assert.deepEqual(map.hazards, []);
    assert.deepEqual(map.routes, SAVED.routes, "the old edge of the map is left out");
    assert.equal(map.add("shape", {}).id, 5);
    assert.equal(map.add("route", {}).id, 3);
    assert.equal(map.add("hazard", {}).id, 1);
    assert.equal(changes(), 0);
});

test("opens nothing as an empty map", () => {
    for (const nothing of [null, {}, { shapes: "?" }]) {
        const { map } = openMap(nothing);
        assert.deepEqual([map.shapes, map.routes, map.hazards], [[], [], []]);
        assert.equal(map.add("shape", {}).id, 1);
    }
});

test("saves in the format older copies of the app can open", () => {
    const { map } = openMap({ ...SAVED, nextShapeId: 12 });
    assert.deepEqual(map.toSave(), {
        version: 10, ...SAVED,
        nextShapeId: 12, nextRouteId: 3, nextHazardId: 2, northAngle: 0
    });
});

test("leaves out what isn't named yet when saving", () => {
    const { map } = openMap();
    map.add("shape", { name: "", draft: true });
    map.add("route", { name: "", draft: true });
    assert.equal(map.unnamed("shape").id, 5);
    assert.equal(map.unnamed("route").id, 3);
    assert.deepEqual(map.toSave().shapes, SAVED.shapes);
    assert.deepEqual(map.toSave().routes, SAVED.routes);

    map.update("shape", 5, { name: "Canteen", draft: false });
    assert.equal(map.unnamed("shape"), null);
    assert.equal(map.toSave().shapes.length, 3);
});

test("can't be changed from outside", () => {
    const { map } = openMap();
    assert.throws(() => map.shapes.push({}), TypeError);
    assert.throws(() => { map.shapes[0].name = "Changed"; }, TypeError);
    assert.throws(() => { map.routes[0].points[0].x = 9; }, TypeError);
    assert.throws(() => { map.shapes = []; }, TypeError);
    assert.throws(() => { map.add("hazard", { name: "New" }).name = "Changed"; }, TypeError);
    assert.throws(() => { map.update("shape", 1, { x: 1 }).x = 2; }, TypeError);
});

test("doesn't hold on to, or freeze, what it is given or what it gives to save", () => {
    const data = JSON.parse(JSON.stringify(SAVED));
    const { map } = openMap(data);
    data.shapes[0].name = "Changed";
    map.toSave().shapes[0].name = "Changed too";
    assert.equal(map.shapes[0].name, "Hall");

    const points = [{ x: 1, y: 1 }];
    map.add("route", { points });
    points[0].x = 50;
    assert.equal(map.routes[1].points[0].x, 1);
});

test("one change is one undo step, however much it does", () => {
    const { map, changes } = openMap();
    map.change(() => {
        map.remove("shape", 1);
        map.update("hazard", 1, { name: "Hole" });
        map.add("shape", { name: "New" });
    });
    assert.deepEqual(names(map), ["Pond", "New"]);
    assert.equal(changes(), 1);

    assert.equal(map.undo(), true);
    assert.deepEqual(names(map), ["Hall", "Pond"]);
    assert.equal(map.hazards[0].name, "Wet floor");
    assert.equal(map.add("shape", {}).id, 5, "the next number goes back too");
    assert.equal(changes(), 2);
});

test("undo and redo say so when there is nothing to do", () => {
    const { map, changes } = openMap();
    assert.equal(map.undo(), false);
    assert.equal(map.redo(), false);
    assert.deepEqual([map.canUndo, map.canRedo, changes()], [false, false, 0]);
});

test("undo and redo go back and forth, and a new change drops the redo steps", () => {
    const { map } = openMap();
    for (const x of [1, 2, 3]) {
        map.change(() => map.update("shape", 1, { x }));
    }
    map.undo();
    map.undo();
    assert.equal(map.shapes[0].x, 1);
    map.redo();
    assert.equal(map.shapes[0].x, 2);
    map.change(() => map.update("shape", 1, { x: 9 }));
    assert.equal(map.canRedo, false);
    map.undo();
    assert.equal(map.shapes[0].x, 2);
});

test("a change that changes nothing is no undo step", () => {
    const { map, changes } = openMap();
    map.change(() => map.update("shape", 1, { x: 10 }));
    map.change(() => map.update("shape", 99, { x: 10 }));
    assert.equal(map.canUndo, false);
    assert.equal(changes(), 0);
});

test("a change in several moves is one step once finished, and none if it never is", () => {
    const { map } = openMap();
    map.startChange();
    map.update("shape", 1, { x: 11 });
    assert.equal(map.canUndo, false);

    const drag = map.startChange();
    map.update("shape", 1, { x: 12 });
    map.update("shape", 1, { x: 13 });
    drag.finish();
    map.undo();
    assert.equal(map.shapes[0].x, 11);
    assert.equal(map.canUndo, false);
});

test("undo brings back the selection and the tool, or the tool asked for", () => {
    const { map } = openMap();
    map.select("shape", 1);
    map.useTool("transform");
    map.change(() => map.remove("shape", 1));
    assert.equal(map.selected, null);
    map.useTool("path");
    map.undo();
    assert.equal(map.selectedShape.name, "Hall");
    assert.equal(map.selectedRoute, null);
    assert.equal(map.tool, "transform");

    const extending = map.startChange({ toolAfterUndo: "select" });
    map.update("route", 2, { width: 9 });
    extending.finish();
    map.undo();
    assert.equal(map.tool, "select");
});

test("only the last undo steps are kept", () => {
    const { map } = openMap();
    for (let x = 1; x <= MAX_UNDO_STEPS + 2; x += 1) {
        map.change(() => map.update("shape", 4, { x: 100 + x }));
    }
    let steps = 0;
    while (map.undo()) {
        steps += 1;
    }
    assert.equal(steps, 60);
    assert.equal(map.shapes[1].x, 102);
});

test("opening a map forgets the undo steps and the selection, but keeps the tool", () => {
    const { map } = openMap();
    map.useTool("path");
    map.select("shape", 1);
    map.change(() => map.update("shape", 1, { x: 1 }));
    map.change(() => map.update("shape", 1, { x: 2 }));
    map.undo();
    map.useTool("path");
    map.open(SAVED);
    assert.deepEqual([map.canUndo, map.canRedo, map.selected, map.tool], [false, false, null, "path"]);
});

test("a Landmark can go in front of the others or behind them", () => {
    const { map } = openMap();
    map.add("shape", { name: "Shed" });
    map.moveToLayer(1, "front");
    assert.deepEqual(names(map), ["Pond", "Shed", "Hall"]);
    map.moveToLayer(5, "back");
    assert.deepEqual(names(map), ["Shed", "Pond", "Hall"]);
    map.moveToLayer(99, "back");
    assert.deepEqual(names(map), ["Shed", "Pond", "Hall"]);
});

test("clearing starts the numbers again and can be undone", () => {
    const { map } = openMap();
    map.change(map.clear);
    assert.deepEqual([map.shapes, map.routes, map.hazards], [[], [], []]);
    assert.equal(map.add("shape", {}).id, 1);
    map.undo();
    assert.deepEqual(names(map), ["Hall", "Pond"]);
});
