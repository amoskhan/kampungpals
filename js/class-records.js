/*
Class records: school years, archived Classes, and the year-end summary of a
Class. See https://github.com/amoskhan/kampungpals/issues/71.
*/

// The year to suggest when archiving. In January and February, a Teacher is
// most likely putting away last year's Class.
function suggestedSchoolYear(
    today = new Date()
) {
    return today.getMonth() < 2
        ? today.getFullYear() - 1
        : today.getFullYear();
}

// The school year a Teacher typed, or null if it isn't one.
function readSchoolYear(
    text
) {
    const typed =
        String(text ?? "").trim();

    return /^20\d\d$/.test(typed)
        ? Number(typed)
        : null;
}

// "TG1 (2026)", or "TG1" for a Class with no school year.
function classLabel(
    item
) {
    return item.school_year
        ? `${item.class_name} (${item.school_year})`
        : item.class_name;
}

// Newest school year first, then by name. Classes with no year come last.
function orderArchivedClasses(
    classes
) {
    return [...classes].sort(
        (a, b) =>
            (b.school_year || 0) - (a.school_year || 0) ||
            String(a.class_name).localeCompare(
                String(b.class_name),
                undefined,
                { numeric: true, sensitivity: "base" }
            )
    );
}

/*
What to say when a Class name is taken. Names belong to the Teacher who created
the Class, so on a shared Class the clash can be with somebody else's.
*/
function classNameTakenMessage(
    name,
    isMine = true
) {
    return isMine
        ? `You already have a Class called ${name}. Choose a different name. Other Teachers' Classes don't affect this.`
        : `The Teacher who created this Class already has another one called ${name}. Choose a different name.`;
}

function classRestoreBlockedMessage(
    name,
    isMine = true
) {
    return isMine
        ? `You already have an active Class called ${name}. Rename or archive that one first, then restore this one.`
        : `The Teacher who created this Class already has an active one called ${name}. It has to be renamed or archived before this one can be restored.`;
}

const CLASS_SUMMARY_HEADINGS = [
    "Register number",
    "First name",
    "Task",
    "Group",
    "Map",
    "State",
    "Handed in",
    "Reviewed",
    "Written feedback"
];

// "2026-10-20" on this device's calendar, which sorts correctly as text.
function summaryDate(
    value
) {
    if (!value) {
        return "";
    }

    const date =
        new Date(value);

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("-");
}

function summaryState(
    project,
    review
) {
    if (review) {
        return {
            approved: "Approved",
            returned: "Returned"
        }[review.verdict] || "Marked";
    }

    return project.status === "draft"
        ? "Still being drawn"
        : "Submitted";
}

/*
The year-end summary, one row for each student, Task and map:
  students    everyone who has ever been on the Roster (removed: active false)
  tasks       oldest first
  taskIds     the Tasks set for this Class now
  projects    this Class's Projects, for any Task
  members     which students are in each Project
A student with no Project gets a row for each Task set for the Class, unless
they were removed from the Roster. Guests are on no Roster, so never appear.
*/
function classSummaryRows({
    students,
    tasks,
    taskIds,
    projects,
    members,
    reviews
}) {
    const isSet =
        new Set(taskIds);

    const reviewOf =
        new Map(
            reviews.map(
                review => [review.submission_id, review]
            )
        );

    const membersOf =
        new Map();

    const addMember =
        (projectId, studentId) => {
            if (!membersOf.has(projectId)) {
                membersOf.set(projectId, new Set());
            }

            membersOf.get(projectId).add(studentId);
        };

    members.forEach(
        member =>
            addMember(member.submission_id, member.student_id)
    );

    projects.forEach(
        project =>
            project.primary_student_id &&
            addMember(project.id, project.primary_student_id)
    );

    // On the Roster first, by register number, then by name.
    const roster =
        [...students].sort(
            (a, b) =>
                Number(b.active) - Number(a.active) ||
                (a.register_no ?? Infinity) - (b.register_no ?? Infinity) ||
                String(a.student_name).localeCompare(String(b.student_name))
        );

    return roster.flatMap(
        student => {
            const about = [
                student.register_no ?? "",
                student.active
                    ? student.student_name
                    : `${student.student_name} (removed from Roster)`
            ];

            return tasks.flatMap(
                task => {
                    const maps =
                        projects
                            .filter(
                                project =>
                                    project.task_id === task.id &&
                                    membersOf.get(project.id)?.has(student.id)
                            )
                            .sort(
                                (a, b) =>
                                    Number(a.submission_number || 1) -
                                    Number(b.submission_number || 1)
                            );

                    const title =
                        task.title || "Untitled Task";

                    if (!maps.length) {
                        return student.active && isSet.has(task.id)
                            ? [[...about, title, "", "", "No map", "", "", ""]]
                            : [];
                    }

                    return maps.map(
                        project => {
                            const review =
                                reviewOf.get(project.id);

                            return [
                                ...about,
                                title,
                                project.group_name || "",
                                Number(project.submission_number || 1) > 1
                                    ? "Revised Map"
                                    : "Original",
                                summaryState(project, review),
                                project.status === "draft"
                                    ? ""
                                    : summaryDate(project.submitted_at),
                                summaryDate(review?.updated_at),
                                review?.teacher_feedback || ""
                            ];
                        }
                    );
                }
            );
        }
    );
}

if (
    typeof module !== "undefined"
) {
    module.exports = {
        CLASS_SUMMARY_HEADINGS,
        classLabel,
        classNameTakenMessage,
        classRestoreBlockedMessage,
        classSummaryRows,
        orderArchivedClasses,
        readSchoolYear,
        suggestedSchoolYear
    };
}
