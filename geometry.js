/*----------------------------------------------------------------------+
|  geometry.js                                                          |
|                                                                       |
|  JavaScript / HTML5-canvas port of the Geometry Applet, version 2.3   |
|  by David E. Joyce, Department of Mathematics and Computer Science,   |
|  Clark University (1996-2000).                                        |
|                                                                       |
|  The port follows the original Java source class by class, so the     |
|  construction methods, dragging, pivot rotation, colors and labels    |
|  behave as they did in the applet.                                    |
|                                                                       |
|  Usage: include this script in the <head> of a page that contains     |
|  <applet code=Geometry ...> tags with their <param> children.  Every  |
|  such applet is replaced by a canvas running the same figure.  It     |
|  can also be started by hand:                                         |
|                                                                       |
|    GeometryApplet.mount(hostElement, {                                |
|      width: 400, height: 360,                                         |
|      params: { background: "35,19,100", "e[1]": "A;point;free;50,50" }|
|    });                                                                |
+----------------------------------------------------------------------*/

(function (global) {
  'use strict';

  /*==================================================================+
  |  java.awt.Color                                                   |
  +==================================================================*/

  class JColor {
    constructor(r, g, b) {
      this.r = clamp255(r);
      this.g = clamp255(g);
      this.b = clamp255(b);
    }
    static fromRGB(v) {
      return new JColor((v >> 16) & 255, (v >> 8) & 255, v & 255);
    }
    // Same algorithm as java.awt.Color.brighter()/darker()
    brighter() {
      const FACTOR = 0.7;
      let r = this.r, g = this.g, b = this.b;
      const i = Math.trunc(1.0 / (1.0 - FACTOR));
      if (r === 0 && g === 0 && b === 0) return new JColor(i, i, i);
      if (r > 0 && r < i) r = i;
      if (g > 0 && g < i) g = i;
      if (b > 0 && b < i) b = i;
      return new JColor(Math.min(Math.trunc(r / FACTOR), 255),
                        Math.min(Math.trunc(g / FACTOR), 255),
                        Math.min(Math.trunc(b / FACTOR), 255));
    }
    darker() {
      const FACTOR = 0.7;
      return new JColor(Math.max(Math.trunc(this.r * FACTOR), 0),
                        Math.max(Math.trunc(this.g * FACTOR), 0),
                        Math.max(Math.trunc(this.b * FACTOR), 0));
    }
    get css() { return 'rgb(' + this.r + ',' + this.g + ',' + this.b + ')'; }
  }

  function clamp255(v) { v = Math.trunc(v); return v < 0 ? 0 : v > 255 ? 255 : v; }

  // java.awt.Color.HSBtoRGB
  function HSBtoRGB(hue, saturation, brightness) {
    let r = 0, g = 0, b = 0;
    const c = (v) => Math.trunc(v * 255.0 + 0.5);
    if (saturation === 0) {
      r = g = b = c(brightness);
    } else {
      const h = (hue - Math.floor(hue)) * 6.0;
      const f = h - Math.floor(h);
      const p = brightness * (1.0 - saturation);
      const q = brightness * (1.0 - saturation * f);
      const t = brightness * (1.0 - (saturation * (1.0 - f)));
      switch (Math.trunc(h)) {
        case 0: r = c(brightness); g = c(t); b = c(p); break;
        case 1: r = c(q); g = c(brightness); b = c(p); break;
        case 2: r = c(p); g = c(brightness); b = c(t); break;
        case 3: r = c(p); g = c(q); b = c(brightness); break;
        case 4: r = c(t); g = c(p); b = c(brightness); break;
        case 5: r = c(brightness); g = c(p); b = c(q); break;
      }
    }
    return new JColor(r, g, b);
  }

  // The AWT color constants (these differ from the CSS colors of the same name)
  const JAVA_COLORS = {
    black: new JColor(0, 0, 0),       blue: new JColor(0, 0, 255),
    cyan: new JColor(0, 255, 255),    darkGray: new JColor(64, 64, 64),
    gray: new JColor(128, 128, 128),  green: new JColor(0, 255, 0),
    lightGray: new JColor(192, 192, 192), magenta: new JColor(255, 0, 255),
    orange: new JColor(255, 200, 0),  pink: new JColor(255, 175, 175),
    red: new JColor(255, 0, 0),       white: new JColor(255, 255, 255),
    yellow: new JColor(255, 255, 0)
  };
  const SLIDER_ORANGE = new JColor(255, 150, 0);   // Geometry.orange

  // java.util.StringTokenizer: empty tokens are skipped
  function tokenize(str, delim) {
    return str.split(delim).filter((s) => s.length > 0);
  }

  // Integer.parseInt(s) / Integer.parseInt(s,16); returns null on NumberFormatException
  function parseJavaInt(s, radix) {
    const re = radix === 16 ? /^-?[0-9a-fA-F]+$/ : /^-?[0-9]+$/;
    if (!re.test(s)) return null;
    const v = parseInt(s, radix);
    if (v > 2147483647 || v < -2147483648) return null;
    return v;
  }

  /*==================================================================+
  |  A small stand-in for java.awt.Graphics on a 2D canvas context.   |
  +==================================================================*/

  class Graphics {
    constructor(ctx, font) {
      this.ctx = ctx;
      this.setFont(font);
    }
    setFont(font) {
      this.font = font;
      this.ctx.font = font.css;
      const m = this.ctx.measureText('Mg');
      const asc = m.fontBoundingBoxAscent || font.size * 0.89;
      const desc = m.fontBoundingBoxDescent || font.size * 0.23;
      this.fm = {
        ascent: Math.round(asc),
        height: Math.round(asc) + Math.round(desc) + 1,
        stringWidth: (s) => Math.round(this.ctx.measureText(s).width)
      };
    }
    getFontMetrics() { return this.fm; }
    setColor(c) {
      const css = c.css;
      this.ctx.fillStyle = css;
      this.ctx.strokeStyle = css;
    }
    fillRect(x, y, w, h) { this.ctx.fillRect(x, y, w, h); }
    drawLine(x1, y1, x2, y2) {
      const ctx = this.ctx;
      if (x1 === x2 && y1 === y2) { ctx.fillRect(x1, y1, 1, 1); return; }
      ctx.beginPath();
      ctx.moveTo(x1 + 0.5, y1 + 0.5);
      ctx.lineTo(x2 + 0.5, y2 + 0.5);
      ctx.stroke();
    }
    fillOval(x, y, w, h) {
      if (!(w > 0 && h > 0)) return;
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    drawOval(x, y, w, h) {
      if (!(w >= 0 && h >= 0)) return;
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.ellipse(x + w / 2 + 0.5, y + h / 2 + 0.5, w / 2, h / 2, 0, 0, 2 * Math.PI);
      ctx.stroke();
    }
    // Ellipse with centre (cx,cy) and perpendicular radius vectors (a,b), (c,d).
    // Replaces the scan-line drawEllipse/fillEllipse of CircleElement.java.
    ellipse(cx, cy, a, b, c, d, fill) {
      const r1 = Math.hypot(a, b), r2 = Math.hypot(c, d);
      if (!isFinite(r1) || !isFinite(r2)) return;
      if (r2 < 0.5) {   // so thin it looks like a line
        this.drawLine(Math.trunc(cx - a), Math.trunc(cy - b), Math.trunc(cx + a), Math.trunc(cy + b));
        return;
      }
      if (r1 < 0.5) {
        this.drawLine(Math.trunc(cx - c), Math.trunc(cy - d), Math.trunc(cx + c), Math.trunc(cy + d));
        return;
      }
      const ctx = this.ctx, off = fill ? 0 : 0.5;
      ctx.beginPath();
      ctx.ellipse(cx + off, cy + off, r1, r2, Math.atan2(b, a), 0, 2 * Math.PI);
      if (fill) ctx.fill(); else ctx.stroke();
    }
    fillPolygon(xs, ys, n) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0]);
      for (let i = 1; i < n; ++i) ctx.lineTo(xs[i], ys[i]);
      ctx.closePath();
      ctx.fill('evenodd');      // AWT fillPolygon uses the even-odd rule
    }
    // AWT arcs: angles in degrees, counter-clockwise on screen
    arcPath(x, y, w, h, start, arc, off) {
      const s = -start * Math.PI / 180, e = -(start + arc) * Math.PI / 180;
      this.ctx.ellipse(x + w / 2 + off, y + h / 2 + off, w / 2, h / 2, 0, s, e, arc > 0);
    }
    drawArc(x, y, w, h, start, arc) {
      if (!(w > 0 && h > 0) || arc === 0) return;
      this.ctx.beginPath();
      this.arcPath(x, y, w, h, start, arc, 0.5);
      this.ctx.stroke();
    }
    fillArc(x, y, w, h, start, arc) {
      if (!(w > 0 && h > 0) || arc === 0) return;
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y + h / 2);
      this.arcPath(x, y, w, h, start, arc, 0);
      ctx.closePath();
      ctx.fill();
    }
    drawString(s, x, y) {
      if (isFinite(x) && isFinite(y)) this.ctx.fillText(s, x, y);
    }
  }

  const round = Math.round;          // Java Math.round for positive & negative halves
  const ji = Math.trunc;             // Java (int) cast

  /*==================================================================+
  |  Element.java                                                     |
  +==================================================================*/

  const CENTRAL = 0, LEFT = 1, RIGHT = 2, ABOVE = 3, BELOW = 4;

  class Element {
    constructor() {
      this.name = null;
      this.nameColor = null; this.vertexColor = null;
      this.edgeColor = null; this.faceColor = null;
      this.dragable = false;
      this.dimension = 0;
      this.align = CENTRAL;
    }

    drawString(ix, iy, g, d) {
      g.setColor(this.nameColor);
      const fm = g.getFontMetrics();
      const w = fm.stringWidth(this.name);
      const h = fm.height;
      const name = this.name;
      switch (this.align) {
        case LEFT:  g.drawString(name, ix - w - 6, iy + ji(h / 2) - 4); return;
        case RIGHT: g.drawString(name, ix + 2, iy + ji(h / 2) - 4); return;
        case ABOVE: g.drawString(name, ix - ji(w / 2), iy - ji(h / 2) + 4); return;
        case BELOW: g.drawString(name, ix - ji(w / 2), iy + ji(h / 2) + 6); return;
      }
      // CENTRAL: place the name away from the centre of the canvas
      const dx = (ix - ji(d.width / 2)) * d.height;
      const dy = (iy - ji(d.height / 2)) * d.width;
      if (dy > dx) {
        if (dy >= -dx) g.drawString(name, ix - ji(w / 2), iy + ji(h / 2) + 6);  // below
        else g.drawString(name, ix - w - 6, iy + ji(h / 2) - 4);                // left
      } else {
        if (dy >= -dx) g.drawString(name, ix + 2, iy + ji(h / 2) - 4);           // right
        else g.drawString(name, ix - ji(w / 2), iy - ji(h / 2) + 4);            // above
      }
    }

    reset() { this.update(); }
    update() {}
    translate(dx, dy) {}
    drag(tox, toy) { return false; }   // true when the element is actually dragged
    rotate(pivot, ac, as) {}
    defined() { return false; }
    drawName(g, d) {}
    drawFace(g) {}
    drawEdge(g) {}
    drawVertex(g) {}
  }

  /*==================================================================+
  |  PointElement.java                                                |
  +==================================================================*/

  class PointElement extends Element {
    constructor(x = 0, y = 0, z = 0) {
      super();
      this.x = x; this.y = y; this.z = z;
      this.AP = null;              // ambient plane
    }
    static on(AP) { const p = new PointElement(); p.AP = AP || null; return p; }

    defined() { return !isNaN(this.x) && !isNaN(this.y) && !isNaN(this.z); }
    toString() { return '[' + this.name + '=(' + this.x + ',' + this.y + ',' + this.z + ')]'; }

    to(B) { this.x = B.x; this.y = B.y; this.z = B.z; return this; }
    plus(B) { this.x += B.x; this.y += B.y; this.z += B.z; return this; }
    minus(B) { this.x -= B.x; this.y -= B.y; this.z -= B.z; return this; }
    times(a) { this.x *= a; this.y *= a; this.z *= a; return this; }
    static sum(A, B) { return new PointElement(A.x + B.x, A.y + B.y, A.z + B.z); }
    static difference(A, B) { return new PointElement(A.x - B.x, A.y - B.y, A.z - B.z); }
    static product(a, B) { return new PointElement(a * B.x, a * B.y, a * B.z); }
    static dot(A, B) { return A.x * B.x + A.y * B.y + A.z * B.z; }

    length2() { return this.x * this.x + this.y * this.y + this.z * this.z; }
    length() { return Math.sqrt(this.length2()); }
    distance2(B) {
      const dx = this.x - B.x, dy = this.y - B.y, dz = this.z - B.z;
      return dx * dx + dy * dy + dz * dz;
    }
    distance(B) { return Math.sqrt(this.distance2(B)); }

    toCross(A, B) {   // set to the cross product of A and B
      const x = A.y * B.z - A.z * B.y;
      const y = A.z * B.x - A.x * B.z;
      const z = A.x * B.y - A.y * B.x;
      this.x = x; this.y = y; this.z = z;
      return this;
    }
    static cross(A, B) {
      return new PointElement(A.y * B.z - A.z * B.y, A.z * B.x - A.x * B.z, A.x * B.y - A.y * B.x);
    }
    static triple(A, B, C) {
      return A.x * (B.y * C.z - B.z * C.y)
           + B.x * (C.y * A.z - C.z * A.y)
           + C.x * (A.y * B.z - A.z * B.y);
    }

    // Project this point onto the line AB (clamped to the segment when segment is true)
    toLine(A, B, segment) {
      const V = PointElement.difference(B, A);
      this.minus(A);
      let factor = PointElement.dot(V, this) / V.length2();
      if (segment) {
        if (factor < 0.0) factor = 0.0;
        else if (factor > 1.0) factor = 1.0;
      }
      V.times(factor);
      return this.to(V).plus(A);
    }

    // Project this point to the foot of the perpendicular to the plane P
    toPlane(P) {
      if (P.isScreen) this.z = 0.0;
      else {
        this.minus(P.A);
        const s = PointElement.dot(this, P.S), t = PointElement.dot(this, P.T);
        this.to(P.S).times(s).plus(PointElement.product(t, P.T)).plus(P.A);
      }
      return this;
    }

    // Move this point vertically until it meets the plane P
    uptoPlane(P) {
      if (P.isScreen) this.z = 0.0;
      else {
        this.minus(P.A);
        const den = P.S.x * P.T.y - P.S.y * P.T.x;
        const s = (this.x * P.T.y - this.y * P.T.x) / den;
        const t = (this.y * P.S.x - this.x * P.S.y) / den;
        this.to(P.S).times(s).plus(PointElement.product(t, P.T)).plus(P.A);
      }
      return this;
    }

    // Move this point to the centre of the circle through A, B, C
    toCircumcenter(A, B, C) {
      if (A.z === 0.0 && B.z === 0.0 && C.z === 0.0) {
        const u = ((A.x - B.x) * (A.x + B.x) + (A.y - B.y) * (A.y + B.y)) / 2.0;
        const v = ((B.x - C.x) * (B.x + C.x) + (B.y - C.y) * (B.y + C.y)) / 2.0;
        const den = (A.x - B.x) * (B.y - C.y) - (B.x - C.x) * (A.y - B.y);
        this.x = (u * (B.y - C.y) - v * (A.y - B.y)) / den;
        this.y = (v * (A.x - B.x) - u * (B.x - C.x)) / den;
        this.z = 0.0;
      } else {
        const BmA = PointElement.difference(B, A), CmA = PointElement.difference(C, A);
        const BC = PointElement.dot(BmA, CmA);
        const B2 = BmA.length2(), C2 = CmA.length2();
        const den = 2.0 * (B2 * C2 - BC * BC);
        const s = C2 * (B2 - BC) / den;
        const t = B2 * (C2 - BC) / den;
        this.to(A).plus(BmA.times(s)).plus(CmA.times(t));
      }
      return this;
    }

    // Move this point to the nearest point on the circle C
    toCircle(C) {
      if (C.AP.isScreen) {
        const factor = C.radius() / this.distance(C.Center);
        this.x = C.Center.x + factor * (this.x - C.Center.x);
        this.y = C.Center.y + factor * (this.y - C.Center.y);
        this.z = 0.0;
      } else {
        this.toPlane(C.AP);
        this.toSphere(C.Center, C.radius());
      }
      return this;
    }

    // Move this point to the nearest point on the sphere with the given centre and radius
    toSphere(Center, radius) {
      const factor = radius / this.distance(Center);
      this.x = Center.x + factor * (this.x - Center.x);
      this.y = Center.y + factor * (this.y - Center.y);
      this.z = Center.z + factor * (this.z - Center.z);
      return this;
    }

    static area(A, B, C) {
      const U = PointElement.difference(B, A);
      const V = PointElement.difference(C, A);
      return PointElement.cross(U, V).length() / 2.0;
    }

    // The angle BAC in plane P (this is A), between -pi and pi
    angle(B, C, P) {
      const Bx = B.x - this.x, Cx = C.x - this.x;
      const By = B.y - this.y, Cy = C.y - this.y;
      if (P.isScreen) return Math.atan2(Bx * Cy - By * Cx, Bx * Cx + By * Cy);
      const Bz = B.z - this.z, Cz = C.z - this.z;
      const Bs = Bx * P.S.x + By * P.S.y + Bz * P.S.z;
      const Bt = Bx * P.T.x + By * P.T.y + Bz * P.T.z;
      const Cs = Cx * P.S.x + Cy * P.S.y + Cz * P.S.z;
      const Ct = Cx * P.T.x + Cy * P.T.y + Cz * P.T.z;
      return Math.atan2(Bs * Ct - Bt * Cs, Bs * Cs + Bt * Ct);
    }

    translate(dx, dy) { this.x += dx; this.y += dy; }

    toIntersection(A, B, C, D, P) {
      if (P.isScreen) {   // where lines AB and CD meet
        const d0 = A.x * B.y - A.y * B.x;
        const d1 = C.x * D.y - C.y * D.x;
        const den = (B.y - A.y) * (C.x - D.x) - (A.x - B.x) * (D.y - C.y);
        const x = (d0 * (C.x - D.x) - d1 * (A.x - B.x)) / den;
        const y = (d1 * (B.y - A.y) - d0 * (D.y - C.y)) / den;
        this.x = x; this.y = y;
      } else {
        const dot = PointElement.dot, diff = PointElement.difference;
        const AmA = diff(A, P.A), BmA = diff(B, P.A);
        const CmA = diff(C, P.A), DmA = diff(D, P.A);
        const Ax = dot(AmA, P.S), Ay = dot(AmA, P.T);
        const Bx = dot(BmA, P.S), By = dot(BmA, P.T);
        const Cx = dot(CmA, P.S), Cy = dot(CmA, P.T);
        const Dx = dot(DmA, P.S), Dy = dot(DmA, P.T);
        const d0 = Ax * By - Ay * Bx;
        const d1 = Cx * Dy - Cy * Dx;
        const den = (By - Ay) * (Cx - Dx) - (Ax - Bx) * (Dy - Cy);
        const s = (d0 * (Cx - Dx) - d1 * (Ax - Bx)) / den;
        const t = (d1 * (By - Ay) - d0 * (Dy - Cy)) / den;
        this.to(P.S).times(s).plus(PointElement.product(t, P.T)).plus(P.A);
      }
      return this;
    }

    // Move this point to where plane P meets line DE
    toIntersectionPL(P, D, E) {
      this.to(E).minus(D);
      const DmA = PointElement.difference(D, P.A);
      const u = -PointElement.triple(P.S, P.T, DmA) / PointElement.triple(P.S, P.T, this);
      return this.times(u).plus(D);
    }

    // Move this point to the inversion of A in the circle C
    toInvertPoint(A, C) {
      const factor = C.radius2() / A.distance2(C.Center);
      return this.to(A).minus(C.Center).times(factor).plus(C.Center);
    }

    // Move this point to C so that triangle ABC is similar to DEF
    toSimilar(A, B, P, D, E, F, Q) {
      const theta = D.angle(E, F, Q);
      const co = Math.cos(theta), si = Math.sin(theta);
      const factor = D.distance(F) / D.distance(E);
      if (P.isScreen) {
        this.x = B.x; this.y = B.y;
        this.rotate(A, co, si, P);
        this.x = A.x + factor * (this.x - A.x);
        this.y = A.y + factor * (this.y - A.y);
        this.z = 0.0;
      } else {
        const BmA = PointElement.difference(B, A);
        const s = PointElement.dot(BmA, P.S), t = PointElement.dot(BmA, P.T);
        const ss = factor * (co * s - si * t);
        const tt = factor * (si * s + co * t);
        this.x = ss * P.S.x + tt * P.T.x + A.x;
        this.y = ss * P.S.y + tt * P.T.y + A.y;
        this.z = ss * P.S.z + tt * P.T.z + A.z;
      }
      return this;
    }

    // Scale and rotate around the axis through pivot perpendicular to plane
    // (plane defaults to the pivot's ambient plane), where ac = a cos(theta),
    // as = a sin(theta).
    rotate(pivot, ac, as, plane) {
      if (arguments.length < 4) plane = pivot.AP;
      if (this === pivot || !plane) return;
      if (plane.isScreen) {
        const dx = this.x - pivot.x;
        const dy = this.y - pivot.y;
        this.x = pivot.x + ac * dx - as * dy;
        this.y = pivot.y + as * dx + ac * dy;
      } else {
        this.minus(pivot);
        const S = plane.S, T = plane.T, U = plane.U;
        const s = PointElement.dot(this, S);
        const t = PointElement.dot(this, T);
        const z1 = PointElement.dot(this, U);
        const x1 = ac * s - as * t;
        const y1 = as * s + ac * t;
        this.x = pivot.x + x1 * S.x + y1 * T.x + z1 * U.x;
        this.y = pivot.y + x1 * S.y + y1 * T.y + z1 * U.y;
        this.z = pivot.z + x1 * S.z + y1 * T.z + z1 * U.z;
      }
    }

    drawName(g, d) {
      if (this.nameColor && this.name != null && this.defined())
        this.drawString(round(this.x), round(this.y), g, d);
    }

    drawVertex(g, c) {
      if (arguments.length < 2) c = this.vertexColor;
      if (c && this.defined()) {
        g.setColor(c);
        g.fillOval(round(this.x) - 2, round(this.y) - 2, 4, 4);
      }
    }
  }

  /*----------------------- point subclasses -----------------------*/

  class AngleDivider extends PointElement {   // n-sect angle BAC in plane AP
    constructor(B, A, C, AP, n) {
      super();
      this.A = A; this.B = B; this.C = C; this.AP = AP; this.n = n;
    }
    update() {
      const A = this.A, B = this.B, AP = this.AP;
      const theta = A.angle(B, this.C, AP) / this.n;
      const cos = Math.cos(theta), sin = Math.sin(theta);
      if (AP.isScreen) {
        this.x = A.x + cos * (B.x - A.x) - sin * (B.y - A.y);
        this.y = A.y + sin * (B.x - A.x) + cos * (B.y - A.y);
        this.z = 0.0;
      } else {
        this.to(B).rotate(A, cos, sin, AP);
      }
      this.toIntersection(this, A, B, this.C, AP);
    }
  }

  class CircleSlider extends PointElement {
    constructor(C, x, y, z) {
      super(x, y, z);
      this.dragable = true;
      this.C = C;
      this.initx = x; this.inity = y; this.initz = z;
      this.newP = new PointElement();
    }
    reset() {
      this.x = this.initx; this.y = this.inity; this.z = this.initz;
      this.toCircle(this.C);
    }
    update() { this.toCircle(this.C); }
    drag(tox, toy) {
      const C = this.C, newP = this.newP;
      this.x = tox; this.y = toy;
      if (!this.defined()) this.z = this.initz;
      newP.to(this).uptoPlane(C.AP);
      if (!newP.defined()) newP.to(this).toPlane(C.AP);   // vertical plane
      newP.toSphere(C.Center, C.radius());
      if ((newP.x - this.x) * (newP.x - this.x) + (newP.y - this.y) * (newP.y - this.y) < 0.5)
        return false;
      this.to(newP);
      return true;
    }
  }

  class FixedPoint extends PointElement {
    constructor(x, y, z) {
      super(x, y, z);
      this.initx = x; this.inity = y; this.initz = z;
    }
    reset() { this.x = this.initx; this.y = this.inity; this.z = this.initz; }
  }

  class Foot extends PointElement {   // foot of the perpendicular from A to line BC
    constructor(A, B, C) {
      super();
      this.A = A; this.B = B; this.C = C;
      if (B.AP === C.AP) this.AP = B.AP;
    }
    update() { this.to(this.A).toLine(this.B, this.C, false); }
  }

  class Harmonic extends PointElement {   // harmonic conjugate of B with respect to C and D
    constructor(B, C, D) {
      super();
      this.B = B; this.C = C; this.D = D;
      this.E = new PointElement(); this.F = new PointElement(); this.M = new PointElement();
    }
    update() {
      const B = this.B, C = this.C, D = this.D;
      if (B.z === 0.0 && C.z === 0.0 && D.z === 0.0) {
        const Ex = B.x - C.x, Ey = B.y - C.y;
        const Fx = B.x - D.x, Fy = B.y - D.y;
        const BFx = C.x * Fx - C.y * Fy, BFy = C.x * Fy + C.y * Fx;
        const DEx = D.x * Ex - D.y * Ey, DEy = D.x * Ey + D.y * Ex;
        const den = (Fx + Ex) * (Fx + Ex) + (Fy + Ey) * (Fy + Ey);
        const numx = (BFx + DEx) * (Fx + Ex) + (BFy + DEy) * (Fy + Ey);
        const numy = -(BFx + DEx) * (Fy + Ey) + (BFy + DEy) * (Fx + Ex);
        this.x = numx / den; this.y = numy / den;
      } else {
        const E = this.E, F = this.F, M = this.M;
        M.to(C).plus(D).times(0.5);
        F.to(C).minus(M);
        E.to(B).minus(M);
        const rB2 = 1.0 / E.length2();
        const C2 = F.length2();
        this.to(F).times(2.0 * PointElement.dot(E, F)).minus(E.times(C2)).times(rB2).plus(M);
      }
    }
  }

  class Intersection extends PointElement {   // lines AB and CD in plane AP
    constructor(A, B, C, D, AP) {
      super();
      this.A = A; this.B = B; this.C = C; this.D = D; this.AP = AP;
    }
    update() { this.toIntersection(this.A, this.B, this.C, this.D, this.AP); }
  }

  class IntersectionPL extends PointElement {   // plane AP meets line AB
    constructor(AP, A, B) {
      super();
      this.A = A; this.B = B; this.AP = AP;
    }
    update() { this.toIntersectionPL(this.AP, this.A, this.B); }
  }

  class InvertPoint extends PointElement {   // invert A in circle C
    constructor(A, C) {
      super();
      this.A = A; this.C = C;
      this.AP = C.AP;
    }
    update() { this.toInvertPoint(this.A, this.C); }
  }

  class Layoff extends PointElement {
    // Lay off AB (this is B) from A, parallel to CD and equal to EF
    constructor(A, C, D, E, F) {
      super();
      this.A = A; this.C = C; this.D = D; this.E = E; this.F = F;
      if (A.AP === C.AP && A.AP === D.AP) this.AP = A.AP;
    }
    update() {
      const factor = this.E.distance(this.F) / this.C.distance(this.D);
      this.to(this.D).minus(this.C);
      this.times(factor).plus(this.A);
    }
  }

  class LineSlider extends PointElement {
    constructor(A, B, x, y, z, segment) {
      super(x, y, z);
      this.dragable = true;
      this.A = A; this.B = B;
      this.initx = x; this.inity = y; this.initz = z;
      this.segment = segment;
      if (A.AP === B.AP) this.AP = A.AP;
    }
    reset() {
      this.x = this.initx; this.y = this.inity; this.z = this.initz;
      this.toLine(this.A, this.B, this.segment);
    }
    update() { this.toLine(this.A, this.B, this.segment); }
    drag(tox, toy) {
      const A = this.A, B = this.B;
      tox -= A.x; toy -= A.y;
      const dx = B.x - A.x, dy = B.y - A.y;
      let factor = (tox * dx + toy * dy) / (dx * dx + dy * dy);
      if (this.segment) {
        if (factor < 0.0) factor = 0.0;
        else if (factor > 1.0) factor = 1.0;
      }
      tox = A.x + dx * factor; toy = A.y + dy * factor;
      // (the Java original compared (tox-y) here, a typo)
      if ((tox - this.x) * (tox - this.x) + (toy - this.y) * (toy - this.y) < 0.5) return false;
      this.x = tox; this.y = toy;
      this.z = A.z + (B.z - A.z) * factor;
      return true;
    }
  }

  class MeanProportional extends PointElement {
    // cut off from U a mean proportional U' with S:U' = U':T
    constructor(S0, S1, T0, T1, U0, U1) {
      super();
      Object.assign(this, { S0, S1, T0, T1, U0, U1 });
      if (U0.AP === U1.AP) this.AP = U0.AP;
    }
    update() {
      let factor = Math.sqrt(this.S0.distance2(this.S1) * this.T0.distance2(this.T1));
      factor = Math.sqrt(factor / this.U0.distance2(this.U1));
      this.to(this.U1).minus(this.U0);
      this.times(factor).plus(this.U0);
    }
  }

  class Midpoint extends PointElement {
    constructor(A, B) {
      super();
      this.A = A; this.B = B;
      if (A.AP === B.AP) this.AP = A.AP;
    }
    update() {
      this.x = (this.A.x + this.B.x) / 2.0;
      this.y = (this.A.y + this.B.y) / 2.0;
      this.z = (this.A.z + this.B.z) / 2.0;
    }
  }

  class PlaneFoot extends PointElement {   // foot of the perpendicular from A to plane AP
    constructor(A, AP) {
      super();
      this.A = A; this.AP = AP;
    }
    update() { this.to(this.A).toPlane(this.AP); }
  }

  class PlaneSlider extends PointElement {   // dragged anywhere on plane AP
    constructor(Q, x, y, z) {
      super(x, y, z);
      this.dragable = true;
      this.AP = Q;
      this.initx = x; this.inity = y; this.initz = z;
      this.newP = new PointElement();
    }
    update() { this.toPlane(this.AP); }
    reset() {
      this.x = this.initx; this.y = this.inity; this.z = this.initz;
      this.toPlane(this.AP);
    }
    drag(tox, toy) {
      this.x = tox; this.y = toy;
      if (!this.defined()) this.z = this.initz;
      this.newP.to(this).uptoPlane(this.AP);
      if (this.newP.defined()) this.to(this.newP);
      else this.toPlane(this.AP);
      return true;
    }
  }

  class Proportion extends PointElement {
    // cut off from V a fourth proportional V' so that S:T = U:V'
    constructor(S0, S1, T0, T1, U0, U1, V0, V1) {
      super();
      Object.assign(this, { S0, S1, T0, T1, U0, U1, V0, V1 });
      if (V0.AP === V1.AP) this.AP = V0.AP;
    }
    update() {
      let factor = this.T0.distance2(this.T1) * this.U0.distance2(this.U1)
                 / (this.S0.distance2(this.S1) * this.V0.distance2(this.V1));
      factor = Math.sqrt(factor);
      this.to(this.V1).minus(this.V0);
      this.times(factor).plus(this.V0);
    }
  }

  class Similar extends PointElement {   // C so that ABC ~ DEF
    constructor(A, B, AP, D, E, F, Q) {
      super();
      Object.assign(this, { A, B, AP, D, E, F, Q });
    }
    update() { this.toSimilar(this.A, this.B, this.AP, this.D, this.E, this.F, this.Q); }
  }

  class SphereSlider extends PointElement {
    constructor(S, x, y, z) {
      super(x, y, z);
      this.dragable = true;
      this.S = S;
      this.initx = x; this.inity = y; this.initz = z;
    }
    reset() {
      this.x = this.initx; this.y = this.inity; this.z = this.initz;
      this.toSphere(this.S.Center, this.S.radius());
    }
    update() { this.toSphere(this.S.Center, this.S.radius()); }
    drag(tox, toy) {
      const S = this.S, Cn = S.Center;
      const dist2 = (Cn.x - tox) * (Cn.x - tox) + (Cn.y - toy) * (Cn.y - toy);
      const r2 = S.radius2();
      if (dist2 <= r2) {
        this.x = tox; this.y = toy;
        if (this.z > Cn.z) this.z = Cn.z + Math.sqrt(r2 - dist2);
        else this.z = Cn.z - Math.sqrt(r2 - dist2);
      } else {   // beyond the shadow of the sphere
        tox -= Cn.x; toy -= Cn.y;
        const factor = Math.sqrt((tox * tox + toy * toy) / r2);
        tox = tox / factor + Cn.x;
        toy = toy / factor + Cn.y;
        if ((tox - this.x) * (tox - this.x) + (toy - this.y) * (toy - this.y) < 0.5) return false;
        this.x = tox; this.y = toy; this.z = Cn.z;
      }
      return true;
    }
  }

  /*==================================================================+
  |  LineElement.java and subclasses                                  |
  +==================================================================*/

  class LineElement extends Element {
    constructor(A, B) {
      super();
      this.dimension = 1;
      this.A = A || null; this.B = B || null;
    }
    toString() { return '[' + this.name + ': ' + this.A + ' ' + this.B + ']'; }
    defined() { return this.A.defined() && this.B.defined(); }
    drawName(g, d) {
      if (this.nameColor && this.name != null && this.defined())
        this.drawString(round((this.A.x + this.B.x) / 2.0), round((this.A.y + this.B.y) / 2.0), g, d);
    }
    drawVertex(g) {
      if (this.vertexColor && this.defined()) {
        this.A.drawVertex(g, this.vertexColor);
        this.B.drawVertex(g, this.vertexColor);
      }
    }
    static drawSegment(A, B, g, c) {
      if (c && A.defined() && B.defined()) {
        g.setColor(c);
        g.drawLine(round(A.x), round(A.y), round(B.x), round(B.y));
      }
    }
    drawEdge(g) { LineElement.drawSegment(this.A, this.B, g, this.edgeColor); }
  }

  // Lines whose endpoints are hidden points owned by the line itself
  class OwnedLine extends LineElement {
    translate(dx, dy) { this.A.translate(dx, dy); this.B.translate(dx, dy); }
    rotate(pivot, ac, as) { this.A.rotate(pivot, ac, as); this.B.rotate(pivot, ac, as); }
  }

  class Bichord extends OwnedLine {   // common chord of circles C and D
    constructor(C, D) {
      super(new PointElement(), new PointElement());
      this.C = C; this.D = D;
      this.A.AP = this.B.AP = C.AP;
    }
    update() {
      const A = this.A, B = this.B, C = this.C, D = this.D;
      const r = C.radius(), s = D.radius();
      const d = C.Center.distance(D.Center);
      if (d > r + s) {
        A.x = A.y = B.x = B.y = A.z = B.z = NaN;
        return;
      }
      const costheta = (d * d + r * r - s * s) / (2.0 * d * r);
      const sintheta = Math.sqrt(1.0 - costheta * costheta);
      A.to(D.Center).toCircle(C);
      B.to(A);
      A.rotate(C.Center, costheta, sintheta, C.AP);
      B.rotate(C.Center, costheta, -sintheta, C.AP);
    }
  }

  class Chord extends OwnedLine {   // chord of circle C along line DE
    constructor(D, E, C) {
      super(PointElement.on(C.AP), PointElement.on(C.AP));
      this.C = C; this.D = D; this.E = E;
    }
    update() {
      const A = this.A, B = this.B, C = this.C, D = this.D, E = this.E;
      B.to(C.Center).toLine(D, E, false);
      const d2 = C.Center.distance2(B);
      const r2 = C.radius2();
      if (d2 > r2) {
        A.x = A.y = A.z = B.x = B.y = B.z = NaN;
        return;
      }
      const s = Math.sqrt(r2 - d2);
      let factor = s / D.distance(B);
      if (factor < 1e10) A.to(D).minus(B).times(factor).plus(B);
      else {
        factor = s / E.distance(B);
        A.to(E).minus(B).times(factor).plus(B);
      }
      B.times(2.0).minus(A);
    }
  }

  class Perpendicular extends OwnedLine {
    // AB is perpendicular to CD in plane P, A the projection of C, AB = EF
    constructor(C, D, P, E, F) {
      super(PointElement.on(P), PointElement.on(P));
      this.P = P; this.C = C; this.D = D; this.E = E; this.F = F;
    }
    update() {
      const A = this.A, B = this.B, P = this.P;
      A.to(this.C).toPlane(P);
      B.to(this.D).minus(A);
      let Bs = PointElement.dot(B, P.S);
      let Bt = PointElement.dot(B, P.T);
      const factor = Math.sqrt(this.E.distance2(this.F) / (Bs * Bs + Bt * Bt));
      Bs = -Bs / factor;
      Bt /= factor;
      B.x = Bt * P.S.x + Bs * P.T.x + A.x;
      B.y = Bt * P.S.y + Bs * P.T.y + A.y;
      B.z = Bt * P.S.z + Bs * P.T.z + A.z;
    }
  }

  class PlanePerpendicular extends OwnedLine {
    // AB perpendicular to plane P, A the projection of C onto P, AB = DE
    constructor(C, P, D, E) {
      // (the Java original created A before P was assigned, leaving A.AP null)
      super(PointElement.on(P), new PointElement());
      this.C = C; this.D = D; this.E = E; this.P = P;
    }
    update() {
      this.A.to(this.C).toPlane(this.P);
      this.B.toCross(this.P.S, this.P.T);
      this.B.times(this.D.distance(this.E)).plus(this.A);
    }
  }

  /*==================================================================+
  |  PlaneElement.java and subclasses                                 |
  +==================================================================*/

  class PlaneElement extends Element {
    // Represented by three points A, B, C; shown as a parallelogram.
    // S is a unit vector along AB, T a perpendicular unit vector in the
    // plane, and U = S x T.
    constructor(A, B, C) {
      super();
      this.dimension = 2;
      this.A = A || null; this.B = B || null; this.C = C || null;
      this.S = new PointElement(); this.T = new PointElement(); this.U = new PointElement();
      this.isScreen = false;
      this.pivot = null;
      this.D = new PointElement();   // temporary used in drawing
    }
    toString() { return '[' + this.name + ': ' + this.A + ' ' + this.B + ' ' + this.C + ']'; }
    rotate(pivot, ac, as) { this.update(); }
    update() { PlaneElement.prototype.updateFrame.call(this); }
    updateFrame() {
      const A = this.A, B = this.B, C = this.C, S = this.S, T = this.T;
      if (this.isScreen && (A.z !== 0.0 || B.z !== 0.0 || C.z !== 0.0)) this.isScreen = false;
      S.to(B).minus(A);
      T.to(C).minus(A);
      S.times(1.0 / S.length());
      const st = PointElement.dot(T, S);
      T.x -= st * S.x; T.y -= st * S.y; T.z -= st * S.z;
      T.times(1.0 / T.length());
      this.U.toCross(S, T);
    }
    defined() { return this.A.defined() && this.B.defined() && this.C.defined(); }
    fourth() {
      const A = this.A, B = this.B, C = this.C, D = this.D;
      D.x = B.x + C.x - A.x; D.y = B.y + C.y - A.y; D.z = B.z + C.z - A.z;
      return D;
    }
    drawName(g, d) {
      if (this.nameColor && this.name != null && this.defined())
        this.drawString(round((this.B.x + this.C.x) / 2.0), round((this.B.y + this.C.y) / 2.0), g, d);
    }
    drawVertex(g) {
      if (this.vertexColor && this.defined()) {
        this.A.drawVertex(g, this.vertexColor);
        this.B.drawVertex(g, this.vertexColor);
        this.C.drawVertex(g, this.vertexColor);
        this.fourth().drawVertex(g, this.vertexColor);
      }
    }
    drawEdge(g) {
      if (this.edgeColor && this.defined()) {
        const D = this.fourth(), c = this.edgeColor;
        LineElement.drawSegment(this.A, this.B, g, c);
        LineElement.drawSegment(this.B, D, g, c);
        LineElement.drawSegment(D, this.C, g, c);
        LineElement.drawSegment(this.C, this.A, g, c);
      }
    }
    drawFace(g) {
      if (this.faceColor && this.defined()) {
        g.setColor(this.faceColor);
        const A = this.A, B = this.B, C = this.C;
        g.fillPolygon([round(A.x), round(B.x), round(B.x + C.x - A.x), round(C.x)],
                      [round(A.y), round(B.y), round(B.y + C.y - A.y), round(C.y)], 4);
      }
    }
  }

  class ParallelP extends PlaneElement {   // parallel to plane P through point A
    constructor(P, A) {
      super(A, null, null);
      this.P = P;
      this.B = PointElement.on(this); this.C = PointElement.on(this);
      this.S = P.S; this.T = P.T; this.U = P.U;
    }
    translate(dx, dy) { this.B.translate(dx, dy); this.C.translate(dx, dy); }
    rotate(pivot, ac, as) { this.B.rotate(pivot, ac, as); this.C.rotate(pivot, ac, as); }
    update() {
      const P = this.P;
      this.B.to(P.B).minus(P.A).plus(this.A);
      this.C.to(P.C).minus(P.A).plus(this.A);
    }
  }

  class PerpendicularPL extends PlaneElement {   // perpendicular to line AE at A
    constructor(A, E) {
      super(A, null, null);
      this.E = E;
      this.B = PointElement.on(this); this.C = PointElement.on(this);
    }
    translate(dx, dy) { this.B.translate(dx, dy); this.C.translate(dx, dy); }
    rotate(pivot, ac, as) {
      this.B.rotate(pivot, ac, as); this.C.rotate(pivot, ac, as);
      this.updateFrame();
    }
    update() {
      const A = this.A, S = this.S, T = this.T;
      const U = this.U = PointElement.difference(this.E, A);
      const len = U.length();
      U.times(1.0 / len);
      const lxy = Math.sqrt(U.x * U.x + U.y * U.y);
      if (lxy >= 0.000001) {
        S.x = -U.y / lxy; S.y = U.x / lxy; S.z = 0.0;
        T.toCross(U, S);
      } else {
        S.x = 1.0; S.y = 0.0; S.z = 0.0;
        T.x = 0.0; T.y = 1.0; T.z = 0.0;
      }
      this.B.to(S).times(len).plus(A);
      this.C.to(T).times(len).plus(A);
    }
  }

  /*==================================================================+
  |  CircleElement.java and subclasses                                |
  +==================================================================*/

  class CircleElement extends Element {
    // centre Center, radius AB, in plane AP
    constructor(Center, A, B, AP) {
      super();
      this.dimension = 2;
      this.Center = Center || null; this.A = A || null; this.B = B || null; this.AP = AP || null;
    }
    toString() {
      return '[' + this.name + ': Center=' + this.Center + ' A=' + this.A + ' B=' + this.B + ' AP=' + this.AP + ']';
    }
    radius() { return this.A.distance(this.B); }
    radius2() { return this.A.distance2(this.B); }
    drawName(g, d) {
      if (this.nameColor && this.name != null) {
        g.setColor(this.nameColor);
        const fm = g.getFontMetrics();
        const w = fm.stringWidth(this.name), h = fm.height;
        g.drawString(this.name, ji(this.Center.x) - ji(w / 2), ji(this.Center.y) - ji(h / 2) + fm.ascent);
      }
    }
    defined() { return true; }
    // Draw (or fill) the projection of the circle onto the screen
    drawCircle(g, color, fill) {
      if (!color || !this.defined()) return;
      g.setColor(color);
      const r = Math.sqrt(this.radius2());
      const AP = this.AP, Cn = this.Center;
      const amp2 = AP.S.z * AP.S.z + AP.T.z * AP.T.z;
      if (Math.abs(amp2) < 0.01) {   // the circle is flat
        const x = round(Cn.x - r), y = round(Cn.y - r), w = round(2.0 * r);
        if (fill) g.fillOval(x, y, w, w); else g.drawOval(x, y, w, w);
        return;
      }
      const h = r / Math.sqrt(amp2);
      // major and minor radius vectors
      const rcos = h * AP.T.z;
      const rsin = -h * AP.S.z;
      const majorx = rcos * AP.S.x + rsin * AP.T.x;
      const majory = rcos * AP.S.y + rsin * AP.T.y;
      const factor = (amp2 < 1.0) ? Math.sqrt(1.0 - amp2) : 0.0;
      const minorx = -factor * majory;
      const minory = factor * majorx;
      g.ellipse(round(Cn.x), round(Cn.y), majorx, majory, minorx, minory, fill);
    }
    drawEdge(g) { this.drawCircle(g, this.edgeColor, false); }
    drawFace(g) { this.drawCircle(g, this.faceColor, true); }
  }

  class Circumcircle extends CircleElement {   // circle through B, C, D
    constructor(B, C, D, AP) {
      super(null, null, B, AP);
      this.C = C; this.D = D;
      this.Center = PointElement.on(AP);
      this.A = this.Center;
    }
    update() { this.Center.toCircumcenter(this.B, this.C, this.D); }
    translate(dx, dy) { this.Center.translate(dx, dy); }
    rotate(pivot, c, s) { this.Center.rotate(pivot, c, s); }
  }

  class IntersectionSS extends CircleElement {   // intersection of spheres S and T
    constructor(S, T) {
      super();
      this.S = S; this.T = T;
      this.Center = this.A = new PointElement();
      this.B = new PointElement();
      this.AP = new PerpendicularPL(this.Center, T.Center);
      this.Center.AP = this.AP;
    }
    update() {
      const S = this.S, T = this.T, Cn = this.Center;
      const d2 = T.Center.distance2(S.Center);
      const t2 = T.radius2();
      const factor = 0.5 + (t2 - S.radius2()) / (2.0 * d2);
      Cn.to(S.Center).minus(T.Center).times(factor).plus(T.Center);
      const radius = Math.sqrt(t2 - Cn.distance2(T.Center));
      this.B.to(Cn);
      this.B.z += radius;
      this.AP.update();
    }
    translate(dx, dy) {
      this.Center.translate(dx, dy); this.B.translate(dx, dy); this.AP.translate(dx, dy);
    }
    rotate(pivot, c, s) {
      this.Center.rotate(pivot, c, s); this.B.rotate(pivot, c, s); this.AP.rotate(pivot, c, s);
    }
  }

  class InvertCircle extends CircleElement {   // invert circle C in circle D
    constructor(C, D) {
      // (the Java original read C.AP before assigning C, so this construction
      //  always failed with a NullPointerException)
      super();
      this.C = C; this.D = D;
      this.AP = C.AP;
      this.Center = PointElement.on(this.AP);
      this.A = this.Center;
      this.B = PointElement.on(this.AP);
    }
    update() {
      const C = this.C, D = this.D;
      const d2 = C.Center.distance2(D.Center);
      const r2 = C.radius2();
      let factor = D.radius2() / (d2 - r2);
      this.Center.to(C.Center).minus(D.Center).times(factor).plus(D.Center);
      factor = 1.0 + Math.sqrt(r2 / d2);
      this.B.to(this.Center).minus(D.Center).times(factor).plus(D.Center);
    }
    translate(dx, dy) { this.Center.translate(dx, dy); this.B.translate(dx, dy); }
    rotate(pivot, ac, as) { this.Center.rotate(pivot, ac, as); this.B.rotate(pivot, ac, as); }
  }

  /*==================================================================+
  |  PolygonElement.java and subclasses                               |
  +==================================================================*/

  class PolygonElement extends Element {
    constructor(vertices) {
      super();
      this.dimension = 2;
      this.V = vertices || [];
      this.n = this.V.length;
    }
    static ofSize(n) {
      const p = new PolygonElement(new Array(n).fill(null));
      return p;
    }
    toString() { return '[' + this.name + ': n=' + this.n + ']'; }
    defined() {
      for (let i = 0; i < this.n; ++i) if (!this.V[i].defined()) return false;
      return true;
    }
    drawName(g, d) {
      if (this.nameColor && this.name != null && this.defined()) {
        g.setColor(this.nameColor);
        const fm = g.getFontMetrics();
        const w = fm.stringWidth(this.name), h = fm.height;
        let x = 0, y = 0;
        for (let i = 0; i < this.n; ++i) { x += this.V[i].x; y += this.V[i].y; }
        x /= this.n; y /= this.n;
        g.drawString(this.name, ji(x) - ji(w / 2), ji(y) - ji(h / 2) + fm.ascent);
      }
    }
    drawVertex(g) {
      // (the Java original started at i=1, skipping the first vertex)
      if (this.vertexColor && this.defined())
        for (let i = 0; i < this.n; ++i) this.V[i].drawVertex(g, this.vertexColor);
    }
    drawEdge(g) {
      if (this.edgeColor && this.defined())
        for (let i = 0; i < this.n; ++i)
          LineElement.drawSegment(this.V[i], this.V[(i + 1) % this.n], g, this.edgeColor);
    }
    drawFace(g, clr) {
      if (arguments.length < 2) clr = this.faceColor;
      if (clr && this.defined()) {
        g.setColor(clr);
        const ix = [], iy = [];
        for (let i = 0; i < this.n; ++i) { ix.push(round(this.V[i].x)); iy.push(round(this.V[i].y)); }
        g.fillPolygon(ix, iy, this.n);
      }
    }
    area() {   // assumes the polygon is planar and convex
      let sum = 0.0;
      for (let i = 0; i < this.n - 2; ++i) sum += PointElement.area(this.V[0], this.V[i + 1], this.V[i + 2]);
      return sum;
    }
  }

  class Application extends PolygonElement {
    // Apply polygon P as a parallelogram on side AB in the angle CAB
    constructor(P, A, B, C) {
      super([A, B, new PointElement(), new PointElement()]);
      this.P = P; this.C = C;
      if (A.AP === B.AP && A.AP === C.AP) { this.V[2].AP = A.AP; this.V[3].AP = A.AP; }
    }
    translate(dx, dy) { this.V[2].translate(dx, dy); this.V[3].translate(dx, dy); }
    rotate(pivot, ac, as) { this.V[2].rotate(pivot, ac, as); this.V[3].rotate(pivot, ac, as); }
    update() {
      const V = this.V, C = this.C;
      let factor = this.P.area() / (2.0 * PointElement.area(V[0], V[1], C));
      factor = Math.abs(factor);
      V[3].x = V[0].x + factor * (C.x - V[0].x);
      V[3].y = V[0].y + factor * (C.y - V[0].y);
      V[3].z = V[0].z + factor * (C.z - V[0].z);
      V[2].x = V[1].x + V[3].x - V[0].x;
      V[2].y = V[1].y + V[3].y - V[0].y;
      V[2].z = V[1].z + V[3].z - V[0].z;
    }
  }

  class RegularPolygon extends PolygonElement {
    // regular n-gon (or {n/d} star polygon) on side AB in plane P
    constructor(A, B, P, n, d = 1) {
      const V = [A, B];
      for (let i = 2; i < n; ++i) V.push(PointElement.on(P));
      super(V);
      this.n = n;
      this.P = P;
      const theta = Math.PI * d * (n - 2.0) / n;
      this.cos = Math.cos(theta);
      this.sin = Math.sin(theta);
    }
    translate(dx, dy) { for (let i = 2; i < this.n; ++i) this.V[i].translate(dx, dy); }
    rotate(pivot, c, s) { for (let i = 2; i < this.n; ++i) this.V[i].rotate(pivot, c, s, this.P); }
    update() {
      for (let i = 2; i < this.n; ++i)
        this.V[i].to(this.V[i - 2]).rotate(this.V[i - 1], this.cos, this.sin, this.P);
    }
  }

  /*==================================================================+
  |  SectorElement.java and Arc.java                                  |
  +==================================================================*/

  class SectorElement extends Element {
    // A and B lie on a circle with the given centre in plane P
    constructor(Center, A, B, P) {
      super();
      this.dimension = 2;
      this.Center = Center || null; this.A = A || null; this.B = B || null; this.P = P || null;
    }
    toString() { return '[' + this.name + ': Center=' + this.Center + ' A=' + this.A + ' B=' + this.B + ']'; }
    radius() { return this.Center.distance(this.A); }
    radius2() { return this.Center.distance2(this.A); }
    update() { this.P.update(); }
    drawName(g, d) {
      if (this.nameColor && this.name != null) {
        g.setColor(this.nameColor);
        const fm = g.getFontMetrics();
        const w = fm.stringWidth(this.name), h = fm.height;
        g.drawString(this.name, ji(this.Center.x) - ji(w / 2), ji(this.Center.y) - ji(h / 2) + fm.ascent);
      }
    }
    defined() { return true; }
    arcGeometry() {
      const Cn = this.Center, A = this.A;
      const r = this.radius();
      const d = round(2 * r);
      const startAngle = -round(Math.atan2(A.y - Cn.y, A.x - Cn.x) * 180.0 / Math.PI);
      let arcAngle = -round(Cn.angle(A, this.B, this.P) * 180.0 / Math.PI);
      if (arcAngle < 0) arcAngle += 360;
      return [round(Cn.x - r), round(Cn.y - r), d, d, startAngle, arcAngle];
    }
    drawEdge(g) {
      if (this.edgeColor && this.defined()) {
        g.setColor(this.edgeColor);
        g.drawArc(...this.arcGeometry());
      }
    }
    drawFace(g) {
      if (this.faceColor && this.defined()) {
        g.setColor(this.faceColor);
        g.fillArc(...this.arcGeometry());
      }
    }
  }

  class Arc extends SectorElement {   // arc AMB of a circle
    constructor(A, M, B, P) {
      super(new PointElement(), A, B, P);
      this.M = M;
    }
    update() {
      this.P.update();
      this.Center.toCircumcenter(this.A, this.M, this.B);
    }
    translate(dx, dy) { this.Center.translate(dx, dy); }
    rotate(pivot, ac, as) { this.Center.rotate(pivot, ac, as); }
  }

  /*==================================================================+
  |  SphereElement.java                                               |
  +==================================================================*/

  class SphereElement extends Element {
    constructor(Center, A, B) {   // radius AB
      super();
      this.dimension = 2;
      this.Center = Center; this.A = A; this.B = B;
    }
    toString() { return '[' + this.name + ': Center=' + this.Center + ' A=' + this.A + ' B=' + this.B + ']'; }
    drawName(g, d) {
      if (this.nameColor && this.name != null) {
        g.setColor(this.nameColor);
        const fm = g.getFontMetrics();
        const w = fm.stringWidth(this.name), h = fm.height;
        g.drawString(this.name, ji(this.Center.x) - ji(w / 2), ji(this.Center.y) - ji(h / 2) + fm.ascent);
      }
    }
    defined() { return true; }
    drawEdge(g) {
      if (this.edgeColor && this.defined()) {
        g.setColor(this.edgeColor);
        const r = this.radius(), d = round(2 * r);
        g.drawOval(round(this.Center.x - r), round(this.Center.y - r), d, d);
      }
    }
    drawFace(g) {
      if (this.faceColor && this.defined()) {
        g.setColor(this.faceColor);
        const r = this.radius(), d = round(2 * r);
        g.fillOval(round(this.Center.x - r), round(this.Center.y - r), d, d);
      }
    }
    radius() { return this.A.distance(this.B); }
    radius2() { return this.A.distance2(this.B); }
  }

  /*==================================================================+
  |  PolyhedronElement.java, Prism.java, Pyramid.java                 |
  +==================================================================*/

  class PolyhedronElement extends Element {
    constructor() {
      super();
      this.n = 0;
      this.P = [];   // faces
    }
    toString() { return '[' + this.name + ': n=' + this.n + ']'; }
    defined() {
      for (let i = 0; i < this.n; ++i) if (!this.P[i].defined()) return false;
      return true;
    }
    drawName(g, d) {
      if (this.nameColor && this.name != null && this.defined()) {
        g.setColor(this.nameColor);
        const fm = g.getFontMetrics();
        const w = fm.stringWidth(this.name), h = fm.height;
        let x = 0, y = 0, ct = 0;
        for (let j = 0; j < this.n; ++j)
          for (let i = 0; i < this.P[j].n; ++i) { x += this.P[j].V[i].x; y += this.P[j].V[i].y; ++ct; }
        x /= ct; y /= ct;
        g.drawString(this.name, ji(x) - ji(w / 2), ji(y) - ji(h / 2) + fm.ascent);
      }
    }
    drawVertex(g) {
      // (the Java original indexed P[n] here, which threw an exception)
      if (this.vertexColor && this.defined())
        for (let j = 0; j < this.n; ++j)
          for (let i = 0; i < this.P[j].n; ++i) this.P[j].V[i].drawVertex(g, this.vertexColor);
    }
    drawEdge(g) {
      if (this.edgeColor && this.defined())
        for (let j = 0; j < this.n; ++j) {
          const F = this.P[j];
          for (let i = 0; i < F.n; ++i) LineElement.drawSegment(F.V[i], F.V[(i + 1) % F.n], g, this.edgeColor);
        }
    }
    drawFace(g) {
      if (this.faceColor && this.defined())
        for (let j = 0; j < this.n; ++j) this.P[j].drawFace(g, this.faceColor);
    }
  }

  class Prism extends PolyhedronElement {   // base polygon, sides parallel to CD
    constructor(Base, C, D) {
      super();
      this.dimension = 2;
      this.C = C; this.D = D;
      const bn = Base.n;
      this.n = 2 + bn;
      this.P = [Base];
      const top = PolygonElement.ofSize(bn);   // the top
      for (let j = 0; j < bn; ++j) top.V[j] = new PointElement().to(Base.V[j]).plus(D).minus(C);
      this.P.push(top);
      for (let i = 2; i < this.n; ++i)          // the sides
        this.P.push(new PolygonElement([Base.V[i - 2], Base.V[(i - 1) % bn], top.V[(i - 1) % bn], top.V[i - 2]]));
    }
    translate(dx, dy) { for (const v of this.P[1].V) v.translate(dx, dy); }
    rotate(pivot, c, s) { for (const v of this.P[1].V) v.rotate(pivot, c, s); }
    update() {
      for (let j = 0; j < this.P[1].n; ++j)
        this.P[1].V[j].to(this.P[0].V[j]).plus(this.D).minus(this.C);
    }
  }

  class Pyramid extends PolyhedronElement {
    constructor(Base, Apex) {
      super();
      this.dimension = 2;
      this.n = 1 + Base.n;
      this.P = [Base];
      for (let i = 1; i < this.n; ++i)
        this.P.push(new PolygonElement([Apex, Base.V[i - 1], Base.V[i % Base.n]]));
    }
  }

  /*==================================================================+
  |  Slate.java                                                       |
  +==================================================================*/

  const ELEMENT_CLASS_NAMES = ['point', 'line', 'circle', 'polygon', 'sector', 'plane', 'sphere', 'polyhedron'];

  const CONSTRUCTION_NAMES = [
    ['free', 'midpoint', 'intersection', 'first', 'last', 'center',
     'lineSlider', 'circleSlider', 'circumcenter', 'vertex', 'foot', 'cutoff',
     'extend', 'parallelogram', 'similar', 'perpendicular', 'proportion', 'invert',
     'meanProportional', 'planeSlider', 'sphereSlider', 'angleBisector', 'angleDivider', 'fixed',
     'lineSegmentSlider', 'harmonic'],
    ['connect', 'angleBisector', 'angleDivider', 'foot', 'chord', 'bichord',
     'perpendicular', 'cutoff', 'extend', 'parallel', 'similar', 'proportion', 'meanProportional'],
    ['radius', 'circumcircle', 'invert', 'intersection'],
    ['square', 'triangle', 'quadrilateral', 'pentagon', 'hexagon', 'equilateralTriangle',
     'parallelogram', 'regularPolygon', 'starPolygon', 'similar', 'application', 'octagon', 'face'],
    ['sector', 'arc'],
    ['3points', 'perpendicular', 'parallel', 'ambient'],
    ['radius'],
    ['tetrahedron', 'parallelepiped', 'prism', 'pyramid']
  ];

  // Data signatures: I = integer, P = point (a line counts as two points),
  // or the name of another element class.
  const I = 'Integer', P = 'PointElement', PL = 'PlaneElement', CI = 'CircleElement',
        SP = 'SphereElement', PG = 'PolygonElement', PH = 'PolyhedronElement';

  const CONSTRUCTION_DATA = [
    [ // point
      [[I, I]],                                              // free
      [[P, P]],                                              // midpoint
      [[P, P, P, P], [P, P, P, P, PL], [PL, P, P]],          // intersection
      [[P, P]],                                              // first
      [[P, P]],                                              // last
      [[CI], [SP]],                                          // center
      [[P, P, I, I], [P, P, I, I, I]],                       // lineSlider
      [[CI, I, I], [CI, I, I, I]],                           // circleSlider
      [[P, P, P], [P, P, P, PL]],                            // circumcenter
      [[PG, I]],                                             // vertex
      [[P, P, P], [P, PL]],                                  // foot
      [[P, P, P, P]],                                        // cutoff
      [[P, P, P, P]],                                        // extend
      [[P, P, P]],                                           // parallelogram
      [[P, P, P, P, P], [P, P, PL, P, P, P, PL]],            // similar
      [[P, P], [P, P, PL], [P, P, P, P], [P, P, PL, P, P], [P, PL, P, P]],  // perpendicular (Java listed P,P,PL,P,PL here, which its code could not use)
      [[P, P, P, P, P, P, P, P]],                            // proportion
      [[P, CI]],                                             // invert
      [[P, P, P, P, P, P]],                                  // meanProportional
      [[PL, I, I, I]],                                       // planeSlider
      [[SP, I, I, I]],                                       // sphereSlider
      [[P, P, P], [P, P, P, PL]],                            // angleBisector
      [[P, P, P, I], [P, P, P, PL, I]],                      // angleDivider
      [[I, I], [I, I, I]],                                   // fixed
      [[P, P, I, I], [P, P, I, I, I]],                       // lineSegmentSlider
      [[P, P, P]]                                            // harmonic
    ],
    [ // line
      [[P, P]],                                              // connect
      [[P, P, P], [P, P, P, PL]],                            // angleBisector
      [[P, P, P, I], [P, P, P, PL, I]],                      // angleDivider
      [[P, P, P], [P, PL]],                                  // foot
      [[P, P, CI]],                                          // chord
      [[CI, CI]],                                            // bichord
      [[P, P], [P, P, PL], [P, P, P, P], [P, P, PL, P, P], [P, PL, P, P]],  // perpendicular (Java listed P,P,PL,P,PL here, which its code could not use)
      [[P, P, P, P]],                                        // cutoff
      [[P, P, P, P]],                                        // extend
      [[P, P, P]],                                           // parallel
      [[P, P, P, P, P], [P, P, PL, P, P, P, PL]],            // similar
      [[P, P, P, P, P, P, P, P]],                            // proportion
      [[P, P, P, P, P, P]]                                   // meanProportional
    ],
    [ // circle
      [[P, P], [P, P, P], [P, P, PL], [P, P, P, PL]],        // radius
      [[P, P, P], [P, P, P, PL]],                            // circumcircle
      [[CI, CI]],                                            // invert
      [[SP, SP]]                                             // intersection
    ],
    [ // polygon
      [[P, P], [P, P, PL]],                                  // square
      [[P, P, P]],                                           // triangle
      [[P, P, P, P]],                                        // quadrilateral
      [[P, P, P, P, P]],                                     // pentagon
      [[P, P, P, P, P, P]],                                  // hexagon
      [[P, P], [P, P, PL]],                                  // equilateralTriangle
      [[P, P, P]],                                           // parallelogram
      [[P, P, I], [P, P, PL, I]],                            // regularPolygon
      [[P, P, I, I], [P, P, PL, I, I]],                      // starPolygon
      [[P, P, P, P, P], [P, P, PL, P, P, P, PL]],            // similar
      [[PG, P, P, P]],                                       // application
      [[P, P, P, P, P, P, P, P]],                            // octagon
      [[PH, I]]                                              // face
    ],
    [ // sector
      [[P, P, P], [P, P, P, PL]],                            // sector
      [[P, P, P], [P, P, P, PL]]                             // arc
    ],
    [ // plane
      [[P, P, P]],                                           // 3points
      [[P, P]],                                              // perpendicular
      [[PL, P]],                                             // parallel
      [[P], [CI]]                                            // ambient
    ],
    [ // sphere
      [[P, P], [P, P, P]]                                    // radius
    ],
    [ // polyhedron
      [[P, P, P, P]],                                        // tetrahedron
      [[P, P, P, P]],                                        // parallelepiped
      [[PG, P, P]],                                          // prism
      [[PG, P]]                                              // pyramid
    ]
  ];

  const CLASS_OF = {
    PointElement, LineElement, PlaneElement, CircleElement,
    SphereElement, PolygonElement, PolyhedronElement
  };
  function inClass(e, className) {
    const cls = CLASS_OF[className];
    return !!cls && e instanceof cls;
  }

  class Slate {
    constructor(n) {
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'geometry-slate';
      this.canvas.tabIndex = 0;
      this.canvas.style.display = 'block';
      this.canvas.style.touchAction = 'none';
      this.canvas.style.outline = 'none';
      this.ctx = this.canvas.getContext('2d');
      this.width = 0; this.height = 0;
      this.background = new JColor(255, 255, 255);
      this.font = { css: 'italic 18px serif', size: 18 };
      this.element = [];
      this.preexists = [];
      this.picki = -1;
      this.pick = null;
      this.repaintPending = false;

      // set up the screen plane
      const o = new FixedPoint(0.0, 0.0, 0.0); o.name = 'screenorigin';
      const x = new FixedPoint(1.0, 0.0, 0.0); x.name = 'screenx';
      const y = new FixedPoint(0.0, 1.0, 0.0); y.name = 'screeny';
      this.screen = new PlaneElement(o, x, y);
      this.screen.name = 'screen';
      this.screen.isScreen = true;
      this.element.push(o, x, y, this.screen);
      this.eCount = 4;

      this.installMouse();
    }

    setFont(font) { this.font = font; this.repaint(); }
    setBackground(c) { this.background = c; this.repaint(); }

    resize(w, h) {
      w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
      const dpr = global.devicePixelRatio || 1;
      this.width = w; this.height = h;
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.dpr = dpr;
      this.paint();
    }
    size() { return { width: this.width, height: this.height }; }

    lookupElement(name) {
      for (let i = 0; i < this.eCount; ++i)
        if (name === this.element[i].name) return this.element[i];
      return null;
    }

    selectDataChoice(data, datachoices, p, e, n, message) {
      // Match the data against the possible signatures, ignoring the order
      // between integers, points and other elements.
      for (const next of tokenize(data, ',')) {
        const v = parseJavaInt(next, 10);
        if (v !== null) { n.push(v); continue; }
        const elt = this.lookupElement(next);
        if (elt == null) { message.push('Data element ' + next + ' not found. '); return -1; }
        if (elt instanceof PointElement) p.push(elt);
        else if (elt instanceof LineElement) { p.push(elt.A); p.push(elt.B); }   // split into two points
        else e.push(elt);
      }
      const pcount = p.length, ecount = e.length, ncount = n.length;
      let i;
      for (i = 0; i < datachoices.length; ++i) {
        const ch = datachoices[i];
        if (ch.length !== pcount + ncount + ecount) continue;
        let ps = 0, es = 0, ns = 0, j;
        for (j = 0; j < ch.length; ++j) {
          if (ch[j] === I) { if (ns >= ncount) break; ns++; }
          else if (ch[j] === P) { if (ps >= pcount) break; ps++; }
          else {
            if (es >= ecount) break;
            if (!inClass(e[es], ch[j])) break;
            es++;
          }
        }
        if (j === ch.length) break;
      }
      if (i === datachoices.length) {
        message.push('Data does not fit construction method. ');
        return -1;
      }
      return i;
    }

    createElement(c, m, choice, P, E, N) {
      const el = this.element, screen = this.screen;
      const add = (x) => { el[this.eCount] = x; };
      const pre = (x) => { el[this.eCount] = x; this.preexists[this.eCount] = true; };
      // add an auxiliary element, then a line from `from` to it
      const withLine = (aux, from) => { el[this.eCount] = aux; el[++this.eCount] = new LineElement(from, aux); };
      const perp = () => {
        switch (choice) {
          case 0: return new Perpendicular(P[0], P[1], screen, P[0], P[1]);
          case 1: return new Perpendicular(P[0], P[1], E[0], P[0], P[1]);
          case 2: return new Perpendicular(P[0], P[1], screen, P[2], P[3]);
          case 3: return new Perpendicular(P[0], P[1], E[0], P[2], P[3]);
          default: return new PlanePerpendicular(P[0], E[0], P[1], P[2]);
        }
      };
      while (N.length < 3) N.push(0);

      switch (c) {
        case 0:   // points
          switch (m) {
            case 0: add(new PlaneSlider(screen, N[0], N[1], 0.0)); return;            // free
            case 1: add(new Midpoint(P[0], P[1])); return;
            case 2:
              if (choice === 0) add(new Intersection(P[0], P[1], P[2], P[3], screen));
              else if (choice === 1) add(new Intersection(P[0], P[1], P[2], P[3], E[0]));
              else add(new IntersectionPL(E[0], P[0], P[1]));
              return;
            case 3: pre(P[0]); return;                                                // first
            case 4: pre(P[1]); return;                                                // last
            case 5: pre(E[0].Center); return;                                         // center
            case 6: add(new LineSlider(P[0], P[1], N[0], N[1], choice === 0 ? 0 : N[2], false)); return;
            case 7: add(new CircleSlider(E[0], N[0], N[1], choice === 0 ? 0 : N[2])); return;
            case 8: {                                                                  // circumcenter
              const circ = new Circumcircle(P[0], P[1], P[2], choice === 0 ? screen : E[0]);
              el[this.eCount++] = circ;
              pre(circ.Center);
              return;
            }
            case 9: pre(E[0].V[N[0] - 1]); return;                                    // vertex
            case 10: add(choice === 0 ? new Foot(P[0], P[1], P[2]) : new PlaneFoot(P[0], E[0])); return;
            case 11: add(new Layoff(P[0], P[0], P[1], P[2], P[3])); return;           // cutoff
            case 12: add(new Layoff(P[1], P[0], P[1], P[2], P[3])); return;           // extend
            case 13: add(new Layoff(P[0], P[1], P[2], P[1], P[2])); return;           // parallelogram
            case 14:
              if (choice === 0) E[0] = E[1] = screen;
              add(new Similar(P[0], P[1], E[0], P[2], P[3], P[4], E[1]));
              return;
            case 15: {                                                                 // perpendicular
              const line = perp();
              el[this.eCount] = line;
              el[this.eCount + 1] = line.B;
              this.preexists[++this.eCount] = true;
              return;
            }
            case 16: add(new Proportion(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7])); return;
            case 17: add(new InvertPoint(P[0], E[0])); return;
            case 18: add(new MeanProportional(P[0], P[1], P[2], P[3], P[4], P[5])); return;
            case 19: add(new PlaneSlider(E[0], N[0], N[1], N[2])); return;
            case 20: add(new SphereSlider(E[0], N[0], N[1], N[2])); return;
            case 21: add(new AngleDivider(P[0], P[1], P[2], choice === 0 ? screen : E[0], 2)); return;
            case 22: add(new AngleDivider(P[0], P[1], P[2], choice === 0 ? screen : E[0], N[0])); return;
            case 23: add(new FixedPoint(N[0], N[1], choice === 0 ? 0 : N[2])); return;
            case 24: add(new LineSlider(P[0], P[1], N[0], N[1], choice === 0 ? 0 : N[2], true)); return;
            case 25: add(new Harmonic(P[0], P[1], P[2])); return;
          }
          return;

        case 1:   // lines
          switch (m) {
            case 0: add(new LineElement(P[0], P[1])); return;                        // connect
            case 1: withLine(new AngleDivider(P[0], P[1], P[2], choice === 0 ? screen : E[0], 2), P[1]); return;
            case 2: withLine(new AngleDivider(P[0], P[1], P[2], choice === 0 ? screen : E[0], N[0]), P[1]); return;
            case 3: withLine(choice === 0 ? new Foot(P[0], P[1], P[2]) : new PlaneFoot(P[0], E[0]), P[0]); return;
            case 4: add(new Chord(P[0], P[1], E[0])); return;
            case 5: add(new Bichord(E[0], E[1])); return;
            case 6: add(perp()); return;
            case 7: withLine(new Layoff(P[0], P[0], P[1], P[2], P[3]), P[0]); return;     // cutoff
            case 8: withLine(new Layoff(P[1], P[0], P[1], P[2], P[3]), P[1]); return;     // extend
            case 9: withLine(new Layoff(P[0], P[1], P[2], P[1], P[2]), P[0]); return;     // parallel
            case 10: {                                                                     // similar
              if (choice === 0) E[0] = E[1] = screen;
              const s = new Similar(P[0], P[1], E[0], P[2], P[3], P[4], E[1]);
              el[this.eCount] = s;
              el[this.eCount + 1] = new LineElement(P[0], s);
              this.preexists[++this.eCount] = true;
              return;
            }
            case 11: withLine(new Proportion(P[0], P[1], P[2], P[3], P[4], P[5], P[6], P[7]), P[6]); return;
            case 12: withLine(new MeanProportional(P[0], P[1], P[2], P[3], P[4], P[5]), P[4]); return;
          }
          return;

        case 2:   // circles
          switch (m) {
            case 0:
              switch (choice) {
                case 0: add(new CircleElement(P[0], P[0], P[1], screen)); return;
                case 1: add(new CircleElement(P[0], P[1], P[2], screen)); return;
                case 2: add(new CircleElement(P[0], P[0], P[1], E[0])); return;
                case 3: add(new CircleElement(P[0], P[1], P[2], E[0])); return;
              }
              return;
            case 1: add(new Circumcircle(P[0], P[1], P[2], choice === 0 ? screen : E[0])); return;
            case 2: add(new InvertCircle(E[0], E[1])); return;
            case 3: add(new IntersectionSS(E[0], E[1])); return;
          }
          return;

        case 3:   // polygons
          switch (m) {
            case 0: add(new RegularPolygon(P[0], P[1], choice === 0 ? screen : E[0], 4)); return;  // square
            case 1: add(new PolygonElement([P[0], P[1], P[2]])); return;
            case 2: add(new PolygonElement([P[0], P[1], P[2], P[3]])); return;
            case 3: add(new PolygonElement([P[0], P[1], P[2], P[3], P[4]])); return;
            case 4: add(new PolygonElement([P[0], P[1], P[2], P[3], P[4], P[5]])); return;
            case 5: add(new RegularPolygon(P[0], P[1], choice === 0 ? screen : E[0], 3)); return;  // equilateral
            case 6: {                                                                               // parallelogram
              const fourth = new Layoff(P[0], P[1], P[2], P[1], P[2]);
              el[this.eCount] = fourth;
              el[++this.eCount] = new PolygonElement([P[0], P[1], P[2], fourth]);
              return;
            }
            case 7: add(new RegularPolygon(P[0], P[1], choice === 0 ? screen : E[0], N[0])); return;
            case 8: add(new RegularPolygon(P[0], P[1], choice === 0 ? screen : E[0], N[0], N[1])); return;
            case 9: {                                                                               // similar
              if (choice === 0) E[0] = E[1] = screen;
              const s = new Similar(P[0], P[1], E[0], P[2], P[3], P[4], E[1]);
              el[this.eCount] = s;
              el[this.eCount + 1] = new PolygonElement([P[0], P[1], s]);
              this.preexists[++this.eCount] = true;
              return;
            }
            case 10: add(new Application(E[0], P[0], P[1], P[2])); return;
            case 11: add(new PolygonElement(P.slice(0, 8))); return;                                 // octagon
            case 12: pre(E[0].P[N[0] - 1]); return;                                                  // face
          }
          return;

        case 4:   // sectors
          if (m === 0) add(new SectorElement(P[0], P[1], P[2], choice === 0 ? screen : E[0]));
          else add(new Arc(P[0], P[1], P[2], choice === 0 ? screen : E[0]));
          return;

        case 5:   // planes
          switch (m) {
            case 0: add(new PlaneElement(P[0], P[1], P[2])); return;
            case 1: add(new PerpendicularPL(P[0], P[1])); return;
            case 2: add(new ParallelP(E[0], P[0])); return;
            case 3: pre(choice === 0 ? P[0].AP : E[0].AP); return;                    // ambient
          }
          return;

        case 6:   // spheres
          add(choice === 0 ? new SphereElement(P[0], P[0], P[1]) : new SphereElement(P[0], P[1], P[2]));
          return;

        case 7:   // polyhedra
          switch (m) {
            case 0: {                                                                  // tetrahedron
              const Pol = new PolygonElement([P[0], P[1], P[2]]);
              el[this.eCount++] = Pol;
              add(new Pyramid(Pol, P[3]));
              return;
            }
            case 1: {                                                                  // parallelepiped
              const fourth = new Layoff(P[1], P[0], P[2], P[0], P[2]);
              el[this.eCount++] = fourth;
              const Pol = new PolygonElement([P[1], P[0], P[2], fourth]);
              el[this.eCount++] = Pol;
              add(new Prism(Pol, P[0], P[3]));
              return;
            }
            case 2: add(new Prism(E[0], P[0], P[1])); return;
            case 3: add(new Pyramid(E[0], P[0])); return;
          }
          return;
      }
    }

    constructElement(name, elementClass, constructionMethod, data, message) {
      if (this.lookupElement(name) != null) {
        message.push('An element with the name ' + name + ' has already been created.');
        return null;
      }
      const c = ELEMENT_CLASS_NAMES.indexOf(elementClass);
      if (c === -1) {
        message.push('Element class ' + elementClass + ' is not known.');
        return null;
      }
      const m = CONSTRUCTION_NAMES[c].indexOf(constructionMethod);
      if (m === -1) {
        message.push('ConstructionMethod ' + constructionMethod + ' is not known for element class ' + elementClass + '.');
        return null;
      }
      const P = [], E = [], N = [];
      const choice = this.selectDataChoice(data, CONSTRUCTION_DATA[c][m], P, E, N, message);
      if (choice === -1) {
        message.push('Construction method ' + constructionMethod + ' for element class ' + elementClass +
                     ' with data ' + data + ' requires different data.');
        return null;
      }
      const start = this.eCount;
      let failure = null;
      try {
        this.createElement(c, m, choice, P, E, N);
      } catch (err) {
        failure = err;
      }
      const e = this.element[this.eCount];
      if (failure || !e) {
        // (in Java this ended the applet with an exception)
        message.push('Construction ' + constructionMethod + ' with data ' + data + ' could not be built' +
                     (failure ? ': ' + failure.message : ' (it refers to something that does not exist).'));
        this.eCount = start;
        this.element.length = start;
        this.preexists.length = start;
        return null;
      }
      e.name = name;
      this.eCount++;
      return e;
    }

    setPivot(param) {
      const t = tokenize(param, ',');
      const e = this.lookupElement(t[0]);
      if (e == null || !(e instanceof PointElement)) return;
      if (t.length < 2) {
        e.AP = this.screen;
        this.screen.pivot = e;
        return;
      }
      const p = this.lookupElement(t[1]);
      if (p == null || !(p instanceof PlaneElement)) return;
      p.pivot = e;
    }

    reset() {
      for (let i = 0; i < this.eCount; ++i) this.element[i].reset();
    }

    updateCoordinates(i) {   // update coordinates starting with element[i+1]
      for (++i; i < this.eCount; ++i) {
        const e = this.element[i];
        try {
          if (!e.defined()) e.reset();
          e.update();
        } catch (err) {
          this.report(e, err);
        }
      }
    }

    // A broken element is reported once and otherwise skipped
    report(e, err) {
      if (e.reported) return;
      e.reported = true;
      console.warn('Geometry: element ' + (e.name || '(unnamed)') + ' failed:', err);
    }

    translateCoordinates(dx, dy) {
      for (let i = 0; i < this.eCount; ++i)
        if (!this.preexists[i]) this.element[i].translate(dx, dy);
    }

    rotateCoordinates(c, d) {
      // rotate space according to how pick goes around the pivot in its plane
      const pick = this.pick, piv = pick.AP.pivot;
      const oldP = PointElement.difference(pick, piv);
      const newx = c - piv.x;
      const newy = d - piv.y;
      const S = pick.AP.S, T = pick.AP.T;
      const olds = PointElement.dot(oldP, S);
      const oldt = PointElement.dot(oldP, T);
      let den = S.x * T.y - S.y * T.x;
      const news = (newx * T.y - newy * T.x) / den;
      const newt = (newy * S.x - newx * S.y) / den;
      den = olds * olds + oldt * oldt;
      const ac = (news * olds + newt * oldt) / den;
      const as = (newt * olds - news * oldt) / den;
      for (let i = 0; i < this.eCount; ++i)
        if (!this.preexists[i]) this.element[i].rotate(piv, ac, as);
    }

    drawElements(g) {
      const d = this.size();
      g.setColor(this.background);
      g.fillRect(0, 0, d.width, d.height);
      const el = this.element, n = this.eCount;
      const pass = (fn) => {
        for (let i = 0; i < n; ++i) {
          try { fn(el[i]); } catch (err) { this.report(el[i], err); }
        }
      };
      pass((e) => e.drawFace(g));
      pass((e) => e.drawEdge(g));
      pass((e) => e.drawVertex(g));
      pass((e) => e.drawName(g, d));
    }

    paint() {
      this.repaintPending = false;
      if (!this.width) return;
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.lineWidth = 1;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      const g = new Graphics(ctx, this.font);
      this.drawElements(g);
    }

    repaint() {
      if (this.repaintPending) return;
      this.repaintPending = true;
      global.requestAnimationFrame(() => this.paint());
    }

    movePick(c, d, pickRadius2) {
      if (this.pick == null) {   // select a nearby visible point
        this.picki = -1;
        let best = Infinity;
        for (let i = 0; i < this.eCount; ++i) {
          const e = this.element[i];
          if (e instanceof PointElement && e.vertexColor) {
            const dist2 = (e.x - c) * (e.x - c) + (e.y - d) * (e.y - d);
            if (dist2 < pickRadius2 && dist2 < best) { this.picki = i; best = dist2; }
          }
        }
      }
      if (this.picki === -1) return;
      const pick = this.pick = this.element[this.picki];
      // keep (c,d) on the canvas so the pick doesn't get lost
      const w = this.width, h = this.height;
      if (c < 0) c = 0; else if (c > w) c = w;
      if (d < 0) d = 0; else if (d > h) d = h;
      if (Math.abs(c - pick.x) + Math.abs(d - pick.y) < 1.0) return;   // no motion
      if (pick.dragable) {
        if (pick.drag(c, d)) this.updateCoordinates(this.picki);
        else return;
      } else if (pick.AP != null && pick.AP.pivot != null && pick.AP.pivot !== pick) {
        this.rotateCoordinates(c, d);
      } else {
        this.translateCoordinates(c - pick.x, d - pick.y);
      }
      this.repaint();
    }

    keyDown(key) {
      if (key === 'r' || key === 'R' || key === ' ') {
        this.reset();
        this.repaint();
        return true;
      }
      return false;
    }

    installMouse() {
      const cv = this.canvas;
      let active = null;   // pointerId of the current drag
      const pos = (ev) => {
        const r = cv.getBoundingClientRect();
        const sx = r.width ? this.width / r.width : 1, sy = r.height ? this.height / r.height : 1;
        return [Math.round((ev.clientX - r.left) * sx), Math.round((ev.clientY - r.top) * sy)];
      };
      // 10 pixels as in the applet; a larger target for fingers
      const radius2 = (ev) => (ev.pointerType === 'touch' ? 400 : 100);
      cv.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        cv.focus({ preventScroll: true });
        active = ev.pointerId;
        try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        const [c, d] = pos(ev);
        this.pick = null;
        this.movePick(c, d, radius2(ev));
        ev.preventDefault();
      });
      cv.addEventListener('pointermove', (ev) => {
        if (active !== ev.pointerId) return;
        const [c, d] = pos(ev);
        this.movePick(c, d, radius2(ev));
      });
      const up = (ev) => {
        if (active !== ev.pointerId) return;
        active = null;
        if (this.pick == null) return;
        const [c, d] = pos(ev);
        this.movePick(c, d, radius2(ev));
        this.pick = null;
      };
      cv.addEventListener('pointerup', up);
      cv.addEventListener('pointercancel', (ev) => { if (active === ev.pointerId) { active = null; this.pick = null; } });
    }
  }

  /*==================================================================+
  |  Geometry.java (the applet) and ClientFrame.java                  |
  +==================================================================*/

  const COLOR_NAMES = Object.keys(JAVA_COLORS);
  const ALIGN_NAMES = ['central', 'left', 'right', 'above', 'below'];
  const ALIGN_CONST = [CENTRAL, LEFT, RIGHT, ABOVE, BELOW];

  // Java logical font names to CSS families
  function cssFontFamily(name) {
    const map = {
      timesroman: '"Times New Roman", Times, serif', serif: 'serif',
      helvetica: 'Helvetica, Arial, sans-serif', sansserif: 'sans-serif', dialog: 'sans-serif',
      courier: '"Courier New", Courier, monospace', monospaced: 'monospace', dialoginput: 'monospace'
    };
    const k = name.toLowerCase().replace(/[\s_-]/g, '');
    return map[k] || ('"' + name.replace(/"/g, '') + '", serif');
  }

  const instances = [];
  const byName = Object.create(null);

  class GeometryApplet {
    constructor(host, params, width, height, name) {
      this.host = host;
      this.params = new Map();
      for (const [k, v] of Object.entries(params || {})) this.params.set(k.toLowerCase(), String(v));
      this.baseSize = { width, height };
      this.appletName = name || null;
      this.floating = false;
      this.floater = null;
      this.message = [];
      instances.push(this);
      if (name) byName[name] = this;
    }

    static getAppletInfo() {
      return 'Geometry. Copyright 1996-98, David Joyce, Clark University. Version 2.2 (JavaScript port)';
    }
    static getParameterInfo() {
      return [
        ['background', 'Color', 'background color'],
        ['e[i]', 'element', 'element information'],
        ['pivot', 'String', 'name of pivot point, if any'],
        ['debug', 'boolean', 'output debugging info'],
        ['init', 'int', 'initial stage'],
        ['title', 'String', 'title'],
        ['font', 'String', 'font name'],
        ['fontsize', 'int', 'font size'],
        ['align', 'String', 'label alignment']
      ];
    }

    getParameter(name) {
      const v = this.params.get(name.toLowerCase());
      return v === undefined ? null : v;
    }

    randomColor() {
      return HSBtoRGB(Math.random(), Math.random(), 1.0);
    }

    parseColor(str) {
      if (str == null || str === 'none' || str === '0') return null;
      if (str === 'random') return this.randomColor();
      if (str === 'background') return this.background;
      if (str === 'brighter') return this.background.brighter();
      if (str === 'darker') return this.background.darker();
      if (COLOR_NAMES.includes(str)) return JAVA_COLORS[str];
      const hex = parseJavaInt(str, 16);
      if (hex !== null) return JColor.fromRGB(hex);
      const t = tokenize(str, ',');
      if (t.length < 3) return null;
      const h = parseJavaInt(t[0], 10), s = parseJavaInt(t[1], 10), b = parseJavaInt(t[2], 10);
      if (h === null || s === null || b === null) return null;
      return HSBtoRGB(h / 360.0, s / 100.0, b / 100.0);
    }

    parseAlign(param) {
      if (param == null) return CENTRAL;
      const i = ALIGN_NAMES.indexOf(param.toLowerCase());
      return i < 0 ? CENTRAL : ALIGN_CONST[i];
    }

    parseElement(param, message) {
      const t = tokenize(param, ';');
      if (t.length === 0) { message.push('Parameter is empty.'); return null; }
      if (t.length < 2) { message.push('Parameter ' + param + ' missing an element class.'); return null; }
      if (t.length < 3) { message.push('Parameter ' + param + ' missing a construction.'); return null; }
      if (t.length < 4) { message.push('Parameter ' + param + ' missing construction data.'); return null; }
      const e = this.slate.constructElement(t[0], t[1], t[2], t[3], message);
      if (e == null) return null;
      if (t.length > 4) e.nameColor = this.parseColor(t[4]);
      else if (e instanceof PointElement) e.nameColor = JAVA_COLORS.black;
      e.align = this.defaultAlign;
      if (t.length > 5) e.vertexColor = this.parseColor(t[5]);
      else if (e.dimension === 0)
        e.vertexColor = e.dragable ? (e.constructor === PlaneSlider ? JAVA_COLORS.red : SLIDER_ORANGE)
                                   : JAVA_COLORS.black;
      if (t.length > 6) e.edgeColor = this.parseColor(t[6]);
      else if (e.dimension > 0) e.edgeColor = JAVA_COLORS.black;
      if (t.length > 7) e.faceColor = this.parseColor(t[7]);
      else if (e.dimension === 2) e.faceColor = this.background.brighter();
      return e;
    }

    init() {
      let param = this.getParameter('debug');
      this.debug = param != null && /^(yes|true)$/i.test(param);
      param = this.getParameter('init');
      const initVal = param == null ? null : parseJavaInt(param.trim(), 10);
      this.stage = initVal === null ? Infinity : initVal;

      const slate = this.slate = new Slate(100);
      this.title = this.getParameter('title') || 'Geometry';
      const fontName = this.getParameter('font') || 'TimesRoman';
      param = this.getParameter('fontsize');
      let fontsize = param == null ? 18 : parseJavaInt(param.trim(), 10);
      if (fontsize === null) fontsize = 18;
      slate.setFont({ css: 'italic ' + fontsize + 'px ' + cssFontFamily(fontName), size: fontsize });
      param = this.getParameter('align');
      this.defaultAlign = this.parseAlign(param);
      if (this.debug) console.log('param=' + param + ' defaultAlign=' + this.defaultAlign);

      param = this.getParameter('background');
      this.background = param != null ? this.parseColor(param) : null;
      if (this.background == null) this.background = GeometryApplet.defaultBackground;
      slate.setBackground(this.background);

      this.host.style.background = this.background.css;
      this.host.appendChild(slate.canvas);
      slate.resize(this.baseSize.width, this.baseSize.height);

      let parCount = 0;
      while (parCount !== -1 && parCount < this.stage) {
        param = this.getParameter('e[' + (parCount + 1) + ']');
        if (this.debug) console.log('Parsing parameter e[' + (parCount + 1) + ']=' + param);
        if (param == null) parCount = -1;
        else {
          const message = [];
          const e = this.parseElement(param, message);
          if (e == null) {
            console.warn('Geometry: parameter e[' + (parCount + 1) + ']=' + param + ' not parsed. ' + message.join(''));
            parCount = -1;
          } else ++parCount;
        }
      }
      param = this.getParameter('pivot');
      if (param != null) slate.setPivot(param);

      slate.updateCoordinates(0);
      slate.repaint();
      this.installKeys();
    }

    // Keys typed while the pointer is over the figure (or it has focus)
    handleKey(key) {
      if (this.slate.keyDown(key)) return true;
      return this.keyDown(key);
    }

    keyDown(key) {
      if (key === 'u' || key === 'U' || (key === 'Enter' && !this.floating)) {
        if (!this.floating) this.lift();
        return true;
      }
      if (key === 'd' || key === 'D' || key === 'Enter' || key === 'Escape') {
        if (this.floating) this.drop();
        return key !== 'Escape' || this.floating;
      }
      return false;
    }

    // ClientFrame: lift the slate off the page into a floating, resizable window
    lift() {
      this.floating = true;
      const bg = '#c0c0c0';
      const f = document.createElement('div');
      f.className = 'geometry-floater';
      f.setAttribute('role', 'dialog');
      f.setAttribute('aria-label', this.title);
      const w = this.baseSize.width, h = this.baseSize.height;
      Object.assign(f.style, {
        position: 'fixed', zIndex: 2147483000, display: 'flex', flexDirection: 'column',
        left: Math.max(8, (global.innerWidth - w) / 2) + 'px',
        top: Math.max(8, (global.innerHeight - h - 80) / 2) + 'px',
        width: w + 'px', height: (h + 80) + 'px', minWidth: '160px', minHeight: '140px',
        background: bg, border: '1px solid #555', boxShadow: '0 8px 30px rgba(0,0,0,.45)',
        resize: 'both', overflow: 'hidden', font: '13px system-ui, sans-serif', color: '#000'
      });
      const bar = document.createElement('div');
      bar.textContent = this.title;
      Object.assign(bar.style, {
        padding: '4px 8px', background: '#30307a', color: '#fff', cursor: 'move',
        userSelect: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: '0 0 auto'
      });
      const body = document.createElement('div');
      Object.assign(body.style, { flex: '1 1 auto', position: 'relative', overflow: 'hidden', background: this.background.css });
      const south = document.createElement('div');
      Object.assign(south.style, { flex: '0 0 auto', display: 'flex', justifyContent: 'center', gap: '6px', padding: '6px' });
      const resetButton = document.createElement('button');
      resetButton.type = 'button'; resetButton.textContent = 'Reset';
      const closeButton = document.createElement('button');
      closeButton.type = 'button'; closeButton.textContent = 'Close';
      south.append(resetButton, closeButton);
      f.append(bar, body, south);

      resetButton.addEventListener('click', () => { this.slate.reset(); this.slate.repaint(); });
      closeButton.addEventListener('click', () => { if (this.floating) this.drop(); });

      // move the window by its title bar
      bar.addEventListener('pointerdown', (ev) => {
        const sx = ev.clientX - f.offsetLeft, sy = ev.clientY - f.offsetTop;
        bar.setPointerCapture(ev.pointerId);
        const mv = (e) => { f.style.left = (e.clientX - sx) + 'px'; f.style.top = (e.clientY - sy) + 'px'; };
        const upf = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', upf); };
        bar.addEventListener('pointermove', mv);
        bar.addEventListener('pointerup', upf);
      });

      // the page keeps an empty box where the figure was
      const ph = this.placeholder = document.createElement('div');
      Object.assign(ph.style, {
        width: w + 'px', height: h + 'px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        font: '12px system-ui, sans-serif', color: 'rgba(128,128,128,.9)', textAlign: 'center'
      });
      ph.textContent = 'Press d to return the figure here';
      this.slate.canvas.remove();
      this.host.appendChild(ph);
      body.appendChild(this.slate.canvas);
      document.body.appendChild(f);
      this.trackHover(f);

      this.resizeObserver = new ResizeObserver(() => {
        this.slate.resize(body.clientWidth, body.clientHeight);
      });
      this.resizeObserver.observe(body);
      this.floater = f;
      this.slate.canvas.focus({ preventScroll: true });
    }

    drop() {
      this.floating = false;
      if (this.resizeObserver) this.resizeObserver.disconnect();
      this.slate.canvas.remove();
      if (this.placeholder) this.placeholder.remove();
      if (this.floater) this.floater.remove();
      if (hovered === this) hovered = null;
      this.floater = null;
      this.host.appendChild(this.slate.canvas);
      this.slate.resize(this.baseSize.width, this.baseSize.height);
    }

    trackHover(el) {
      el.addEventListener('pointerenter', () => { hovered = this; });
      el.addEventListener('pointerleave', () => { if (hovered === this) hovered = null; });
    }

    installKeys() { this.trackHover(this.host); installGlobalKeys(); }

    /*--------------------------------------------------------------+
    |  Replace an <applet> tag (and its <param> children).          |
    +--------------------------------------------------------------*/
    static fromAppletTag(tag) {
      // 2026-12-06 claude - NEW: strip any URL path, as in mountAll
      const code = (tag.getAttribute('code') || '').replace(/\.class$/i, '').replace(/^.*[\/\\]/, '');
      const params = {};
      for (const p of tag.querySelectorAll('param')) {
        const n = p.getAttribute('name');
        if (n != null) params[n] = p.getAttribute('value') || '';
      }
      const width = parseInt(tag.getAttribute('width'), 10) || 400;
      const height = parseInt(tag.getAttribute('height'), 10) || 300;
      const host = document.createElement('div');
      host.className = 'geometry-applet';
      Object.assign(host.style, {
        display: 'inline-block', verticalAlign: 'bottom', width: width + 'px', height: height + 'px',
        position: 'relative', textAlign: 'left', lineHeight: 'normal'
      });
      if (tag.id) host.id = tag.id;
      const align = (tag.getAttribute('align') || '').toLowerCase();
      if (align === 'left' || align === 'right') host.style.cssFloat = align;
      const hs = parseInt(tag.getAttribute('hspace'), 10), vs = parseInt(tag.getAttribute('vspace'), 10);
      if (hs) { host.style.marginLeft = hs + 'px'; host.style.marginRight = hs + 'px'; }
      if (vs) { host.style.marginTop = vs + 'px'; host.style.marginBottom = vs + 'px'; }
      tag.replaceWith(host);
      const name = tag.getAttribute('name');
      if (/^remote$/i.test(code)) return new RemoteApplet(host, params, width, height, name).init();
      const app = new GeometryApplet(host, params, width, height, name);
      try { app.init(); } catch (err) { console.error('Geometry applet failed to start:', err); }
      return app;
    }

    static mount(host, opts) {
      opts = opts || {};
      const width = opts.width || host.clientWidth || 400;
      const height = opts.height || host.clientHeight || 300;
      host.style.width = width + 'px';
      host.style.height = height + 'px';
      const app = new GeometryApplet(host, opts.params || {}, width, height, opts.name);
      app.init();
      return app;
    }

    static mountAll(root) {
      const tags = (root || document).querySelectorAll('applet');
      const made = [];
      for (const tag of tags) {
        // 2026-12-06 claude - NEW: the original pages give code as a full URL, so keep only the last path segment
        const code = (tag.getAttribute('code') || '').replace(/\.class$/i, '').replace(/^.*[\/\\]/, '');
        if (/^(geometry|remote)$/i.test(code)) made.push(GeometryApplet.fromAppletTag(tag));
      }
      return made;
    }
  }

  // An applet with no background parameter inherited the browser's default
  GeometryApplet.defaultBackground = new JColor(255, 255, 255);

  /*==================================================================+
  |  Remote.java: a box that forwards keystrokes to another applet    |
  |  (named by its "main" parameter, default "main").                 |
  +==================================================================*/

  class RemoteApplet {
    constructor(host, params, width, height, name) {
      this.host = host;
      this.params = new Map();
      for (const [k, v] of Object.entries(params || {})) this.params.set(k.toLowerCase(), String(v));
      if (name) byName[name] = this;
    }
    init() {
      this.mainName = this.params.get('main') || 'main';
      const bg = this.params.get('background');
      if (bg != null) {
        const tmp = new GeometryApplet(document.createElement('div'), {}, 1, 1);
        instances.pop();
        tmp.background = GeometryApplet.defaultBackground;
        const c = tmp.parseColor(bg);
        if (c) this.host.style.background = c.css;
      }
      this.host.tabIndex = 0;
      this.host.addEventListener('pointerenter', () => { hovered = this; });
      this.host.addEventListener('pointerleave', () => { if (hovered === this) hovered = null; });
      installGlobalKeys();
      return this;
    }
    handleKey(key) {
      const main = byName[this.mainName];
      return main && main.keyDown ? main.keyDown(key) : false;
    }
  }

  /*------------------------------------------------------------------+
  |  Keyboard routing: the applet under the pointer, or the one with  |
  |  keyboard focus, receives the key.                                |
  +------------------------------------------------------------------*/

  let hovered = null;
  let keysInstalled = false;

  function ownerOf(node) {
    for (const app of instances) {
      if (app.host.contains(node) || (app.floater && app.floater.contains(node))) return app;
    }
    for (const k in byName) if (byName[k] instanceof RemoteApplet && byName[k].host.contains(node)) return byName[k];
    return null;
  }

  function installGlobalKeys() {
    if (keysInstalled) return;
    keysInstalled = true;
    document.addEventListener('keydown', (ev) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const active = document.activeElement;
      const focused = active && active !== document.body ? ownerOf(active) : null;
      // don't steal keys from form fields elsewhere on the page
      if (!focused && active && active !== document.body && (active.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(active.tagName))) return;
      // the figure under the pointer gets the key, as in the applet;
      // otherwise the one with keyboard focus
      const target = hovered || focused;
      if (!target) return;
      if (active && active.tagName === 'BUTTON' && (ev.key === 'Enter' || ev.key === ' ')) return;
      if (target.handleKey(ev.key)) ev.preventDefault();
    });
  }

  /*------------------------------------------------------------------+
  |  Pages written for the applet often swap it for a picture when    |
  |  navigator.javaEnabled() is false, which it always is now.  When  |
  |  this script is loaded before such a check, report Java as on.    |
  +------------------------------------------------------------------*/
  try {
    Object.defineProperty(global.navigator, 'javaEnabled', { value: () => true, configurable: true });
  } catch (e) { /* ignore */ }

  function start() { GeometryApplet.mountAll(document); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

  GeometryApplet.instances = instances;   // every running figure on the page
  GeometryApplet.Slate = Slate;
  GeometryApplet.Remote = RemoteApplet;
  global.GeometryApplet = GeometryApplet;
})(window);
