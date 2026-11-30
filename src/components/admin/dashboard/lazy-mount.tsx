import { useEffect, useRef, useState, type ReactNode } from "react";

/** Só monta os filhos (e as consultas pesadas deles) quando a área chega perto da tela; sem IntersectionObserver, monta na hora. */
export function LazyMount({ children, minHeight = 240 }: { children: ReactNode; minHeight?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    if (shown || !ref.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [shown]);

  return shown ? <>{children}</> : <div ref={ref} style={{ minHeight }} aria-hidden="true" />;
}
