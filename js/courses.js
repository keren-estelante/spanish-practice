// Courses: one Google Sheet per course/book, all with the same structure.
// To add a course, add an entry here with the sheet's published CSV links.

const PUB = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQXDtGACpEhREVDiZ_rtQdj66E7_kGsRbaITEaLQmy0PblcanUCOfc5KBzAv8XmQaQXK4qZ5ANLWNeV/pub';

export const COURSES = [
  {
    id: 'eem1',
    name: 'Español en marcha 1',
    level: 'A1',
    settingsUrl: PUB + '?gid=0&single=true&output=csv',
    nounsUrl: PUB + '?gid=1&single=true&output=csv',
    verbsUrl: PUB + '?gid=2&single=true&output=csv',
    defaultPage: 45,   // used only if the sheet's Settings tab can't be read
    maxPage: 140
  }
];

export const courseById = id => COURSES.find(c => c.id === id) || COURSES[0];
