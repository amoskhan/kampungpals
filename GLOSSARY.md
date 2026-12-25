# Kampung Pals

A tool for Outdoor Education lessons in which students build abstract maps of a real site and teachers review them.

## Language

### Setting work

**Teacher**:
Anyone who signs in with an email address and password, or with a Google account. Only an MOE school account (an @moe.edu.sg address) can become a new Teacher; Teachers who joined before this rule keep their accounts. A Teacher sees and manages only the Classes they are a Teacher of, along with those Classes' Tasks, Projects and Reviews. All Teachers of a Class are equal.
_Avoid_: Admin, staff, owner

**Teacher Name**:
The name a Teacher chooses to be called in the app, such as "Amos". It is suggested from their email address when they first sign in, and they can change it at any time. Only the Teacher themselves sees it.
_Avoid_: Display name, username

**Task**:
An activity a teacher sets for one or more Classes, with instructions, the tools students may use, and optionally a Reference Map.
_Avoid_: Activity, assignment, lesson

**Follow-on Task**:
A Task in which students add Hazards to a finished map. It builds on one earlier Task, which cannot itself be a Follow-on Task, and a Teacher can create it only once every original Project for the earlier Task is Marked and every Revised Map started for it is Submitted. Each Project for it starts as a copy of the latest of these maps: their Revised Map if they started one, otherwise their original Project, even if it was Returned. Students can only add and change Hazards on it; the Landmarks and Routes they copied cannot be changed. The earlier map stays exactly as it was, along with its Review, and no new Revised Map can be started for the earlier Task once the Follow-on Task exists. The two Projects are separate from then on: each is Submitted and Marked on its own. A student who had no Project in the earlier Task takes part only by joining a Group that has one; a Guest without an earlier map cannot take part.
_Avoid_: Task 2, part 2, continuation, resubmission

**Task Code**:
The short code students enter to open a Task.
_Avoid_: Join code, PIN

**Class**:
A named group of students, such as TG1, with one or more Teachers. The Teacher who creates a Class is its first Teacher, and cannot have two active Classes with the same name; different Teachers can. Students never browse Classes: they enter a Task Code, then choose their own name from the Rosters of the Classes that Task is set for, without a password.
_Avoid_: Form, section

**Archived**:
A Class retired from use, for example at the end of the year, and kept with its school year, such as TG1 (2026). It disappears from sign-in and can only be read, but its students' Projects are kept, and a Teacher can restore it. Its name can then be used for a new, empty Class. Deleting a Class, by contrast, removes it together with its Roster and all its Projects.
_Avoid_: Closed, inactive, hidden

**Year-end Summary**:
A spreadsheet a Teacher downloads for one Class, for their own records. It lists each student's Projects for every Task, with their state and written feedback. Guests are not in it.
_Avoid_: Report, report card, export

**Roster**:
The list of students belonging to a Class, each identified by register number and first name only.
_Avoid_: Class list, register

**Guest**:
A student who is not on any Roster and signs in by typing a name, receiving a Guest Code that tells them apart from others with the same name. A Guest always works alone and is never part of a Group.
_Avoid_: Visitor, temporary student

**Reference Map**:
An image of the real site that students can see only while holding a button, for comparison with their own map.
_Avoid_: Base map, answer map

**Reference Preview**:
A view, for Teachers only, of how a Reference Map fills the student’s map area on an iPhone or an iPad, each upright or sideways, and on a computer.
_Avoid_: Device preview

**Reference Fit**:
How a Reference Map fills the student’s map area on one kind of device: stretched, keeping its shape, or cropped. The Teacher chooses it separately for an iPhone and an iPad, each upright or sideways, and for a computer, and where it is cropped also chooses which part of the image shows. Any other device follows whichever of these is closest to its shape.
_Avoid_: Scaling, zoom

### Student work

**Project**:
The one map a student, or a Group of students, builds for one Task. It exists from the moment work starts, not only once it is handed in.
_Avoid_: Submission, map file, attempt

**Submitted**:
The state of a Project that has been handed to the teacher. Any one member of the Group can submit on behalf of all of them. Submitting is final for students: they can no longer change the Project. A teacher can also submit a Group's Project for them, or every Project in a Class still being drawn, at once.
_Avoid_: Final, completed

**Group**:
The set of students from one Class sharing one Project for one Task, chosen by whichever member opens the Task first. A student working alone is a Group of one. Groups do not carry over between Tasks, except into a Follow-on Task, which keeps the earlier Task's Groups. No one leaves a Group there, and a student who had no Project in the earlier Task must be added to one to take part.
_Avoid_: Team, pair

**No map**:
A student on the Roster of one of a Task's Classes who has no Project for that Task, usually because they were absent that day. Shown to Teachers as "No map (absent?)", because the app cannot know who was in class. Guests are never counted, as they are not on a Roster.
_Avoid_: Absent (on its own), missing

**Editor**:
The one device currently allowed to change a Project. Every other device that opens the same Project at that moment is View-only until the Editor hands over in answer to an Edit Request, or leaves. A student is signed in on one device at a time: signing in on another device signs the first one out.
_Avoid_: Owner, host

**View-only**:
How a Project appears on any device that is not its Editor: the map can be watched as the Editor builds it, and feedback can be seen, but nothing can be drawn, saved or submitted.
_Avoid_: Locked out, read-only mode

**Edit Request**:
A View-only Group member asking the Editor for a turn to draw. The Editor can hand over or refuse; if they do not answer in time, the student who asked becomes the Editor anyway, provided they are still there and looking at their screen. A Project has at most one Edit Request waiting at a time.
_Avoid_: Unlock, take over, permission

### Map features

**Landmark**:
A named area symbol on the map, drawn either as a fixed shape or freehand.
_Avoid_: Object, shape, building

**Route**:
A named line on the map; every Route is either a Path or a Road.
_Avoid_: Line, track

**Path**:
A Route drawn dashed, representing a walkway or trail.
_Avoid_: Walkway, trail

**Road**:
A Route drawn as a solid double-edged line, representing a road for vehicles.
_Avoid_: Street

**Hazard**:
A bright red warning symbol (⚠) placed at one spot on the map to mark a potential safety danger, with a short name and an optional note on why it is dangerous. Hazards are listed in their own section of the Legend.
_Avoid_: Danger, risk, warning, Landmark (a Hazard is not a kind of Landmark)

**North Arrow**:
The arrow on every map showing that north is straight up. It is fixed, and nobody can rotate it.
_Avoid_: Compass

**Legend**:
The key listing every Landmark, Route and Hazard on the map, built automatically from them.
_Avoid_: Key

### Teacher feedback

**Gallery**:
A page, for Teachers only, showing the latest Project from each student or Group for one Task side by side as small maps, each labelled with its Group or student name, Class and state. It changes as students draw, so a Teacher can see the whole lesson's work at a glance. Students never see the Gallery.
_Avoid_: Overview, grid, wall, thumbnails, review all

**Review**:
A teacher's verdict on one Submitted Project, either Approved or Returned, with optional written feedback and free-form red-pen ink laid over it without changing the student's map. A teacher can watch a Project while it is being drawn but can only Review it once it is Submitted. A Project has at most one Review; the teacher saves it, and saving again updates it rather than adding another. Students see a Review only once it is saved.
_Avoid_: Marking, comments, annotation, submitting (for teachers)

**Marked**:
The state of a Project once a teacher has saved a Review for it, whether Approved or Returned. A Marked Project is final: students can read the Review but change nothing. There is no hidden draft Review.
_Avoid_: Graded, checked

**Approved**:
A Review saying the map needs no changes. Comments and red pen are optional. An Approved map cannot have a Revised Map. A Teacher can Approve every handed-in map in a Class at once.
_Avoid_: Passed, accepted, OK

**Returned**:
A Review sending the map back with feedback because a Revised Map is expected. A Teacher can change a Review between Approved and Returned, except that a Returned map whose Revised Map has been started stays Returned.
_Avoid_: Rejected, failed, sent for corrections

**Revised Map**:
A separate Project that lets a student or Group redo their work after it is Returned, using the Teacher's Review. The Returned Project and its Review stay exactly as they were. Only a Returned Project can have one; an Approved Project cannot. A Project can have only one, and it cannot have one of its own. It is Submitted and Marked on its own.
_Avoid_: Corrected Work, Corrections, resubmission, redo, Submission 2

### Improving the app

**App Feedback**:
A message a Teacher sends to the people who build the app, about a problem, an idea or anything else, optionally with screenshots. It is about the app itself, never about a student's work.
_Avoid_: Feedback (on its own), bug report, ticket, Review
