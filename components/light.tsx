"use client";
import { useEffect, useRef, useState } from "react";
const vert = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const frag =
  "precision highp float;\nuniform vec2 size,mouse;\nuniform float time,dark;\nuniform vec3 tint,tint2;\nfloat hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}\nfloat noise(vec2 p){\n vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);\n return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);\n}\nvoid main(){\n vec2 uv=gl_FragCoord.xy/size;\n float t=time*.16;\n vec2 p=uv-.5;\n vec2 diff=uv-mouse;\n p+=.08*diff*exp(-dot(diff,diff)*12.)+.028*(mouse-.5);\n p.y*=1.11;\n float radius=length(p);\n float a=atan(p.y,p.x);\n float bend=noise(p*3.8+vec2(t*.47,t*.24))-.5;\n float r=radius+bend*.14+.046*sin(a*3.+t*.65+radius*4.)+.035*cos(a*2.-t*.78);\n float sweep=a+2.2*r-t*.55;\n vec2 unit=vec2(sin(sweep),cos(sweep));\n float edge=noise(unit*1.8+vec2(t*.24,r*7.));\n float ripple=noise(unit*3.2+r*30.+edge*1.4);\n float brush=noise(unit*4.4+r*89.+ripple*2.);\n float threads=noise(unit*6.+r*175.+brush);\n float detail=edge*.5+ripple*.29+brush*.15+threads*.06;\n float ink=exp(-(r-.45)*(r-.45)*81.)*(.08+1.05*detail)+.15*exp(-(r-.4)*(r-.4)*25.);\n float slot=sin(2.*a+1.1+t*.46+edge*1.6);\n float side=smoothstep(-.48,.72,cos(a+t*.27+edge*1.5-.6));\n vec3 col=mix(tint,tint2,side);\n vec3 paper=mix(vec3(.981,.979,.967),vec3(.055,.06,.065),dark);\n float intensity=clamp(ink*(.62+.52*slot+.3*detail),0.,1.);\n vec3 paint=mix(paper,col,.055+intensity*mix(.61,.63,dark));\n paint=mix(paint,paper,(1.-smoothstep(.0,.27,radius))*.65);paint=mix(paint,paper,(1.-smoothstep(.05,.25,abs(uv.y-.6)))*.21);\n paint+=(hash(gl_FragCoord.xy)-.5)*.028;\n gl_FragColor=vec4(paint,1.);\n}\n";
export default function Light({
  index,
  custom,
}: {
  index: number;
  custom?: number[];
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    tints = useRef(custom),
    target = useRef(index);
  tints.current = custom;
  target.current = index;
  const [reduced, setReduced] = useState(() =>
    typeof window === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const c = ref.current!;
    if (reduced || navigator.hardwareConcurrency < 3) return;
    const gl = c.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      powerPreference: "low-power",
    });
    if (!gl) return;
    const program = gl.createProgram()!;
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(program, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const [size, mouse, time, tint, tint2, dark] = [
      "size",
      "mouse",
      "time",
      "tint",
      "tint2",
      "dark",
    ].map((n) => gl.getUniformLocation(program, n));
    const colors = [
        "527e9c fe9359",
        "ed6492 5e8c44",
        "126967 e6704b",
        "e64622 ffb33d",
        "315a87 f9b76a",
        "6c663f d08a60",
        "9992c8 ec939a",
        "592e26 e96830",
        "63659f f6ae44",
        "347fb9 eba042",
        "43617e f3ac54",
        "258998 ec8853",
        "085367 dea563",
      ].map((pair) =>
        pair
          .replace(" ", "")
          .match(/../g)!
          .map((v) => parseInt(v, 16) / 255),
      ),
      rgb = [...(tints.current ?? colors[target.current])];
    let night = document.documentElement.dataset.theme === "dark" ? 1 : 0;
    let x = 0.7,
      y = 0.47,
      u = x,
      v = y,
      id = 0,
      visible = false,
      last = 0,
      elapsed = 0;
    const ambient = !!c.closest(".ambience");
    const touch = matchMedia("(pointer:coarse)").matches;
    const interval = 1000 / (ambient || touch ? 30 : 60);
    let nextFrame = 0;
    // Allocate the drawing buffer on size changes, away from the frame loop.
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const pixels = ambient ? 320000 : touch ? 410000 : 825000;
      const scale = Math.min(1, Math.sqrt(pixels / (width * height)));
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(size, w, h);
      nextFrame = 0;
    });
    resize.observe(c);
    function move(e: PointerEvent) {
      u = e.clientX / innerWidth;
      v = 1 - e.clientY / innerHeight;
    }
    function frame(now: number) {
      id = requestAnimationFrame(frame);
      if (now < nextFrame - 1) return;
      nextFrame = Math.max(nextFrame + interval, now + interval * 0.5);
      const dt = last ? Math.min(65, now - last) : interval;
      last = now;
      elapsed += dt;
      const follow = 1 - Math.exp(-dt / 285);
      x += (u - x) * follow;
      y += (v - y) * follow;
      const next = tints.current ?? colors[target.current];
      const blend = 1 - Math.exp(-dt / 220);
      for (let i = 0; i < 6; i++) rgb[i] += (next[i] - rgb[i]) * blend;
      gl!.uniform2f(mouse, x, y);
      gl!.uniform1f(time, elapsed * 0.001);
      night +=
        ((document.documentElement.dataset.theme === "dark" ? 1 : 0) - night) *
        (1 - Math.exp(-dt / 130));
      gl!.uniform1f(dark, night);
      gl!.uniform3f(tint, rgb[0], rgb[1], rgb[2]);
      gl!.uniform3f(tint2, rgb[3], rgb[4], rgb[5]);
      gl!.drawArrays(gl!.TRIANGLES, 0, 3);
      if (!c.classList.contains("ready")) c.classList.add("ready");
    }
    let running = false;
    function play() {
      const active =
        visible &&
        !document.hidden &&
        (ambient || !document.querySelector("dialog[open]"));
      if (running === active) return;
      running = active;
      cancelAnimationFrame(id);
      last = nextFrame = 0;
      if (running) id = requestAnimationFrame(frame);
    }
    const overlay = new MutationObserver(play);
    if (!ambient)
      overlay.observe(document.body, {
        subtree: true,
        attributes: true,
        attributeFilter: ["open"],
        childList: true,
      });
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      play();
    });
    io.observe(c);
    document.addEventListener("visibilitychange", play);
    window.addEventListener("pointermove", move);
    return () => {
      io.disconnect();
      resize.disconnect();
      overlay.disconnect();
      c.classList.remove("ready");
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", play);
      window.removeEventListener("pointermove", move);
      gl.deleteBuffer(b);
      gl.deleteProgram(program);
    };
  }, [reduced]);
  return <canvas ref={ref} aria-hidden className="light" />;
}
