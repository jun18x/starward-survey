// Keyboard and mouse state for the KESTREL.
//
// A/D or the arrow keys steer, W / ArrowUp burns, S brakes; the mouse can
// steer too — hold the button and the ship burns toward the pointer. E (or
// Space) is the context key: scan a world, then harvest it. Keys 1–9 buy at
// the station, G opens the galaxy map, M mutes, P pauses, Enter undocks.
export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  const clicks = [];
  const mouse = { x: 0, y: 0, down: false };

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!keys.has(e.code)) pressed.add(e.code);
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));

  canvas.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
  canvas.addEventListener('pointerdown', (e) => {
    mouse.down = true;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    clicks.push({ x: e.clientX, y: e.clientY });
  });
  addEventListener('pointerup', () => { mouse.down = false; });

  return {
    keys,
    mouse,
    clicks,
    // True while any of the codes is held.
    down: (...codes) => codes.some((c) => keys.has(c)),
    // True only on the frame the key went down.
    tapped: (code) => pressed.has(code),
    // Call once per frame: a tap is spent after one frame.
    endFrame: () => pressed.clear(),
  };
}
