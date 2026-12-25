"use client";
import { useEffect, useRef } from "react";
// Browser-only modules. Keep the prompt, navigation and CSS motion independent
// of WebGL support or a successful download.
async function moduleAt(url: string) {
  return import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
}
export function Motion() {
  const backdrop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = backdrop.current!,
      stage = host.parentElement!,
      deck = stage.querySelector<HTMLElement>(".nb-deck")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const obs = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) entry.target.classList.add("revealed");
        }),
      { threshold: 0.14 },
    );
    document.querySelectorAll(".reveal").forEach((el) => obs.observe(el));
    let cleanup = () => {};
    function init() {
      cleanup();
      if (reduce.matches) return;
      let alive = true,
        visible = true,
        ctx: any,
        destroy = () => {},
        raf = 0;
      const visibility = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        stage.classList.toggle("nb-asleep", !visible);
      });
      visibility.observe(stage);
      function scroll() {
        if (!raf)
          raf = requestAnimationFrame(() => {
            const delta = Math.min(
              1,
              window.scrollY / Math.max(1, window.innerHeight),
            );
            stage.style.setProperty("--shift", delta * 48 + "px");
            raf = 0;
          });
      }
      window.addEventListener("scroll", scroll, { passive: true });
      scroll();
      let move = (x: number, y: number) => {
        deck.style.setProperty("--rx", x + "deg");
        deck.style.setProperty("--ry", y + "deg");
      };
      const tilt = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const box = stage.getBoundingClientRect();
        move(
          5 * (0.5 - (e.clientY - box.top) / box.height),
          7 * ((e.clientX - box.left) / box.width - 0.5),
        );
      };
      const reset = () => move(0, 0);
      stage.addEventListener("pointermove", tilt);
      stage.addEventListener("pointerleave", reset);
      moduleAt("https://cdn.jsdelivr.net/npm/gsap@3.13.0/index.js")
        .then(({ gsap }) => {
          if (!alive) return;
          ctx = gsap.context(() => {
            const x = gsap.quickTo(deck, "rotationX", {
              duration: 0.55,
              ease: "power3.out",
            });
            const y = gsap.quickTo(deck, "rotationY", {
              duration: 0.55,
              ease: "power3.out",
            });
            move = (a, b) => {
              x(a);
              y(b);
            };
            gsap.from(".sleeve", {
              duration: 0.85,
              scale: 0.95,
              y: 16,
              stagger: 0.08,
              ease: "power3.out",
            });
          }, stage);
        })
        .catch(() => {});
      if (!navigator.onLine || !window.WebGL2RenderingContext)
        host.dataset.mode = "svg";
      else
        moduleAt(
          "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js",
        )
          .then((T) => {
            if (!alive) return;
            const canvas = document.createElement("canvas"),
              gl = canvas.getContext("webgl2", {
                alpha: true,
                antialias: true,
              });
            if (!gl) return;
            const render = new T.WebGLRenderer({
              canvas,
              context: gl,
              alpha: true,
              antialias: true,
            });
            const scene = new T.Scene(),
              camera = new T.PerspectiveCamera(42, 1, 0.1, 50);
            camera.position.z = 6;
            const mesh = new T.Mesh(
              new T.TorusGeometry(1.83, 0.029, 14, 150),
              new T.MeshNormalMaterial(),
            );
            mesh.rotation.set(1.15, -0.2, -0.22);
            scene.add(mesh);
            const sphere = new T.SphereGeometry(0.085, 32, 20),
              material = new T.MeshNormalMaterial();
            const moons = [0, 1, 2].map(() => {
              const ball = new T.Mesh(sphere, material);
              scene.add(ball);
              return ball;
            });
            host.appendChild(canvas);
            const resized = new ResizeObserver(() => {
              camera.aspect = host.clientWidth / (host.clientHeight || 1);
              camera.updateProjectionMatrix();
              render.setPixelRatio(Math.min(window.devicePixelRatio, 1.65));
              render.setSize(host.clientWidth, host.clientHeight, false);
            });
            resized.observe(host);
            let last = 0;
            render.setAnimationLoop((ms: number) => {
              if (!visible || ms - last < 33) return;
              last = ms;
              mesh.rotation.y = 0.2 * Math.sin(ms * 0.00055);
              moons.forEach((m, i) => {
                const phase = ms * 0.00036 + 2.094 * i;
                m.position
                  .set(1.83 * Math.cos(phase), 1.83 * Math.sin(phase), 0)
                  .applyEuler(mesh.rotation);
              });
              render.render(scene, camera);
            });
            destroy = () => {
              resized.disconnect();
              render.setAnimationLoop(null);
              mesh.geometry.dispose();
              mesh.material.dispose();
              sphere.dispose();
              material.dispose();
              render.dispose();
              canvas.remove();
            };
          })
          .catch(() => {
            host.dataset.mode = "svg";
          });
      cleanup = () => {
        alive = false;
        visibility.disconnect();
        destroy();
        ctx?.revert();
        cancelAnimationFrame(raf);
        window.removeEventListener("scroll", scroll);
        stage.removeEventListener("pointermove", tilt);
        stage.removeEventListener("pointerleave", reset);
        deck.removeAttribute("style");
        stage.style.removeProperty("--shift");
      };
    }
    init();
    reduce.addEventListener("change", init);
    return () => {
      obs.disconnect();
      reduce.removeEventListener("change", init);
      cleanup();
    };
  }, []);
  return (
    <div className="nb-atmosphere" ref={backdrop} aria-hidden="true">
      <svg viewBox="0 0 660 560" fill="none">
        <g transform="rotate(-23 330 280)">
          <ellipse
            rx="349"
            ry="159"
            cx="330"
            cy="280"
            stroke="white"
            strokeOpacity=".9"
            strokeWidth="2.2"
          />
          <ellipse
            rx="363"
            ry="179"
            cx="330"
            cy="280"
            stroke="#8360f9"
            strokeOpacity=".37"
            strokeDasharray="4 7"
          />
          <circle cx="608" cy="184" r="6" fill="white" />
          <circle cx="85" cy="393" r="7" fill="#815ef6" />
        </g>
      </svg>
    </div>
  );
}
