/*
Review: the red-pen ink and point comments a Teacher puts on a map, and what a
student sees of their Review.

Both are kept in annotations, a list of
  { type: "ink", points: [{ x, y }, ...] }
  { type: "comment", id, x, y, text }
Older ink has no type. Saving and opening a Review is in app.js.
*/

/* ---------- Ink and comments on the map ---------- */

function isPointComment(annotation) {
    return Boolean(
        annotation?.type === "comment" &&
        Number.isFinite(Number(annotation.x)) &&
        Number.isFinite(Number(annotation.y))
    );
}

function reviewSvg(name, attributes, text = "") {
    const element = document.createElementNS(SVG_NS, name);

    for (const [key, value] of Object.entries(attributes)) {
        element.setAttribute(key, value);
    }

    element.textContent = text;

    return element;
}

function commentPin(comment, number) {
    const pin = reviewSvg("g", { class: "review-comment-pin" });

    pin.dataset.reviewCommentId = comment.id;
    pin.append(
        reviewSvg("circle", { cx: comment.x, cy: comment.y, r: 19 }),
        reviewSvg("text", { x: comment.x, y: comment.y + 1 }, number),
        reviewSvg("title", {}, comment.text || "Teacher comment")
    );

    return pin;
}

const inkLine = points =>
    reviewSvg("polyline", { points: pointsToString(points), class: "teacher-ink" });

function renderAnnotations() {
    let comments = 0;
    const marks = [];

    for (const annotation of annotations) {
        if (isPointComment(annotation)) {
            comments += 1;
            marks.push(commentPin(annotation, comments));
        } else if (Array.isArray(annotation?.points)) {
            marks.push(inkLine(annotation.points));
        }
    }

    if (annotationDrawing && currentAnnotationPoints.length > 1) {
        marks.push(inkLine(currentAnnotationPoints));
    }

    annotationLayer.replaceChildren(...marks);
}

/* ---------- Marking ---------- */

const reviewCommentButton = $("reviewCommentButton");
const clearInkButton = $("clearInkButton");

let reviewTool = "pen";

function chooseReviewTool(tool) {
    reviewTool = tool;
    closeCommentEditor();
    annotationPenButton.classList.toggle("active", tool === "pen");
    reviewCommentButton.classList.toggle("active", tool === "comment");
}

annotationPenButton.addEventListener("click", () => chooseReviewTool("pen"));

reviewCommentButton.addEventListener("click", () => {
    chooseReviewTool("comment");
    statusBar.textContent =
        "Click the exact point on the student's map where you want to comment.";
});

clearInkButton.addEventListener("click", () => {
    if (!confirm("Clear all red ink on this submission? Point comments will stay.")) {
        return;
    }

    annotations = annotations.filter(isPointComment);
    renderAnnotations();
    statusBar.textContent = "Red ink cleared. Point comments were kept.";
});

backToDashboardButton.addEventListener("click", () => chooseReviewTool("pen"));

// Marking is off until the map is handed in.
function applyReviewMarkingState() {
    const handedIn = reviewIsHandedIn();

    for (const control of [
        annotationPenButton,
        reviewCommentButton,
        clearInkButton,
        saveTeacherFeedbackButton,
        teacherFeedbackText
    ]) {
        control.disabled = !handedIn;
    }

    reviewDraftNotice.hidden = handedIn;
    handInForThemButton.hidden = handedIn;
    reviewHint.hidden = !handedIn;
    // Only a handed-in map can be downloaded to print.
    downloadReviewMapButton.hidden = !handedIn;

    applyReviewVerdictLock();
    chooseReviewTool("pen");
}

function beginTeacherAnnotation(event) {
    const pin = event.target.closest("[data-review-comment-id]");

    if (pin) {
        const comment = findComment(pin.dataset.reviewCommentId);

        if (comment) {
            openCommentEditor(comment);
        }

        return;
    }

    if (annotationPenButton.disabled) {
        return;
    }

    if (reviewTool === "comment") {
        openCommentEditor(getCanvasPoint(event));
        return;
    }

    annotationDrawing = true;
    currentAnnotationPoints = [getCanvasPoint(event)];
    canvas.setPointerCapture(event.pointerId);
}

function moveTeacherAnnotation(event) {
    if (!annotationDrawing) {
        return;
    }

    const point = getCanvasPoint(event);

    if (distanceBetween(point, currentAnnotationPoints.at(-1)) > 3) {
        currentAnnotationPoints.push(point);
        renderAnnotations();
    }
}

function endTeacherAnnotation() {
    if (!annotationDrawing) {
        return;
    }

    annotationDrawing = false;

    if (currentAnnotationPoints.length > 1) {
        annotations.push({ type: "ink", points: currentAnnotationPoints });
    }

    currentAnnotationPoints = [];
    renderAnnotations();
}

/* ---------- The box for writing a comment ---------- */

const commentEditor = $("reviewCommentEditor");
const commentEditorTitle = commentEditor.querySelector("strong");
const commentTextarea = commentEditor.querySelector("textarea");
const commentDeleteButton = commentEditor.querySelector("[data-comment-delete]");

// The point being commented on: { id, x, y }, with no id if it is new.
let openComment = null;

const findComment = id =>
    annotations.find(item => isPointComment(item) && item.id === id);

function openCommentEditor({ id = null, x, y, text = "" }) {
    openComment = { id, x: Number(x), y: Number(y) };

    commentEditorTitle.textContent = id ? "Edit point comment" : "Point comment";
    commentTextarea.value = text;
    commentDeleteButton.hidden = !id;
    commentEditor.hidden = false;

    placeCommentEditor(openComment);
    setTimeout(() => commentTextarea.focus(), 20);
}

// Just below and right of the point, but inside the map.
function placeCommentEditor(point) {
    const map = canvas.getBoundingClientRect();
    const wrap = canvasWrap.getBoundingClientRect();
    const left = (point.x / CANVAS_WIDTH) * map.width + map.left - wrap.left + 18;
    const top = (point.y / CANVAS_HEIGHT) * map.height + map.top - wrap.top + 18;

    commentEditor.style.left =
        `${clamp(left, 12, Math.max(12, canvasWrap.clientWidth - 312))}px`;
    commentEditor.style.top =
        `${clamp(top, 12, Math.max(12, canvasWrap.clientHeight - 210))}px`;
}

function closeCommentEditor() {
    commentEditor.hidden = true;
    commentTextarea.value = "";
    openComment = null;
}

commentEditor.querySelector("[data-comment-close]")
    .addEventListener("click", closeCommentEditor);

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closeCommentEditor();
    }
});

commentEditor.querySelector("[data-comment-save]").addEventListener("click", () => {
    const text = commentTextarea.value.trim();

    if (!openComment) {
        return;
    }

    if (!text) {
        commentTextarea.focus();
        return;
    }

    const { id, x, y } = openComment;

    if (id) {
        const comment = findComment(id);

        if (comment) {
            comment.text = text;
        }
    } else {
        annotations.push({ type: "comment", id: createUuid(), x, y, text });
    }

    closeCommentEditor();
    renderAnnotations();
    statusBar.textContent = "Point comment added. Save the review when you are done.";
});

commentDeleteButton.addEventListener("click", () => {
    const id = openComment?.id;

    if (!id) {
        return;
    }

    annotations = annotations.filter(item => !(isPointComment(item) && item.id === id));
    closeCommentEditor();
    renderAnnotations();
    statusBar.textContent = "Point comment removed. Save the review to keep this change.";
});

/* ---------- What a student sees ---------- */

const studentReviewComments = $("studentReviewComments");

function showStudentComments(review) {
    const comments = (review?.annotations || []).filter(isPointComment);

    studentReviewComments.hidden = !comments.length;
    studentReviewComments.querySelector("ol").replaceChildren(
        ...comments.map(comment => {
            const item = document.createElement("li");
            item.textContent = comment.text;
            return item;
        })
    );
}

// Shows or hides the Teacher's ink and comment pins on the student's map.
function setStudentMarkingsVisible(visible) {
    studentReviewVisible = visible;
    annotations = visible ? deepClone(studentReviewData?.annotations || []) : [];
    toggleStudentMarkedWorkButton.textContent =
        visible ? "Hide map markings" : "Show map markings";
}

toggleStudentMarkedWorkButton.addEventListener("click", () => {
    if (!studentReviewData) {
        return;
    }

    setStudentMarkingsVisible(!studentReviewVisible);
    renderAnnotations();
});

function resetStudentReviewState() {
    studentReviewData = null;
    studentReviewIsForEarlierProject = false;
    setStudentMarkingsVisible(true);

    studentReviewPanel.hidden = true;
    studentReviewDate.textContent = "";
    studentTeacherFeedbackText.textContent = "";
    studentReviewVerdict.hidden = true;
    toggleStudentMarkedWorkButton.hidden = false;

    showStudentComments(null);
    revisedMaps.reviewWasReset();
}

// Shows a Review, or clears the last one if there is none.
function applyStudentReviewSnapshot(value) {
    const review = normaliseTeacherReviewSnapshot(value);

    if (!review) {
        resetStudentReviewState();
        revisedMaps.reviewWasShown();
        return;
    }

    const marked = review.annotations.length > 0;

    studentReviewData = review;
    studentReviewIsForEarlierProject = false;
    setStudentMarkingsVisible(true);

    studentTeacherFeedbackText.textContent =
        review.feedback.trim() ||
        (
            marked
                ? "Your teacher has added markings to your map."
                : "Your teacher has reviewed this project."
        );
    studentReviewDate.textContent =
        review.updatedAt
            ? `Reviewed ${new Date(review.updatedAt).toLocaleString()}`
            : "Teacher review available";
    toggleStudentMarkedWorkButton.hidden = !marked;
    studentReviewPanel.hidden = false;

    showStudentComments(review);
    applyStudentEditLockUI();
    showStudentReviewVerdict(currentSubmission?.id);
    revisedMaps.reviewWasShown();
}

// Says whether the student's map was Approved or Returned.
async function showStudentReviewVerdict(projectId) {
    studentReviewVerdict.hidden = true;

    if (!projectId) {
        return;
    }

    let verdict;

    try {
        verdict = await database.loadReviewVerdict(projectId);
    } catch {
        // Before the database step is run there is simply no verdict to show.
        return;
    }

    const text = {
        approved: "Approved: no changes needed.",
        returned: "Returned: your teacher would like changes. See the feedback below."
    }[verdict];

    if (!text || currentSubmission?.id !== projectId || studentReviewPanel.hidden) {
        return;
    }

    studentReviewVerdict.textContent = text;
    studentReviewVerdict.className = `student-review-verdict is-${verdict}`;
    studentReviewVerdict.hidden = false;
}

// A Review that arrives, changes or goes away while the student's map is open.
function showUpdatedStudentReview(review) {
    if (appMode === "student" && revisedMaps.isRevisedMap()) {
        revisedMaps.showUpdatedReview(review);
        return;
    }

    const keepMarkingsHidden = Boolean(studentReviewData) && !studentReviewVisible;

    applyStudentReviewSnapshot(review);

    if (keepMarkingsHidden && studentReviewData) {
        setStudentMarkingsVisible(false);
    }

    renderAnnotations();
    statusBar.textContent = "Teacher feedback updated.";
}
