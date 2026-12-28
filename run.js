'use strict';
// Starts the page, after all other files are loaded.
onFiles((files) => { closed = true; return open(files, files.every((f) => /\.mslib$/i.test(f.name))); });
start();
$('theme').addEventListener('change', render); // after kit.js has set the theme
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
let resizing = 0;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { if (drill.on) drawDrill(); else if (sources.length || browsing) { drawTotal(); drawChart(); } else drawHero(); }, 150); });
loadLibraries();
