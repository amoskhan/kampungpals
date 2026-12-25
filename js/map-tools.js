(() => {
    /*
     * Kampung Pals — focused UX enhancements
     * Loaded AFTER app.js.
     *
     * Adds:
     * 1) concise Select / Add / Draw / Undo / Redo / More toolbar
     * 2) context-sensitive edit actions
     * 3) extend + resize for paths and roads
     * 4) internal map copy/paste + Ctrl/Cmd+C, Ctrl/Cmd+V, Ctrl/Cmd+D
     * 5) point-specific teacher comments stored in teacher_annotations
     *
     * No Supabase schema migration is required.
     */

    const ENHANCE_PREFIX = "oe-enhance";

    const makeButton = (
        id,
        className,
        html,
        ariaLabel = ""
    ) => {
        const button =
            document.createElement(
                "button"
            );

        button.type =
            "button";

        button.id =
            id;

        button.className =
            className;

        button.innerHTML =
            html;

        if (ariaLabel) {
            button.setAttribute(
                "aria-label",
                ariaLabel
            );
        }

        return button;
    };


    const makeCloseButton = () => {
        const button =
            document.createElement(
                "button"
            );

        button.type =
            "button";

        button.className =
            "flyout-close";

        button.textContent =
            "×";

        button.setAttribute(
            "data-close-flyouts",
            ""
        );

        return button;
    };


    const setButtonContent = (
        button,
        icon,
        label
    ) => {
        button.innerHTML =
            `<span class="toolbar-icon">${icon}</span>` +
            `<span class="toolbar-tooltip">${label}</span>`;
    };


    const isTypingTarget = (
        target
    ) => {
        return Boolean(
            target instanceof
                HTMLInputElement ||
            target instanceof
                HTMLTextAreaElement ||
            target instanceof
                HTMLSelectElement ||
            target?.isContentEditable
        );
    };


    const selectedShape = () =>
        getSelectedShape();


    const selectedRoute = () =>
        getSelectedRoute();


    const selectedHazard = () =>
        getSelectedHazard();


    const routeToolAllowed = (
        route
    ) => {
        if (!route) {
            return false;
        }

        return route.kind === "road"
            ? Boolean(
                allowedTools.road
            )
            : Boolean(
                allowedTools.path
            );
    };


    /* =====================================================
       STYLES
    ===================================================== */

    const style =
        document.createElement(
            "style"
        );

    style.id =
        `${ENHANCE_PREFIX}-styles`;

    style.textContent = `
        /* Concise permanent toolbar */
        #floatingToolbar {
            top:12px;
            bottom:auto;
            width:54px;
            height:auto;
            justify-content:flex-start;
            padding:6px;
            opacity:.55;
        }

        #floatingToolbar .toolbar-button {
            flex:0 0 40px;
            width:40px;
            min-height:40px;
            max-height:40px;
        }

        #floatingToolbar .toolbar-divider {
            width:28px;
            margin:2px 0;
        }

        /* Add / Draw flyout buttons */
        .${ENHANCE_PREFIX}-flyout-button {
            width:100%;
            min-height:40px;
            display:flex;
            align-items:center;
            gap:9px;
            margin-top:7px;
            padding:8px 10px;
            border:1px solid #c8c7c0;
            border-radius:8px;
            background:#fffdf8;
            color:var(--ink);
            font:inherit;
            font-size:13px;
            font-weight:750;
            text-align:left;
            cursor:pointer;
        }

        .${ENHANCE_PREFIX}-flyout-button:hover {
            border-color:#89958d;
            background:#f5f7f3;
        }

        .${ENHANCE_PREFIX}-flyout-button:disabled {
            opacity:.42;
            cursor:not-allowed;
        }

        /* Selected-item contextual bar */
        .${ENHANCE_PREFIX}-context-toolbar {
            position:absolute;
            z-index:34;
            left:78px;
            bottom:12px;
            max-width:calc(100% - 170px);
            display:flex;
            align-items:center;
            gap:5px;
            padding:6px;
            border:1px solid rgba(0,0,0,.16);
            border-radius:11px;
            background:rgba(255,253,248,.96);
            box-shadow:0 5px 18px rgba(0,0,0,.14);
            backdrop-filter:blur(6px);
        }

        .${ENHANCE_PREFIX}-context-toolbar[hidden] {
            display:none !important;
        }

        .${ENHANCE_PREFIX}-context-action {
            min-height:34px;
            display:inline-flex;
            align-items:center;
            justify-content:center;
            gap:5px;
            padding:6px 9px;
            border:1px solid #c8c7c0;
            border-radius:7px;
            background:#fffdf8;
            color:var(--ink);
            font:inherit;
            font-size:12px;
            font-weight:800;
            white-space:nowrap;
            cursor:pointer;
        }

        .${ENHANCE_PREFIX}-context-action:hover {
            border-color:#89958d;
            background:#f2f5f1;
        }

        .${ENHANCE_PREFIX}-context-action.active {
            border-color:var(--forest);
            background:#edf4ee;
            color:var(--forest-dark);
        }

        .${ENHANCE_PREFIX}-context-action:disabled {
            opacity:.42;
            cursor:not-allowed;
        }

        .${ENHANCE_PREFIX}-icon-only {
            min-width:36px;
            padding-left:8px;
            padding-right:8px;
        }

        .${ENHANCE_PREFIX}-context-flyout {
            left:78px;
            top:auto;
            bottom:58px;
            transform:none;
            width:270px;
        }

        .${ENHANCE_PREFIX}-context-flyout .toolbar-button {
            position:static;
            width:100%;
            min-height:38px;
            max-height:none;
            display:flex;
            align-items:center;
            justify-content:flex-start;
            gap:8px;
            margin-top:7px;
            padding:8px 10px;
            border:1px solid #c8c7c0;
            border-radius:8px;
            background:#fffdf8;
            color:var(--ink);
            font:inherit;
            font-size:13px;
            font-weight:750;
        }

        .${ENHANCE_PREFIX}-context-flyout .toolbar-button:hover {
            background:#f5f7f3;
        }

        .${ENHANCE_PREFIX}-context-flyout .toolbar-tooltip {
            position:static;
            transform:none;
            display:block;
            padding:0;
            background:none;
            color:inherit;
            font-size:13px;
        }

        .${ENHANCE_PREFIX}-context-flyout #deleteButton {
            border-color:#d7aaa3;
            color:#8c3d34;
        }

        /* Route resize */
        .${ENHANCE_PREFIX}-resize-flyout {
            left:78px;
            top:auto;
            bottom:58px;
            transform:none;
            width:270px;
        }

        .${ENHANCE_PREFIX}-route-control {
            display:flex;
            align-items:center;
            justify-content:space-between;
            gap:14px;
            padding:9px 0;
            border-top:1px solid var(--line);
        }

        .${ENHANCE_PREFIX}-route-control:first-of-type {
            margin-top:9px;
        }

        .${ENHANCE_PREFIX}-route-control > span {
            font-size:12px;
            font-weight:800;
        }

        .${ENHANCE_PREFIX}-route-buttons {
            display:flex;
            gap:5px;
        }

        .${ENHANCE_PREFIX}-route-buttons button {
            width:38px;
            height:34px;
            border:1px solid #bfc4bf;
            border-radius:7px;
            background:#fff;
            color:var(--ink);
            font-size:19px;
            font-weight:800;
            cursor:pointer;
        }

        .${ENHANCE_PREFIX}-route-buttons button:hover {
            border-color:var(--forest);
            background:#f2f6f2;
        }

        @media (max-width:700px) {
            #floatingToolbar {
                top:6px;
                bottom:auto;
                width:49px;
            }

            #floatingToolbar .toolbar-button {
                width:37px;
                min-height:37px;
                max-height:37px;
                flex-basis:37px;
            }

            .${ENHANCE_PREFIX}-context-toolbar {
                left:61px;
                right:6px;
                bottom:6px;
                max-width:none;
                overflow-x:auto;
                justify-content:flex-start;
            }

            .${ENHANCE_PREFIX}-context-action span {
                display:none;
            }

            .${ENHANCE_PREFIX}-context-action {
                min-width:36px;
                padding-left:8px;
                padding-right:8px;
            }

            .${ENHANCE_PREFIX}-context-flyout,
            .${ENHANCE_PREFIX}-resize-flyout {
                left:61px;
                bottom:52px;
                width:min(270px,calc(100% - 68px));
            }

        }
    `;

    document.head.appendChild(
        style
    );


    /* =====================================================
       CONCISE STUDENT TOOLBAR
    ===================================================== */

    setButtonContent(
        shapeMenuButton,
        "＋",
        "Add"
    );

    shapeMenuButton.setAttribute(
        "aria-label",
        "Add landmark or hazard"
    );


    const shapeFlyoutHeading =
        shapeFlyout.querySelector(
            ".flyout-heading > div"
        );

    if (shapeFlyoutHeading) {
        shapeFlyoutHeading.innerHTML =
            "<strong>Add to Map</strong>" +
            "<span>Landmark symbols and hazards</span>";
    }


    const shapeGrid =
        shapeFlyout.querySelector(
            ".shape-grid"
        );


    hazardTool.className =
        `${ENHANCE_PREFIX}-flyout-button`;

    hazardTool.innerHTML =
        "<span>⚠</span><span>Hazard</span>";

    shapeFlyout.appendChild(
        hazardTool
    );


    const drawMenuButton =
        makeButton(
            `${ENHANCE_PREFIX}-draw-menu`,
            "toolbar-button",
            '<span class="toolbar-icon">✎</span>' +
            '<span class="toolbar-tooltip">Draw</span>',
            "Draw freehand landmark, path or road"
        );


    const drawFlyout =
        document.createElement(
            "aside"
        );

    drawFlyout.id =
        `${ENHANCE_PREFIX}-draw-flyout`;

    drawFlyout.className =
        "tool-flyout compact-flyout";

    drawFlyout.hidden =
        true;

    drawFlyout.innerHTML =
        '<div class="flyout-heading">' +
            "<div>" +
                "<strong>Draw</strong>" +
                "<span>Freehand landmarks, paths and roads</span>" +
            "</div>" +
        "</div>";


    drawFlyout
        .querySelector(
            ".flyout-heading"
        )
        .appendChild(
            makeCloseButton()
        );


    [
        [
            freehandTool,
            "✎",
            "Freehand Landmark"
        ],
        [
            pathMenuButton,
            "┄",
            "Path"
        ],
        [
            roadMenuButton,
            "═",
            "Road"
        ]
    ]
        .forEach(
            (
                [
                    button,
                    icon,
                    label
                ]
            ) => {
                button.className =
                    `${ENHANCE_PREFIX}-flyout-button`;

                button.innerHTML =
                    `<span>${icon}</span>` +
                    `<span>${label}</span>`;

                drawFlyout.appendChild(
                    button
                );
            }
        );


    canvasWrap.appendChild(
        drawFlyout
    );


    flyouts.push(
        drawFlyout
    );


    drawMenuButton.addEventListener(
        "click",
        () => {
            if (
                !blockWhileDraftExists()
            ) {
                toggleFlyout(
                    drawFlyout
                );
            }
        }
    );


    /* =====================================================
       CONTEXTUAL ITEM ACTIONS
    ===================================================== */

    const contextToolbar =
        document.createElement(
            "nav"
        );

    contextToolbar.id =
        `${ENHANCE_PREFIX}-context-toolbar`;

    contextToolbar.className =
        `${ENHANCE_PREFIX}-context-toolbar`;

    contextToolbar.setAttribute(
        "aria-label",
        "Selected item actions"
    );

    contextToolbar.hidden =
        true;


    editSelectedButton.className =
        `${ENHANCE_PREFIX}-context-action`;

    editSelectedButton.innerHTML =
        "✎ <span>Edit</span>";

    editSelectedButton.title =
        "Edit name or details";


    const copyButton =
        makeButton(
            `${ENHANCE_PREFIX}-copy`,
            `${ENHANCE_PREFIX}-context-action`,
            "⧉ <span>Copy</span>",
            "Copy selected item"
        );

    copyButton.title =
        "Copy selected item (Ctrl/Cmd+C)";


    const pasteButton =
        makeButton(
            `${ENHANCE_PREFIX}-paste`,
            `${ENHANCE_PREFIX}-context-action`,
            "▣ <span>Paste</span>",
            "Paste copied item"
        );

    pasteButton.title =
        "Paste copied item (Ctrl/Cmd+V)";


    transformTool.className =
        `${ENHANCE_PREFIX}-context-action`;

    transformTool.innerHTML =
        "⤢ <span>Adjust</span>";

    transformTool.title =
        "Resize or rotate landmark";


    const extendRouteButton =
        makeButton(
            `${ENHANCE_PREFIX}-extend-route`,
            `${ENHANCE_PREFIX}-context-action`,
            "↗ <span>Extend</span>",
            "Extend selected path or road"
        );


    const resizeRouteButton =
        makeButton(
            `${ENHANCE_PREFIX}-resize-route`,
            `${ENHANCE_PREFIX}-context-action`,
            "↔ <span>Resize</span>",
            "Resize selected path or road"
        );


    const contextMoreButton =
        makeButton(
            `${ENHANCE_PREFIX}-context-more`,
            `${ENHANCE_PREFIX}-context-action ${ENHANCE_PREFIX}-icon-only`,
            "•••",
            "More selected item actions"
        );


    contextToolbar.append(
        editSelectedButton,
        copyButton,
        pasteButton,
        transformTool,
        extendRouteButton,
        resizeRouteButton,
        contextMoreButton
    );


    canvasWrap.appendChild(
        contextToolbar
    );


    const contextFlyout =
        document.createElement(
            "aside"
        );

    contextFlyout.id =
        `${ENHANCE_PREFIX}-context-flyout`;

    contextFlyout.className =
        `tool-flyout ${ENHANCE_PREFIX}-context-flyout`;

    contextFlyout.hidden =
        true;

    contextFlyout.innerHTML =
        '<div class="flyout-heading">' +
            "<div>" +
                "<strong>Selected item</strong>" +
                "<span>Less-used actions</span>" +
            "</div>" +
        "</div>";


    contextFlyout
        .querySelector(
            ".flyout-heading"
        )
        .appendChild(
            makeCloseButton()
        );


    colourMenuButton.innerHTML =
        '<span class="toolbar-icon">🎨</span>' +
        '<span class="toolbar-tooltip">Change colour</span>';

    sendBackwardToolbarButton.innerHTML =
        '<span class="toolbar-icon">⇩</span>' +
        '<span class="toolbar-tooltip">Send to Back</span>';

    bringForwardToolbarButton.innerHTML =
        '<span class="toolbar-icon">⇧</span>' +
        '<span class="toolbar-tooltip">Bring to Front</span>';

    deleteButton.innerHTML =
        '<span class="toolbar-icon">⌫</span>' +
        '<span class="toolbar-tooltip">Delete selected</span>';


    contextFlyout.append(
        colourMenuButton,
        sendBackwardToolbarButton,
        bringForwardToolbarButton,
        deleteButton
    );


    canvasWrap.appendChild(
        contextFlyout
    );

    flyouts.push(
        contextFlyout
    );


    contextMoreButton.addEventListener(
        "click",
        () => {
            toggleFlyout(
                contextFlyout
            );
        }
    );


    duplicateButton.hidden =
        true;


    const toolbarDivider =
        document.createElement(
            "div"
        );

    toolbarDivider.className =
        "toolbar-divider";


    floatingToolbar.replaceChildren(
        selectTool,
        shapeMenuButton,
        drawMenuButton,
        toolbarDivider,
        undoButton,
        redoButton,
        moreMenuButton
    );


    /* =====================================================
       ROUTE RESIZE UI
    ===================================================== */

    const resizeFlyout =
        document.createElement(
            "aside"
        );

    resizeFlyout.id =
        `${ENHANCE_PREFIX}-resize-flyout`;

    resizeFlyout.className =
        `tool-flyout ${ENHANCE_PREFIX}-resize-flyout`;

    resizeFlyout.hidden =
        true;

    resizeFlyout.innerHTML = `
        <div class="flyout-heading">
            <div>
                <strong>Resize route</strong>
                <span>Overall size or line thickness</span>
            </div>
        </div>

        <div class="${ENHANCE_PREFIX}-route-control">
            <span>Overall size</span>
            <div class="${ENHANCE_PREFIX}-route-buttons">
                <button type="button" data-route-scale="0.9" aria-label="Make route smaller">−</button>
                <button type="button" data-route-scale="1.1" aria-label="Make route larger">＋</button>
            </div>
        </div>

        <div class="${ENHANCE_PREFIX}-route-control">
            <span>Thickness</span>
            <div class="${ENHANCE_PREFIX}-route-buttons">
                <button type="button" data-route-width="-1" aria-label="Make route thinner">−</button>
                <button type="button" data-route-width="1" aria-label="Make route thicker">＋</button>
            </div>
        </div>
    `;


    resizeFlyout
        .querySelector(
            ".flyout-heading"
        )
        .appendChild(
            makeCloseButton()
        );


    canvasWrap.appendChild(
        resizeFlyout
    );

    flyouts.push(
        resizeFlyout
    );


    resizeRouteButton.addEventListener(
        "click",
        () => {
            toggleFlyout(
                resizeFlyout
            );
        }
    );


    /* =====================================================
       MAP CLIPBOARD
    ===================================================== */

    let clipboardItem =
        null;

    let clipboardPasteCount =
        0;


    const getSelectedClipboardItem = () => {
        const shape =
            selectedShape();

        if (
            shape &&
            !shape.draft
        ) {
            return {
                kind:
                    "shape",
                data:
                    shape
            };
        }


        const route =
            selectedRoute();

        if (
            route &&
            !route.draft
        ) {
            return {
                kind:
                    "route",
                data:
                    route
            };
        }


        const hazard =
            selectedHazard();

        if (hazard) {
            return {
                kind:
                    "hazard",
                data:
                    hazard
            };
        }


        return null;
    };


    const copySelectedItem = () => {
        const item =
            getSelectedClipboardItem();


        if (!item) {
            statusBar.textContent =
                "Select an item to copy.";

            return false;
        }


        clipboardItem = {
            kind:
                item.kind,
            data:
                deepClone(
                    item.data
                )
        };


        clipboardPasteCount =
            0;


        statusBar.textContent =
            "Copied. Use Paste or Ctrl/Cmd+V.";


        updateContextToolbar();

        return true;
    };


    const canPaste = () => {
        if (
            !clipboardItem ||
            appMode !== "student" ||
            !isStudentEditingAllowed()
        ) {
            return false;
        }


        if (
            clipboardItem.kind ===
            "hazard"
        ) {
            return Boolean(
                allowedTools.hazard
            );
        }


        if (
            clipboardItem.kind ===
            "route"
        ) {
            return clipboardItem
                .data
                .kind === "road"
                    ? Boolean(
                        allowedTools.road
                    )
                    : Boolean(
                        allowedTools.path
                    );
        }


        if (
            clipboardItem.kind ===
            "shape"
        ) {
            return clipboardItem
                .data
                .type === "freehand"
                    ? Boolean(
                        allowedTools.freehand
                    )
                    : Boolean(
                        allowedTools.shapes
                    );
        }


        return false;
    };


    const pasteCopiedItem = () => {
        if (!canPaste()) {
            statusBar.textContent =
                "Nothing available to paste here.";

            return false;
        }


        const before =
            captureMapState();

        const copy =
            deepClone(
                clipboardItem.data
            );


        clipboardPasteCount +=
            1;


        const offset =
            Math.min(
                35 *
                clipboardPasteCount,
                175
            );


        if (
            clipboardItem.kind ===
            "shape"
        ) {
            copy.id =
                nextShapeId++;

            copy.draft =
                false;


            if (
                copy.type ===
                "freehand"
            ) {
                const movement =
                    constrainPointMovement(
                        copy.points,
                        offset,
                        offset
                    );


                copy.points.forEach(
                    point => {
                        point.x +=
                            movement.dx;

                        point.y +=
                            movement.dy;
                    }
                );
            }

            else {
                const movement =
                    constrainShapeMovement(
                        copy,
                        offset,
                        offset
                    );


                copy.x +=
                    movement.dx;

                copy.y +=
                    movement.dy;
            }


            shapes.push(
                copy
            );


            selectedItem = {
                kind:
                    "shape",
                id:
                    copy.id
            };
        }

        else if (
            clipboardItem.kind ===
            "route"
        ) {
            copy.id =
                nextRouteId++;

            copy.draft =
                false;


            const movement =
                constrainPointMovement(
                    copy.points,
                    offset,
                    offset
                );


            copy.points.forEach(
                point => {
                    point.x +=
                        movement.dx;

                    point.y +=
                        movement.dy;
                }
            );


            routes.push(
                copy
            );


            selectedItem = {
                kind:
                    "route",
                id:
                    copy.id
            };
        }

        else {
            copy.id =
                nextHazardId++;

            copy.x =
                clamp(
                    copy.x + offset,
                    0,
                    CANVAS_WIDTH
                );

            copy.y =
                clamp(
                    copy.y + offset,
                    0,
                    CANVAS_HEIGHT
                );


            hazards.push(
                copy
            );


            selectedItem = {
                kind:
                    "hazard",
                id:
                    copy.id
            };
        }


        currentTool =
            "select";


        commitHistory(
            before
        );

        closeFlyouts();

        renderAll();


        statusBar.textContent =
            "Pasted a copy of the selected item.";

        return true;
    };


    copyButton.addEventListener(
        "click",
        copySelectedItem
    );


    pasteButton.addEventListener(
        "click",
        pasteCopiedItem
    );


    /* =====================================================
       ROUTE RESIZE
    ===================================================== */

    const scaleSelectedRoute = (
        factor
    ) => {
        const route =
            selectedRoute();


        if (
            !route ||
            route.draft ||
            !isStudentEditingAllowed() ||
            !routeToolAllowed(
                route
            )
        ) {
            return;
        }


        const before =
            captureMapState();

        const bounds =
            getPointsBounds(
                route.points
            );

        const centre = {
            x:
                bounds.x +
                bounds.width / 2,

            y:
                bounds.y +
                bounds.height / 2
        };


        const scaled =
            route.points.map(
                point => ({
                    x:
                        centre.x +
                        (
                            point.x -
                            centre.x
                        ) *
                        factor,

                    y:
                        centre.y +
                        (
                            point.y -
                            centre.y
                        ) *
                        factor
                })
            );


        const scaledBounds =
            getPointsBounds(
                scaled
            );


        if (
            scaledBounds.width >
                CANVAS_WIDTH ||
            scaledBounds.height >
                CANVAS_HEIGHT
        ) {
            statusBar.textContent =
                "That route cannot be made larger without leaving the map.";

            return;
        }


        let dx =
            0;

        let dy =
            0;


        if (
            scaledBounds.x <
            0
        ) {
            dx =
                -scaledBounds.x;
        }

        else if (
            scaledBounds.x +
                scaledBounds.width >
            CANVAS_WIDTH
        ) {
            dx =
                CANVAS_WIDTH -
                (
                    scaledBounds.x +
                    scaledBounds.width
                );
        }


        if (
            scaledBounds.y <
            0
        ) {
            dy =
                -scaledBounds.y;
        }

        else if (
            scaledBounds.y +
                scaledBounds.height >
            CANVAS_HEIGHT
        ) {
            dy =
                CANVAS_HEIGHT -
                (
                    scaledBounds.y +
                    scaledBounds.height
                );
        }


        route.points =
            scaled.map(
                point => ({
                    x:
                        point.x + dx,

                    y:
                        point.y + dy
                })
            );


        commitHistory(
            before
        );

        renderAll();


        statusBar.textContent =
            factor > 1
                ? "Route made larger."
                : "Route made smaller.";
    };


    const adjustSelectedRouteWidth = (
        direction
    ) => {
        const route =
            selectedRoute();


        if (
            !route ||
            route.draft ||
            !isStudentEditingAllowed() ||
            !routeToolAllowed(
                route
            )
        ) {
            return;
        }


        const before =
            captureMapState();


        const step =
            route.kind === "road"
                ? 2
                : 1;

        const minimum =
            route.kind === "road"
                ? 6
                : 2;

        const maximum =
            route.kind === "road"
                ? 36
                : 12;


        route.width =
            clamp(
                Number(
                    route.width
                ) +
                direction *
                step,
                minimum,
                maximum
            );


        commitHistory(
            before
        );

        renderAll();


        statusBar.textContent =
            direction > 0
                ? "Route made thicker."
                : "Route made thinner.";
    };


    resizeFlyout
        .querySelectorAll(
            "[data-route-scale]"
        )
        .forEach(
            button =>
                button.addEventListener(
                    "click",
                    () =>
                        scaleSelectedRoute(
                            Number(
                                button.dataset
                                    .routeScale
                            )
                        )
                )
        );


    resizeFlyout
        .querySelectorAll(
            "[data-route-width]"
        )
        .forEach(
            button =>
                button.addEventListener(
                    "click",
                    () =>
                        adjustSelectedRouteWidth(
                            Number(
                                button.dataset
                                    .routeWidth
                            )
                        )
                )
        );


    /* =====================================================
       ROUTE EXTENSION
    ===================================================== */

    let extendingRouteId =
        null;

    let extendingFromStart =
        false;

    let extensionActive =
        false;

    let extensionPoints =
        [];

    let extensionBeforeState =
        null;


    const drawExtensionPreview = (
        route
    ) => {
        temporaryLayer.innerHTML =
            "";


        if (
            !route ||
            extensionPoints.length <
                2
        ) {
            return;
        }


        const makePolyline = (
            stroke,
            width,
            dash = ""
        ) => {
            const line =
                document.createElementNS(
                    SVG_NS,
                    "polyline"
                );

            line.setAttribute(
                "points",
                pointsToString(
                    extensionPoints
                )
            );

            line.setAttribute(
                "fill",
                "none"
            );

            line.setAttribute(
                "stroke",
                stroke
            );

            line.setAttribute(
                "stroke-width",
                width
            );

            line.setAttribute(
                "stroke-linecap",
                "round"
            );

            line.setAttribute(
                "stroke-linejoin",
                "round"
            );

            if (dash) {
                line.setAttribute(
                    "stroke-dasharray",
                    dash
                );
            }

            temporaryLayer.appendChild(
                line
            );
        };


        if (
            route.kind === "road"
        ) {
            makePolyline(
                "#474943",
                Number(
                    route.width
                ) + 7
            );

            makePolyline(
                route.colour ||
                    "#d8d3c6",
                Number(
                    route.width
                )
            );
        }

        else {
            makePolyline(
                route.colour ||
                    "#3f75a8",
                Number(
                    route.width
                ) ||
                    5,
                "16 10"
            );
        }
    };


    const cancelRouteExtension = (
        message = ""
    ) => {
        extendingRouteId =
            null;

        extendingFromStart =
            false;

        extensionActive =
            false;

        extensionPoints =
            [];

        extensionBeforeState =
            null;

        temporaryLayer.innerHTML =
            "";


        if (
            currentTool ===
            "extend-route"
        ) {
            currentTool =
                "select";

            canvas.style.cursor =
                "default";

            renderAll();
        }


        if (message) {
            statusBar.textContent =
                message;
        }
    };


    const enterRouteExtension = () => {
        const route =
            selectedRoute();


        if (
            !route ||
            route.draft ||
            !isStudentEditingAllowed() ||
            !routeToolAllowed(
                route
            )
        ) {
            return;
        }


        closeFlyouts();


        extendingRouteId =
            route.id;

        currentTool =
            "extend-route";

        canvas.style.cursor =
            "crosshair";


        updateToolbarActiveState();

        updateContextToolbar();


        statusBar.textContent =
            "Drag from either end of the selected route to extend it.";
    };


    extendRouteButton.addEventListener(
        "click",
        enterRouteExtension
    );


    canvas.addEventListener(
        "pointerdown",
        event => {
            if (
                currentTool !==
                    "extend-route" ||
                appMode !==
                    "student" ||
                !isStudentEditingAllowed() ||
                referenceHoldActive
            ) {
                return;
            }


            const route =
                routes.find(
                    item =>
                        item.id ===
                        extendingRouteId
                );


            if (
                !route ||
                route.points.length <
                    2
            ) {
                cancelRouteExtension(
                    "Select a path or road first."
                );

                return;
            }


            const point =
                getCanvasPoint(
                    event
                );

            const first =
                route.points[0];

            const last =
                route.points[
                    route.points.length -
                    1
                ];

            const firstDistance =
                distanceBetween(
                    point,
                    first
                );

            const lastDistance =
                distanceBetween(
                    point,
                    last
                );


            if (
                Math.min(
                    firstDistance,
                    lastDistance
                ) >
                150
            ) {
                statusBar.textContent =
                    "Start your drag near either end of the selected route.";

                return;
            }


            extendingFromStart =
                firstDistance <=
                lastDistance;


            const endpoint =
                extendingFromStart
                    ? first
                    : last;


            extensionPoints = [
                {
                    ...endpoint
                }
            ];


            extensionBeforeState =
                captureMapState();

            extensionBeforeState
                .currentTool =
                "select";


            extensionActive =
                true;


            canvas.setPointerCapture(
                event.pointerId
            );


            event.preventDefault();
        }
    );


    canvas.addEventListener(
        "pointermove",
        event => {
            if (
                !extensionActive ||
                currentTool !==
                    "extend-route"
            ) {
                return;
            }


            const route =
                routes.find(
                    item =>
                        item.id ===
                        extendingRouteId
                );


            if (!route) {
                cancelRouteExtension();

                return;
            }


            const point =
                getCanvasPoint(
                    event
                );

            const previous =
                extensionPoints[
                    extensionPoints.length -
                    1
                ];


            if (
                previous &&
                distanceBetween(
                    point,
                    previous
                ) >
                    3
            ) {
                extensionPoints.push(
                    point
                );

                drawExtensionPreview(
                    route
                );
            }
        }
    );


    canvas.addEventListener(
        "pointerup",
        () => {
            if (
                !extensionActive ||
                currentTool !==
                    "extend-route"
            ) {
                return;
            }


            const route =
                routes.find(
                    item =>
                        item.id ===
                        extendingRouteId
                );


            extensionActive =
                false;


            if (
                route &&
                extensionPoints.length >
                    1
            ) {
                const extension =
                    extensionPoints.map(
                        point => ({
                            ...point
                        })
                    );


                route.points =
                    extendingFromStart

                        ? [
                            ...extension
                                .reverse(),

                            ...route.points
                                .slice(
                                    1
                                )
                        ]

                        : [
                            ...route.points
                                .slice(
                                    0,
                                    -1
                                ),

                            ...extension
                        ];


                selectedItem = {
                    kind:
                        "route",
                    id:
                        route.id
                };


                currentTool =
                    "select";

                canvas.style.cursor =
                    "default";

                temporaryLayer.innerHTML =
                    "";

                extensionPoints =
                    [];

                extendingRouteId =
                    null;

                extendingFromStart =
                    false;


                commitHistory(
                    extensionBeforeState
                );


                extensionBeforeState =
                    null;


                renderAll();


                statusBar.textContent =
                    `${
                        route.kind === "road"
                            ? "Road"
                            : "Path"
                    } extended.`;

                return;
            }


            cancelRouteExtension(
                "Route extension cancelled."
            );
        }
    );


    canvas.addEventListener(
        "pointercancel",
        () => {
            if (
                extensionActive
            ) {
                cancelRouteExtension(
                    "Route extension cancelled."
                );
            }
        }
    );


    /* =====================================================
       TOOLBAR / PERMISSION SYNCHRONISATION
    ===================================================== */

    const updateContextToolbar = () => {
        const shape =
            selectedShape();

        const route =
            selectedRoute();

        const hazard =
            selectedHazard();


        const completedShape =
            Boolean(
                shape &&
                !shape.draft
            );

        const completedRoute =
            Boolean(
                route &&
                !route.draft
            );

        const hasSelection =
            Boolean(
                completedShape ||
                completedRoute ||
                hazard
            );


        const editable =
            appMode === "student" &&
            isStudentEditingAllowed();


        contextToolbar.hidden =
            !editable ||
            (
                !hasSelection &&
                !clipboardItem
            );


        editSelectedButton.hidden =
            !hasSelection;

        copyButton.hidden =
            !hasSelection;

        pasteButton.hidden =
            !clipboardItem;

        pasteButton.disabled =
            !canPaste();


        transformTool.hidden =
            !(
                completedShape &&
                allowedTools.transform
            );


        const routeEditable =
            completedRoute &&
            routeToolAllowed(
                route
            );


        extendRouteButton.hidden =
            !routeEditable;

        resizeRouteButton.hidden =
            !(
                routeEditable &&
                allowedTools.transform
            );


        contextMoreButton.hidden =
            !hasSelection;


        colourMenuButton.hidden =
            !(
                completedShape &&
                allowedTools.colour
            );


        sendBackwardToolbarButton.hidden =
            !(
                completedShape &&
                allowedTools.layers
            );


        bringForwardToolbarButton.hidden =
            !(
                completedShape &&
                allowedTools.layers
            );


        deleteButton.hidden =
            !hasSelection;


        if (
            !completedRoute
        ) {
            resizeFlyout.hidden =
                true;
        }


        if (
            !hasSelection
        ) {
            contextFlyout.hidden =
                true;
        }
    };


    const syncCondensedPermissions =
        () => {
            const settings =
                allowedTools ||
                DEFAULT_ALLOWED_TOOLS;


            shapeMenuButton.hidden =
                !(
                    settings.shapes ||
                    settings.hazard
                );


            drawMenuButton.hidden =
                !(
                    settings.freehand ||
                    settings.path ||
                    settings.road
                );


            if (shapeGrid) {
                shapeGrid.hidden =
                    !settings.shapes;
            }


            updateContextToolbar();
        };


    const originalApplyToolPermissions =
        applyToolPermissions;

    applyToolPermissions =
        function (...args) {
            const result =
                originalApplyToolPermissions(
                    ...args
                );

            syncCondensedPermissions();

            return result;
        };


    const originalUpdateToolbarActiveState =
        updateToolbarActiveState;

    updateToolbarActiveState =
        function (...args) {
            const result =
                originalUpdateToolbarActiveState(
                    ...args
                );


            drawMenuButton.classList.toggle(
                "active",
                [
                    "freehand",
                    "path",
                    "road"
                ].includes(
                    currentTool
                )
            );


            shapeMenuButton.classList.toggle(
                "active",
                FIXED_SHAPES.includes(
                    currentTool
                ) ||
                currentTool ===
                    "hazard"
            );


            transformTool.classList.toggle(
                "active",
                currentTool ===
                    "transform"
            );


            return result;
        };


    const originalRenderAll =
        renderAll;

    renderAll =
        function (...args) {
            const result =
                originalRenderAll(
                    ...args
                );

            updateContextToolbar();

            syncCondensedPermissions();

            return result;
        };


    /* =====================================================
       KEYBOARD COPY / PASTE
    ===================================================== */

    document.addEventListener(
        "keydown",
        event => {
            if (
                event.key ===
                "Escape"
            ) {
                if (
                    currentTool ===
                    "extend-route"
                ) {
                    cancelRouteExtension(
                        "Route extension cancelled."
                    );
                }

                return;
            }


            if (
                isTypingTarget(
                    event.target
                ) ||
                appMode !==
                    "student" ||
                !isStudentEditingAllowed()
            ) {
                return;
            }


            const modified =
                event.ctrlKey ||
                event.metaKey;


            if (!modified) {
                return;
            }


            const key =
                event.key.toLowerCase();


            if (
                key === "c"
            ) {
                event.preventDefault();

                copySelectedItem();

                return;
            }


            if (
                key === "v"
            ) {
                event.preventDefault();

                pasteCopiedItem();

                return;
            }


            if (
                key === "d"
            ) {
                const selected =
                    getSelectedClipboardItem();


                if (!selected) {
                    return;
                }


                event.preventDefault();


                if (
                    copySelectedItem()
                ) {
                    pasteCopiedItem();
                }
            }
        }
    );


    /* =====================================================
       FINAL SYNCHRONISATION
    ===================================================== */

    document
        .querySelectorAll(
            `#${drawFlyout.id} [data-close-flyouts], ` +
            `#${contextFlyout.id} [data-close-flyouts], ` +
            `#${resizeFlyout.id} [data-close-flyouts]`
        )
        .forEach(
            button =>
                button.addEventListener(
                    "click",
                    closeFlyouts
                )
        );


    syncCondensedPermissions();

    updateToolbarActiveState();

    updateContextToolbar();

    
})();