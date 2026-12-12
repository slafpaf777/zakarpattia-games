'use strict';
// Cartoon-outlined cel-shaded SVG icons for the menu UI (thick #14191f strokes, flat highlights).
(function (HC) {
  const K = '#14191f';
  const S = (inner, vb) => '<svg viewBox="' + (vb || '0 0 64 64') + '" xmlns="http://www.w3.org/2000/svg" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' + inner + '</svg>';
  let uid = 0;
  const gid = () => 'g' + (++uid);
  const I = HC.icons = {};

  I.coin = () => S('<circle cx="32" cy="32" r="27" fill="#ffd026" stroke="' + K + '" stroke-width="6"/><circle cx="32" cy="32" r="18.5" fill="#ffc010" stroke="#c87a00" stroke-width="4"/><path d="M21 27c2-6 7-9 13-9" fill="none" stroke="#fff6bf" stroke-width="4"/><path d="M27 41l5-14 5 14M29 37h6" fill="none" stroke="#c87a00" stroke-width="3.6"/>');

  I.trophy = () => S('<path d="M15 14H6c0 12 4 19 13 21M49 14h9c0 12-4 19-13 21" fill="none" stroke="' + K + '" stroke-width="11"/><path d="M15 14H6c0 12 4 19 13 21M49 14h9c0 12-4 19-13 21" fill="none" stroke="#ffd026" stroke-width="4.5"/>' +
    '<path d="M15 6h34c0 18-2 31-17 33C17 37 15 24 15 6z" fill="#ffd026" stroke="' + K + '" stroke-width="5"/><path d="M21 11c0 11 1 19 6 24" fill="none" stroke="#fff3a8" stroke-width="4.5"/><path d="M40 12c0 8-1 14-4 19" fill="none" stroke="#e59a0a" stroke-width="4"/>' +
    '<rect x="27" y="38" width="10" height="9" fill="#e59a0a" stroke="' + K + '" stroke-width="4"/><path d="M17 58l3-11h24l3 11z" fill="#ffd026" stroke="' + K + '" stroke-width="5"/><path d="M23 52h18" stroke="#e59a0a" stroke-width="4"/>');

  I.gear = () => {
    const n = 8, R = 28, r = 21, pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, w = 0.2, w2 = 0.3;
      [[a - w2, r], [a - w, R], [a + w, R], [a + w2, r]].forEach(([t, rad]) => pts.push((32 + Math.cos(t) * rad).toFixed(1) + ' ' + (32 + Math.sin(t) * rad).toFixed(1)));
    }
    return S('<path d="M' + pts.join('L') + 'Z" fill="#8ea6bc" stroke="' + K + '" stroke-width="5"/><circle cx="32" cy="32" r="15" fill="#a9c0d4" stroke="' + K + '" stroke-width="4"/><path d="M21 27a12 12 0 0 1 9-7" fill="none" stroke="#e8f4ff" stroke-width="4"/><circle cx="32" cy="32" r="7" fill="#27333d" stroke="' + K + '" stroke-width="3.5"/>');
  };

  const piston = (rot) => '<g transform="rotate(' + rot + ' 32 32)"><rect x="27" y="22" width="10" height="38" rx="3" fill="#8fa5b8" stroke="' + K + '" stroke-width="4"/><rect x="29.5" y="24" width="2.8" height="32" fill="#e5f3ff"/><rect x="17" y="3" width="30" height="24" rx="6" fill="#a9d1ee" stroke="' + K + '" stroke-width="4.5"/><path d="M19 11h26M19 17h26" stroke="#4d7592" stroke-width="3.4"/><path d="M22 7h10" stroke="#fff" stroke-width="3"/><circle cx="32" cy="58" r="4" fill="#5e7488" stroke="' + K + '" stroke-width="3"/></g>';
  I.engine = () => S(piston(-38) + piston(38));

  I.suspension = () => S('<rect x="16" y="3" width="32" height="10" rx="4" fill="#c3ced8" stroke="' + K + '" stroke-width="4.5"/><rect x="16" y="51" width="32" height="10" rx="4" fill="#c3ced8" stroke="' + K + '" stroke-width="4.5"/><path d="M22 7h10M22 55h10" stroke="#fff" stroke-width="2.6"/>' +
    '<path d="M32 13v4M32 47v4" stroke="' + K + '" stroke-width="9"/><path d="M32 13v4M32 47v4" stroke="#aebbc7" stroke-width="3.5"/>' +
    '<path d="M16 19c0-3 32-3 32 1S16 24 16 27s32 0 32 4-32 0-32 4 32 1 32 5-32 1-32 4" fill="none" stroke="' + K + '" stroke-width="13"/><path d="M16 19c0-3 32-3 32 1S16 24 16 27s32 0 32 4-32 0-32 4 32 1 32 5-32 1-32 4" fill="none" stroke="#f05a28" stroke-width="7"/><path d="M19 18c6-1.5 14-1 20-.5M19 26c6-1.5 14-1 20-.5M19 34c6-1.5 14-1 20-.5" fill="none" stroke="#ffb37a" stroke-width="2.4"/>');

  const tire = (y, top) => '<path d="M8 ' + y + 'v9c0 5 11 8 24 8s24-3 24-8v-9" fill="#5e5573" stroke="' + K + '" stroke-width="4.5"/>' +
    '<path d="M14 ' + (y + 6) + 'v6M22 ' + (y + 9) + 'v6M32 ' + (y + 10) + 'v6M42 ' + (y + 9) + 'v6M50 ' + (y + 6) + 'v6" stroke="#3b3550" stroke-width="3.2"/>' +
    '<ellipse cx="32" cy="' + y + '" rx="24" ry="8.5" fill="#6d6485" stroke="' + K + '" stroke-width="4.5"/>' +
    (top ? '<ellipse cx="32" cy="' + y + '" rx="12.5" ry="4.2" fill="#b9c3cd" stroke="' + K + '" stroke-width="3"/><ellipse cx="32" cy="' + y + '" rx="4.5" ry="1.7" fill="#3a4651"/><path d="M14 ' + (y - 2) + 'c4-3 9-4 14-4" fill="none" stroke="#a79fc0" stroke-width="2.6"/>' : '<path d="M12 ' + (y - 1) + 'c5-3 11-4 17-4" fill="none" stroke="#a79fc0" stroke-width="2.6"/>');
  I.tires = () => S(tire(38, false) + tire(26, false).replace(/transparent/g, '') + tire(14, true));

  I.fuel = () => S('<path d="M12 22c0-5 4-8 9-8h24c5 0 9 3 9 8v32c0 4-3 7-7 7H19c-4 0-7-3-7-7z" fill="#e8442b" stroke="' + K + '" stroke-width="5"/><path d="M18 22c0-2 2-4 5-4h6" fill="none" stroke="#ff9a85" stroke-width="4.5"/><path d="M12 36h40M12 48h40" stroke="#a82414" stroke-width="3"/>' +
    '<path d="M40 14c-2-6 0-10 5-10h4" fill="none" stroke="' + K + '" stroke-width="11"/><path d="M40 14c-2-6 0-10 5-10h4" fill="none" stroke="#d4dde5" stroke-width="4.5"/>' +
    '<rect x="21" y="6" width="12" height="9" rx="2" fill="#ffd026" stroke="' + K + '" stroke-width="4"/>' +
    '<path d="M32 26c5 6 8 10 8 14a8 8 0 0 1-16 0c0-4 3-8 8-14z" fill="#fff" stroke="' + K + '" stroke-width="3.5"/><path d="M28 40a4 4 0 0 0 3 3.5" fill="none" stroke="#b9c8d4" stroke-width="2.4"/>');

  // ---- dock icons ----
  I.mode = () => S('<path d="M32 4l24 8v19c0 15-10 24-24 29C18 55 8 46 8 31V12z" fill="#d9332b" stroke="' + K + '" stroke-width="5"/><path d="M32 11l17 5.5V31c0 10.5-7 17.5-17 22C22 48.500 15 41.500 15 31V16.500z" fill="#ef5148" stroke="#ffd026" stroke-width="3.2"/><path d="M32 17l4.200 9.200 9.800 1-7.400 6.600 2.200 9.700L32 38.500 23.200 43.500l2.200-9.700L18 27.200l9.800-1z" fill="#ffd026" stroke="' + K + '" stroke-width="2.600"/><path d="M16 17c0 6 0 10 2 14" fill="none" stroke="#ff9f97" stroke-width="2.800"/>');

  I.stage = () => { const c = gid(); return S('<defs><clipPath id="' + c + '"><circle cx="32" cy="32" r="26"/></clipPath></defs><circle cx="32" cy="32" r="26" fill="#4eb0ee"/><g clip-path="url(#' + c + ')"><circle cx="46" cy="18" r="6" fill="#ffe27a" stroke="' + K + '" stroke-width="2.600"/><path d="M0 46c8-14 16-18 26-12 8 4 14 0 20-6 6-4 14-2 18 4v32H0z" fill="#4faa2c" stroke="' + K + '" stroke-width="3.600"/><path d="M0 54c10-6 22-6 30-2s24 2 34-4v18H0z" fill="#8a5a2b" stroke="' + K + '" stroke-width="3.600"/><path d="M12 36c4-4 8-6 12-5" fill="none" stroke="#a9ee4c" stroke-width="3"/></g><circle cx="32" cy="32" r="26" fill="none" stroke="' + K + '" stroke-width="5.500"/><path d="M16 20a19 19 0 0 1 10-8" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>'); };

  I.vehicle = () => S('<path d="M5 41v-9c0-3 2-5 5-5l9-2 8-9h18c3 0 5 2 6 5l3 10c2 1 4 3 4 6v4z" fill="#7e97ad" stroke="' + K + '" stroke-width="4.500"/><path d="M27 17h14c2 0 3 1 4 3l2 7H21z" fill="#bfe6ff" stroke="' + K + '" stroke-width="3.200"/><path d="M33 17v10" stroke="' + K + '" stroke-width="3"/><path d="M10 33h40" stroke="#a9c0d4" stroke-width="3"/>' +
    '<circle cx="18" cy="46" r="9" fill="#2a343d" stroke="' + K + '" stroke-width="4.500"/><circle cx="18" cy="46" r="3.600" fill="#aebbc7"/><circle cx="48" cy="46" r="9" fill="#2a343d" stroke="' + K + '" stroke-width="4.500"/><circle cx="48" cy="46" r="3.600" fill="#aebbc7"/>');

  I.wrench = () => S('<g transform="rotate(45 32 32)"><path d="M21 2h7v13h8V2h7c7 4 9 15 3 22l-6 5v26c0 4-3 7-7 7s-7-3-7-7V29l-6-5C13 17 14 6 21 2z" fill="#ffa21f" stroke="' + K + '" stroke-width="5"/><path d="M18 12c0 5 1 8 4 11M29 36v22" fill="none" stroke="#ffe08a" stroke-width="3.600"/><circle cx="32" cy="55" r="3.400" fill="#8a4d00" stroke="' + K + '" stroke-width="2.400"/><path d="M38 31v22" stroke="#d9690a" stroke-width="3.400"/></g>');

  I.play = () => S('<path d="M15 8c0-3 3-5 6-3.500l36 21c3 1.700 3 5.300 0 7L21 53.500c-3 1.500-6-.5-6-3.500z" fill="#6fd32e" stroke="' + K + '" stroke-width="5.500"/><path d="M21 15v32" stroke="#c9ff9a" stroke-width="4.500"/><path d="M28 46l24-14" stroke="#3f9a14" stroke-width="4"/>');

  // ---- mode cards ----
  I.flag = () => S('<path d="M13 5v56" stroke="' + K + '" stroke-width="10"/><path d="M13 5v56" stroke="#cfd9e1" stroke-width="4"/><path d="M15 8h40l-7 11 7 11H15z" fill="#fff" stroke="' + K + '" stroke-width="4.500"/><path d="M23 9v20M31 9v20M39 9v20" stroke="none"/><g fill="' + K + '"><rect x="17" y="10" width="8" height="8"/><rect x="33" y="10" width="8" height="8"/><rect x="25" y="18" width="8" height="8"/><rect x="41" y="18" width="7" height="8"/></g><circle cx="13" cy="5" r="5" fill="#ffd026" stroke="' + K + '" stroke-width="3.500"/>');
  I.compass = () => S('<circle cx="32" cy="32" r="27" fill="#ffd026" stroke="' + K + '" stroke-width="5.500"/><circle cx="32" cy="32" r="19" fill="#27475c" stroke="' + K + '" stroke-width="4"/><path d="M32 12l7 20-7 20-7-20z" fill="#e53a2f" stroke="' + K + '" stroke-width="3.500"/><path d="M32 32l7 0-7 20-7-20z" fill="#e9eef2" stroke="' + K + '" stroke-width="3.500"/><circle cx="32" cy="32" r="3.500" fill="#ffd026" stroke="' + K + '" stroke-width="2.500"/><path d="M14 22a21 21 0 0 1 8-8" fill="none" stroke="#fff3a8" stroke-width="3.500"/>');
  I.lock = () => S('<path d="M19 28v-8a13 13 0 0 1 26 0v8" fill="none" stroke="' + K + '" stroke-width="11"/><path d="M19 28v-8a13 13 0 0 1 26 0v8" fill="none" stroke="#b9c3cd" stroke-width="4.500"/><rect x="11" y="26" width="42" height="33" rx="7" fill="#ffc010" stroke="' + K + '" stroke-width="5"/><circle cx="32" cy="40" r="5" fill="' + K + '"/><path d="M32 42v8" stroke="' + K + '" stroke-width="5"/>');
  I.check = () => S('<circle cx="32" cy="32" r="26" fill="#6fd32e" stroke="' + K + '" stroke-width="6"/><path d="M19 33l9 9 17-20" fill="none" stroke="#fff" stroke-width="7"/>');

  I.up = { engine: I.engine, suspension: I.suspension, tires: I.tires, fuel: I.fuel };
})(window.HC);
