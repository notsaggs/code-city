// The mouse while the page holds it. Browsers on Windows sometimes report a jump that the hand never made,
// more often with a mouse that reports 1,000 times a second or more. A jump comes alone, or with another one straight back.
const Mouse = (() => {
  /** Returns a function that takes one movement and gives back what can be trusted, as [x, y]. */
  function steady() {
    let usual = 0, doubt = null, last = -1e9;
    return (x, y, time) => {
      const size = Math.hypot(x, y);
      if (time - last > 120) { usual = 0; doubt = null; }
      last = time;
      if (doubt) {
        const [a, b, was] = doubt, same = a * x + b * y;
        doubt = null;
        if (same > 0 && size > was * .25) { usual = Math.max(size, was); return [a + x, b + y]; } // the hand is really going there
        if (same < 0 && size > was * .5) return [0, 0]; // there and back: neither happened
      }
      if (size > 60 && size > usual * 6 + 20) { doubt = [x, y, size]; return [0, 0]; } // wait for the next one to tell
      usual = Math.max(size, usual * .9);
      return [x, y];
    };
  }
  /** Every movement inside an event: a fast mouse reports several for each picture */
  function parts(e) {
    const list = e.getCoalescedEvents?.() || [];
    if (list.length < 2) return [e];
    const sum = list.reduce((s, m) => [s[0] + m.movementX, s[1] + m.movementY], [0, 0]);
    return Math.abs(sum[0] - e.movementX) + Math.abs(sum[1] - e.movementY) < 3 ? list : [e]; // some browsers add them up wrong
  }
  return { steady, parts };
})();
if (typeof module !== "undefined") module.exports = Mouse;
