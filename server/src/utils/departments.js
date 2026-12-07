/**
 * Departments of Daffodil International University (DIU), grouped by faculty, for the "Department" dropdown.
 * Source: DIU's "Faculties and Departments" page and faculty portal (faculty.daffodilvarsity.edu.bd), Nov 2026.
 * The same list is in client/src/utils/departments.js - keep the two in step.
 *
 * Stored value = the department name (e.g. "Computer Science and Engineering"). The API also accepts the short
 * code ("CSE"), with or without "Department of", in any letter case.
 */
const FACULTIES = [
  {
    faculty: 'Faculty of Science and Information Technology',
    departments: [
      ['Computer Science and Engineering', 'CSE'],
      ['Software Engineering', 'SWE'],
      ['Computing and Information System', 'CIS'],
      ['Multimedia and Creative Technology', 'MCT'],
      ['Information Technology and Management', 'ITM'],
      ['Robotics and Mechatronics Engineering', 'RME'],
    ],
  },
  {
    faculty: 'Faculty of Engineering',
    departments: [
      ['Electrical and Electronic Engineering', 'EEE'],
      ['Civil Engineering', 'CE'],
      ['Textile Engineering', 'TE'],
      ['Information and Communication Engineering', 'ICE'],
      ['Architecture', 'ARCH'],
    ],
  },
  {
    faculty: 'Faculty of Business and Entrepreneurship',
    departments: [
      ['Business Administration', 'BBA'],
      ['Management', 'MGT'],
      ['Accounting', 'ACC'],
      ['Finance and Banking', 'FIN'],
      ['Marketing', 'MKT'],
      ['Real Estate', 'RE'],
      ['Tourism and Hospitality Management', 'THM'],
      ['Innovation and Entrepreneurship', 'IE'],
    ],
  },
  {
    faculty: 'Faculty of Health and Life Sciences',
    departments: [
      ['Pharmacy', 'PHARM'],
      ['Public Health', 'PH'],
      ['Nutrition and Food Engineering', 'NFE'],
      ['Genetic Engineering and Biotechnology', 'GEB'],
      ['Environmental Science and Disaster Management', 'ESDM'],
      ['Physical Education and Sports Science', 'PESS'],
    ],
  },
  {
    faculty: 'Faculty of Agriculture Sciences',
    departments: [
      ['Agricultural Science', 'AGS'],
      ['Fisheries', 'FSH'],
    ],
  },
  {
    faculty: 'Faculty of Humanities and Social Sciences',
    departments: [
      ['English', 'ENG'],
      ['Law', 'LAW'],
      ['Journalism, Media and Communication', 'JMC'],
      ['Development Studies', 'DS'],
      ['Information Science and Library Management', 'ISLM'],
    ],
  },
];

const DEPARTMENTS = FACULTIES.flatMap((f) => f.departments.map(([name, code]) => ({ name, code, faculty: f.faculty })));

const key = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/^\s*(department|dept\.?)\s+of\s+/, '')
    .replace(/\(([a-z]+)\)\s*$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const LOOKUP = new Map();
DEPARTMENTS.forEach((d) => {
  LOOKUP.set(key(d.name), d.name);
  LOOKUP.set(key(d.code), d.name);
});
// common other spellings
[
  ['Electrical and Electronics Engineering', 'Electrical and Electronic Engineering'],
  ['Journalism and Mass Communication', 'Journalism, Media and Communication'],
  ['Information Technology & Management', 'Information Technology and Management'],
  ['Computer Science', 'Computer Science and Engineering'],
].forEach(([alias, name]) => LOOKUP.set(key(alias), name));

/** The official department name for what was typed / chosen, or null when it is not a DIU department. */
function normalizeDepartment(value) {
  return LOOKUP.get(key(value)) || null;
}

module.exports = { FACULTIES, DEPARTMENTS, normalizeDepartment };
