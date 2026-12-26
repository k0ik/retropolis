// Scaffold only: a black full-screen canvas. The clip player arrives in
// phase 3 and the song in phase 4 (see DESIGN.md, "Phases").
const canvas = document.getElementById('screen') as HTMLCanvasElement;

function resize(): void {
  canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
  canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
}

window.addEventListener('resize', resize);
resize();
