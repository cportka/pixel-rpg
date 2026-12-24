// Every way a browser has of saying that the page is going, or is back. No
// one sign can be counted on:
//
//   visibilitychange  the last thing a phone promises before it freezes a
//                     page it may never return to
//   pagehide          a reload, a link, a closed tab
//   beforeunload      Safari runs none of the above for a tab being closed
//                     unless something on the page listens for this
//
// And an iPhone closing a tab from the switcher gives no sign at all
// (webkit.org/b/199854). For that there is only AUTOSAVE_EVERY, being short.
//
// No DOM: the window and the document are handed in, so `node --test` can
// leave the page as often as it likes.

export function mindLeaving(session, win, doc) {
  const leaving = () => session.keep();
  win.addEventListener('beforeunload', leaving);
  win.addEventListener('pagehide', leaving);
  // Back again, or told of a write from elsewhere: has the night gone on in
  // another tab in the meantime?
  win.addEventListener('storage', () => session.look());
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'hidden') session.keep();
    else session.look();
  });
}
