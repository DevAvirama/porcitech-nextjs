import { useCallback, useState } from "react";

export function useChartWidth(initialWidth) {
  const [width, setWidth] = useState(initialWidth);
  const chartRef = useCallback((element) => {
    if (!element) return;

    function measure() {
      const nextWidth = Math.floor(element.getBoundingClientRect().width);
      if (nextWidth > 0) setWidth(nextWidth);
    }

    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }

    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [chartRef, width];
}
