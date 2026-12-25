/*
The open map: its Landmarks, Routes and Hazards, what is selected, the tool in
use, and the undo and redo steps. See docs/specs/map-state.md.

A Landmark is called a shape here, as it is in saved maps.

Every change to a map goes through this file. The lists and the items in them
are frozen, so changing one directly does nothing or throws an error. Use
update() instead, which swaps in a changed copy. That means an item you are
holding goes out of date: find it again after a change.

This file doesn't know about the page, saving, or who may draw. It calls
onChange after each undo step is recorded, undone or redone, and app.js then
redraws and saves the map.
*/
const MAX_UNDO_STEPS = 60;

const MAP_LISTS = {
    shape: "shapes",
    route: "routes",
    hazard: "hazards"
};

function createMapState({
    onChange = () => {}
} = {}) {
    let lists;
    let nextIds;
    let selected;
    let tool = "select";
    let undoSteps;
    let redoSteps;

    function freeze(value) {
        if (value && typeof value === "object" && !Object.isFrozen(value)) {
            Object.values(value).forEach(freeze);
            Object.freeze(value);
        }

        return value;
    }

    // A frozen copy, so that nothing outside can change it.
    const frozenCopy = value =>
        freeze(JSON.parse(JSON.stringify(value)));

    const setList = (kind, items) => {
        lists = { ...lists, [kind]: Object.freeze(items) };
    };

    const find = (kind, id) =>
        lists[kind].find(item => item.id === id) || null;

    const selectedOf = kind =>
        selected?.kind === kind
            ? find(kind, selected.id)
            : null;

    // The whole map at one moment. Nothing in it can change, so it isn't copied.
    const capture = () => ({ lists, nextIds, selected, tool });

    function restore(step) {
        ({ lists, nextIds, selected, tool } = step);
    }

    function empty() {
        lists = freeze({ shape: [], route: [], hazard: [] });
        nextIds = { shape: 1, route: 1, hazard: 1 };
        selected = null;
    }

    // Opens a saved map, which may lack anything added since it was saved.
    function open(data) {
        const stored = data || {};

        empty();

        for (const [kind, name] of Object.entries(MAP_LISTS)) {
            const items = Array.isArray(stored[name])
                ? stored[name]
                : [];

            // Old maps have the edge of the map as a Route.
            setList(
                kind,
                frozenCopy(items.filter(item => kind !== "route" || item.kind !== "boundary"))
            );

            const highest =
                Math.max(0, ...lists[kind].map(item => Number(item.id) || 0));

            nextIds[kind] =
                Number(stored[nextIdName(kind)]) ||
                highest + 1;
        }

        undoSteps = [];
        redoSteps = [];
    }

    const nextIdName = kind =>
        `next${kind[0].toUpperCase()}${kind.slice(1)}Id`;

    // The map to save, without anything the student hasn't named yet.
    function toSave() {
        const saved = kind =>
            JSON.parse(JSON.stringify(lists[kind].filter(item => !item.draft)));

        return {
            version: 10,
            shapes: saved("shape"),
            routes: saved("route"),
            hazards: saved("hazard"),
            nextShapeId: nextIds.shape,
            nextRouteId: nextIds.route,
            nextHazardId: nextIds.hazard,
            // Kept for old copies of the app. North is always up.
            northAngle: 0
        };
    }

    // Adds an item, gives it the next number and returns it.
    function add(kind, item) {
        const added = frozenCopy({ ...item, id: nextIds[kind] });

        nextIds = { ...nextIds, [kind]: nextIds[kind] + 1 };
        setList(kind, [...lists[kind], added]);

        return added;
    }

    // Changes some of an item's details and returns the changed item.
    function update(kind, id, details) {
        const item = find(kind, id);

        if (!item) {
            return null;
        }

        const changed = frozenCopy({ ...item, ...details });

        setList(kind, lists[kind].map(other => other === item ? changed : other));

        return changed;
    }

    function remove(kind, id) {
        setList(kind, lists[kind].filter(item => item.id !== id));

        if (selected?.kind === kind && selected.id === id) {
            selected = null;
        }
    }

    // Moves a Landmark in front of all the others, or behind them.
    function moveToLayer(id, layer) {
        const shape = find("shape", id);

        if (!shape) {
            return;
        }

        const others = lists.shape.filter(item => item !== shape);

        setList(
            "shape",
            layer === "front"
                ? [...others, shape]
                : [shape, ...others]
        );
    }

    /*
    For a change made in several moves, such as dragging. Everything between
    this and finish() is one undo step. If finish() is never called, there is no
    undo step. toolAfterUndo is for when undo shouldn't bring back the tool.
    */
    function startChange({ toolAfterUndo } = {}) {
        const before = capture();

        if (toolAfterUndo) {
            before.tool = toolAfterUndo;
        }

        return {
            finish() {
                if (JSON.stringify(before) === JSON.stringify(capture())) {
                    return;
                }

                undoSteps = [...undoSteps, before].slice(-MAX_UNDO_STEPS);
                redoSteps = [];
                onChange();
            }
        };
    }

    // One change that is one undo step.
    function change(edit) {
        const step = startChange();

        edit();
        step.finish();
    }

    // Moves one step from one pile to the other. False if there is none.
    function travel(from, to) {
        if (!from.length) {
            return false;
        }

        to.push(capture());
        restore(from.pop());
        onChange();

        return true;
    }

    open(null);

    return {
        get shapes() { return lists.shape; },
        get routes() { return lists.route; },
        get hazards() { return lists.hazard; },
        find,

        // What is selected: { kind, id }, or null.
        get selected() { return selected; },
        get selectedShape() { return selectedOf("shape"); },
        get selectedRoute() { return selectedOf("route"); },
        get selectedHazard() { return selectedOf("hazard"); },
        select(kind, id) { selected = Object.freeze({ kind, id }); },
        selectNothing() { selected = null; },

        get tool() { return tool; },
        useTool(name) { tool = name; },

        // The Landmark or Route that was just drawn and has no name yet, or null.
        unnamed(kind) {
            return lists[kind].filter(item => item.draft).pop() || null;
        },

        add,
        update,
        remove,
        moveToLayer,
        clear: empty,

        open,
        toSave,

        change,
        startChange,
        undo: () => travel(undoSteps, redoSteps),
        redo: () => travel(redoSteps, undoSteps),
        get canUndo() { return undoSteps.length > 0; },
        get canRedo() { return redoSteps.length > 0; }
    };
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = { createMapState, MAX_UNDO_STEPS };
}
