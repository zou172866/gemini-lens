const paths = {
  play:'M6 3l15 9-15 9z',stop:'M5 5h14v14H5z',
  terminal:'M4 5l7 7-7 7m9-1h8',
  dashboard:'M3 4h7v7H3zM14 4h7v4h-7zM3 15h7v5H3zM14 12h7v8h-7z',
  history:'M3 5v5h5 M3.6 10a8.7 8.7 0 1 1 .6 6 M12 7v5l3 2',
  bell:'M18 9a6 6 0 0 0-12 0q0 5-3 8h18q-3-3-3-8M10 20q2 2 4 0',
  help:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M9 9a3 3 0 1 1 4 2.8q-1 .4-1 1.8M12 17h.01',
  refresh:'M20 5v6h-6M20 11a8.5 8.5 0 1 0-1.1 5.2',
  down:'M6 9l6 6 6-6',
  brain:'M12 5a3 3 0 0 0-6 0v1a4 4 0 0 0-2 7 4 4 0 0 0 2 6 3 3 0 0 0 6 0V5a3 3 0 0 1 6 0v1a4 4 0 0 1 2 7 4 4 0 0 1-2 6 3 3 0 0 1-6 0M6 6q0 2 2 2m-4 5q2 0 2-2m6 4q-3 0-3 2m9-11q0 2-2 2m4 5q-2 0-2-2m-6 4q3 0 3 2',
  layers:'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  copy:'M9 9h12v12H9zM15 5V3H3v12h2',
  paste:'M9 4H5v17h14V4h-4M9 2h6v5H9zM9 12h6m-6 4h4',
  back:'M20 12H4m7-7-7 7 7 7',forward:'M4 12h16m-7-7 7 7-7 7',right:'m9 5 7 7-7 7',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  check:'m4 12 5 5L20 6', shield:'M12 2Q7 5 4 5v7q0 6 8 10 8-4 8-10V5q-3 0-8-3M8 12l3 3 5-6',
  x:'M6 6l12 12m0-12L6 18',chart:'M3 3v18h18 M6 15l5-6 4 3 6-7',
};
export function icon(name) {
  const d = name === 'spark' ?
    '<defs><linearGradient id="gem" x2="1" y2="1"><stop stop-color="#ff7571"/><stop offset=".45" stop-color="#8656ff"/><stop offset="1" stop-color="#1994ff"/></linearGradient></defs><path d="M12 0Q13 11 24 12Q13 13 12 24Q11 13 0 12Q11 11 12 0" fill="url(#gem)"/>' :
    '<path stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" d="'+paths[name]+'"/>';
  return '<i><svg aria-hidden="true" viewBox="0 0 24 24">'+d+'</svg></i>';
}
