import { statSync } from 'node:fs';

const devStart = Date.now().toString();
const stylesheetPaths = [
  './static/css/styles.css',
  './static/css/csv_viewer.css',
  './static/css/pdf_viewer.css',
  './static/css/header_styles.css',
  './static/css/user_pages.css',
];

export function getDevRevision() {
  const stylesheetRevisions = stylesheetPaths
    .map((stylesheetPath) => statSync(stylesheetPath).mtimeMs)
    .join('-');
  return `${devStart}-${stylesheetRevisions}`;
}
