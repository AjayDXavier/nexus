// Original line icons share a 24 by 24 grid.
const paths = {
  personal: 'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4 M9 15l2 2 4-4',
  task: 'M4 4h16v16H4z M9 4v16 M15 4v16',
  doc: 'M6 3h8l5 5v13H6z M14 3v6h5 M9 13h7 M9 17h5',
  chat: 'M4 5h16v12H9l-5 4z M8 9h8 M8 13h5',
  file: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 10h18',
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  people:
    'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M3 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1 M17 5a4 4 0 0 1 0 7 M19 15q3 1 3 5',
  find: 'M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0 M15 15l6 6',
  inbox: 'M3 13l3-9h12l3 9v7H3z M3 13h5l2 3h4l2-3h5',
  learnButton: 'M12 6Q8 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1v14',
  date: 'M4 5h16v15H4z M4 10h16 M8 3v4 M16 3v4',
  settings: 'M5 6h8 M17 6h2 M5 12h2 M11 12h8 M5 18h9 M18 18h1 M13 4h4v4h-4z M7 10h4v4H7z M14 16h4v4h-4z'
}
export function icon(name) {
  return '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[name] + '"/></svg>'
}
