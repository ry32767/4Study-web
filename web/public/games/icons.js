(() => {
  const paths = {
    gamepad:
      '<path d="M7 7h10c2.1 0 3.2 1.5 3.8 4l1 5c.5 2.7-1.9 4.2-3.8 2.4l-2.6-2.3H8.6L6 18.4C4.1 20.2 1.7 18.7 2.2 16l1-5C3.8 8.5 4.9 7 7 7Z"/><path d="M6.5 11.5h4m-2-2v4M15.5 12h.01m2-2h.01"/>',
    back: '<path d="m13 6-6 6 6 6M7 12h14"/>',
    next: '<path d="m13 6 6 6-6 6M19 12H3"/>',
    pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
    pencil: '<path d="m4 16 12-12a2 2 0 0 1 4 4L8 20l-5 1 1-5Zm10-10 4 4"/>',
    flag: '<path d="M4 21V4c5-4 9 4 16 0v10c-7 4-11-4-16 0"/>',
    book: '<path d="M4 4h6c1 0 2 .5 2 1.5C12 4.5 13 4 14 4h6v14h-6c-1 0-2 .5-2 1.5-1-1-2-1.5-3-1.5H4V4Zm8 2v12"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.3 9a2.8 2.8 0 1 1 4.5 2.3c-1.3.8-1.8 1.2-1.8 2.6M12 17h.01"/>',
    sound:
      '<path d="m3 9 4 .1L12 5v14l-5-4H3zM16 9a5 5 0 0 1 0 6m2.5-9a9 9 0 0 1 0 12"/>',
    mute: '<path d="m3 9 4 .1L12 5v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
    target:
      '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
    trophy:
      '<path d="M7 4h10v6a5 5 0 0 1-10 0V4Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 3v4m-4 2h8"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    repeat: '<path d="M20 11a8 8 0 1 0-1 6M20 4v7h-7"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    layers: '<path d="m3 7 9-4 9 4-9 4-9-4Zm0 5 9 4 9-4M3 17l9 4 9-4"/>',
  };
  function icon(name) {
    return (
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      paths[name] +
      "</svg>"
    );
  }
  globalThis.arcadeIcon = icon;
  for (const el of document.querySelectorAll("[data-icon]"))
    el.innerHTML = icon(el.dataset.icon);
})();
