/* أيقونات خطية موحدة (نفس السُمك والشكل) للرئيسية الجديدة. */
const P = {
 "play": "<path d=\"M8 5v14l11-7z\"/>",
 "book": "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z\"/><path d=\"M4 19.5V22h16\"/>",
 "chk": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M8 12l3 3 5-6\"/>",
 "cal": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M3 10h18M8 3v4M16 3v4\"/>",
 "chart": "<path d=\"M4 20V10M10 20V4M16 20v-7M22 20H2\"/>",
 "cup": "<path d=\"M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3\"/>",
 "fire": "<path d=\"M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z\"/>",
 "clk": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
 "lib": "<path d=\"M4 4h4v16H4zM10 4h4v16h-4zM16 5l4 1-3 14-4-1z\"/>",
 "moon": "<path d=\"M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10z\"/>",
 "edit": "<path d=\"M4 20h4L19 9l-4-4L4 16zM13 7l4 4\"/>",
 "redo": "<path d=\"M3 12a9 9 0 1 0 3-6.7M3 4v5h5\"/>",
 "shield": "<path d=\"M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z\"/>",
 "mega": "<path d=\"M3 11v2l12 5V6zM15 9a4 4 0 0 1 0 6M6 14l1 5h3l-1-4\"/>",
 "star": "<path d=\"M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z\"/>",
 "rank": "<path d=\"M5 21V11h4v10M10 21V4h4v17M15 21v-7h4v7\"/>",
 "user": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21a8 8 0 0 1 16 0\"/>",
 "money": "<rect x=\"2\" y=\"6\" width=\"20\" height=\"12\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2.6\"/><path d=\"M6 12h.01M18 12h.01\"/>"
};
export const ico = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (P[n] || "") + "</svg>";
